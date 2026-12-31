"""Reading warm-ups. The original passage remains the evidence for the Reading task."""
from functools import lru_cache
import json
from pathlib import Path
import re

# Each six-day block covers all 16 types. Start with related questions,
# then interleave them. Four extracts per type per block cover all 320.
BLOCKS = (
    ((0, 1), (2, 3, 15), (4, 5, 6), (7, 8, 14), (9, 10, 11), (12, 13)),
    ((0, 4, 8), (1, 2, 9), (5, 10), (6, 11, 15), (3, 7, 12), (13, 14)),
    ((1, 5, 10), (0, 3, 11), (2, 6), (4, 9, 13), (7, 12, 15), (8, 14)),
    ((0, 6, 9), (1, 7, 11), (3, 4), (2, 5, 12), (8, 13, 15), (10, 14)),
    ((3, 5, 8), (1, 6, 12), (2, 10, 13), (7, 9), (0, 4, 14), (11, 15)),
)
STAGES = 5
ROUNDS = 4


def session(day: int, marks=None) -> dict:
    if type(day) is not int or not 1 <= day <= 30:
        raise ValueError("invalid_day")
    block, offset = divmod(day - 1, 6)
    types = BLOCKS[block][offset]
    size = len(types) * ROUNDS * STAGES
    if not isinstance(marks, str) or len(marks) != size or re.fullmatch(r"[-01]+", marks) is None:
        marks = "-" * size
    return {"types": list(types), "first": block * ROUNDS, "marks": marks}


@lru_cache(maxsize=1)
def _keys():
    path = Path(__file__).parent / "data" / "reading_practice_answers.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _normalize(answer: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[.!?]$", "", answer.lower().strip())).strip()


def grade(plan: dict, index: int, answers: list) -> dict:
    """Stable order: round, type, then all five stages of that extract."""
    if (type(index) is not int or not 0 <= index < len(plan["marks"])
            or not isinstance(answers, list) or not 1 <= len(answers) <= 3
            or any(not isinstance(s, str) or len(s) > 160 or not s.strip() for s in answers)):
        raise ValueError("invalid_answer")
    group, stage = divmod(index, STAGES)
    extra, pos = divmod(group, len(plan["types"]))
    expected = _keys()[plan["types"][pos]][plan["first"] + extra][stage]
    if len(answers) != len(expected):
        raise ValueError("invalid_answer")
    correct = sorted(map(_normalize, answers)) == sorted(map(_normalize, expected))
    marks = plan["marks"]
    return {"correct": correct, "marks": marks[:index] + ("1" if correct else "0") + marks[index + 1:]}

