"""Measure actual decoded audio, including MediaRecorder streams with no duration tag."""
import subprocess
import tempfile
from pathlib import Path

from .mock_audio_duration import DEMUXERS
from .request_lifecycle import run_io

FORMATS = {**DEMUXERS, 'audio/flac': 'flac', 'video/webm': 'matroska',
           'audio/opus': 'ogg', 'audio/x-flac': 'flac'}


class DecoderUnavailable(Exception):
    """No usable server decoder. Keep the upload available for a retry."""


def decoded_duration_ms(data: bytes, mime: str, limit_ms: int) -> int | None:
    demux = FORMATS.get(mime.split(';', 1)[0].strip().lower())
    if not demux or not data:
        return None
    # A seekable file is needed for MP4 with a trailing moov box. Discard
    # samples in ffmpeg. Rebuild time from sample counts, ignoring timestamps,
    # gaps and container duration metadata. Decode one extra second to catch
    # a recording that exceeds the allowed length.
    try:
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / 'capture'
            source.write_bytes(data)
            result = subprocess.run([
                'ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-nostats',
                '-protocol_whitelist', 'file', '-f', demux, '-threads', '1',
                '-i', str(source), '-map', '0:a:0', '-vn', '-filter_threads', '1',
                '-af', 'asetpts=N/SR/TB', '-t', str(limit_ms / 1000 + 1),
                '-progress', 'pipe:1', '-f', 'null', '-',
            ], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=False, timeout=15)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise DecoderUnavailable from exc
    if result.returncode != 0:
        return None
    values = dict(line.split(b'=', 1) for line in result.stdout.splitlines() if b'=' in line)
    elapsed = values.get(b'out_time_us', b'')
    if values.get(b'progress') != b'end' or not elapsed.isdigit():
        return None
    duration = (int(elapsed) + 500) // 1000
    return duration if 0 < duration <= limit_ms else None


async def measure_recording(data: bytes, mime: str, limit_ms: int = 3600000):
    return await run_io(decoded_duration_ms, data, mime, limit_ms)
