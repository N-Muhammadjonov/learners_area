"""Opaque optimistic draft token; computed under the existing attempt lock."""
import hashlib
import json
from datetime import datetime, timedelta, timezone


def draft_hash(answers):
    canonical=json.dumps(answers,sort_keys=True,separators=(',', ':'),ensure_ascii=False)
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()


def reading_deadline(started_at, suggested_minutes):
    minutes = suggested_minutes if type(suggested_minutes) is int and 5 <= suggested_minutes <= 90 else 20
    return started_at + timedelta(minutes=minutes)


def reading_clock(deadline, now=None):
    return {'deadlineAt': deadline.isoformat(), 'serverNow': (now or datetime.now(timezone.utc)).isoformat()}
