"""Turn recent checked work and placement answers into study priorities."""
from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import timedelta

from .study_plan_thirty import plan_level

SKILLS = ("grammar", "reading", "listening", "vocabulary")
PLACEMENT_EVENT = "STUDY_PLAN_PLACEMENT"
MINIMUM_QUESTIONS = {"grammar": 12, "reading": 12, "listening": 12, "vocabulary": 8}
# Keep a usable block for every module when distributing time within a day.
ESSAY_DAYS = (20, 24, 27, 30)
MINUTES_FLOOR = {"grammar": 15, "reading": 20, "listening": 15,
                 "writing": 20, "speaking": 10, "vocabulary": 10}

# Pick the latest score per source before aggregating, so retrying one item
# repeatedly cannot be mistaken for evidence across multiple assignments.
SAMPLES = """
WITH samples AS (
    SELECT 'reading' skill,'reading-practice:'||passage_id AS source,
           score correct,total,checked_at AS at
    FROM general_reading_progress WHERE user_id=$1 AND checked_at BETWEEN $2 AND $3
    UNION ALL
    SELECT 'reading','reading:'||coalesce(s.set_id,a.passage_id),
           a.score,a.total_questions,a.submitted_at
    FROM reading_attempts a LEFT JOIN reading_assessments s ON s.attempt_id=a.id
    WHERE a.user_id=$1 AND a.status='completed' AND a.submitted_at BETWEEN $2 AND $3
      AND EXISTS (SELECT 1 FROM reading_answers x WHERE x.attempt_id=a.id AND btrim(x.user_answer)<>'')
    UNION ALL
    SELECT 'listening','listening:'||a.test_id,a.score,a.total_questions,a.submitted_at
    FROM listening_attempts a
    WHERE a.user_id=$1 AND a.status='completed' AND a.submitted_at BETWEEN $2 AND $3
      AND EXISTS (SELECT 1 FROM listening_answers x WHERE x.attempt_id=a.id AND btrim(x.user_answer)<>'')
    UNION ALL
    SELECT 'grammar','grammar:'||(payload->>'topicId'),
           CASE WHEN payload->>'correct' ~ '^[0-9]{1,3}$' THEN (payload->>'correct')::int END,
           CASE WHEN payload->>'total' ~ '^[0-9]{1,3}$' THEN (payload->>'total')::int END,
           created_at
    FROM activity_events WHERE user_id=$1 AND type='GRAMMAR_TOPIC_ATTEMPTED' AND created_at BETWEEN $2 AND $3
    UNION ALL
    SELECT 'vocabulary','vocab:'||(payload->>'id'),
           (payload->>'outcome'='correct')::int,1,created_at
    FROM activity_events WHERE user_id=$1 AND type='VOCAB_REVIEWED' AND created_at BETWEEN $2 AND $3
      AND payload->>'outcome' IN ('correct','incorrect')
), latest AS (
    SELECT DISTINCT ON (skill,source) skill,source,correct,total,at
    FROM samples WHERE source IS NOT NULL AND correct BETWEEN 0 AND total AND total>0
    ORDER BY skill,source,at DESC
), recent AS (
    SELECT *,row_number() OVER(PARTITION BY skill ORDER BY at DESC,source) position FROM latest
)
SELECT skill, source,correct,total FROM recent WHERE position<=CASE WHEN skill='vocabulary' THEN 60 ELSE 12 END
"""


@dataclass(frozen=True)
class Personalization:
    scores: dict[str, float] = field(default_factory=dict)
    practiced: frozenset[str] = frozenset()
    focus: tuple[str, ...] = ()
    writing_samples: int = 0
    speaking_samples: int = 0

    @property
    def priorities(self) -> tuple[str, ...]:
        weak = sorted((skill for skill, score in self.scores.items() if score < .70),
                      key=self.scores.__getitem__)
        return tuple(dict.fromkeys([*weak, *self.focus]))[:2]

    def ready_for_full_reading(self, level: str, day: int) -> bool:
        score = self.scores.get("reading")
        return level in ("B1", "B2", "C1", "C2") and day >= 8 and (
            score >= .75 if score is not None else day >= 15 and level in ("B2", "C1", "C2"))


def _score(sample: object) -> tuple[int, int]:
    if isinstance(sample, dict):
        correct, total = sample.get("correct"), sample.get("total")
        if type(correct) is int and type(total) is int and 0 <= correct <= total and total > 0:
            return correct, total
    return 0, 0


def combine_evidence(rows, placement: dict, diagnostic: dict, focus,
                     writing: int, speaking: int) -> Personalization:
    scores = {}
    for skill in SKILLS:
        samples = [_score(dict(row)) for row in rows if row["skill"] == skill]
        correct, total = sum(pair[0] for pair in samples), sum(pair[1] for pair in samples)
        if len(samples) >= 2 and total >= MINIMUM_QUESTIONS[skill]:
            scores[skill] = (correct + 2) / (total + 3)
            continue
        initial = diagnostic.get(skill) or placement.get(skill)
        hit, count = _score(initial)
        if count:
            scores[skill] = (hit + 2) / (count + 3)
    return Personalization(scores, frozenset(row["source"] for row in rows),
                           tuple(skill for skill in (focus or ()) if skill in MINUTES_FLOOR),
                           writing, speaking)


