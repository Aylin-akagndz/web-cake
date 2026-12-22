/* =========================================================
   Sesler: dosya gerekmez, tarayıcının Web Audio API'si ile
   anında üretiliyor.
   ========================================================= */
let ctx = null;
let muted = localStorage.getItem('kek-muted') === '1';

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Kısa gürültü patlaması (tık, fış sesleri için)
function noise(duration, { freq = 2000, q = 1, gain = 0.3, type = 'bandpass', sweepTo = null } = {}) {
  const a = ac();
  const len = Math.floor(a.sampleRate * duration);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, a.currentTime + duration);
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

function tone(freq, duration, { type = 'sine', gain = 0.2, slideTo = null } = {}) {
  const a = ac();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, a.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + duration);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + duration);
  o.connect(g).connect(a.destination);
  o.start();
  o.stop(a.currentTime + duration);
}

// Yumuşak, ASMR tarzı ses için ortak çıkış: hafif lowpass + düşük ses
let master = null;
function out() {
  const a = ac();
  if (!master) {
    master = a.createGain();
    master.gain.value = 0.9;
    const soft = a.createBiquadFilter();
    soft.type = 'lowpass'; soft.frequency.value = 9000;
    master.connect(soft).connect(a.destination);
  }
  return master;
}

// Çok kısa, yakın mikrofon "click" geçişi
function tick(at, { freq = 4500, gain = 0.25, len = 0.012, body = 1700 } = {}) {
  const a = ac();
  const n = Math.floor(a.sampleRate * len);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.18));
  const src = a.createBufferSource(); src.buffer = buf;
  const hp = a.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = freq; hp.Q.value = 0.9;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(hp).connect(g).connect(out());
  src.start(at);
  // tuşun gövdesinden gelen kısa, tok rezonans
  const o = a.createOscillator(); const og = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(body, at);
  o.frequency.exponentialRampToValueAtTime(body * 0.6, at + 0.03);
  og.gain.setValueAtTime(gain * 0.25, at);
  og.gain.exponentialRampToValueAtTime(0.0001, at + 0.035);
  o.connect(og).connect(out());
  o.start(at); o.stop(at + 0.04);
}

// Yumuşak, ıslak krema sesi
function creamy(dur, gain) {
  const a = ac(), t = a.currentTime;
  const n = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = last * 0.92 + (Math.random() * 2 - 1) * 0.08; // kahverengi gürültü
    const env = Math.sin(Math.PI * i / n);
    d[i] = last * 6 * env * (0.7 + 0.3 * Math.sin(i / 90));
  }
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(380, t + dur);
  const g = a.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(out());
  src.start(t);
}

function bell(freq, at, gain) {
  const a = ac();
  [1, 2.01, 3.02].forEach((m, i) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.value = freq * m;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain / (i * 2 + 1), at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1 - i * 0.3);
    o.connect(g).connect(out()); o.start(at); o.stop(at + 1.2);
  });
}

// Hareket sürdükçe çalan, durunca yumuşakça sönen akış sesi
const flows = {};
function flow(name, { freq, q, gain, wobble, rate, hold }) {
  const a = ac(), t = a.currentTime;
  let f = flows[name];
  if (!f) {
    // birkaç saniyelik pembe gürültü döngüsü
    const n = a.sampleRate * 3, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      d[i] = (b0 + b1 + b2 + w * 0.18) * 0.25;
    }
    // döngünün ucu başına karışsın, tık sesi çıkmasın
    const m = Math.floor(a.sampleRate * 0.05);
    for (let i = 0; i < m; i++) d[n - m + i] = d[n - m + i] * (1 - i / m) + d[i] * (i / m);
    const src = a.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = 0.05;
    const filter = a.createBiquadFilter(); filter.type = 'bandpass';
    const lfo = a.createOscillator(), depth = a.createGain(), g = a.createGain();
    lfo.connect(depth).connect(filter.frequency);
    g.gain.value = 0;
    src.connect(filter).connect(g).connect(out());
    src.start(); lfo.start();
    f = flows[name] = { filter, lfo, depth, g };
  }
  f.filter.Q.value = q;
  f.filter.frequency.setTargetAtTime(freq, t, 0.05);
  f.depth.gain.value = wobble; f.lfo.frequency.value = rate;
  f.g.gain.cancelScheduledValues(t);
  f.g.gain.setTargetAtTime(gain, t, 0.035);
  f.g.gain.setTargetAtTime(0, t + hold, 0.08);
}

