const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const midiToFreq = (midi) => 440 * (2 ** ((midi - 69) / 12));

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.musicFilter = null;
    this.sfxGain = null;
    this.noiseBuffer = null;

    this.playing = false;
    this.schedulerId = null;
    this.nextNoteTime = 0;
    this.step = 0;
    this.bar = 0;

    this.bpm = 132;
    this.sixteenth = 60 / this.bpm / 4;
    this.intensity = 0.25;
  }

  async init() {
    if (this.ctx) {
      return true;
    }

    const AudioContextRef = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextRef) {
      return false;
    }

    this.ctx = new AudioContextRef();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.8;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.2;

    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 1900;
    this.musicFilter.Q.value = 0.8;

    this.musicGain.connect(this.musicFilter);
    this.musicFilter.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.34;
    this.sfxGain.connect(this.masterGain);

    this.noiseBuffer = this.createNoiseBuffer(1.5);

    return true;
  }

  async resume() {
    if (!this.ctx) {
      return;
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Browser rejected resume outside a user gesture.
      }
    }
  }

  async startMusic() {
    const ready = await this.init();
    if (!ready) {
      return;
    }

    await this.resume();
    if (this.playing) {
      return;
    }

    this.playing = true;
    this.step = 0;
    this.bar = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.schedulerId = window.setInterval(() => this.scheduler(), 25);
  }

  stopMusic() {
    this.playing = false;
    if (this.schedulerId) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  setIntensity(value) {
    this.intensity = clamp(value, 0, 1);
    if (!this.ctx || !this.musicGain || !this.musicFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    const volume = 0.16 + this.intensity * 0.26;
    const cutoff = 1300 + this.intensity * 4200;
    this.musicGain.gain.setTargetAtTime(volume, now, 0.18);
    this.musicFilter.frequency.setTargetAtTime(cutoff, now, 0.2);
  }

  scheduler() {
    if (!this.ctx || !this.playing) {
      return;
    }

    const lookAhead = 0.2;
    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      this.playStep(this.step, this.nextNoteTime);
      this.step += 1;
      if (this.step % 16 === 0) {
        this.bar += 1;
      }
      this.nextNoteTime += this.sixteenth;
    }
  }

  playStep(step, time) {
    const stepInBar = step % 16;
    const progression = [57, 60, 64, 62];
    const root = progression[Math.floor(step / 16) % progression.length];

    if (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12) {
      this.playKick(time, 0.42 + this.intensity * 0.5);
      this.playBass(midiToFreq(root - 12), time, 0.3);
    }

    if (stepInBar === 4 || stepInBar === 12) {
      this.playSnare(time, 0.18 + this.intensity * 0.2);
    }

    if (stepInBar % 2 === 1) {
      this.playHat(time, 0.07 + this.intensity * 0.08);
    }

    const arpIntervals = [0, 3, 7, 10, 12, 15, 19, 22];
    if (stepInBar % 2 === 0) {
      const interval = arpIntervals[(step + this.bar * 2) % arpIntervals.length];
      this.playLead(midiToFreq(root + interval), time, 0.13);
    }

    if (this.intensity > 0.45 && stepInBar % 4 === 2) {
      const accent = stepInBar === 2 ? 7 : 10;
      this.playPluck(midiToFreq(root + 12 + accent), time, 0.16, 0.17);
    }

    if (stepInBar === 0) {
      this.playPad(midiToFreq(root + 12), time, this.sixteenth * 12);
    }
  }

  createNoiseBuffer(lengthSeconds) {
    const frameCount = Math.floor(this.ctx.sampleRate * lengthSeconds);
    const buffer = this.ctx.createBuffer(1, frameCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < frameCount; index += 1) {
      data[index] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  createVoice({
    frequency,
    time,
    duration,
    volume,
    type,
    attack = 0.004,
    release = 0.03,
    targetBus = this.musicGain,
    filterType = null,
    filterFrequency = 1200,
    sweepTo = null,
    detune = 0,
  }) {
    if (!this.ctx || !targetBus) {
      return;
    }

    const start = Math.max(time, this.ctx.currentTime);
    const end = start + duration;

    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
    oscillator.detune.setValueAtTime(detune, start);
    if (sweepTo !== null) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), end);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end + release);

    if (filterType) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFrequency, start);
      oscillator.connect(gain);
      gain.connect(filter);
      filter.connect(targetBus);
    } else {
      oscillator.connect(gain);
      gain.connect(targetBus);
    }

    oscillator.start(start);
    oscillator.stop(end + release + 0.02);
  }

  playNoise({ time, duration, volume, highpass = 1000, lowpass = 10000, targetBus = this.musicGain }) {
    if (!this.ctx || !this.noiseBuffer || !targetBus) {
      return;
    }

    const start = Math.max(time, this.ctx.currentTime);
    const end = start + duration;

    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(highpass, start);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(lowpass, start);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    source.connect(hp);
    hp.connect(lp);
    lp.connect(gain);
    gain.connect(targetBus);

    source.start(start);
    source.stop(end + 0.02);
  }

  playKick(time, volume) {
    this.createVoice({
      frequency: 160,
      sweepTo: 42,
      time,
      duration: 0.2,
      volume,
      type: 'sine',
      targetBus: this.musicGain,
      attack: 0.001,
      release: 0.01,
    });
  }

  playSnare(time, volume) {
    this.playNoise({
      time,
      duration: 0.17,
      volume,
      highpass: 1600,
      lowpass: 6500,
      targetBus: this.musicGain,
    });

    this.createVoice({
      frequency: 220,
      sweepTo: 120,
      time,
      duration: 0.09,
      volume: volume * 0.55,
      type: 'triangle',
      targetBus: this.musicGain,
      attack: 0.001,
      release: 0.02,
    });
  }

  playHat(time, volume) {
    this.playNoise({
      time,
      duration: 0.06,
      volume,
      highpass: 4500,
      lowpass: 12000,
      targetBus: this.musicGain,
    });
  }

  playBass(frequency, time, duration) {
    this.createVoice({
      frequency,
      time,
      duration,
      volume: 0.24 + this.intensity * 0.1,
      type: 'sawtooth',
      targetBus: this.musicGain,
      filterType: 'lowpass',
      filterFrequency: 900 + this.intensity * 800,
      attack: 0.002,
      release: 0.02,
    });
  }

  playLead(frequency, time, duration) {
    this.createVoice({
      frequency,
      time,
      duration,
      volume: 0.1 + this.intensity * 0.08,
      type: 'triangle',
      targetBus: this.musicGain,
      filterType: 'bandpass',
      filterFrequency: 1400 + this.intensity * 2200,
      attack: 0.002,
      release: 0.04,
      detune: (Math.random() - 0.5) * 6,
    });
  }

  playPad(frequency, time, duration) {
    this.createVoice({
      frequency,
      time,
      duration,
      volume: 0.035 + this.intensity * 0.06,
      type: 'sine',
      targetBus: this.musicGain,
      filterType: 'lowpass',
      filterFrequency: 800 + this.intensity * 900,
      attack: 0.04,
      release: 0.08,
      detune: -5,
    });

    this.createVoice({
      frequency: frequency * 1.5,
      time,
      duration,
      volume: 0.02 + this.intensity * 0.04,
      type: 'triangle',
      targetBus: this.musicGain,
      filterType: 'lowpass',
      filterFrequency: 1300 + this.intensity * 1200,
      attack: 0.06,
      release: 0.09,
      detune: 7,
    });
  }

  playPluck(frequency, time, duration, volume) {
    this.createVoice({
      frequency,
      time,
      duration,
      volume,
      type: 'square',
      targetBus: this.musicGain,
      filterType: 'lowpass',
      filterFrequency: 1900 + this.intensity * 2200,
      attack: 0.002,
      release: 0.03,
    });
  }

  async playStart() {
    const ready = await this.init();
    if (!ready) {
      return;
    }
    await this.resume();

    const now = this.ctx.currentTime + 0.01;
    this.createVoice({
      frequency: midiToFreq(69),
      time: now,
      duration: 0.13,
      volume: 0.32,
      type: 'triangle',
      targetBus: this.sfxGain,
      attack: 0.002,
      release: 0.02,
    });

    this.createVoice({
      frequency: midiToFreq(76),
      time: now + 0.06,
      duration: 0.17,
      volume: 0.27,
      type: 'triangle',
      targetBus: this.sfxGain,
      attack: 0.002,
      release: 0.02,
    });
  }

  async playLaneShift() {
    const ready = await this.init();
    if (!ready) {
      return;
    }
    await this.resume();

    const now = this.ctx.currentTime + 0.002;
    this.createVoice({
      frequency: 430,
      sweepTo: 760,
      time: now,
      duration: 0.08,
      volume: 0.12,
      type: 'square',
      targetBus: this.sfxGain,
      attack: 0.001,
      release: 0.02,
    });
  }

  async playCollect() {
    const ready = await this.init();
    if (!ready) {
      return;
    }
    await this.resume();

    const now = this.ctx.currentTime + 0.001;
    this.createVoice({
      frequency: midiToFreq(81),
      time: now,
      duration: 0.09,
      volume: 0.2,
      type: 'triangle',
      targetBus: this.sfxGain,
      attack: 0.001,
      release: 0.02,
    });
    this.createVoice({
      frequency: midiToFreq(88),
      time: now + 0.05,
      duration: 0.11,
      volume: 0.18,
      type: 'triangle',
      targetBus: this.sfxGain,
      attack: 0.001,
      release: 0.02,
    });
  }

  async playNearMiss() {
    const ready = await this.init();
    if (!ready) {
      return;
    }
    await this.resume();

    const now = this.ctx.currentTime + 0.001;
    this.playNoise({
      time: now,
      duration: 0.12,
      volume: 0.18,
      highpass: 1800,
      lowpass: 9000,
      targetBus: this.sfxGain,
    });
    this.createVoice({
      frequency: 340,
      sweepTo: 540,
      time: now,
      duration: 0.14,
      volume: 0.15,
      type: 'sawtooth',
      targetBus: this.sfxGain,
      attack: 0.001,
      release: 0.03,
    });
  }

  async playCrash() {
    const ready = await this.init();
    if (!ready) {
      return;
    }
    await this.resume();

    const now = this.ctx.currentTime + 0.001;
    this.playNoise({
      time: now,
      duration: 0.42,
      volume: 0.34,
      highpass: 80,
      lowpass: 2600,
      targetBus: this.sfxGain,
    });

    this.createVoice({
      frequency: 200,
      sweepTo: 36,
      time: now,
      duration: 0.45,
      volume: 0.32,
      type: 'sawtooth',
      targetBus: this.sfxGain,
      filterType: 'lowpass',
      filterFrequency: 1200,
      attack: 0.001,
      release: 0.05,
    });
  }
}
