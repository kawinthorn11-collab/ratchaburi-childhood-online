// Multi-Track Procedural Music Box + Realistic Environmental & Bicycle Audio Engine
// 3 continuous looping tracks + Mae Klong river breeze + bird chirps + bike freewheel/tire SFX

const NOTE = {
  G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, Bb5: 932.33, B5: 987.77,
  C6: 1046.50, D6: 1174.66
};

export const TRACKS = [
  {
    name: 'ลมเย็นริมแม่กลอง (Music Box)',
    stepMs: 420,
    notes: [
      ['C5', 'F4'], ['F5', null], ['A5', 'C5'], ['G5', null],
      ['F5', 'D4'], ['D5', null], ['C5', 'A4'], [null, null],
      ['D5', 'Bb4'], ['F5', null], ['G5', 'D5'], ['A5', null],
      ['G5', 'C4'], ['F5', null], ['E5', 'G4'], [null, null],
      ['A5', 'F4'], ['C6', null], ['A5', 'C5'], ['G5', null],
      ['F5', 'D4'], ['G5', null], ['A5', 'F4'], [null, null],
      ['G5', 'Bb4'], ['F5', null], ['D5', 'C4'], ['E5', null],
      ['F5', 'F4'], [null, 'C5'], ['F5', 'A4'], [null, null],
    ],
  },
  {
    name: 'เย็นวันศุกร์ตลาดโคยกี๊ (Waltz)',
    stepMs: 390,
    notes: [
      ['B4', 'G3'], ['D5', null], ['G5', 'B4'], ['A5', null],
      ['G5', 'E4'], ['E5', null], ['D5', 'B4'], [null, null],
      ['C5', 'C4'], ['E5', null], ['G5', 'C5'], ['A5', null],
      ['B5', 'D4'], ['A5', null], ['G5', 'D4'], [null, null],
      ['D6', 'G3'], ['B5', null], ['A5', 'D5'], ['G5', null],
      ['E5', 'C4'], ['G5', null], ['A5', 'E5'], [null, null],
      ['B5', 'D4'], ['A5', null], ['G5', 'D4'], ['F5', null],
      ['G5', 'G3'], [null, 'D4'], ['G5', 'B4'], [null, null],
    ],
  },
  {
    name: 'ปั่นจักรยานไปโรบินสัน (Sunny)',
    stepMs: 350,
    notes: [
      ['E5', 'C4'], ['G5', null], ['C6', 'E4'], ['B5', null],
      ['A5', 'A3'], ['G5', null], ['E5', 'C4'], [null, null],
      ['F5', 'F4'], ['A5', null], ['G5', 'C4'], ['E5', null],
      ['D5', 'G3'], ['E5', null], ['G5', 'B3'], [null, null],
      ['C6', 'C4'], ['B5', null], ['A5', 'E4'], ['G5', null],
      ['A5', 'F4'], ['C6', null], ['G5', 'E4'], [null, null],
      ['F5', 'D4'], ['E5', null], ['D5', 'G3'], ['E5', null],
      ['C5', 'C4'], [null, 'G4'], ['C6', 'E4'], [null, null],
    ],
  },
];

export class MusicBoxPlayer {
  constructor(onTrackChange) {
    this.onTrackChange = onTrackChange;
    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambienceGain = null;
    this.filter = null;
    this.riverFilter = null;
    this.riverGain = null;

    this.isPlaying = false;
    this.ambienceEnabled = true;
    this.volume = 0.48;
    this.trackIndex = 0;
    this.stepIndex = 0;
    this.barsInTrack = 0;
    this.timerId = null;
    this.bikeTickAccum = 0;
    this.stepTickAccum = 0;
    this.birdTimer = 4.0;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.volume * 0.44;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.volume * 0.55;

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceEnabled ? this.volume * 0.22 : 0;

      // Warm music-box filter + delicate echo
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 3500;
      this.filter.Q.value = 0.6;

      const delay = this.ctx.createDelay(0.6);
      delay.delayTime.value = 0.27;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.22;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.26;

      this.filter.connect(this.musicGain);
      this.filter.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(this.musicGain);

      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.ambienceGain.connect(this.ctx.destination);

      this._initAmbientNoise();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _initAmbientNoise() {
    if (!this.ctx) return;
    // Soft pink-ish noise buffer for Mae Klong river & town wind breeze
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * 3, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.015) * 0.35;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    this.riverFilter = this.ctx.createBiquadFilter();
    this.riverFilter.type = 'bandpass';
    this.riverFilter.frequency.value = 520;
    this.riverFilter.Q.value = 0.8;

    this.riverGain = this.ctx.createGain();
    this.riverGain.gain.value = 0.32;

    src.connect(this.riverFilter).connect(this.riverGain).connect(this.ambienceGain);
    src.start();
  }