function bubble() {
  const a = ac(), t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  const f = 380 + Math.random() * 260;
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.7, t + 0.04);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g).connect(out()); o.start(t); o.stop(t + 0.07);
}

let lastTing = 0;
function ting() {
  const a = ac(), t = a.currentTime, base = 2300 + Math.random() * 900;
  [1, 1.62].forEach((m, i) => {
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.value = base * m;
    g.gain.setValueAtTime(0.022 / (i + 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g).connect(out()); o.start(t); o.stop(t + 0.1);
  });
}

export const sfx = {
  get muted() { return muted; },
  setMuted(m) { muted = m; localStorage.setItem('kek-muted', m ? '1' : '0'); },

  // buton: basma + bırakma, iki minik "click"
  click() {
    if (muted) return;
    const t = ac().currentTime;
    tick(t, { freq: 5200, gain: 0.22 });
    tick(t + 0.045, { freq: 3800, gain: 0.12, body: 1300 });
  },
  // süs keke oturunca: yumuşak, boğuk "pop"
  pop() {
    if (muted) return;
    const a = ac(), t = a.currentTime;
    const o = a.createOscillator(), g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.05);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(g).connect(out()); o.start(t); o.stop(t + 0.12);
    tick(t, { freq: 2500, gain: 0.08, body: 900 });
  },
  // krema sıkılırken: torbadan süzülen yumuşak, havadar ve kesintisiz ses
  pipe() {
    if (muted) return;
    flow('pipe', { freq: 1150, q: 0.9, gain: 0.16, wobble: 260, rate: 7, hold: 0.16 });
    // arada minik hava kabarcığı
    if (Math.random() < 0.12) bubble();
  },
  // çırpıcıyla karıştırırken: hamur şapırtısı ve kaseye değen tellerin hafif tıkırtısı
  stir(speed = 1) {
    if (muted) return;
    const v = Math.min(1, speed);
    flow('stir', { freq: 420 + v * 380, q: 1.3, gain: 0.2 + v * 0.16, wobble: 170, rate: 4, hold: 0.12 });
    const now = performance.now();
    if (now - lastTing > 150 + Math.random() * 130) { lastTing = now; ting(); }
  },
  // süs silinince: yumuşak bir hışırtı
  whoosh() {
    if (muted) return;
    noise(0.3, { freq: 700, q: 0.6, gain: 0.06, sweepTo: 2200 });
  },
  // bıçak keke girerken yumuşak kesme sesi
  slice() {
    if (muted) return;
    creamy(0.4, 0.4);
    noise(0.22, { freq: 2600, q: 0.8, gain: 0.05, sweepTo: 900 });
  },
  // un, şeker, kakao dökülürken hışırtı
  powder() {
    if (muted) return;
    noise(0.6, { freq: 5200, q: 0.5, gain: 0.07, sweepTo: 2600 });
  },
  // süt dökülürken
  pour() {
    if (muted) return;
    creamy(0.65, 0.4);
  },
  // yumurta kabuğu: kenara vurma (hafif), çatlama (güçlü)
  crack(force = 1) {
    if (muted) return;
    const t = ac().currentTime;
    tick(t, { freq: 2600, gain: 0.3 * force, len: 0.018, body: 1050 });
    if (force < 1) return;
    // kabuğun çıtırtısı
    for (let i = 0; i < 7; i++) tick(t + 0.015 + i * 0.022 + Math.random() * 0.015, { freq: 3200 + Math.random() * 2600, gain: 0.05 + Math.random() * 0.09, len: 0.009, body: 1500 });
  },
  // yumurta, tereyağı kaseye düşünce
  plop() {
    if (muted) return;
    setTimeout(() => this.pop(), 300);
  },
  // fırın zili
  ding() {
    if (muted) return;
    const t = ac().currentTime;
    bell(1319, t, 0.1); bell(1319, t + 0.35, 0.07);
  },
  // bitiş: yumuşak çan
  tada() {
    if (muted) return;
    const t = ac().currentTime;
    [784, 988, 1175, 1568].forEach((f, i) => bell(f, t + i * 0.14, 0.07));
  }
};
