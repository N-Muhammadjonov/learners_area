import {anySignal} from '../../js/signals.js';
import {recordingSeekReady} from '../listening/exam-recording.js';

// An HTTP 200 media response may be playable but have a zero-length seekable
// range. Assigning currentTime then silently starts at zero in Chromium.
const MAX_AUDIO_BYTES = 40 * 1024 * 1024;

async function bufferedRecording(src, signal) {
  const url = new URL(src, location.origin);
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) {
    throw Error('Recording cannot be repositioned');
  }
  const response = await fetch(url.href, {
    credentials: 'same-origin', redirect: 'error', signal,
    headers: {Accept: 'audio/*'},
  });
  const type = (response.headers.get('Content-Type') || '').split(';')[0].trim();
  const total = Number(response.headers.get('Content-Length'));
  const reader = response.body?.getReader();
  let complete = false;
  try {
    if (response.status !== 200 || !/^audio\/[a-z0-9.+-]+$/i.test(type) || !reader ||
        !Number.isSafeInteger(total) || total <= 0 || total > MAX_AUDIO_BYTES) {
      throw Error('Unexpected recording response');
    }
    const chunks = [];
    let received = 0;
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > total) throw Error('Oversized recording');
      chunks.push(value);
    }
    if (received !== total) throw Error('Incomplete recording');
    complete = true;
    return new Blob(chunks, {type});
  } finally {
    if (!complete) await reader?.cancel().catch(() => {});
    reader?.releaseLock();
  }
}

function canSeek(audio, position) {
  for (let i = 0; i < audio.seekable.length; i++) {
    if (audio.seekable.start(i) <= position && position <= audio.seekable.end(i)) return true;
  }
  return false;
}

export async function resumeRecording(audio, position, signal) {
  if (position <= 0) return;
  signal.throwIfAborted();
  const source = audio.src;
  audio.currentTime = position;
  // Wait for metadata if the browser has not classified the stream yet.
  if (!audio.readyState || audio.seeking || canSeek(audio, position)) {
    try {
      await recordingSeekReady(audio, position, signal, true);
      if (audio.currentTime > 0) return;
    } catch (error) {
      if (signal.aborted || audio.error || canSeek(audio, position)) throw error;
    }
  }
  // Only a same-origin, non-seekable source needs this bounded fallback.
  const lifetime = anySignal([signal, AbortSignal.timeout(30000)]);
  const blob = await bufferedRecording(source, lifetime);
  lifetime.throwIfAborted();
  if (audio.src !== source) throw Error('Recording changed');
  const url = URL.createObjectURL(blob);
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), {once: true});
  audio.src = url;
  audio.currentTime = position;
  await recordingSeekReady(audio, position, signal, true);
  if (audio.currentTime <= 0) throw Error('Recording did not resume');
}
