"""Server-graded reuse of the public landing diagnostic question bank.

A 17-question self-check is useful to choose study material, not an official
CEFR or IELTS certificate. The server owns scoring and randomized option maps.
"""
from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

LEVELS = ("A1", "A2", "B1", "B2", "C1", "C2")
SKILLS = ("grammar", "vocabulary", "reading", "listening", "use")
BANK_FILE = Path(__file__).with_name("data") / "plan_level_bank.json"
QUESTIONS_PER_SKILL = 3
QUESTION_COUNT = 17
PASS_SCORE = 11
BASE_QUESTIONS = QUESTIONS_PER_SKILL * len(SKILLS)
BASE_THRESHOLDS = {'A1': 11, 'A2': 11, 'B1': 11, 'B2': 12, 'C1': 13, 'C2': 14}
PUBLIC_HINT_TTL = timedelta(hours=1)


def score_public_hint(data: object, *, now: datetime | None = None,
                      bank: dict[str, dict] | None = None) -> dict | None:
    """Re-grade raw public answers; reported levels and scores are never authority."""
    if not isinstance(data, dict) or type(data.get('version')) is not int or data['version'] != 1:
        return None
    if data.get('source') != 'public-level-check' or not isinstance(data.get('created_at'), str):
        return None
    try:
        created = datetime.fromisoformat(data['created_at'].replace('Z', '+00:00'))
        age = (now or datetime.now(timezone.utc)) - created
    except (TypeError, ValueError):
        return None
    if not timedelta(seconds=-60) <= age < PUBLIC_HINT_TTL:
        return None
    rows = data.get('raw_answers')
    if not isinstance(rows, list) or len(rows) != QUESTION_COUNT:
        return None
    owned = read_bank() if bank is None else bank
    ids, counts, skills, correct = set(), [0] * 6, {skill: 0 for skill in SKILLS}, [0] * 6
    weighted = maximum = total = 0
    for row in rows:
        if not isinstance(row, dict) or set(row) != {'id', 'answer'} or not isinstance(row['id'], str):
            return None
        question = owned.get(row['id'])
        if question is None or row['id'] in ids:
            return None
        level = LEVELS.index(question['level'])
        answer = row['answer']
        if type(answer) is not int or not -1 <= answer < len(question['options']):
            return None
        ids.add(row['id'])
        counts[level] += 1
        skills[question['skill']] += 1
        maximum += level + 1
        if answer == question['answer']:
            correct[level] += 1
            weighted += level + 1
            total += 1
    if counts != [2, 3, 3, 3, 3, 3] or any(count < 2 for count in skills.values()):
        return None
    index = sum(weighted / maximum >= threshold for threshold in (.22, .38, .54, .70, .86))
    secondary = max((level for level, value in enumerate(correct) if value >= 2), default=-1)
    return {'level': LEVELS[min(index, secondary + 1)], 'correct': total}


def completed_public_result(data: object, *, now: datetime | None = None) -> dict | None:
    """Only submitted answers can inform a plan. Preview rows intentionally use -1."""
    bank = read_bank()
    grade = score_public_hint(data, now=now, bank=bank)
    if grade is None:
        return None
    skills = {name: {"correct": 0, "total": 0} for name in SKILLS}
    for row in data["raw_answers"]:
        if row["answer"] < 0:
            return None
        question = bank[row["id"]]
        score = skills[question["skill"]]
        score["total"] += 1
        score["correct"] += int(question["answer"] == row["answer"])
    return {**grade, "skills": skills}


async def record_public_result(con, user_id, grade: dict):
    from uuid import NAMESPACE_URL, uuid5
    event_id = uuid5(NAMESPACE_URL, f"learners-area:public-level-hint:{user_id}")
    return await con.fetchval(
        """INSERT INTO activity_events(id,user_id,type,payload)
           VALUES($1,$2,'PUBLIC_LEVEL_HINT',$3) ON CONFLICT(id) DO NOTHING RETURNING id""",
        event_id, user_id, grade)


