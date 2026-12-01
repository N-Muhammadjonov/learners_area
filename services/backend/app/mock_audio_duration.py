"""Measure uploaded audio locally and enforce the frozen Listening budget."""
import json
import math
import subprocess
import tempfile

REVIEW_SECONDS = 120
DEMUXERS = {
    'audio/webm': 'matroska', 'audio/ogg': 'ogg',
    'audio/mp4': 'mov', 'audio/x-m4a': 'mov',
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aac': 'aac',
}


def measure_audio_seconds(data, mime):
    """A bounded probe of local bytes. No remote media URLs are passed to it."""
    if mime not in DEMUXERS:
        return None
    try:
        with tempfile.NamedTemporaryFile() as source:
            source.write(data)
            source.flush()
            result = subprocess.run([
                'ffprobe', '-v', 'error', '-protocol_whitelist', 'file',
                '-f', DEMUXERS[mime], '-show_entries', 'stream=codec_type:format=duration',
                '-of', 'json', source.name,
            ], capture_output=True, check=True, timeout=10)
        metadata = json.loads(result.stdout)
        if any(stream.get('codec_type') == 'audio' for stream in metadata.get('streams', [])):
            duration = float(metadata['format']['duration'])
            if math.isfinite(duration) and 0 < duration <= 7200:
                return duration
    except (OSError, KeyError, TypeError, ValueError, subprocess.SubprocessError):
        return None
    return None


def listening_budget_issue(material, budget_seconds):
    audio_seconds = (material or {}).get('audioDurationSeconds')
    if type(audio_seconds) not in (int, float) or not math.isfinite(audio_seconds) or audio_seconds <= 0:
        return 'unknown_audio_duration', 'The Listening recording duration could not be verified. Upload a supported recording before publishing.'
    required = math.ceil(audio_seconds + REVIEW_SECONDS)
    if required > budget_seconds:
        return 'listening_duration_over_budget', f'Listening requires {required} seconds including review, but the section allows {budget_seconds}.'
    return None
