/**
 * Zero-dependency procedural Web Audio synthesizer for Sikar Drive 3D.
 * Synthesizes diesel SUV engine rumble, turbo whistle, dual-tone Indian horn,
 * turn indicator tick-tock, door latch thud, ignition crank, tire screech, gravel crunch,
 * PLUS spatial Sikar city background ambience:
 *  - Market crowd murmur (Station Road, Kalyan Circle, Sabzi Mandi, Katrathal)
 *  - Sabji Wala brass bicycle bell & Hindi vendor call
 *  - Sikar Junction Indian Railways train clatter & dual-tone diesel loco horn
 *  - Distant city breeze & occasional daytime bird chirps
 */
export interface AudioUpdateParams {
  engineOn: boolean;
  rpmRatio: number;
  throttle: number;
  speedKmh: number;
  driftFactor: number;
  onLooseSurface: boolean;
  hornActive: boolean;
  paused: boolean;
  dt: number;
  marketProximity: number; // 0..1 near Kalyan Circle / Station Rd / Katrathal
  sabjiProximity: number; // 0..1 near Sabzi Mandi / Station Rd
  trainProximity: number; // 0..1 near the moving Sikar Junction train
  trainHornActive: boolean;
  isNight: boolean;
}

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;

  // Sikar city ambience channels
  private crowdGain: GainNode | null = null;
  private crowdFilter1: BiquadFilterNode | null = null;
  private crowdFilter2: BiquadFilterNode | null = null;

  private breezeGain: GainNode | null = null;

  private trainClatterGain: GainNode | null = null;
  private trainClatterFilter: BiquadFilterNode | null = null;
  private trainHornOsc1: OscillatorNode | null = null;
  private trainHornOsc2: OscillatorNode | null = null;
  private trainHornGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private started = false;

  private clatterPhase = 0;
  private sabjiCooldown = 4.0;
  private speechCooldown = 14.0;
  private birdCooldown = 6.0;
  private ambientClock = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.95, this.ctx.currentTime, 0.04);
    }
  }

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.95;
      master.connect(ctx.destination);
      this.masterGain = master;

      // White noise buffer (2s)
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      // Pink-ish noise buffer (3s) for warm crowd murmur & breeze
      const pinkSize = ctx.sampleRate * 3;
      const pinkBuf = ctx.createBuffer(1, pinkSize, ctx.sampleRate);
      const pData = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < pinkSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.14;
        b6 = w * 0.115926;
      }
      this.pinkNoiseBuffer = pinkBuf;

      // 1. Diesel SUV Engine (warm punchy rumble audible on laptop & phone speakers)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 240;
      engineFilter.Q.value = 1.9;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 48;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 96;

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.value = 24;

      const subGain = ctx.createGain();
      subGain.gain.value = 0.85;

      osc1.connect(engineFilter);
      osc2.connect(engineFilter);
      sub.connect(subGain);
      subGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();
      sub.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineSubOsc = sub;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // 2. Turbo whistle
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 950;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(master);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      // 3. Dual-tone Indian car horn
      const hornOsc1 = ctx.createOscillator();
      hornOsc1.type = 'sawtooth';
      hornOsc1.frequency.value = 398;
      const hornOsc2 = ctx.createOscillator();
      hornOsc2.type = 'sawtooth';
      hornOsc2.frequency.value = 496;

      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 840;
      hornFilter.Q.value = 0.85;

      const hornGain = ctx.createGain();
      hornGain.gain.value = 0;

      hornOsc1.connect(hornFilter);
      hornOsc2.connect(hornFilter);
      hornFilter.connect(hornGain);
      hornGain.connect(master);
      hornOsc1.start();
      hornOsc2.start();
      this.hornOsc1 = hornOsc1;
      this.hornOsc2 = hornOsc2;
      this.hornGain = hornGain;

      // 4. Tire screech noise loop
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1420;
      screechFilter.Q.value = 6.5;
      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      screechSrc.start();
      this.screechFilter = screechFilter;
      this.screechGain = screechGain;

      // 5. Desert gravel crunch loop
      const gravelSrc = ctx.createBufferSource();
      gravelSrc.buffer = noiseBuf;
      gravelSrc.loop = true;
      const gravelFilter = ctx.createBiquadFilter();
      gravelFilter.type = 'bandpass';
      gravelFilter.frequency.value = 620;
      gravelFilter.Q.value = 1.2;
      const gravelGain = ctx.createGain();
      gravelGain.gain.value = 0;
      gravelSrc.connect(gravelFilter);
      gravelFilter.connect(gravelGain);
      gravelGain.connect(master);
      gravelSrc.start();
      this.gravelFilter = gravelFilter;
      this.gravelGain = gravelGain;

      // 6. Sikar Market Crowd Murmur (dual formant bandpass pink noise)
      const crowdSrc = ctx.createBufferSource();
      crowdSrc.buffer = pinkBuf;
      crowdSrc.loop = true;
      const crowdFilter1 = ctx.createBiquadFilter();
      crowdFilter1.type = 'bandpass';
      crowdFilter1.frequency.value = 520;
      crowdFilter1.Q.value = 1.4;
      const crowdFilter2 = ctx.createBiquadFilter();
      crowdFilter2.type = 'bandpass';
      crowdFilter2.frequency.value = 1150;
      crowdFilter2.Q.value = 1.8;
      const crowdGain = ctx.createGain();
      crowdGain.gain.value = 0;
      crowdSrc.connect(crowdFilter1);
      crowdSrc.connect(crowdFilter2);
      crowdFilter1.connect(crowdGain);
      crowdFilter2.connect(crowdGain);
      crowdGain.connect(master);
      crowdSrc.start();
      this.crowdFilter1 = crowdFilter1;
      this.crowdFilter2 = crowdFilter2;
      this.crowdGain = crowdGain;

      // 7. Gentle Rajasthan City Breeze / Distant Traffic Bed
      const breezeSrc = ctx.createBufferSource();
      breezeSrc.buffer = pinkBuf;
      breezeSrc.loop = true;
      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'lowpass';
      breezeFilter.frequency.value = 340;
      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0;
      breezeSrc.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(master);
      breezeSrc.start();
      this.breezeGain = breezeGain;

      // 8. Sikar Junction Train Clatter ("tak-tak / chug-chug") & Dual-Tone Indian Railways Horn
      const trainSrc = ctx.createBufferSource();
      trainSrc.buffer = noiseBuf;
      trainSrc.loop = true;
      const trainFilter = ctx.createBiquadFilter();
      trainFilter.type = 'bandpass';
      trainFilter.frequency.value = 280;
      trainFilter.Q.value = 1.6;
      const trainClatterGain = ctx.createGain();
      trainClatterGain.gain.value = 0;
      trainSrc.connect(trainFilter);
      trainFilter.connect(trainClatterGain);
      trainClatterGain.connect(master);
      trainSrc.start();
      this.trainClatterFilter = trainFilter;
      this.trainClatterGain = trainClatterGain;

      const tHorn1 = ctx.createOscillator();
      tHorn1.type = 'sawtooth';
      tHorn1.frequency.value = 277; // Classic Indian Railways WAP/WDG warm minor-third chord
      const tHorn2 = ctx.createOscillator();
      tHorn2.type = 'sawtooth';
      tHorn2.frequency.value = 349;
      const tHornFilter = ctx.createBiquadFilter();
      tHornFilter.type = 'lowpass';
      tHornFilter.frequency.value = 980;
      tHornFilter.Q.value = 1.2;
      const tHornGain = ctx.createGain();
      tHornGain.gain.value = 0;
      tHorn1.connect(tHornFilter);
      tHorn2.connect(tHornFilter);
      tHornFilter.connect(tHornGain);
      tHornGain.connect(master);
      tHorn1.start();
      tHorn2.start();
      this.trainHornOsc1 = tHorn1;
      this.trainHornOsc2 = tHorn2;
      this.trainHornGain = tHornGain;

      this.started = true;
    } catch {
      // Ignore audio failures in restricted environments
    }
  }

  public update(params: AudioUpdateParams): void {
    if (
      !this.started ||
      !this.ctx ||
      !this.engineGain ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineSubOsc ||
      !this.engineFilter
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const dt = Math.min(0.05, Math.max(0.001, params.dt));
    this.ambientClock += dt;

    if (params.paused || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.05);
      this.hornGain?.gain.setTargetAtTime(0, now, 0.02);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.04);
      this.gravelGain?.gain.setTargetAtTime(0, now, 0.04);
      this.crowdGain?.gain.setTargetAtTime(0, now, 0.08);
      this.breezeGain?.gain.setTargetAtTime(0, now, 0.08);
      this.trainClatterGain?.gain.setTargetAtTime(0, now, 0.08);
      this.trainHornGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    // 1. Diesel SUV Engine
    if (params.engineOn) {
      const r = Math.max(0, Math.min(1.1, params.rpmRatio));
      const baseFreq = 40 + r * 98;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.05);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(190 + r * 520 + params.throttle * 260, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.16 + params.throttle * 0.14 + r * 0.08, now, 0.05);

      if (this.turboOsc && this.turboGain) {
        this.turboOsc.frequency.setTargetAtTime(920 + r * 1480, now, 0.08);
        const turboVol = Math.max(0, r - 0.3) * params.throttle * 0.042;
        this.turboGain.gain.setTargetAtTime(turboVol, now, 0.08);
      }
    } else {
      this.engineGain.gain.setTargetAtTime(0, now, 0.14);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
    }

    // 2. Horn
    if (this.hornGain && this.hornOsc1 && this.hornOsc2) {
      this.hornGain.gain.setTargetAtTime(params.hornActive ? 0.3 : 0, now, 0.015);
      if (params.hornActive) {
        const wobble = Math.sin(now * 28) * 1.8;
        this.hornOsc1.frequency.setTargetAtTime(398 + wobble, now, 0.02);
        this.hornOsc2.frequency.setTargetAtTime(496 + wobble, now, 0.02);
      }
    }

    // 3. Drift tire screech
    if (this.screechGain && this.screechFilter) {
      const screechLevel = params.onLooseSurface
        ? 0
        : Math.max(0, params.driftFactor - 0.18) * Math.min(1, params.speedKmh / 24) * 0.13;
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1250 + params.driftFactor * 420, now, 0.06);
    }

    // 4. Gravel crunch
    if (this.gravelGain && this.gravelFilter) {
      const gravelLevel =
        params.onLooseSurface && params.speedKmh > 3 ? Math.min(1, params.speedKmh / 48) * 0.15 : 0;
      this.gravelGain.gain.setTargetAtTime(gravelLevel, now, 0.06);
      this.gravelFilter.frequency.setTargetAtTime(520 + Math.min(600, params.speedKmh * 8), now, 0.08);
    }

    // 5. Sikar City Breeze & Market Crowd Murmur (bheed ki aawaj)
    if (this.breezeGain) {
      const breezeWave = 0.78 + 0.22 * Math.sin(this.ambientClock * 0.45);
      this.breezeGain.gain.setTargetAtTime(0.085 * breezeWave, now, 0.25);
    }
    if (this.crowdGain && this.crowdFilter1 && this.crowdFilter2) {
      const crowdLevel = (0.045 + params.marketProximity * 0.17) * (params.isNight ? 0.45 : 1.0);
      const murmurMod = 0.72 + 0.28 * Math.sin(this.ambientClock * 1.9) * Math.cos(this.ambientClock * 0.85);
      this.crowdGain.gain.setTargetAtTime(crowdLevel * murmurMod, now, 0.15);
      this.crowdFilter1.frequency.setTargetAtTime(460 + Math.sin(this.ambientClock * 1.2) * 90, now, 0.15);
      this.crowdFilter2.frequency.setTargetAtTime(1060 + Math.cos(this.ambientClock * 0.9) * 180, now, 0.15);
    }

    // 6. Sikar Junction Train Clatter & Horn
    if (this.trainClatterGain && this.trainClatterFilter) {
      this.clatterPhase += dt * 4.4;
      const beat = this.clatterPhase % 1;
      const taktak = beat < 0.14 || (beat > 0.24 && beat < 0.36) ? 1.0 : 0.38;
      const clatterVol = params.trainProximity * 0.24 * taktak;
      this.trainClatterGain.gain.setTargetAtTime(clatterVol, now, 0.04);
      this.trainClatterFilter.frequency.setTargetAtTime(240 + params.trainProximity * 220, now, 0.08);
    }
    if (this.trainHornGain && this.trainHornOsc1 && this.trainHornOsc2) {
      const tHornLevel = params.trainHornActive ? Math.max(0.06, params.trainProximity) * 0.22 : 0;
      this.trainHornGain.gain.setTargetAtTime(tHornLevel, now, 0.05);
    }

    // 7. Sabji Wala bicycle bell & soft Hindi vendor call (sabji wale ki aawaj)
    if (!params.isNight && params.sabjiProximity > 0.08) {
      this.sabjiCooldown -= dt;
      if (this.sabjiCooldown <= 0) {
        this.sabjiCooldown = 11 + Math.random() * 8;
        this.playSabjiBell(params.sabjiProximity);
      }

      this.speechCooldown -= dt;
      if (this.speechCooldown <= 0 && params.sabjiProximity > 0.42) {
        this.speechCooldown = 26 + Math.random() * 14;
        this.speakSabjiCall(params.sabjiProximity);
      }
    }

    // 8. Occasional daytime Sikar bird chirps
    if (!params.isNight) {
      this.birdCooldown -= dt;
      if (this.birdCooldown <= 0) {
        this.birdCooldown = 9 + Math.random() * 11;
        this.playBirdChirp();
      }
    }
  }

  private playSabjiBell(proximity: number): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.22, 0.07 + proximity * 0.14);
    // Double classic brass bicycle/thela bell "trring-trring!"
    [0, 0.16, 0.36, 0.52].forEach((offset, idx) => {
      const t = now + offset;
      const osc = this.ctx!.createOscillator();
      const overtone = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      overtone.type = 'triangle';
      const base = idx % 2 === 0 ? 1960 : 2110;
      osc.frequency.setValueAtTime(base, t);
      overtone.frequency.setValueAtTime(base * 2.41, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.22);
      osc.connect(g);
      overtone.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.24);
      overtone.stop(t + 0.24);
    });
  }

  private speakSabjiCall(proximity: number): void {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      if (synth.speaking) return;
      const phrases = [
        'Sabzi le lo! Taazi sabzi, aaloo pyaaz tamatar!',
        'Aaloo le lo! Pyaaz le lo! Taaza dhaniya mirchi!',
        'Sabzi wala aaya hai! Bhindi, gobhi, tamatar le lo!',
      ];
      const msg = new SpeechSynthesisUtterance(phrases[Math.floor(Math.random() * phrases.length)]);
      const voices = synth.getVoices();
      const hiVoice = voices.find((v) => /hi[-_]?IN/i.test(v.lang)) ?? voices.find((v) => /en[-_]?IN/i.test(v.lang));
      if (hiVoice) msg.voice = hiVoice;
      msg.lang = hiVoice?.lang ?? 'hi-IN';
      msg.rate = 0.96;
      msg.pitch = 1.08;
      msg.volume = Math.min(0.65, 0.2 + proximity * 0.45);
      synth.speak(msg);
    } catch {
      // ignore if speech synthesis is blocked or unsupported
    }
  }

  private playBirdChirp(): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const base = 2400 + Math.random() * 900;
    [0, 0.14].forEach((off) => {
      const t = now + off;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.32, t + 0.055);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.1);
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(0.022, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playIndicatorTick(high: boolean): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 980 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 320 : 240, now + 0.028);
    gain.gain.setValueAtTime(0.068, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playDoorLatch(opening: boolean): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const click = this.ctx.createOscillator();
    const clickG = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(opening ? 480 : 220, now);
    click.frequency.exponentialRampToValueAtTime(opening ? 140 : 65, now + 0.065);
    clickG.gain.setValueAtTime(0.11, now);
    clickG.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    click.connect(clickG);
    clickG.connect(this.masterGain);
    click.start(now);
    click.stop(now + 0.08);

    if (!opening) {
      const thud = this.ctx.createOscillator();
      const thudG = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(118, now + 0.02);
      thud.frequency.exponentialRampToValueAtTime(34, now + 0.16);
      thudG.gain.setValueAtTime(0.28, now + 0.02);
      thudG.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      thud.connect(thudG);
      thudG.connect(this.masterGain);
      thud.start(now + 0.02);
      thud.stop(now + 0.19);
    }
  }

  public playIgnitionCrank(): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.085;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(75 + i * 18, t);
      osc.frequency.linearRampToValueAtTime(110 + i * 22, t + 0.06);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playImpact(strength: number): void {
    if (!this.started || !this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const s = Math.max(0.1, Math.min(1, strength));
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320 + s * 420, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.25);
  }

  public dispose(): void {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.started = false;
  }
}