def read_bank(path: Path = BANK_FILE) -> dict[str, dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    questions = payload.get("questions") if payload.get("version") == 1 else None
    if not isinstance(questions, list) or len(questions) != 150:
        raise ValueError("invalid_level_bank")
    bank: dict[str, dict] = {}
    counts = {(level, skill): 0 for level in LEVELS for skill in SKILLS}
    for question in questions:
        if not isinstance(question, dict) or question.get("id") in bank:
            raise ValueError("invalid_level_question")
        level, skill = question.get("level"), question.get("skill")
        options = question.get("options")
        answer = question.get("answer")
        if ((level, skill) not in counts or
                not isinstance(options, list) or len(options) not in ((3, 4) if skill == 'listening' else (4,)) or
                not all(isinstance(option, str) and option.strip() for option in options) or
                type(answer) is not int or answer not in range(len(options)) or
                not isinstance(question.get("q"), str)):
            raise ValueError("invalid_level_answer")
        bank[question["id"]] = question
        counts[level, skill] += 1
    if any(count != 5 for count in counts.values()):
        raise ValueError("incomplete_level_bank")
    return bank


def guest_placement(data: object, bank: dict[str, dict] | None = None) -> dict | None:
    """Return one balanced guest form, or its review after submission.

    Keep the bank, answer keys and audio scripts out of the static bundle.
    The authenticated import independently regrades the submitted answers.
    """
    if not isinstance(data, dict) or set(data) not in ({"ids"}, {"raw_answers"}):
        return None
    owned = read_bank() if bank is None else bank
    grading = "raw_answers" in data
    ids = data.get("ids")
    now = datetime.now(timezone.utc)
    if not grading and (not isinstance(ids, list) or len(ids) != QUESTION_COUNT):
        return None
    rows = data["raw_answers"] if grading else [{"id": key, "answer": -1} for key in ids]
    grade = score_public_hint({"version": 1, "source": "public-level-check",
                               "created_at": now.isoformat(), "raw_answers": rows},
                              now=now, bank=owned)
    if grade is None:
        return None
    items = [owned[row["id"]] for row in rows]
    if grading:
        complete = all(row["answer"] >= 0 for row in rows)
        return {"review": [
            {"id": item["id"], "correct": row["answer"] == item["answer"],
             **({"answer": item["answer"], "why": item["explanation"]} if complete else {})}
            for item, row in zip(items, rows)
        ]}

    questions = []
    recordings = {"A1-listening-1": "0", "A2-listening-1": "1", "B1-listening-1": "2"}
    for item in items:
        key = item["id"]
        question = {"id": key, "q": item["q"], "options": list(item["options"])}
        if item["skill"] == "reading":
            question["passage"] = item["passage"]
            # Make the time frame and the action match the passage precisely.
            if key == "A1-reading-2":
                question["q"] = "What does Sara have for breakfast today?"
            if key == "A2-reading-3":
                question["q"] = "When must applicants complete the form?"
                question["options"][item["answer"]] = "By Thursday evening"
        if item["skill"] == "listening":
            if item.get("sourceDay"):
                question["audio"] = f"/api/study-plan/monthly/sequence/level/landing/audio/{item['sourceDay']}"
            else:
                question["clip"] = recordings.get(key, key)
        questions.append(question)
    return {"questions": questions}


def new_attempt(level: str, bank: dict[str, dict] | None = None) -> list[dict]:
    """Three items per skill, plus harder Reading/Use anchors.

    A C2 candidate receives two additional, non-overlapping C2 anchors.
    The order and answer permutation never come from the client.
    """
    if level not in LEVELS:
        raise ValueError("invalid_level")
    owned = read_bank() if bank is None else bank
    rng = secrets.SystemRandom()
    selected: list[tuple[str, bool]] = []
    for skill in SKILLS:
        candidates = [question["id"] for question in owned.values()
                      if question["level"] == level and question["skill"] == skill]
        if len(candidates) < QUESTIONS_PER_SKILL:
            raise ValueError("incomplete_level_bank")
        selected.extend((question_id, False)
                        for question_id in rng.sample(candidates, QUESTIONS_PER_SKILL))
    next_level = LEVELS[min(len(LEVELS) - 1, LEVELS.index(level) + 1)]
    for skill in ("reading", "use"):
        pool = [question["id"] for question in owned.values()
                if question["level"] == next_level and question["skill"] == skill
                and question["id"] not in {item[0] for item in selected}]
        if not pool:
            raise ValueError("missing_anchor_question")
        selected.append((rng.choice(pool), True))
    rng.shuffle(selected)
    result: list[dict] = []
    for question_id, anchor in selected:
        order = list(range(len(owned[question_id]["options"])))
        rng.shuffle(order)
        result.append({"id": question_id, "options": order, "anchor": anchor})
    return result


def public_questions(rows: object, bank: dict[str, dict] | None = None) -> list[dict]:
    owned = read_bank() if bank is None else bank
    if not isinstance(rows, list) or len(rows) != QUESTION_COUNT:
        raise ValueError("invalid_level_attempt")
    ids: set[str] = set()
    result = []
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"id", "options", "anchor"}:
            raise ValueError("invalid_level_attempt")
        question = owned.get(row["id"])
        order = row.get("options")
        if (question is None or question["id"] in ids or
                type(row["anchor"]) is not bool or
                not isinstance(order, list) or
                sorted(order) != list(range(len(question["options"])))):
            raise ValueError("invalid_level_attempt")
        ids.add(question["id"])
        result.append({
            "id": question["id"], "skill": question["skill"],
            "q": question["q"], "options": [question["options"][i] for i in order],
            **({"passage": question["passage"]} if question.get("passage") else {}),
            **({"audio": question["audio"]} if question.get("audio") else {}),
        })
    if sum(bool(row["anchor"]) for row in rows) != 2:
        raise ValueError("invalid_level_attempt")
    if any(sum(1 for row in rows if not row["anchor"]
               and owned[row["id"]]["skill"] == skill) != QUESTIONS_PER_SKILL
           for skill in SKILLS):
        raise ValueError("invalid_level_attempt")
    return result


