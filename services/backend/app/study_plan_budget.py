"""Fit verified exercises into the time the learner actually selected."""
from dataclasses import replace
from math import ceil, isfinite

from .study_plan_thirty import TARGET_MINUTES

KINDS = ("grammar", "reading", "listening", "writing", "speaking", "vocabulary", "retention")


def audio_minutes(seconds, fallback=40):
    try:
        value = float(seconds)
    except (TypeError, ValueError):
        return fallback
    return max(5, ceil(value / 60)) if isfinite(value) and value > 0 else fallback


async def daily_minutes(con, uid):
    minutes = await con.fetchval(
        "SELECT daily_study_minutes FROM onboarding_profiles WHERE user_id=$1", uid)
    return minutes if type(minutes) is int and 5 <= minutes <= 600 else TARGET_MINUTES


def fitted_tasks(tasks, budget, audio, priority):
    """Keep real papers intact. Rotate the other activities on shorter days."""
    day = tasks[0].day
    full = tasks[1].source_key.startswith("reading:")
    floors = {t.kind: 5 for t in tasks}
    floors["listening"] = audio
    if full:
        floors["reading"] = 60
    if "retention" in floors and budget >= 45:
        floors["retention"] = 10
    # With very little time rotate a single short task, not a fraction of a test.
    order = list(tasks)
    start = (day - 1) % len(order)
    order = order[start:] + order[:start]
    required = (["reading"] if full else []) + (["listening"] if budget >= 50 else [])
    if budget >= 45:
        required.append("retention")
    if budget >= 25:
        # On a short day leave room for other modules even with two weak skills.
        if budget < 80 and priority:
            required.append(priority[(day - 1) % len(priority)])
        else:
            required.extend(priority)
    rank = list(dict.fromkeys(required))
    order.sort(key=lambda t: rank.index(t.kind) if t.kind in rank else len(rank))
    amounts = {}
    left = budget
    for task in order:
        n = floors[task.kind]
        if n <= min(90, left):
            amounts[task.kind] = n
            left -= n
    # Distribute remaining minutes in proportion to the personalized workload.
    # A low estimate must never steal time reserved for an audio or a full paper.
    while left:
        choices = [t for t in order if t.kind in amounts and amounts[t.kind] < 90]
        if not choices:
            raise ValueError("invalid_study_budget")
        chosen = min(choices, key=lambda t: amounts[t.kind] / t.minutes)
        delta = min(left, 5, 90 - amounts[chosen.kind])
        amounts[chosen.kind] += delta
        left -= delta
    return [replace(t, minutes=amounts[t.kind]) for t in tasks if t.kind in amounts]


def fit_student(plan, budget, pools, priority, full_offset, daily_full_tests):
    full_tests = pools.get("listening", [])
    sections = pools.get("listening_section", [])
    used = full_offset
    audio_lengths = {m["source_key"]: m.get("audio_minutes", 40)
                     for m in [*full_tests, *sections]}
    result = []
    for day in plan:
        tasks = list(day["tasks"])
        paper = tasks[2]
        if daily_full_tests and full_tests:
            # A Reading-only Sunday must not consume the next numbered test.
            material = full_tests[used % len(full_tests)]
            if budget < 50:
                short = sections or pools.get("listening_mcq") or []
                if short:
                    material = short[(day["day"] - 1) % len(short)]
            paper = replace(paper, **{k: material[k] for k in ("source_key", "title", "href")})
            tasks[2] = paper
        audio = audio_lengths.get(paper.source_key, 5)
        if paper.href.endswith("/1") and paper.source_key.startswith("listening:"):
            # Normally keep the 35-minute block, but always cover the actual duration.
            if budget >= 35:
                audio = max(audio, 35)
        chosen = fitted_tasks(tasks, budget, audio, priority)
        if any(t.kind == "listening" and t.source_key.startswith("listening:")
               and t.href.endswith("/1") for t in chosen):
            used += 1
        result.append({**day, "tasks": chosen, "budget": budget})
    return result


def cover_paper(tasks, amounts, seconds):
    """Reprice incomplete work only. Never change assigned links or credited time."""
    floors = {}
    fixed = {"writing", "article", "video", "retention"}
    for t in tasks:
        kind = t["kind"]
        minimum = 5
        if t.get("completed_at") or kind in fixed:
            minimum = amounts[kind]
        elif kind == "listening" and t["source_key"].startswith("listening:"):
            minimum = audio_minutes(seconds)
        elif kind == "reading" and t["source_key"].startswith("reading:"):
            minimum = 60
        floors[kind] = minimum
    for kind, minimum in floors.items():
        if minimum > 90:
            raise ValueError("audio_exceeds_task_limit")
        for other in sorted(amounts, key=lambda k: amounts[k]-floors[k], reverse=True):
            if amounts[kind] >= minimum:
                break
            n = min(minimum-amounts[kind], max(0, amounts[other]-floors[other]))
            amounts[other] -= n
            amounts[kind] += n
        # For a day already partially completed the remaining recording may
        # outlast the remaining budget. Show its real length, keep all credit.
        amounts[kind] = max(minimum, amounts[kind])
    return amounts


def fit_owner(plan, pools):
    lengths = {m["source_key"]: m.get("audio_minutes", 40) for m in pools["listening"]}
    result = []
    for day in plan:
        tasks = day["tasks"]
        audio = lengths.get(tasks[2].source_key)
        if audio is None:
            result.append(day)
            continue
        amounts = cover_paper([vars(t) for t in tasks], {t.kind:t.minutes for t in tasks}, audio*60)
        result.append({**day, "tasks": [replace(t, minutes=amounts[t.kind]) for t in tasks]})
    return result
