import type { FxKind } from '../state/gameMachine';

/** Web Audio 합성 효과음. 별도 오디오 파일 없이 동작합니다. */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = true;
  private volume = 70;

  setVolume(value: number) {
    this.volume = value;
    if (this.master) this.master.gain.value = this.muted ? 0 : value / 200;
  }

  private ensure(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume / 200;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.setVolume(this.volume);
    if (!m) this.ensure(); // 사용자 제스처 안에서 컨텍스트 생성
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', delay = 0, vol = 0.5, slideTo?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, delay = 0, vol = 0.3, freq = 1800) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  // Spring, metal contact and the return of the handle.
  private strike(miss:boolean) {
    this.noise(.023,0,.29,4100);
    this.tone(miss?136:218,.094,'triangle',.025,.45,74);
    this.noise(.06,.028,.52,miss?860:2450);
    this.noise(.044,.106,.21,3700);
    if(!miss)this.tone(3160,.051,'sine',.03,.077,2320);
  }

  private stroke=0;
  private last: Partial<Record<string, number>> = {};

  play(kind: FxKind | 'press' | 'flip') {
    if (this.muted) return;
    if (!this.ensure()) return;
    // 같은 소리가 한꺼번에 겹치지 않게 짧게 거름
    const now = performance.now();
    if (now - (this.last[kind] ?? -1e9) < 45) return;
    this.last[kind] = now;
    switch (kind) {
      case 'press': this.noise(.025, 0, .28, 4200); this.tone(1900, .02, 'square', 0, .05); break;
      case 'flip': this.noise(.16, 0, .22, 2600); this.noise(.1, .1, .12, 5200); break;
      case 'pick': this.noise(.09, 0, .2, 5200); this.noise(.12, .07, .14, 2400); break;
      case 'meet': [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, .11, 'triangle', i * .065, .2)); break;
      case 'unlock': this.tone(784, .1, 'square', 0, .14); this.tone(1175, .18, 'square', .1, .14); break;
      case 'leaf': this.noise(.13,0,.26,3800); this.noise(.09,.07,.15,1500); break;
      case 'roller': {
        const pitch=[1,1.046,.98,1.022][this.stroke++%4];
        this.tone(115*pitch,.17,'triangle',0,.16,184*pitch);
        this.noise(.063,0,.18,840*pitch);
        this.noise(.144,.038,.22,2870*pitch);
        this.noise(.058,.13,.18,1150);
        break;
      }
      case 'click':
        this.noise(.023,0,.26,3450);
        this.tone(490,.041,'triangle',0,.24,198);
        this.noise(.019,.047,.16,1800);
        break;
      case 'deny': this.tone(220, 0.12, 'square', 0, 0.2); this.tone(180, 0.14, 'square', 0.1, 0.2); break;
      case 'arrive': this.tone(988, 0.12, 'sine', 0, 0.3); this.tone(1319, 0.2, 'sine', 0.1, 0.3); break;
      case 'print':
        this.stroke=0;
        this.tone(1047,.07,'sine',0,.15);
        this.noise(.16,.07,.19,740);
        this.tone(92,.58,'triangle',0,.22,202);
        break;
      case 'eject':
        this.noise(.117,0,.27,3500);
        this.tone(172,.095,'triangle',.065,.28,85);
        this.noise(.058,.08,.36,1250);
        this.noise(.044,.171,.22,2160);
        break;
      case 'staple_perfect':
        this.strike(false);
        this.tone(1568,.114,'triangle',.074,.29);
        this.tone(2093,.23,'triangle',.136,.26);
        break;
      case 'staple_good':
        this.strike(false);
        this.tone(1175,.12,'triangle',.08,.23);
        break;
      case 'staple_miss':
        this.strike(true);
        this.tone(175,.14,'triangle',.07,.21,92);
        break;
      case 'coin': this.tone(1319, 0.08, 'square', 0, 0.18); this.tone(1976, 0.25, 'square', 0.07, 0.18); break;
      case 'error': this.tone(330, 0.18, 'sawtooth', 0, 0.2, 200); this.tone(247, 0.25, 'sawtooth', 0.15, 0.2, 150); break;
      case 'walkout': this.tone(523, 0.15, 'sine', 0, 0.25, 392); this.tone(392, 0.3, 'sine', 0.15, 0.25, 262); break;
      case 'shred':
        this.tone(105,.48,'sawtooth',0,.13,57);
        for(let i=0;i<8;i++)this.noise(.068,i*.047,.22,920+i%3*640);
        break;
      case 'refill': this.noise(0.2, 0, 0.2, 700); this.tone(660, 0.12, 'sine', 0.18, 0.25); break;
      case 'scan': this.tone(220, 0.9, 'sawtooth', 0, 0.05, 330); this.noise(0.5, 0.15, 0.08, 1200); break;
      case 'paper': for (let i = 0; i < 3; i++) this.noise(0.06, i * 0.07, 0.22, 1400 + i * 300); this.tone(523, 0.1, 'square', 0.24, 0.12); break;
      case 'order': this.tone(784, 0.08, 'square', 0, 0.14); this.tone(988, 0.08, 'square', 0.08, 0.14); break;
      case 'deliver': this.noise(0.1, 0, 0.3, 300); [659, 880, 1175].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.08 + i * 0.08, 0.25)); break;
      case 'receive': this.noise(0.09, 0, 0.25, 2200); this.tone(698, 0.07, 'sine', 0.04, 0.2); break;
      case 'place': this.noise(0.05, 0, 0.3, 900); this.tone(392, 0.09, 'square', 0.03, 0.14); break;
      case 'handoff':
        this.noise(.128,0,.29,3100);
        this.noise(.08,.082,.23,1110);
        this.tone(245,.09,'triangle',.092,.2,122);
        break;
      case 'mode': this.tone(660, 0.04, 'square', 0, 0.12); this.tone(990, 0.05, 'square', 0.04, 0.12); break;
      case 'dayend': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, 'triangle', i * 0.12, 0.3)); break;
    }
  }
}

export const sound = new SoundEngine();
