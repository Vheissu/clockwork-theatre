// Every sound is synthesised: a struck bell, glass rolling on wood, the dry
// tick of a ratchet pin, the creak of the pulley and the paper sea.

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rollNodes = null;
    this.creakNodes = null;
    this.seaNodes = null;
  }

  // Browsers only allow audio after a click or key press.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.noise = this._noiseBuffer(2.5);
    this._startBeds();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  _noiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04; // a little brown, so it is not hissy
      data[i] = white * 0.6 + last * 6;
    }
    return buf;
  }

  _startBeds() {
    const ctx = this.ctx;
    // glass rolling on wood
    const rollSrc = ctx.createBufferSource();
    rollSrc.buffer = this.noise;
    rollSrc.loop = true;
    const rollFilter = ctx.createBiquadFilter();
    rollFilter.type = 'bandpass';
    rollFilter.frequency.value = 900;
    rollFilter.Q.value = 1.4;
    const rollGain = ctx.createGain();
    rollGain.gain.value = 0;
    rollSrc.connect(rollFilter).connect(rollGain).connect(this.master);
    rollSrc.start();
    this.rollNodes = { filter: rollFilter, gain: rollGain };

    // pulley creak: a slow stick-slip
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 78;
    const creakFilter = ctx.createBiquadFilter();
    creakFilter.type = 'bandpass';
    creakFilter.frequency.value = 620;
    creakFilter.Q.value = 9;
    const creakGain = ctx.createGain();
    creakGain.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(creakFilter.frequency);
    osc.connect(creakFilter).connect(creakGain).connect(this.master);
    osc.start();
    lfo.start();
    this.creakNodes = { gain: creakGain, osc };

    // paper sea
    const seaSrc = ctx.createBufferSource();
    seaSrc.buffer = this.noise;
    seaSrc.loop = true;
    seaSrc.playbackRate.value = 0.7;
    const seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 520;
    const seaGain = ctx.createGain();
    seaGain.gain.value = 0;
    seaSrc.connect(seaFilter).connect(seaGain).connect(this.master);
    seaSrc.start();
    this.seaNodes = { gain: seaGain, filter: seaFilter };
  }

  // Called every frame with the marble's state.
  beds({ rolling, speed, thread, sea }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const r = this.rollNodes;
    r.gain.gain.setTargetAtTime(rolling ? Math.min(0.22, 0.03 + speed * 0.035) : 0, t, 0.05);
    r.filter.frequency.setTargetAtTime(500 + speed * 260, t, 0.08);
    this.creakNodes.gain.gain.setTargetAtTime(Math.min(0.11, thread * 0.09), t, 0.07);
    this.creakNodes.osc.frequency.setTargetAtTime(70 + thread * 26, t, 0.1);
    this.seaNodes.gain.gain.setTargetAtTime(Math.min(0.16, sea * 0.14), t, 0.25);
  }

  _env(gain, peak, attack, decay) {
    const t = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  // A struck bell: a handful of inharmonic partials, each with its own decay.
  bell(speed = 2) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const level = Math.min(0.5, 0.16 + speed * 0.07);
    const base = 523;
    const partials = [
      [1, 1.0, 2.6],
      [2.01, 0.55, 1.9],
      [2.76, 0.4, 1.5],
      [5.4, 0.22, 0.9],
      [8.93, 0.12, 0.5],
    ];
    for (const [ratio, amp, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = base * ratio;
      const g = ctx.createGain();
      this._env(g, level * amp, 0.004, decay);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
    // the strike itself
    this._click(0.25 * level, 2600, 0.03);
  }

  tap(speed = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.frequency.value = 523 * 2.76;
    const g = ctx.createGain();
    this._env(g, Math.min(0.12, 0.03 + speed * 0.04), 0.003, 0.25);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  _click(level, freq, dur) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    this._env(g, level, 0.001, dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(ctx.currentTime, Math.random() * 1.5, dur + 0.05);
  }

  knock(speed = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    const g = ctx.createGain();
    this._env(g, Math.min(0.3, 0.06 + speed * 0.05), 0.002, 0.09);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.15);
    this._click(0.08, 1800, 0.02);
  }

  // The dry tick of the ratchet pin.
  tick() {
    if (!this.ctx) return;
    this._click(0.16, 3400, 0.012);
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.frequency.value = 2400;
    const g = ctx.createGain();
    this._env(g, 0.05, 0.001, 0.03);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.06);
  }

  // A part being set down on the stage.
  clack() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const [freq, amp] of [
      [420, 0.16],
      [930, 0.08],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      this._env(g, amp, 0.001, 0.05);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.1);
    }
    this._click(0.07, 2400, 0.015);
  }

  // Glass dropping into a wooden cup.
  clink(speed = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const [freq, amp, decay] of [
      [1850, 0.1, 0.12],
      [2900, 0.06, 0.08],
    ]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = freq;
      const g = ctx.createGain();
      this._env(g, amp * Math.min(1.4, 0.5 + speed * 0.2), 0.001, decay);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + decay + 0.05);
    }
    this.knock(speed * 0.6);
  }
}
