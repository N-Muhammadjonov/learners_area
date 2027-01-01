"""Bind plan slots to published lessons and test material, in cycle order.

Past attempts do not skip Test 1 in a newly created plan. A test is advanced
only after its scheduled day has been verified by the sequence engine.
"""
from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import replace
from datetime import date
from urllib.parse import urlencode

from .browser_common import live
from .study_plan_budget import audio_minutes
from .browser_listening import catalogue as listening_catalogue
from .browser_reading import academic_catalogue
from .study_plan_owner_curriculum import (owner_listening_mcq_ordinal,
    owner_speaking_part, owner_writing_assignments)
from .study_plan_personalization import Personalization, essay_day
from .study_plan_speaking import load_speaking_topics
from .study_plan_thirty import RETIRED_WRITING_GRAMMAR, level_range, read_grammar_catalog, writing_grammar_title, writing_course_plan_task
from .vocabulary_packs_port import available_topic_packs
from .writing_course import is_current_unit

LOG = logging.getLogger(__name__)

WRITING_PATTERN = (
    ("writing_lesson", "typing", "writing_lesson", "writing_exam", "typing", "writing_lesson", "writing_exam"),
    ("writing_lesson", "writing_exam", "typing", "writing_exam", "writing_lesson", "typing", "writing_exam"),
    ("writing_exam", "writing_lesson", "writing_exam", "typing", "writing_exam", "writing_exam", "writing_lesson"),
    ("writing_exam", "writing_exam", "writing_lesson", "writing_exam", "typing", "writing_exam", "writing_exam"),
)
SPEAKING_PATTERN = (
    ("speaking_lesson", "speaking_part1", "speaking_lesson", "speaking_part1", "speaking_lesson", "speaking_part1", "speaking_lesson"),
    ("speaking_part1", "speaking_lesson", "speaking_part1", "speaking_part2", "speaking_lesson", "speaking_part2", "speaking_part1"),
    ("speaking_part2", "speaking_lesson", "speaking_part2", "speaking_part2", "speaking_lesson", "speaking_part3", "speaking_part2"),
    ("speaking_part2", "speaking_part3", "speaking_part2", "speaking_lesson", "speaking_part3", "speaking_part3", "speaking_part2"),
)


def _test_order(item: dict) -> tuple[int, str, str]:
    """Use exam numbers, never UUIDs or old completion history, to order tests."""
    title = str(item.get("title") or "")
    found = re.search(r"\btest\s*#?\s*(\d+)\b", title, re.IGNORECASE)
    return (int(found.group(1)) if found else 10_000,
            title.casefold(), item["source_key"])


def _usable(item: dict) -> bool:
    return (all(isinstance(item.get(key), str) and item[key]
                for key in ("title", "href", "source_key"))
            and item["href"].startswith("/app/")
            and not item["href"].startswith("//")
            and len(item["source_key"]) <= 200)


def _general_order(item: dict) -> tuple[int, int, str]:
    return (int(item.get("question_count") or 0),
            int(item.get("minutes") or 20), item["source_key"])


def _stable_mix(items: list[dict], seed: str) -> list[dict]:
    return sorted(items, key=lambda item: hashlib.sha256(
        (seed + ":" + item["source_key"]).encode("utf-8")).hexdigest())


def listening_plan_materials(cards: list[dict]) -> list[dict]:
    """Preserve the authoritative catalogue order, including source ordinals.

    browser_listening.catalogue sorts via listening_order.material_order,
    which knows original source IDs and the numbered test manifest. Re-sorting
    titles here previously broke order for renamed and unnumbered tests.
    """
    result = []
    seen = set()
    for card in cards:
        test_id = str(card.get("testId") or "")
        if not test_id or test_id in seen:
            continue
        seen.add(test_id)
        result.append({
            "source_key": "listening:" + test_id,
            "title": "Listening — " + str(card.get("title") or "Academic Test"),
            "audio_minutes": audio_minutes(card.get("durationSec"), (card.get("minutes") or 39) + 1),
            "href": "/app/listening/tests/" + test_id + "/1",
        })
    return result