async def load_personalization(con, uid, now, level: str) -> Personalization:
    since = now - timedelta(days=45)
    rows = list(await con.fetch(SAMPLES, uid, since, now))
    from .step17_mcq_port import correct as mcq_correct
    attempts = await con.fetch("""SELECT q.test_id,q.correct_answer,q.options,q.type_code,s.chosen_answer
        FROM listening_mcq_sessions s
        JOIN listening_questions q ON q.id=s.question_id
        JOIN listening_tests t ON t.id=q.test_id AND t.program_ref='listening-mcq-program'
        WHERE s.user_id=$1 AND s.stage IN ('chosen','reasoned')
          AND s.updated_at BETWEEN $2 AND $3
        ORDER BY s.updated_at DESC,s.id DESC LIMIT 160""", uid, since, now)
    by_day = {}
    for attempt in attempts:
        test_id = str(attempt["test_id"])
        sample = by_day.setdefault(test_id, {"skill": "listening", "source": "listening:" + test_id,
                                             "correct": 0, "total": 0})
        options, answer = attempt["options"], attempt["correct_answer"]
        if not isinstance(options, list) or not isinstance(answer, str):
            continue
        sample["correct"] += int(mcq_correct(attempt["chosen_answer"] or "",
            answer, options, attempt["type_code"] == "mcq_multi"))
        sample["total"] += 1
    rows.extend(row for row in by_day.values() if row["total"] > 0)
    summary = await con.fetchrow("""SELECT
        (SELECT payload FROM activity_events WHERE user_id=$1
            AND type IN ($4, 'PUBLIC_LEVEL_HINT') AND payload ? 'skills'
            AND (payload->>'passed') IS DISTINCT FROM 'false'
            AND created_at BETWEEN $2 AND $3
            ORDER BY created_at DESC,id DESC LIMIT 1) placement,
        (SELECT diagnosis FROM study_plan_months WHERE user_id=$1 AND assessed_at BETWEEN $2 AND $3) diagnostic,
        (SELECT focus_skills FROM study_plan_preferences WHERE user_id=$1) focus,
        (SELECT count(DISTINCT prompt_id)::int FROM writing_submissions
            WHERE user_id=$1 AND status<>'draft' AND submitted_at BETWEEN $2 AND $3) writing,
        (SELECT count(DISTINCT prompt_id)::int FROM speaking_attempts
            WHERE user_id=$1 AND status IN ('submitted','reviewed') AND recording_size>0
              AND submitted_at BETWEEN $2 AND $3) speaking""",
        uid, since, now, PLACEMENT_EVENT)
    placement = summary["placement"] or {}
    # An earlier quiz for a different proficiency level cannot allocate practice
    # at the level the learner subsequently selected.
    signals = placement.get("skills", {}) if plan_level(placement.get("level")) == plan_level(level) else {}
    return combine_evidence(rows, signals, summary["diagnostic"] or {},
                            summary["focus"], summary["writing"], summary["speaking"])


def essay_day(level: str, day: int) -> bool:
    return level in ("B1", "B2", "C1", "C2") and day in ESSAY_DAYS


def adapt_workload(schedule, profile: Personalization, level: str, *, short_listening_days: int = 30):
    """Keep the 120-minute day and transfer time into the weakest modules."""
    result = []
    priority = profile.priorities
    for index, day in enumerate(schedule):
        number = day["day"]
        short = index < short_listening_days
        floor = MINUTES_FLOOR if short else {**MINUTES_FLOOR, "listening": 35}
        minutes = ({"grammar": 25, "reading": 25, "listening": 20,
                    "writing": 20, "speaking": 10, "vocabulary": 20} if short else
                   {"grammar": 20, "reading": 25, "listening": 35,
                    "writing": 20, "speaking": 10, "vocabulary": 10})
        if (short and day["tasks"][1].minutes == 60 and profile.ready_for_full_reading(level, number)
                and not essay_day(level, number)):
            minutes = {"grammar": 15, "reading": 60, "listening": 10,
                       "writing": 10, "speaking": 10, "vocabulary": 15}
        else:
            # A full Task 2 gets its own 40-minute block.
            allocation = ((("writing", 20),) if short and essay_day(level, number) else ())
            allocation += tuple((skill, 10 if index == 0 else 5)
                                for index, skill in enumerate(priority) if (skill, 20) not in allocation)
            protected = {skill for skill, _ in allocation}
            for skill, wanted in allocation:
                donors = sorted((key for key in minutes if key not in protected),
                                key=lambda key: profile.scores.get(key, .74), reverse=True)
                for donor in donors:
                    transfer = min(wanted, max(0, minutes[donor] - floor[donor]))
                    minutes[donor] -= transfer
                    minutes[skill] += transfer
                    wanted -= transfer
                    if not wanted:
                        break
        result.append({**day, "tasks": [
            replace(task, minutes=minutes[task.kind]) for task in day["tasks"]
        ]})
    return result


def adapt_owner_workload(plan, profile: Personalization, *, after_day: int = 0):
    """Give an evidenced owner priority a longer review block within the authored plan."""
    priority = next((skill for skill in profile.priorities if skill in profile.scores), None)
    if not priority:
        return plan
    floors = {"grammar": 15, "reading": 25, "listening": 15, "vocabulary": 15}
    donors = {skill for skill, score in profile.scores.items()
              if score >= .80 and skill in floors and skill != priority}
    result = []
    for day in plan:
        tasks = list(day["tasks"])
        if day["day"] > after_day:
            target = next(task for task in tasks if task.kind == priority)
            donor = next((task for task in tasks if task.kind in donors
                          and task.minutes >= floors[task.kind] + 5
                          and (task.kind not in ("reading", "listening")
                               or task.source_key.startswith(("reading-practice:", "listening-mcq:")))), None)
            if donor and target.minutes <= 85:
                tasks[target.slot] = replace(target, minutes=target.minutes + 5)
                tasks[donor.slot] = replace(donor, minutes=donor.minutes - 5)
        result.append({**day, "tasks": tasks})
    return result
