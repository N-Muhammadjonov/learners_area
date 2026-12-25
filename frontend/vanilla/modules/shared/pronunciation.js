const US_ENGLISH = 'en-US';

export function americanUtterance(text, {rate = 0.92} = {}) {
  const {speechSynthesis: speech, SpeechSynthesisUtterance: Utterance} = window;
  if (!speech || typeof Utterance !== 'function' || !text) return null;

  const available = speech.getVoices?.() ?? [];
  const voices = available.filter(voice =>
    voice.lang.replace('_', '-').toLowerCase() === 'en-us');
  if (available.length && !voices.length) return null;
  const preferred = [
    /natural|neural|premium|enhanced/i,
    /google us english/i,
    /samantha|ava|allison|jenny|aria/i,
  ];
  const voice = preferred.map(pattern => voices.find(item => pattern.test(item.name))).find(Boolean)
    ?? voices.find(item => item.default) ?? voices[0];
  const utterance = new Utterance(text);
  utterance.lang = US_ENGLISH;
  utterance.rate = rate;
  if (voice) utterance.voice = voice;
  return utterance;
}

export function speakAmerican(text, options) {
  const utterance = americanUtterance(text, options);
  if (!utterance) return false;
  if (options?.onstart) utterance.onstart = options.onstart;
  if (options?.onerror) utterance.onerror = options.onerror;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
