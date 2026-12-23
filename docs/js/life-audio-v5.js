// Short synthesized foley. No network, autoplay, or system volume changes.
export function createLifeAudioV5({ isMuted = () => false } = {}) {
  const effects = {
    door: [.25, 820, 340, .035], flush: [1.05, 1470, 310, .042],
    wash: [.84, 3500, 1700, .025], eat: [.17, 1270, 330, .026],
    drink: [.34, 670, 410, .028], work: [.19, 1060, 670, .025], warning: [.32, 240, 90, .022]
  };
  let audio;
  let noise;
  async function unlock() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || isMuted()) return false;
    try {
      audio ||= new Context();
      if (audio.state !== 'running') await audio.resume();
      return audio.state === 'running';
    } catch { return false; }
  }
  function play(action) {
    if (isMuted() || audio?.state !== 'running' || !Object.hasOwn(effects, action)) return false;
    const [duration, startHz, endHz, volume] = effects[action];
    const start = audio.currentTime;
    if (!noise) {
      noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * 1.1), audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const envelope = audio.createGain();
    source.buffer = noise;
    filter.type = action === 'wash' ? 'highpass' : 'lowpass';
    filter.frequency.setValueAtTime(startHz, start);
    filter.frequency.exponentialRampToValueAtTime(endHz, start + duration);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + Math.min(duration * .4, .12));
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(filter); filter.connect(envelope); envelope.connect(audio.destination);
    source.onended = () => { source.disconnect(); filter.disconnect(); envelope.disconnect(); };
    source.start(start); source.stop(start + duration);
    return true;
  }
  return { unlock, play };
}
