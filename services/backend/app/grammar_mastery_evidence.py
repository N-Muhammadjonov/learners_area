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


def mastery_submission_ok(block: dict, answers: object) -> bool:
    """Accept authentic completed objective blocks; do not reward unverified free work."""
    items = block.get("items")
    kind = block.get("kind")
    if not isinstance(items, list) or not items or not isinstance(answers, list) or len(answers) != len(items):
        return False
    if any(not isinstance(value, str) or not value.strip() or len(value) > 4000 or chr(0) in value
           for value in answers):
        return False
    if kind in {"mcq", "judge", "match"}:
        return all(isinstance(item.get("opts"), list) and value in item["opts"]
                   for item, value in zip(items, answers))
    if kind == "bank":
        available = Counter(_norm(value) for value in block.get("bank", []))
        selected = Counter()
        for item, value in zip(items, answers):
            chip = _norm(value)
            if chip not in available:
                # Map explicitly authored alternatives to their unique bank chip.
                accepted = (item.get("a") or []) + (item.get("accept") or [])
                if not any(isinstance(candidate, str) and
                           _answer(value, item) == _answer(candidate, item)
                           for candidate in accepted):
                    return False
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
        return all(isinstance(item.get("words"), list) and
                   Counter(value.split()) == Counter(word for token in item["words"] for word in token.split())
                   for item, value in zip(items, answers))
    if kind in {"typed", "transform", "tr", "fix", "fill"}:
        return all(any(isinstance(candidate, str) and _answer(value, item) == _answer(candidate, item)
                       for candidate in (item.get("a") or []) + (item.get("accept") or []))
                   for item, value in zip(items, answers))
    return False
