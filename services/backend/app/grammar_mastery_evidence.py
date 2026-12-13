"""Validate v62 submissions against authored item data, never client scores."""
from __future__ import annotations

from collections import Counter
import re
import unicodedata


def _norm(value: str, *, case_sensitive: bool = False) -> str:
    value = unicodedata.normalize("NFC", value).translate(str.maketrans("‘’ʻʼ" + chr(96), "'''''"))
    value = " ".join(value.split())
    return value if case_sensitive else value.casefold()


def _answer(value: str, item: dict) -> str:
    result = _norm(value, case_sensitive=bool(item.get("case_sensitive")))
    if item.get("topic") not in {"GM-T017", "GM-T042", "GM-T358"}:
        result = result.replace("“", '"').replace("”", '"')
        result = re.sub(r"(?<!\d)[.,!?;:]+|[.,!?;:]+(?!\d)",
                        lambda match: "" if result[match.end():match.end()+1] in ("'", '"', "]", ")") else " ",
                        result)
        result = re.sub(r'\s+([)\]"])', r'\1', " ".join(result.split()))
        result = re.sub(r'([(\["])\s+', r'\1', result).strip()
    return result


def _matches(value: str, item: dict) -> bool:
    normalized = _answer(value, item)
    return bool(normalized) and any(
        isinstance(candidate, str) and normalized == _answer(candidate, item)
        for candidate in (item.get("a") or []) + (item.get("accept") or [])
    )


def _choice_matches(kind: str, value: str, item: dict) -> bool:
    options = item.get("opts")
    if not isinstance(options, list) or value not in options:
        return False
    case_sensitive = kind != "mcq" or bool(item.get("case_sensitive"))
    return any(
        isinstance(candidate, str)
        and _norm(value, case_sensitive=case_sensitive) == _norm(candidate, case_sensitive=case_sensitive)
        for candidate in item.get("a") or []
    )


def mastery_submission_ok(block: dict, answers: object) -> bool:
    """Verify correctness of a complete objective block against the authored key."""
    items = block.get("items")
    kind = block.get("kind")
    if not isinstance(items, list) or not items or not isinstance(answers, list) or len(answers) != len(items):
        return False
    if any(not isinstance(value, str) or not value.strip() or len(value) > 4000 or chr(0) in value
           for value in answers):
        return False
    if kind in {"mcq", "judge", "match"}:
        return all(_choice_matches(kind, value, item) for item, value in zip(items, answers))
    if kind == "bank":
        available = Counter(_norm(value) for value in block.get("bank", []))
        selected = Counter()
        for item, value in zip(items, answers):
            if not _matches(value, item):
                return False
            chip = _norm(value)
            if chip not in available:
                canonical = {_norm(candidate) for candidate in item.get("a") or []
                             if isinstance(candidate, str) and _norm(candidate) in available}
                if len(canonical) != 1:
                    return False
                chip = next(iter(canonical))
            selected[chip] += 1
            if selected[chip] > available[chip]:
                return False
        return bool(available)
    if kind == "order":
        for item, value in zip(items, answers):
            words = item.get("words")
            if not isinstance(words, list) or not _matches(value, item):
                return False
            if Counter(value.split()) != Counter(word for token in words for word in token.split()):
                return False
        return True
    if kind in {"typed", "transform", "tr", "fix", "fill"}:
        return all(_matches(value, item) for item, value in zip(items, answers))
    return False