  _playTine(freq, gainLevel = 0.22, duration = 1.65, dest = null) {
    const ctx = this._ensureContext();
    if (!ctx || !freq) return;
    const now = ctx.currentTime;
    const target = dest || this.filter;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2.0, now);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 2.756, now);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.0001, now);
    g1.gain.linearRampToValueAtTime(gainLevel, now + 0.008);
    g1.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(gainLevel * 0.22, now + 0.005);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.42);

    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.0001, now);
    g3.gain.linearRampToValueAtTime(gainLevel * 0.1, now + 0.004);
    g3.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc1.connect(g1).connect(target);
    osc2.connect(g2).connect(target);
    osc3.connect(g3).connect(target);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration * 0.48);
    osc3.stop(now + 0.24);
  }

  getCurrentTrackName() {
    return TRACKS[this.trackIndex].name;
  }

  start() {
    this._ensureContext();
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.onTrackChange?.(this.getCurrentTrackName(), this.trackIndex);
    this._scheduleLoop();
  }

  _scheduleLoop() {
    if (this.timerId !== null) window.clearInterval(this.timerId);
    const track = TRACKS[this.trackIndex];
    const tick = () => {
      if (!this.isPlaying) return;
      const curTrack = TRACKS[this.trackIndex];
      const [lead, harmony] = curTrack.notes[this.stepIndex % curTrack.notes.length];
      if (lead && NOTE[lead]) this._playTine(NOTE[lead], 0.23, 1.7);
      if (harmony && NOTE[harmony]) this._playTine(NOTE[harmony], 0.13, 1.85);
      this.stepIndex++;
      if (this.stepIndex >= curTrack.notes.length) {
        this.stepIndex = 0;
        this.barsInTrack++;
        // Play each track twice then smoothly advance to the next track
        if (this.barsInTrack >= 2) {
          this.barsInTrack = 0;
          this.nextTrack(true);
        }
      }
    };
    tick();
    this.timerId = window.setInterval(tick, track.stepMs);
  }

  nextTrack(auto = false) {
    this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
    this.stepIndex = 0;
    this.barsInTrack = 0;
    this.onTrackChange?.(this.getCurrentTrackName(), this.trackIndex);
    if (this.isPlaying || !auto) {
      if (!this.isPlaying) this.isPlaying = true;
      this._scheduleLoop();
    }
  }

  stop() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.start();
    return this.isPlaying;
  }

  setVolume(norm) {
    this.volume = Math.max(0, Math.min(1, norm));
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.musicGain?.gain.setTargetAtTime(this.volume * 0.44, now, 0.05);
      this.sfxGain?.gain.setTargetAtTime(this.volume * 0.55, now, 0.05);
      this.ambienceGain?.gain.setTargetAtTime(this.ambienceEnabled ? this.volume * 0.22 : 0, now, 0.08);
    }
  }

  setAmbienceEnabled(enabled) {
    this.ambienceEnabled = !!enabled;
    if (this.ctx && this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(this.ambienceEnabled ? this.volume * 0.22 : 0, this.ctx.currentTime, 0.08);
    }
  }

  // Called every frame to modulate environmental river breeze, birds, and bicycle/footstep SFX
  updateEnvironment(dt, playerZ, moving, onBike, speedRatio = 1) {
    if (!this.ctx || !this.ambienceEnabled || this.volume <= 0.01) return;

    // 1. River water breeze is stronger near Mae Klong River (z > -45), softer town breeze along Si Suriyawong Rd
    const nearRiver = Math.max(0, Math.min(1, (playerZ + 60) / 80));
    const targetFreq = 380 + nearRiver * 420;
    const targetGain = 0.16 + nearRiver * 0.34;
    this.riverFilter?.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.2);
    this.riverGain?.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.2);

    // 2. Occasional sunny tropical bird chirps along trees
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 5.5 + Math.random() * 6.5;
      this._playBirdChirp();
    }

    // 3. Bicycle pedaling/freewheel click or soft footsteps
    if (moving) {
      if (onBike) {
        this.bikeTickAccum += dt * (4.5 + speedRatio * 5.5);
        if (this.bikeTickAccum >= 1) {
          this.bikeTickAccum = 0;
          this._playBikeChainClick();
        }
      } else {
        this.stepTickAccum += dt * 3.1;
        if (this.stepTickAccum >= 1) {
          this.stepTickAccum = 0;
          this._playFootstep();
        }
      }
    }
  }

  _playBirdChirp() {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 2100 + Math.random() * 650;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.14);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g).connect(this.ambienceGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  _playBikeChainClick() {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.024);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.032);
  }

  _playFootstep() {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.045);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playCollectChime() {
    if (this.volume <= 0.01) return;
    this._ensureContext();
    this._playTine(NOTE.C5, 0.22, 0.7, this.sfxGain);
    setTimeout(() => this._playTine(NOTE.F5, 0.24, 0.8, this.sfxGain), 80);
    setTimeout(() => this._playTine(NOTE.A5, 0.26, 1.1, this.sfxGain), 160);
  }

  playQuestComplete() {
    if (this.volume <= 0.01) return;
    this._ensureContext();
    const fanfare = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6];
    fanfare.forEach((f, idx) => {
      setTimeout(() => this._playTine(f, 0.26, 1.15, this.sfxGain), idx * 105);
    });
  }

  playBikeBell() {
    if (this.volume <= 0.01) return;
    this._ensureContext();
    this._playTine(1318.5, 0.24, 0.42, this.sfxGain);
    setTimeout(() => this._playTine(1760.0, 0.22, 0.48, this.sfxGain), 90);
  }

  playEmotePop() {
    if (this.volume <= 0.01) return;
    this._ensureContext();
    this._playTine(NOTE.G5, 0.16, 0.32, this.sfxGain);
  }
}