def owner_listening_sequence(tests: list[dict]) -> list[dict]:
    """Bind explicit paper numbers to days, leaving unnamed papers in catalogue order.

    Full tests can be re-uploaded with a different source ordinal. A renamed or
    duplicate paper must not displace the published Test 2 with Test 12.
    """
    slots = [None] * len(tests)
    extras = []
    for test in tests:
        number = _test_order(test)[0]
        if 1 <= number <= len(slots) and slots[number - 1] is None:
            slots[number - 1] = test
        else:
            extras.append(test)
    remaining = iter(extras)
    return [paper if paper is not None else next(remaining) for paper in slots]


def assign_materials(schedule: list[dict], pools: dict[str, list[dict]],
                     *, revision: int = 1,
                     intensive: bool = False,
                     personalization: Personalization | None = None,
                     level: str = "B1", daily_full_tests: bool = False) -> list[dict]:
    """Owner IELTS Academic: build from passages and question types to full papers.

    Student schedules retain their existing Sunday full-test rule.
    Listening and Academic Reading start from Test 1 for each new cycle.
    A new numbered test is not offered on an unlocked day until prior-day work
    has been verified; the 30-day engine enforces that prerequisite.
    """
    tests = pools.get("listening", [])
    if daily_full_tests and intensive:
        tests = owner_listening_sequence(tests)
    cursors: dict[str, int] = {}
    owner_writing = owner_writing_assignments([
        item for item in pools.get("writing_exam", []) if _usable(item)
    ]) if intensive else {}
    result: list[dict] = []
    practiced = personalization.practiced if personalization else frozenset()
    general = sorted((pools.get("general_reading") or []), key=_general_order)
    general_queue = sorted(general, key=lambda item: item["source_key"] in practiced)
    short_listening = pools.get("listening_section") or []
    mcq_listening = [item for item in pools.get("listening_mcq", [])
                     if item["source_key"] not in practiced]
    if personalization:
        short_listening = sorted(short_listening, key=lambda item: (
            item["source_key"] in practiced,
            (item.get("section_no") or 1) if personalization.scores.get("listening", .5) < .75 else
            abs((item.get("section_no") or 1) - 3)))
    general_tiers = [
        _stable_mix(general[(len(general) * tier) // 4:
                            (len(general) * (tier + 1)) // 4],
                    str(revision))
        for tier in range(4)
    ]
    for day in schedule:
        day_date = date.fromisoformat(day["date"])
        number = day["day"]
        owner_heavy = intensive and number % 2 == 0
        full_reading = (owner_heavy and number >= 10 if intensive else
                        day["tasks"][1].minutes == 60 if personalization else day_date.weekday() == 6)
        offset = number - 1
        week = min(3, offset // 7)
        day_of_week = offset % 7
        choices = {
            "reading": ("reading" if full_reading
                        else "academic_passage" if intensive and pools.get("academic_passage")
                        and (number not in (1, 5) or not general)
                        else "general_reading"),
            "listening": "listening",
            "writing": WRITING_PATTERN[week][day_of_week],
            "speaking": ("speaking_" + owner_speaking_part(number) if intensive
                         else SPEAKING_PATTERN[week][day_of_week]),
        }
        if personalization:
            if not full_reading and pools.get("academic_passage") and (
                    number > 3 and personalization.scores.get("reading", 0) >= .75):
                choices["reading"] = "academic_passage"
            if short_listening:
                choices["listening"] = "listening_section"
            elif cursors.get("listening_mcq", 0) < len(mcq_listening):
                choices["listening"] = "listening_mcq"
            foundation = number <= (2 if personalization.writing_samples >= 2 else 5)
            if essay_day(level, number) and day["tasks"][3].minutes >= 40:
                choices["writing"] = "writing_task2"
            elif foundation or level in ("A0", "A1", "A2") or day["tasks"][3].minutes < 20:
                choices["writing"] = "writing_lesson"
            elif choices["writing"] != "writing_lesson":
                choices["writing"] = "writing_task1"
            if personalization.speaking_samples == 0 and number <= 3:
                choices["speaking"] = "speaking_lesson" if number % 2 else "speaking_part1"
            elif personalization.speaking_samples >= 2 and number >= 4:
                choices["speaking"] = ("speaking_part3" if week >= 2 and number % 2
                                       else "speaking_part2")
        tasks = list(day["tasks"])
        mcq_day = owner_listening_mcq_ordinal(number) if intensive and not daily_full_tests else None
        for slot, task in enumerate(tasks):
            if daily_full_tests and not intensive and task.kind == "writing":
                tasks[slot] = writing_course_plan_task(number, task.slot, task.minutes)
                continue
            if daily_full_tests and task.kind == "listening":
                material = tests[(number - 1) % len(tests)]
                tasks[slot] = replace(task, title=material["title"], href=material["href"],
                                      source_key=material["source_key"])
                continue
            if intensive and task.kind == "writing":
                title, href, source_key = owner_writing[number]
                tasks[slot] = replace(task, title=title, href=href, source_key=source_key)
                continue
            if mcq_day and task.kind == "listening":
                tasks[slot] = replace(task,
                    title=f"Listening MCQ #{mcq_day} — complete every question and explain distractors",
                    href=f"/app/listening/mcq/day/{mcq_day}",
                    source_key=f"listening-mcq:{mcq_day}")
                continue
            kind = choices.get(task.kind)
            if kind is None:
                continue
            if personalization and kind == "general_reading":
                available = general_queue
            elif personalization and kind == "listening_section":
                available = short_listening
            elif personalization and kind == "listening_mcq":
                available = mcq_listening
            elif personalization and kind in ("writing_task1", "writing_task2"):
                task_type = kind.removeprefix("writing_")
                available = [item for item in pools.get("writing_exam", [])
                             if re.sub(r"[\s_-]", "", item.get("task_type", "").lower()) == task_type]
                if not available and task_type == "task1":
                    kind = "writing_lesson"
                    available = pools.get(kind) or []
            elif kind == "general_reading":
                available = general_tiers[week]
                if not available:
                    available = general
            elif intensive and kind == "academic_passage":
                academic_passages = pools.get("academic_passage") or []
                available = (academic_passages[15:] if len(academic_passages) > 15
                             else academic_passages)
            else:
                available = pools.get(kind) or []
            if personalization and not available and task.kind == "writing":
                kind = "typing"
                available = pools.get(kind) or []
            elif not available and kind in ("writing_lesson", "typing"):
                available = pools.get("writing_exam") or []
                kind = "writing_exam"
            if not available and kind == "speaking_lesson":
                kind = "speaking_part1"
                available = pools.get(kind) or []
            if not available and kind.startswith("speaking_part"):
                available = pools.get("speaking_part1") or pools.get("speaking_part2") or pools.get("speaking_part3") or []
            if personalization:
                available = sorted((item for item in available if _usable(item)),
                                   key=lambda item: item["source_key"] in practiced)
            index = cursors.get(kind, 0)
            if kind == "typing" and available:
                # Typing drills repeat on separate days; only a fresh,
                # server-graded run can complete the currently opened day.
                chosen = available[min(week, len(available) - 1)]
            elif index < len(available):
                chosen = available[index]
                cursors[kind] = index + 1
            elif personalization and available:
                chosen = available[index % len(available)]
                cursors[kind] = index + 1
            elif intensive and available and kind in (
                "listening", "reading", "general_reading", "academic_passage", "writing_exam",
                "speaking_part1", "speaking_part2", "speaking_part3"
            ):
                # Never silently fall back to generic proof after published
                # material is exhausted. A fresh, verified repeat attempt
                # for this exact source is still required by the plan engine.
                chosen = available[index % len(available)]
                cursors[kind] = index + 1
            else:
                continue
            if not _usable(chosen):
                continue
            title = chosen["title"]
            if intensive and index >= len(available):
                title = "Repeat for retention — " + title
            if intensive:
                course_day = not owner_heavy
                coaching = ({
                    "reading": "Check the evidence for every wrong or guessed answer",
                    "listening": "One verified test, review misheard answers",
                    "speaking": "Record every question in the topic, transcribe and fix key errors",
                } if course_day else {
                    "reading": ("Timed test, detailed answer and evidence analysis" if full_reading
                                else "Work through one passage and justify each difficult answer"),
                    "listening": "Full test, transcript, spelling and distractor drill",
                    "speaking": "Record, transcribe, correct, re-record and expand answers",
                }).get(task.kind)
                if coaching:
                    intensity = "Course day" if course_day else "Intensive day"
                    title = f"{title} · {intensity}: {coaching}"
            if personalization and kind in ("writing_task1", "writing_task2"):
                title += " · Save your response and review it with the checklist"
            if personalization and kind in ("listening_section", "listening_mcq"):
                title += " · Submit your answers, then review two errors"
            tasks[slot] = replace(task, title=title[:350],
                                  href=chosen["href"], source_key=chosen["source_key"])
        if not full_reading and tasks[1].source_key == "reading":
            tasks[1] = replace(tasks[1], title="General Reading — one passage",
                               href="/app/reading/general")
        elif full_reading and tasks[1].source_key == "reading":
            tasks[1] = replace(tasks[1], title="Academic Reading — full test",
                               href="/app/reading/academic")
        if personalization and tasks[3].source_key == "typing:300":
            # The typing prescriber gives a five-minute drill. Use the
            # remaining block for the first priority that has an assignment.
            extra = tasks[3].minutes - 5
            tasks[3] = replace(tasks[3], minutes=5)
            target = next((task for task in tasks if task.kind in personalization.priorities
                           and task.kind not in ("reading", "writing")), tasks[0])
            tasks[target.slot] = replace(target, minutes=target.minutes + extra)
        result.append({**day, "tasks": tasks})
    return result


async def load_owner_pack_pool(con) -> list[dict[str, str]]:
    """Schedule only published topics, with the original built-in fallback."""
    rows = await con.fetch("""SELECT slug,label_en FROM vocabulary_topic_packs
        WHERE publication_state='published'
        ORDER BY position ASC,label_en ASC""")
    return [{"slug": item["id"], "title": item["label"]} for item in available_topic_packs([
        {"id": row["slug"], "label": row["label_en"]} for row in rows
    ])]


def assign_intro_vocabulary(schedule: list[dict], packs: list[dict[str, str]]) -> list[dict]:
    """Give a learner with no review history an initial pack and a recall target."""
    if not packs:
        return schedule
    result = []
    for day in schedule:
        number = day["day"]
        if number > 3:
            result.append(day)
            continue
        pack = packs[0]
        tasks = [replace(task,
                         title=f"Vocabulary — {pack['title']} · save and review 10 words",
                         href="/app/vocabulary?" + urlencode({"pack": pack["slug"]}))
                 if task.kind == "vocabulary" else task for task in day["tasks"]]
        result.append({**day, "tasks": tasks})
    return result


def assign_owner_vocabulary(schedule: list[dict],
                            packs: list[dict[str, str]]) -> list[dict]:
    """One published topic over two days, with verified SRS recall every day.

    Newly published topics can be incorporated in untouched future days.
    Completion requires either 10 due SRS reviews or 10 distinct verified game recalls.
    """
    if not packs:
        return schedule
    result = []
    for day in schedule:
        index = min((day["day"] - 1) // 2, len(packs) - 1)
        pack = packs[index]
        first_exposure = day["day"] <= 2 * len(packs) and day["day"] % 2 == 1
        activity = ("Learn this published pack, write 3 usable examples and complete 10+ verified SRS/game recalls"
                    if first_exposure else
                    "Review earlier vocabulary, correct errors, use 5 collocations in Speaking/Writing and complete 10+ verified recalls")
        intensity = ("focused micro-practice" if day["day"] % 2 else
                     "extended active recall and applied usage")
        retention = "Revisit errors at 1, 3, 7 and 16 subsequent study steps"
        tasks = [
            replace(task,
                    title=f"{'New pack' if first_exposure else 'Revisit pack'}: {pack['title']} · {activity} · {retention} · {intensity}"[:350],
                    href="/app/vocabulary?" + urlencode({"pack": pack["slug"]}))
            if task.kind == "vocabulary" else task
            for task in day["tasks"]
        ]
        result.append({**day, "tasks": tasks})
    return result


async def load_material_pools(con, user: dict, level: str = "B1", *, adaptive: bool = False) -> dict[str, list[dict]]:
    pools: dict[str, list[dict]] = {
        "reading": [], "academic_passage": [], "general_reading": [], "listening": [],
        "writing_exam": [], "writing_lesson": [], "typing": [
            {"source_key": "typing:30", "title": "Writing — Typing (30 seconds)",
             "href": "/app/writing?tab=typing"},
            {"source_key": "typing:60", "title": "Writing — Typing (60 seconds)",
             "href": "/app/writing?tab=typing&preset=60"},
            {"source_key": "typing:120", "title": "Writing — Typing (2 minutes)",
             "href": "/app/writing?tab=typing&preset=120"},
            {"source_key": "typing:180", "title": "Writing — Typing (3 minutes)",
             "href": "/app/writing?tab=typing&preset=180"},
        ],
        "speaking_lesson": [], "speaking_part1": [], "speaking_part2": [],
        "speaking_part3": [],
    }
    try:
        reading = await academic_catalogue(con, user)
        for row in reading:
            if not row.get("id") or not row.get("title"):
                continue
            test_id = str(row["id"])
            pools["reading"].append({
                "source_key": "reading:" + test_id,
                "title": "Academic Reading — " + str(row["title"]),
                "href": "/app/reading/academic/" + test_id,
            })
        pools["reading"].sort(key=_test_order)
        # Passages selected from verified full Academic sets carry the usual
        # server-graded reading-practice evidence, not General IELTS content.
        if pools["reading"]:
            academic_ids = [item["source_key"].split(":", 1)[1]
                            for item in pools["reading"]]
            first_passages = await con.fetch("""SELECT g.set_id,g.passage_id
                FROM general_reading_passages g
                WHERE g.set_id::text = ANY($1::text[]) AND g.passage_no=1""",
                academic_ids)
            by_set = {str(item["set_id"]): str(item["passage_id"])
                      for item in first_passages}
            pools["academic_passage"] = [{
                "source_key": "reading-practice:" + by_set[item["source_key"].split(":", 1)[1]],
                "title": "Academic Reading passage — " + item["title"],
                "href": item["href"].replace("/reading/academic/", "/reading/general/") + "?passage=1",
            } for item in pools["reading"]
               if item["source_key"].split(":", 1)[1] in by_set]
    except Exception:
        LOG.exception("Academic Reading plan catalogue unavailable")
    try:
        passages = await con.fetch(f"""SELECT g.set_id,g.passage_id,g.passage_no,
               p.title,p.suggested_minutes,
               (SELECT count(*) FROM reading_questions q WHERE q.passage_id=g.passage_id) AS question_count
            FROM general_reading_passages g
            JOIN general_reading_sets s ON s.id=g.set_id
            JOIN reading_passages p ON p.id=g.passage_id
            WHERE g.reading_mode='general_practice'
              AND {live('s')} AND {live('p')}
              AND NOT EXISTS(SELECT 1 FROM activity_events e
                 WHERE e.id=md5('deleted-content:'||s.id::text)::uuid
                   AND e.type='CONTENT_DELETED')
              AND EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=g.passage_id)
            ORDER BY g.set_id,g.passage_no""")
        for row in passages:
            passage_id = str(row["passage_id"])
            pools["general_reading"].append({
                "source_key": "reading-practice:" + passage_id,
                "title": "General Reading — " + str(row["title"] or "Passage"),
                "href": "/app/reading/general/" + str(row["set_id"]) +
                        "?passage=" + str(row["passage_no"]),
                "minutes": row["suggested_minutes"] or 20,
                "question_count": row["question_count"],
            })
    except Exception:
        LOG.exception("General Reading plan catalogue unavailable")
    try:
        listening = await listening_catalogue(con, user, "academic_full_test", {})
        pools["listening"] = listening_plan_materials(listening.get("cards", []))
    except Exception:
        LOG.exception("Listening plan catalogue unavailable")
    if adaptive:
        pools["typing"] = [{"source_key": "typing:300", "title": "Writing — Typing (at least 5 minutes total)",
                            "href": "/app/writing?tab=typing"}]
        try:
            listening = await listening_catalogue(con, user, "general_section", {})
            pools["listening_section"] = [
                {"source_key": "listening:" + str(card["testId"]),
                 "title": "Listening section — " + str(card["title"]),
                 "href": "/app/listening/tests/" + str(card["testId"]),
                 "section_no": card.get("sectionNo"), "audio_minutes": audio_minutes(card.get("durationSec"))}
                for card in listening.get("cards", []) if card.get("testId") and card.get("title")
                and (card.get("questionCount") or 0) > 0 and 0 < (card.get("durationSec") or 0) <= 600
            ]
        except Exception:
            LOG.exception("Listening section plan catalogue unavailable")
        if not pools.get("listening_section"):
            from .step17_mcq_port import mcq_display_day, programme_snapshot
            programme = await programme_snapshot(con, user)
            pools["listening_mcq"] = [
                {"source_key": f"listening-mcq:{row['id']}",
                 "title": f"Listening MCQ DAY {mcq_display_day(row['program_ordinal'])}",
                 "href": f"/app/listening/mcq/day/{mcq_display_day(row['program_ordinal'])}"}
                for row in programme
                if row["status"]["state"] != "completed" and row["status"]["total"]
            ]
    try:
        writing = await con.fetch(f"""SELECT p.id,p.category,p.task_type
            FROM writing_prompts p WHERE {live('p')} AND p.is_active
              AND NOT EXISTS(SELECT 1 FROM activity_events e
                WHERE e.id=md5('deleted-content:'||p.id::text)::uuid
                  AND e.type='CONTENT_DELETED')
            ORDER BY p.created_at,p.id""")
        for row in writing:
            prompt_id = str(row["id"])
            pools["writing_exam"].append({
                "source_key": "writing:" + prompt_id,
                "title": "Writing — " + str(row["category"] or row["task_type"] or "Task"),
                "href": "/app/writing/prompts/" + prompt_id,
                "task_type": str(row["task_type"] or ""),
                "category": str(row["category"] or ""),
            })
    except Exception:
        LOG.exception("Writing plan catalogue unavailable")
    try:
        for part, topics in (await load_speaking_topics(con)).items():
            pools["speaking_" + part].extend(topics)
    except Exception:
        LOG.exception("Speaking plan catalogue unavailable")
    try:
        allowed = level_range(level)
        for unit in read_grammar_catalog():
            if (unit["level"] not in allowed or unit["source"] not in ("writing", "speaking")
                    or not is_current_unit(unit)
                    or unit["source"] == "writing" and unit["id"] in RETIRED_WRITING_GRAMMAR):
                continue
            kind = str(unit["source"]) + "_lesson"
            pools[kind].append({
                "source_key": "skill-grammar:" + ":".join((
                    unit["source"], unit["group"], unit["id"], "0")),
                "title": (writing_grammar_title(unit, "writing") if kind == "writing_lesson"
                          else "Speaking lesson — " + str(unit["title"])),
                "href": unit["href"],
                "level": unit["level"],
            })
        for kind in ("writing_lesson", "speaking_lesson"):
            pools[kind].sort(key=lambda unit: (
                allowed.index(unit["level"]), unit["title"].casefold()))
    except Exception:
        LOG.exception("Skill lesson plan catalogue unavailable")
    return pools
