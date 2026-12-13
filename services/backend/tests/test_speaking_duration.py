"""Exercise browser recording containers through the same decoder as production."""
import subprocess

import pytest

from app.speaking_duration import decoded_duration_ms


@pytest.mark.parametrize(('mux', 'codec', 'mime'), [
    ('webm','libopus','audio/webm;codecs=opus'),
    ('ogg','libopus','audio/ogg'), ('mp4','aac','audio/mp4'),
    ('wav','pcm_s16le','audio/wav'), ('mp3','libmp3lame','audio/mpeg'),
    ('flac','flac','audio/flac'), ('adts','aac','audio/aac'),
])
def test_audio_tracks_are_decoded_before_applying_limit(tmp_path, mux, codec, mime):
    path = tmp_path / 'capture'
    subprocess.run(['ffmpeg','-nostdin','-v','error','-f','lavfi',
                    '-i','sine=frequency=550:duration=1.5','-c:a',codec,
                    '-f',mux,str(path)],check=True)
    data = path.read_bytes()
    assert 1450 <= decoded_duration_ms(data,mime,2000) <= 1560
    assert decoded_duration_ms(data,mime,1000) is None
    assert decoded_duration_ms(data[:12],mime,2000) is None


def test_media_recorder_missing_duration_and_fake_container():
    audio = subprocess.check_output(['ffmpeg','-nostdin','-v','error','-f','lavfi',
        '-i','sine=frequency=550:duration=2','-c:a','libopus','-f','webm','pipe:1'])
    assert 1990 <= decoded_duration_ms(audio,'audio/webm',3000) <= 2010
    assert decoded_duration_ms(b'\x1a\x45\xdf\xa3'+b'OPUS-SPEECH-FRAME-DATA-'*6,'audio/webm',3000) is None
    assert decoded_duration_ms(audio,'audio/wav',3000) is None
    assert decoded_duration_ms(audio,'text/plain',3000) is None