def score_attempt(rows: object, answers: object,
                  bank: dict[str, dict] | None = None) -> dict[str, Any] | None:
    try:
        shown = public_questions(rows, bank)
    except (ValueError, TypeError, KeyError):
        return None
    owned = read_bank() if bank is None else bank
    if (not isinstance(answers, list) or len(answers) != QUESTION_COUNT or
            any(type(answer) is not int or not 0 <= answer < len(
                owned[row["id"]]["options"]) for row, answer in zip(rows, answers))):
        return None
    by_skill = {skill: {"correct": 0, "total": 0} for skill in SKILLS}
    review: list[dict] = []
    base_correct = anchor_correct = 0
    base_levels = [owned[row["id"]]["level"] for row in rows if not row["anchor"]]
    if len(set(base_levels)) != 1:
        return None
    level = base_levels[0]
    next_level = LEVELS[min(len(LEVELS) - 1, LEVELS.index(level) + 1)]
    if sorted(owned[row["id"]]["skill"] for row in rows if row["anchor"]) != ["reading", "use"]:
        return None
    if any(owned[row["id"]]["level"] != next_level for row in rows if row["anchor"]):
        return None
    for row, answer, item in zip(rows, answers, shown):
        question = owned[row["id"]]
        original_index = row["options"][answer]
        correct = original_index == question["answer"]
        if row["anchor"]:
            anchor_correct += int(correct)
        else:
            base_correct += int(correct)
            by_skill[question["skill"]]["correct"] += int(correct)
            by_skill[question["skill"]]["total"] += 1
        review.append({"id": question["id"], "correct": correct,
                       "selected": item["options"][answer],
                       "answer": question["options"][question["answer"]],
                       "explanation": question.get("explanation", "")})
    coverage = all(by_skill[skill]["correct"] >= 2 for skill in
                   ("reading", "listening", "use"))
    passed = (base_correct >= BASE_THRESHOLDS[level]
              and (level != "C1" or anchor_correct >= 1)
              and (level != "C2" or anchor_correct == 2)
              and (level not in ("C1", "C2") or coverage))
    return {"correct": base_correct + anchor_correct, "baseCorrect": base_correct,
            "anchorCorrect": anchor_correct, "total": QUESTION_COUNT,
            "passed": passed, "skills": by_skill, "review": review}


def interpretation(level: str, correct: int, passed: bool | None = None) -> dict[str, str | None]:
    if level not in LEVELS or type(correct) is not int or not 0 <= correct <= QUESTION_COUNT:
        raise ValueError("invalid_level_score")
    below = LEVELS[max(0, LEVELS.index(level) - 1)]
    approved = passed if passed is not None else (
        correct >= BASE_THRESHOLDS[level] + 2)
    if approved:
        label = "strong" if correct >= QUESTION_COUNT - 1 else "approaching"
        return {"label": label, "suggestedLevel": level, "nextLevel": None}
    label = "borderline" if correct >= QUESTION_COUNT // 2 else "needs_practice"
    return {"label": label, "suggestedLevel": below, "nextLevel": below}
