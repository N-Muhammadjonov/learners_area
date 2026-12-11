"""The full exam clock is anchored to the first server-recorded audio start."""
from datetime import datetime, timedelta, timezone
from math import isfinite
import re


def split_recording_parts(source_id, audio_object_key):
    if not re.fullmatch(r'listening-test-([1-9]|[12][0-9]|3[0-2])', source_id or ''):
        return []
    from .step17_listening_course_port import CATALOGUE
    media = CATALOGUE.get(source_id, {}).get('media', [])
    clips = [item for item in media if item['contentType'].startswith('audio/')]
    return clips if len(clips) > 1 and clips[0]['objectKey'] == audio_object_key else []


def source_exam_duration(source_id, audio_object_key, package):
    if not re.fullmatch(r'listening-test-([1-9]|[12][0-9]|3[0-2])', source_id or ''):
        return None
    clips = split_recording_parts(source_id, audio_object_key)
    duration = (sum(clip['durationSeconds'] for clip in clips) if clips else
                ((package or {}).get('audio') or {}).get('durationSec'))
    return duration if type(duration) in (int, float) and isfinite(duration) and 0 < duration <= 7200 else None


def exam_deadline(audio_started_at, duration):
    if audio_started_at is None or duration is None:
        return None
    return audio_started_at+timedelta(seconds=duration+120)


def deadline_reached(deadline):
    return deadline is not None and datetime.now(timezone.utc)>=deadline


def clock_payload(deadline):
    return {'reviewEndsAt':deadline.isoformat(),'serverNow':datetime.now(timezone.utc).isoformat()} if deadline else {}
