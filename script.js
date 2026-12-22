import { CakeScene, insideShape } from './cake3d.js';
import { sfx } from './sound.js';
import { FLAVORS } from './slice3d.js';
import { composePhoto, download, saveCake, onOpenCake } from './gallery.js';
import { openBake, closeBake, bakeDebug } from './bake.js';

/* =========================================================
   Kek Atölyesi
   Oyunun akışı ve arayüzü. 3D kek cake3d.js içinde çiziliyor.
   ========================================================= */

const SVG_NS = 'http://www.w3.org/2000/svg';

// ---- Şekiller (üst yüzey) ----
const SHAPES = {
  round:  { d: 'M30 70 A120 54 0 1 0 270 70 A120 54 0 1 0 30 70 Z', cx: 150, cy: 70 },
  square: { d: 'M44 64 L135 20 Q150 13 165 20 L256 64 Q270 71 256 78 L165 122 Q150 129 135 122 L44 78 Q30 71 44 64 Z', cx: 150, cy: 71 },
  heart:  { d: 'M150 125 C 60 85, 20 50, 50 25 C 80 0, 130 10, 150 40 C 170 10, 220 0, 250 25 C 280 50, 240 85, 150 125 Z', cx: 150, cy: 62 }
};
const SHAPE_NAMES = { round: 'yuvarlak', square: 'kare', heart: 'kalp' };

// ---- Kaplama renkleri: [açık, orta, koyu] ----
const FROSTINGS = {
  pink:      { name: 'Çilek',     colors: ['#ffc4d8', '#f27aa4', '#c94a78'] },
  chocolate: { name: 'Çikolata',  colors: ['#8a5a42', '#4e2a18', '#2e170a'] },
  vanilla:   { name: 'Vanilya',   colors: ['#fffaf0', '#f6e6c8', '#d9bf93'] },
  caramel:   { name: 'Karamel',   colors: ['#f4c27c', '#d48a3a', '#9c5a1c'] },
  mint:      { name: 'Antep Fıstığı', colors: ['#d3dbb0', '#9fae6c', '#66733f'] }
};

const HEIGHT = 118; // kek yüksekliği
const FROST = 16;  // yanlara dökülen krema kalınlığı

const state = {
  step: 0,
  shape: 'round',
  frosting: 'chocolate',
  flavor: 'vanilla',  // iç tat
  tiers: 1,           // kat sayısı
  savedId: null,      // galerideki kaydı
  items: [],      // kekin üstüne konan süsler
  history: []     // geri almak için
};

let uid = 0;

// ---------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------

// Tekrarlanabilir "rastgele" sayı: aynı tohum her zaman aynı sonucu verir
function rand(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ---------------------------------------------------------
// Süsleme çizimleri (id: gradyanlar için benzersiz önek)
// ---------------------------------------------------------
// pastel tonlar: buz mavisi, açık pembe, lila, bebek mavisi, açık sarı, nane, şeftali
const GEM_COLORS = ['#b9d7f2', '#c8e6fa', '#f7b8d0', '#fbcfe0', '#cdb6f0', '#ddc9f7', '#a9c8f5', '#f7e49a', '#fbeeb8', '#b5ead2', '#f9c9b3'];

// Kristal şekilleri (2D ikonlar için, 3D ile aynı biçimler)
function gemOutline(kind, size, rot) {
  const pts = [];
  const push = (x, y) => pts.push({ x: x * size, y: y * size });
  if (kind === 'heart') {
    for (let i = 0; i < 28; i++) {
      const t = (i / 28) * Math.PI * 2;
      push(16 * Math.pow(Math.sin(t), 3) / 16, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2) / 16);
    }
  } else if (kind === 'pear') {
    for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; push(0.78 * Math.sin(t) * Math.pow(Math.sin(t / 2), 0.9), 1.05 * Math.cos(t)); }
  } else if (kind === 'marquise') {
    for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; push(0.66 * Math.sin(t) * Math.abs(Math.sin(t)), 1.1 * Math.cos(t)); }
  } else if (kind === 'square') {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => push(x * 0.78, y * 0.78));
  } else if (kind === 'emerald') {
    const w = 0.72, h = 1.0, c = 0.24;
    [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].forEach(([x, y]) => push(x, y));
  } else if (kind === 'star') {
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.62 : 1; push(Math.cos(a) * r, Math.sin(a) * r); }
  } else if (kind === 'oval') {
    for (let i = 0; i < 20; i++) { const t = (i / 20) * Math.PI * 2; push(0.72 * Math.cos(t), Math.sin(t)); }
  } else {
    for (let i = 0; i < 20; i++) { const t = (i / 20) * Math.PI * 2; push(Math.cos(t), Math.sin(t)); }
  }
  const cr = Math.cos(rot), sr = Math.sin(rot);
  return pts.map(p => ({ x: p.x * cr - p.y * sr, y: (p.x * sr + p.y * cr) * 0.62 }));
}

function randomGem() {
  // fotoğraftaki gibi: çok renkli, farklı biçim ve boyutta büyük taşlar
  const kinds = ['heart', 'heart', 'pear', 'pear', 'oval', 'oval', 'round', 'square', 'square', 'emerald', 'star', 'star', 'marquise', 'glitter'];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  return {
    kind,
    color: kind === 'glitter' ? '#d9dde4' : GEM_COLORS[Math.floor(Math.random() * GEM_COLORS.length)],
    size: 8 + Math.random() * 7,
    rot: (Math.random() - 0.5) * 2
  };
}

const SPRINKLE_COLORS = ['#ff6b9a', '#ffd166', '#5ec8f2', '#7ee0a1', '#b388ff', '#ffffff'];

function decoDefs(id) {
  return `
    <radialGradient id="${id}cherry" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#ff7a8f"/><stop offset="0.5" stop-color="#d1123a"/><stop offset="1" stop-color="#7a0018"/>
    </radialGradient>
    <radialGradient id="${id}pearl" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.7" stop-color="#f4ecef"/><stop offset="1" stop-color="#cdb9c2"/>
    </radialGradient>
    <linearGradient id="${id}straw" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff5470"/><stop offset="1" stop-color="#c3102f"/>
    </linearGradient>
    <linearGradient id="${id}gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff2a8"/><stop offset="0.5" stop-color="#f6c343"/><stop offset="1" stop-color="#c98b10"/>
    </linearGradient>
    <linearGradient id="${id}table" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.65"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.1"/><stop offset="1" stop-color="#fff" stop-opacity="0.3"/>
    </linearGradient>
    <radialGradient id="${id}flame" cx="0.5" cy="0.7" r="0.6">
      <stop offset="0" stop-color="#fffbe0"/><stop offset="0.5" stop-color="#ffd23f"/><stop offset="1" stop-color="#ff7b00"/>
    </radialGradient>`;
}

const DRAW = {
  cherry(id, x, y) {
    return `<ellipse cx="${x + 2}" cy="${y + 8}" rx="10" ry="3.5" fill="#000" opacity="0.15"/>
      <path d="M${x} ${y - 6} Q ${x + 2} ${y - 20}, ${x + 10} ${y - 26}" stroke="#4f7a2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <circle cx="${x}" cy="${y}" r="10" fill="url(#${id}cherry)"/>
      <ellipse cx="${x - 3.5}" cy="${y - 4}" rx="3" ry="2" fill="#fff" opacity="0.75"/>`;
  },
  // Kristal taş: g = { kind, color, size, rot }
  gem(id, x, y, g) {
    const P = gemOutline(g.kind, g.size, g.rot);
    const cx = x, cy = y;
    const pts = P.map(p => ({ x: cx + p.x, y: cy + p.y }));
    const inner = P.map(p => ({ x: cx + p.x * 0.5, y: cy + p.y * 0.5 - g.size * 0.06 }));
    const str = arr => arr.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const ry = Math.max(...P.map(p => p.y));
    let out = `<ellipse cx="${cx + 2}" cy="${cy + ry + 2}" rx="${g.size * 0.9}" ry="${g.size * 0.25}" fill="#000" opacity="0.18"/>`;
    // taşın kalınlığı
    out += `<polygon points="${str(pts.map(p => ({ x: p.x, y: p.y + g.size * 0.14 })))}" fill="${g.color}"/>`;
    out += `<polygon points="${str(pts.map(p => ({ x: p.x, y: p.y + g.size * 0.14 })))}" fill="#000" opacity="0.35"/>`;
    out += `<polygon points="${str(pts)}" fill="${g.color}"/>`;
    // yüzeyler: ışık sol üstten
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const mx = (P[i].x + P[j].x) / 2, my = (P[i].y + P[j].y) / 2;
      const len = Math.hypot(mx, my) || 1;
      const light = (-mx * 0.6 - my * 0.8) / len; // -1..1
      const fill = light > 0 ? '#fff' : '#000';
      const op = Math.abs(light) * (i % 2 ? 0.4 : 0.25);
      out += `<polygon points="${str([pts[i], pts[j], inner[j], inner[i]])}" fill="${fill}" opacity="${op.toFixed(2)}"/>`;
    }
    // üst düz yüzey (tabla)
    out += `<polygon points="${str(inner)}" fill="${g.color}"/>`;
    out += `<polygon points="${str(inner)}" fill="url(#${id}table)"/>`;
    out += `<polygon points="${str(pts)}" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="0.8"/>`;
    // parıltı
    const sx = cx - g.size * 0.3, sy = cy - g.size * 0.3;
    const k = g.size * 0.22;
    out += `<path d="M${sx} ${sy - k} L${sx + k * 0.25} ${sy - k * 0.25} L${sx + k} ${sy} L${sx + k * 0.25} ${sy + k * 0.25} L${sx} ${sy + k} L${sx - k * 0.25} ${sy + k * 0.25} L${sx - k} ${sy} L${sx - k * 0.25} ${sy - k * 0.25} Z" fill="#fff" opacity="0.95"/>`;
    return out;
  },
  // Beze şeklinde krema damlası
  dollop(id, x, y, color, size = 1) {
    const [light, mid, dark] = color;
    const s = size;
    const gid = `${id}d${dark.slice(1)}`;
    return `<ellipse cx="${x + 1}" cy="${y + 1.5 * s}" rx="${10 * s}" ry="${3.5 * s}" fill="#000" opacity="0.15"/>
      <path d="M${x - 10 * s} ${y}
               C ${x - 11 * s} ${y - 6 * s}, ${x - 5 * s} ${y - 8 * s}, ${x - 7 * s} ${y - 9 * s}
               C ${x - 8 * s} ${y - 13 * s}, ${x - 3 * s} ${y - 15 * s}, ${x - 4 * s} ${y - 17 * s}
               C ${x - 3 * s} ${y - 21 * s}, ${x + 1 * s} ${y - 23 * s}, ${x + 2 * s} ${y - 27 * s}
               C ${x + 4 * s} ${y - 23 * s}, ${x + 6 * s} ${y - 20 * s}, ${x + 4 * s} ${y - 17 * s}
               C ${x + 7 * s} ${y - 15 * s}, ${x + 9 * s} ${y - 12 * s}, ${x + 7 * s} ${y - 9 * s}
               C ${x + 11 * s} ${y - 7 * s}, ${x + 11 * s} ${y - 3 * s}, ${x + 10 * s} ${y}
               Q ${x} ${y + 3 * s}, ${x - 10 * s} ${y} Z" fill="url(#${gid})"/>
      <path d="M${x - 8 * s} ${y - 8 * s} Q ${x} ${y - 5 * s}, ${x + 7 * s} ${y - 9 * s} M${x - 4 * s} ${y - 16 * s} Q ${x + 1 * s} ${y - 14 * s}, ${x + 4 * s} ${y - 17 * s}" stroke="${dark}" stroke-width="${1.1 * s}" fill="none" opacity="0.5"/>
      <path d="M${x - 6 * s} ${y - 3 * s} Q ${x - 7 * s} ${y - 7 * s}, ${x - 4 * s} ${y - 10 * s}" stroke="#fff" stroke-width="${1.6 * s}" fill="none" opacity="0.6" stroke-linecap="round"/>
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="0.4">
        <stop offset="0" stop-color="${light}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/>
      </linearGradient></defs>`;
  },
  sprinkle(id, x, y, r, i) {
    const c = SPRINKLE_COLORS[i % SPRINKLE_COLORS.length];
    return `<rect x="${x - 4}" y="${y - 1.3}" width="8" height="2.6" rx="1.3" fill="${c}" transform="rotate(${r * 180} ${x} ${y})"/>`;
  },
  blueberry(id, x, y) {
    return `<circle cx="${x}" cy="${y}" r="7" fill="#33386b"/><circle cx="${x}" cy="${y}" r="7" fill="url(#${id}pearl)" opacity="0.25"/>
      <path d="M${x - 2} ${y - 4} l2 -1.5 l2 1.5 l-1 1.2 h-2 z" fill="#1a1530"/>`;
  },
  chip(id, x, y) {
    return `<path d="M${x - 6} ${y + 3} Q ${x - 5} ${y - 2}, ${x} ${y - 8} Q ${x + 5} ${y - 2}, ${x + 6} ${y + 3} Q ${x} ${y + 5}, ${x - 6} ${y + 3} Z" fill="#3a1d0e"/>
      <path d="M${x - 3} ${y} Q ${x - 2} ${y - 3}, ${x} ${y - 6}" stroke="#a7745a" stroke-width="1.2" fill="none" opacity="0.8"/>`;
  },
  pearl(id, x, y) {
    return `<circle cx="${x}" cy="${y}" r="4.5" fill="url(#${id}pearl)"/><circle cx="${x - 1.4}" cy="${y - 1.6}" r="1.2" fill="#fff"/>`;
  },
  strawberry(id, x, y) {
    let seeds = '';
    for (let i = 0; i < 6; i++) {
      seeds += `<ellipse cx="${x - 5 + (i % 3) * 5}" cy="${y - 2 + Math.floor(i / 3) * 6}" rx="0.8" ry="1.3" fill="#ffe08a"/>`;
    }
    return `<ellipse cx="${x}" cy="${y + 13}" rx="10" ry="3" fill="#000" opacity="0.15"/>
      <path d="M${x - 10} ${y - 6} Q ${x - 12} ${y + 6}, ${x} ${y + 14} Q ${x + 12} ${y + 6}, ${x + 10} ${y - 6} Q ${x} ${y - 10}, ${x - 10} ${y - 6} Z" fill="url(#${id}straw)"/>
      ${seeds}
      <path d="M${x - 8} ${y - 7} L ${x - 3} ${y - 4} L ${x} ${y - 10} L ${x + 3} ${y - 4} L ${x + 8} ${y - 7} L ${x + 4} ${y - 10} L ${x} ${y - 13} L ${x - 4} ${y - 10} Z" fill="#3fa34d"/>
      <ellipse cx="${x - 4}" cy="${y - 1}" rx="2" ry="3.5" fill="#fff" opacity="0.35"/>`;
  },
  candle(id, x, y, i, lit = true) {
    const colors = ['#8fd3ff', '#ffb3c7', '#b8f0a8', '#ffe08a'];
    const c = colors[i % colors.length];
    const h = 40;
    return `<ellipse cx="${x}" cy="${y + 1}" rx="7" ry="2.5" fill="#000" opacity="0.15"/>
      <rect x="${x - 4.5}" y="${y - h}" width="9" height="${h}" rx="2" fill="${c}"/>
      <path d="M${x - 4.5} ${y - h + 8} l9 -5 M${x - 4.5} ${y - h + 18} l9 -5 M${x - 4.5} ${y - h + 28} l9 -5 M${x - 4.5} ${y - h + 38} l9 -5" stroke="#fff" stroke-width="2.5" opacity="0.8"/>
      <rect x="${x - 4.5}" y="${y - h}" width="3" height="${h}" fill="#fff" opacity="0.3"/>
      <line x1="${x}" y1="${y - h}" x2="${x}" y2="${y - h - 5}" stroke="#333" stroke-width="1.5"/>
      ${lit ? `<circle class="glow" cx="${x}" cy="${y - h - 11}" r="14" fill="#ffd23f" opacity="0.4" filter="url(#${id}soft)"/>
      <path class="flame" d="M${x} ${y - h - 21} Q ${x + 6} ${y - h - 11}, ${x} ${y - h - 4} Q ${x - 6} ${y - h - 11}, ${x} ${y - h - 21} Z" fill="url(#${id}flame)"/>` : ''}`;
  },
  heart(id, x, y, r) {
    const s = 0.7 + r * 0.4;
    const c = r > 0.5 ? '#ff4d7e' : '#ff8fb3';
    return `<path d="M0 4 C -6 0, -7 -4, -4 -5.5 C -2 -6.5, 0 -5, 0 -3 C 0 -5, 2 -6.5, 4 -5.5 C 7 -4, 6 0, 0 4 Z" fill="${c}" stroke="#fff" stroke-width="0.8" transform="translate(${x} ${y}) scale(${s})"/>`;
  },
  star(id, x, y, r) {
    const s = 0.6 + r * 0.5;
    return `<polygon points="0,-7 2,-2.2 7,-2.2 3,1 4.5,6 0,3 -4.5,6 -3,1 -7,-2.2 -2,-2.2" fill="url(#${id}gold)" transform="translate(${x} ${y}) scale(${s}) rotate(${r * 60})"/>`;
  }
};


// ---------------------------------------------------------
// Sıkma torbaları ve sepetler
// ---------------------------------------------------------
const BAGS = {
  pink:      { name: 'Pembe',    color: ['#ffd0e0', '#f58fb4', '#d05a88'] },
  white:     { name: 'Beyaz',    color: ['#ffffff', '#fbf6ef', '#d9c8b8'] },
  chocolate: { name: 'Çikolata', color: ['#9a6448', '#5a3018', '#341a0a'] },
  red:       { name: 'Kırmızı',  color: ['#ff8a96', '#d81e3c', '#8f0d22'] },
  mint:      { name: 'Nane',     color: ['#c9f5df', '#7fd6ad', '#3f9d77'] },
  lavender:  { name: 'Lavanta',  color: ['#e3d2fb', '#b694ea', '#7f5cc0'] },
  lemon:     { name: 'Limon',    color: ['#fff2b0', '#ffd84a', '#d6a813'] },
  blue:      { name: 'Mavi',     color: ['#d4ecff', '#7fb8ee', '#3f7cc0'] }
};

const BASKETS = {
  cherry:     'Kiraz',
  strawberry: 'Çilek',
  blueberry:  'Yaban mersini',
  chip:       'Çikolata',
  gem:        'Kristal',
  pearl:      'İnci',
  candle:     'Mum',
  heart:      'Kalp',
  star:       'Yıldız',
  sprinkles:  'Serpme'
};
const TYPE_NAMES = { ...BASKETS, dollop: 'krema', line: 'krema yazı/çizgi', chip: 'çikolata parçası' };
const FLAT_TYPES = ['heart', 'star', 'sprinkles'];

// Sepetten alınan yeni bir süs
function newItem(type) {
  const item = { type };
  if (type === 'gem') item.g = randomGem();
  if (type === 'candle') item.c = Math.floor(Math.random() * 4);
  if (type === 'heart' || type === 'star') item.r = Math.random();
  if (type === 'sprinkles') item.seed = Math.floor(Math.random() * 1000);
  return item;
}

// Bir süsü (x, y) noktasına çiz
function itemSvg(id, item, x, y, shape) {
  switch (item.type) {
    case 'cherry':     return DRAW.cherry(id, x, y);
    case 'blueberry':  return DRAW.blueberry(id, x, y);
    case 'chip':       return DRAW.chip(id, x, y);
    case 'strawberry': return DRAW.strawberry(id, x, y);
    case 'gem':        return DRAW.gem(id, x, y, item.g);
    case 'pearl':      return DRAW.pearl(id, x, y);
    case 'candle':     return DRAW.candle(id, x, y, item.c);
    case 'heart':      return DRAW.heart(id, x, y, item.r);
    case 'star':       return DRAW.star(id, x, y, item.r);
    case 'dollop':     return DRAW.dollop(id, x, y, BAGS[item.color].color, item.size);
    case 'sprinkles': {
      let out = '';
      for (let i = 0; i < 16; i++) {
        const a = rand(item.seed + i) * Math.PI * 2;
        const d = Math.sqrt(rand(item.seed + i + 40)) * 18;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.6;
        out += DRAW.sprinkle(id, px, py, rand(item.seed + i + 80), i + item.seed);
      }
      return out;
    }
  }
  return '';
}

// Gerçekçi sıkma torbası (ucu aşağıda, 120x196)
function bagSvg(color) {
  const [light, mid, dark] = color;
  const g = 'bag' + (uid++);
  return `<svg viewBox="0 0 120 196" xmlns="${SVG_NS}">
  <defs>
    <linearGradient id="${g}cream" x1="0" x2="1">
      <stop offset="0" stop-color="${dark}"/><stop offset="0.35" stop-color="${light}"/>
      <stop offset="0.65" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/>
    </linearGradient>
    <linearGradient id="${g}plastic" x1="0" x2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.15"/>
      <stop offset="0.8" stop-color="#fff" stop-opacity="0.08"/><stop offset="1" stop-color="#fff" stop-opacity="0.45"/>
    </linearGradient>
    <linearGradient id="${g}metal" x1="0" x2="1">
      <stop offset="0" stop-color="#6f7884"/><stop offset="0.3" stop-color="#f4f6f9"/>
      <stop offset="0.55" stop-color="#b5bcc6"/><stop offset="0.8" stop-color="#e3e7ec"/><stop offset="1" stop-color="#5f6874"/>
    </linearGradient>
    <linearGradient id="${g}clip" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#ff9fc0"/><stop offset="1" stop-color="#d9447a"/>
    </linearGradient>
    <clipPath id="${g}body">
      <path d="M40 36 C 18 42, 8 56, 13 72 L 51 158 L 69 158 L 107 72 C 112 56, 102 42, 80 36 Z"/>
    </clipPath>
  </defs>

  <!-- bükülmüş üst uç -->
  <path d="M46 36 C 44 24, 50 14, 47 2 L 73 2 C 70 14, 76 24, 74 36 Z" fill="#fff" fill-opacity="0.55" stroke="#d8c9d0" stroke-width="1"/>
  <path d="M52 4 C 55 14, 50 24, 54 34 M60 3 C 58 14, 63 24, 60 35 M68 4 C 65 14, 70 24, 66 34" stroke="#c9b7bf" stroke-width="1" fill="none" opacity="0.7"/>
  <path d="M49 4 C 51 14, 48 24, 50 34" stroke="#fff" stroke-width="2" fill="none" opacity="0.9"/>

  <!-- torba gövdesi -->
  <path d="M40 36 C 18 42, 8 56, 13 72 L 51 158 L 69 158 L 107 72 C 112 56, 102 42, 80 36 Z" fill="#fff" fill-opacity="0.35"/>
  <g clip-path="url(#${g}body)">
    <!-- içindeki krema -->
    <path d="M6 70 C 30 58, 50 76, 70 64 C 86 56, 100 66, 114 62 L 114 170 L 6 170 Z" fill="url(#${g}cream)"/>
    <path d="M18 84 C 34 76, 46 92, 62 82 C 78 72, 90 86, 102 78" stroke="${dark}" stroke-width="2" fill="none" opacity="0.35"/>
    <path d="M26 104 C 40 96, 50 110, 64 102 C 76 96, 84 104, 94 98" stroke="${dark}" stroke-width="2" fill="none" opacity="0.3"/>
    <path d="M34 124 C 44 118, 54 128, 64 122 C 72 118, 78 124, 86 120" stroke="${dark}" stroke-width="2" fill="none" opacity="0.25"/>
    <path d="M20 76 C 32 70, 42 80, 56 74" stroke="#fff" stroke-width="2.5" fill="none" opacity="0.5" stroke-linecap="round"/>
    <!-- plastik parlaklığı ve kırışıklar -->
    <rect x="0" y="0" width="120" height="196" fill="url(#${g}plastic)"/>
    <path d="M22 56 C 24 80, 36 110, 50 150" stroke="#fff" stroke-width="5" fill="none" opacity="0.6" stroke-linecap="round"/>
    <path d="M30 50 C 33 72, 42 100, 54 140" stroke="#fff" stroke-width="1.5" fill="none" opacity="0.5"/>
    <path d="M94 60 C 92 80, 80 110, 68 150" stroke="#fff" stroke-width="2" fill="none" opacity="0.35"/>
    <path d="M50 38 C 46 46, 40 52, 30 56 M70 38 C 74 46, 82 52, 92 56 M60 37 C 60 44, 58 50, 54 56" stroke="#bfaab3" stroke-width="1.2" fill="none" opacity="0.6"/>
  </g>
  <path d="M40 36 C 18 42, 8 56, 13 72 L 51 158 L 69 158 L 107 72 C 112 56, 102 42, 80 36 Z" fill="none" stroke="#d2c0c8" stroke-width="1.5"/>

  <!-- torba klipsi -->
  <rect x="38" y="30" width="44" height="10" rx="5" fill="url(#${g}clip)"/>
  <rect x="42" y="32" width="20" height="2.5" rx="1.2" fill="#fff" opacity="0.6"/>

  <!-- metal yıldız uç -->
  <rect x="45" y="150" width="30" height="10" rx="3" fill="url(#${g}metal)"/>
  <path d="M47 160 L 73 160 L 66 190 L 54 190 Z" fill="url(#${g}metal)"/>
  <path d="M52 160 L 56 190 M57 160 L 58.5 190 M63 160 L 61.5 190 M68 160 L 64 190" stroke="#7d8692" stroke-width="0.8" opacity="0.7"/>
  <path d="M54 190 L 55.5 195 L 57.5 191 L 60 196 L 62.5 191 L 64.5 195 L 66 190 Z" fill="#8d96a3"/>
  <circle cx="60" cy="195.5" r="2.4" fill="${mid}"/>
  </svg>`;
}

// Önden görünen hasır sepet (120x106), içinde süsler
// Sepetteki yığının 3D görüntüsü
function basketHeapImage(type) {
  const counts = { cherry: 8, strawberry: 6, blueberry: 18, chip: 16, gem: 10, pearl: 26, candle: 5, heart: 12, star: 12, sprinkles: 6 };
  const n = counts[type] || 10;
  const list = [];
  for (let i = 0; i < n; i++) {
    const it = newItem(type);
    let x, z;
    if (type === 'candle') { x = (i - 2) * 0.1; z = (i % 2) * 0.05 - 0.02; }
    else {
      const a = rand(i * 7 + type.length) * Math.PI * 2, d = Math.sqrt(rand(i * 13 + 5));
      x = Math.cos(a) * d * 0.27; z = Math.sin(a) * d * 0.1;
    }
    const mound = Math.max(0, 1 - (x / 0.3) ** 2 - (z / 0.13) ** 2);
    const y = type === 'candle' ? -0.02 : mound * 0.09 - 0.02;
    const tilt = type === 'candle' ? null : [(rand(i + 3) - 0.5) * 0.6, (rand(i + 9) - 0.5) * 0.6];
    list.push({ ...it, x, y, z, tilt });
  }
  list.sort((p, q) => p.z - q.z);
  return scene3d.basketImage(list);
}

function basketSvg(type) {
  const id = 'k' + (uid++);
  // içteki yığının noktaları (arkadan öne sıralı)
  const heap = (n, seed, spread = 34) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const x = 60 + (rand(seed + i) * 2 - 1) * spread;
      const hgt = 20 * (1 - Math.pow((x - 60) / 42, 2));
      pts.push({ x, y: 47 - rand(seed + i + 99) * hgt, r: rand(seed + i + 7), i });
    }
    return pts.sort((a, b) => a.y - b.y);
  };

  // sepetin içi kekteki gibi 3D çiziliyor
  const items = `<image href="${basketHeapImage(type)}" x="2" y="-9" width="116" height="72" preserveAspectRatio="xMidYMax meet"/>`;

  // hasır örgü
  let weave = '';
  for (let row = 0, y = 56; y < 102; y += 7, row++) {
    for (let x = 8 + (row % 2) * 7; x < 114; x += 14) {
      weave += `<ellipse cx="${x}" cy="${y}" rx="6.6" ry="3.1" fill="url(#${id}reed)" stroke="#8a5424" stroke-width="0.6"/>`;
    }
  }
  let stakes = '';
  for (let x = 22; x <= 98; x += 14) {
    const bx = 60 + (x - 60) * 0.82;
    stakes += `<line x1="${x}" y1="54" x2="${bx}" y2="100" stroke="#7a4a1f" stroke-width="1.2" opacity="0.45"/>`;
  }

  return `<svg viewBox="0 -8 120 114" xmlns="${SVG_NS}">
  <defs>
    ${decoDefs(id)}
    <linearGradient id="${id}table" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.65"/><stop offset="1" stop-color="#fff" stop-opacity="0.2"/>
    </linearGradient>
    <linearGradient id="${id}reed" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f1c58b"/><stop offset="1" stop-color="#c4864a"/>
    </linearGradient>
    <linearGradient id="${id}shade" x1="0" x2="1">
      <stop offset="0" stop-color="#3d1f08" stop-opacity="0.45"/><stop offset="0.3" stop-color="#3d1f08" stop-opacity="0"/>
      <stop offset="0.7" stop-color="#3d1f08" stop-opacity="0"/><stop offset="1" stop-color="#3d1f08" stop-opacity="0.5"/>
    </linearGradient>
    <radialGradient id="${id}inside" cx="0.5" cy="0.3" r="0.7">
      <stop offset="0" stop-color="#3b2010"/><stop offset="1" stop-color="#6b4220"/>
    </radialGradient>
    <clipPath id="${id}body"><path d="M14 52 A46 9 0 0 0 106 52 L 97 98 Q 60 106 23 98 Z"/></clipPath>
  </defs>
  <ellipse cx="60" cy="101" rx="44" ry="5" fill="#7a3550" opacity="0.2"/>
  <!-- sap -->
  <path d="M20 52 C 18 -4, 102 -4, 100 52" stroke="#9c6230" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M20 52 C 18 -4, 102 -4, 100 52" stroke="#e0a868" stroke-width="3" fill="none" stroke-dasharray="5 4" stroke-linecap="round"/>
  <!-- sepetin içi ve arka kenar -->
  <ellipse cx="60" cy="52" rx="46" ry="9" fill="url(#${id}inside)"/>
  <path d="M14 52 A46 9 0 0 1 106 52" stroke="#b57638" stroke-width="5" fill="none"/>
  <!-- süsler -->
  <g>${items}</g>
  <!-- ön gövde -->
  <g clip-path="url(#${id}body)">
    <rect x="0" y="40" width="120" height="70" fill="#a4652d"/>
    ${weave}${stakes}
    <rect x="0" y="40" width="120" height="70" fill="url(#${id}shade)"/>
  </g>
  <!-- örgülü ön kenar -->
  <path d="M14 52 A46 9 0 0 0 106 52" stroke="#a86a31" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M14 52 A46 9 0 0 0 106 52" stroke="#e8b273" stroke-width="3" fill="none" stroke-dasharray="4 3" stroke-linecap="round"/>
  <path d="M23 98 Q 60 106 97 98" stroke="#7a4a1f" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`;
}

// ---------------------------------------------------------
// Keki çiz (taban)
// ---------------------------------------------------------
// ---------------------------------------------------------
// Ekran elemanları
// ---------------------------------------------------------
const startScreen = document.getElementById('start-screen');
const gameScreen  = document.getElementById('game-screen');
const cakeEl      = document.getElementById('cake');
const panels      = [...document.querySelectorAll('#game-screen .panel')];
const stepItems   = [...document.querySelectorAll('#steps li[data-step]')];
const ghost       = document.getElementById('ghost');
const bagBig      = document.getElementById('bag-big');
const bagFloat    = document.getElementById('bag-float');
const colorPop    = document.getElementById('color-pop');

// 3D sahne
const scene3d = new CakeScene(cakeEl, BAGS);

function renderCake(animation) {
  scene3d.setCake(state.shape, FROSTINGS[state.frosting].colors, state.tiers);
  // şekil değiştiyse kekin dışında kalan süsleri at
  state.items = state.items.filter(it => insideShape(state.shape, it.x, it.z));
  // kat sayısı değiştiyse süsler yeni yüzeye otursun
  state.items.forEach(it => {
    const [x, z] = it.pts ? it.pts[0] : [it.x, it.z];
    const base = scene3d.surfaceY(x, z);
    it.y = (it.y || 0) - (it.base || 0) + base;
    it.base = base;
  });
  renderDecor();
  if (animation === 'drop') scene3d.drop();
  if (animation === 'pop') scene3d.pop();
}

function renderDecor() {
  scene3d.setItems(state.items);
}

function pushHistory() {
  state.history.push(JSON.stringify(state.items));
  if (state.history.length > 60) state.history.shift();
}

// Sürüklenen süsün ekrandaki boyutu (çizim birimi başına piksel)
function cakeScale() {
  return scene3d.pixelsPerUnit() * 0.0085;
}

// ---------------------------------------------------------
// Adımlar
// ---------------------------------------------------------
function goToStep(step) {
  const old = panels[state.step];
  state.step = step;

  stepItems.forEach((li, i) => {
    li.classList.toggle('current', i === step);
    li.classList.toggle('done', i < step);
  });
  gameScreen.classList.toggle('mode-decorate', step === 2);
  colorPop.classList.remove('open');
  if (step !== 2 && bagActive) setBagActive(false);

  old.classList.remove('show');
  old.classList.add('hide');
  setTimeout(() => {
    old.classList.remove('hide');
    if (step !== state.step) return; // bu arada başka adıma geçildiyse
    if (step === 1) buildFrostingOptions();
    if (step === 3) finish();
    panels.forEach(p => p.classList.toggle('show', p === panels[step]));
  }, 330);

  if (step !== 3) {
    document.getElementById('confetti').innerHTML = '';
    scene3d.celebrate(false);
    scene3d.clearSlice();
  }
}

// ---- Başla ----
document.getElementById('start-btn').addEventListener('click', () => {
  startScreen.classList.add('leaving');
  setTimeout(() => {
    startScreen.classList.remove('active');
    bakeCake();
  }, 500);
});

// Önce fırın, sonra pişen kek standa düşer
function bakeCake() {
  gameScreen.classList.remove('active');
  openBake(state.flavor, flavor => {
    state.flavor = flavor;
    enterGame(0);
    renderCake('drop');
  });
}
function enterGame(step) {
  startScreen.classList.remove('active');
  gameScreen.classList.add('active');
  goToStep(step);
}

// Seçili düğmeleri duruma göre işaretle
function syncOptions() {
  document.querySelectorAll('#shape-options .option').forEach(b => b.classList.toggle('selected', b.dataset.shape === state.shape));
  document.querySelectorAll('#tier-options button').forEach(b => b.classList.toggle('selected', +b.dataset.tiers === state.tiers));
}
document.querySelectorAll('#tier-options button').forEach(b => {
  b.addEventListener('click', () => {
    state.tiers = +b.dataset.tiers;
    state.history = [];
    syncOptions();
    renderCake('pop');
  });
});

// ---- 1. Şekil ----
document.querySelectorAll('.mini').forEach(el => {
  el.innerHTML = `<img alt="" src="${scene3d.thumbnail(el.dataset.mini, FROSTINGS.chocolate.colors)}">`;
});

document.querySelectorAll('#shape-options .option').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.shape === state.shape) return;
    state.shape = btn.dataset.shape;
    state.history = [];
    document.querySelectorAll('#shape-options .option').forEach(b => b.classList.toggle('selected', b === btn));
    renderCake('pop');
  });
});

// ---- 2. Kaplama ----
function buildFrostingOptions() {
  const box = document.getElementById('frosting-options');
  box.innerHTML = '';
  for (const key in FROSTINGS) {
    const f = FROSTINGS[key];
    const b = document.createElement('button');
    b.className = 'swatch' + (key === state.frosting ? ' selected' : '');
    b.innerHTML = `<span class="dot" style="background: radial-gradient(circle at 35% 30%, ${f.colors[0]}, ${f.colors[1]} 55%, ${f.colors[2]})"></span>`;
    b.append(f.name);
    b.addEventListener('click', () => {
      state.frosting = key;
      box.querySelectorAll('.swatch').forEach(s => s.classList.toggle('selected', s === b));
      renderCake('pop');
    });
    box.appendChild(b);
  }
  const fl = document.getElementById('flavor-options');
  fl.innerHTML = '';
  for (const key in FLAVORS) {
    const b = document.createElement('button');
    b.className = key === state.flavor ? 'selected' : '';
    b.innerHTML = `<i style="background:${FLAVORS[key].sponge}"></i>`;
    b.append(FLAVORS[key].name);
    b.addEventListener('click', () => {
      state.flavor = key;
      [...fl.children].forEach(x => x.classList.toggle('selected', x === b));
    });
    fl.appendChild(b);
  }
}

// ---- 3. Süsle: sıkma torbası ----
let bagColor = 'pink';
let tipSize = 1;
let tipType = 'star';   // star | round | line

function updateBag() {
  bagBig.innerHTML = bagSvg(BAGS[bagColor].color);
  bagFloat.innerHTML = bagSvg(BAGS[bagColor].color);
  document.getElementById('bag-color-name').textContent = 'Renk: ' + BAGS[bagColor].name;
  colorPop.querySelectorAll('button').forEach(b => b.classList.toggle('selected', b.dataset.color === bagColor));
  document.querySelectorAll('.shade-dot').forEach(b => b.classList.toggle('selected', b.dataset.color === bagColor));
}

// Üstteki "Pick your icing" renk noktaları
for (const key in BAGS) {
  const [l, m, d] = BAGS[key].color;
  const dot = document.createElement('button');
  dot.className = 'shade-dot';
  dot.dataset.color = key;
  dot.title = BAGS[key].name;
  dot.style.background = `radial-gradient(circle at 35% 30%, ${l}, ${m} 55%, ${d})`;
  dot.addEventListener('click', () => { bagColor = key; updateBag(); });
  document.getElementById('shade-dots').appendChild(dot);
}

for (const key in BAGS) {
  const [l, m, d] = BAGS[key].color;
  const b = document.createElement('button');
  b.dataset.color = key;
  b.innerHTML = `<span class="dot" style="background: radial-gradient(circle at 35% 30%, ${l}, ${m} 55%, ${d})"></span>`;
  b.append(BAGS[key].name);
  b.addEventListener('click', () => {
    bagColor = key;
    updateBag();
    colorPop.classList.remove('open');
  });
  colorPop.appendChild(b);
}
updateBag();

// Dışarı tıklayınca renk menüsü kapansın
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.color-pop') && !e.target.closest('#bag-big')) colorPop.classList.remove('open');
});

document.querySelectorAll('#tip-types button').forEach(b => {
  b.addEventListener('click', () => {
    tipType = b.dataset.tip;
    document.querySelectorAll('#tip-types button').forEach(x => x.classList.toggle('selected', x === b));
  });
});

document.querySelectorAll('#tip-options button').forEach(b => {
  b.addEventListener('click', () => {
    tipSize = parseFloat(b.dataset.size);
    document.querySelectorAll('#tip-options button').forEach(x => x.classList.toggle('selected', x === b));
  });
});

// Sıkma torbası: tıklayınca imlece dönüşür, kekin üstünde basılı tutunca krema sıkar.
// Tekrar torbaya (ya da Esc'ye) basınca yerine bırakılır.
let bagActive = false;
let bagStroke = null;   // basılı tutulan sıkma hareketi

function setBagActive(on) {
  bagActive = on;
  bagStroke = null;
  colorPop.classList.remove('open');
  bagBig.classList.toggle('away', on);
  bagFloat.style.display = on ? 'block' : 'none';
  bagFloat.classList.remove('squeezing');
  gameScreen.classList.toggle('bag-mode', on);
}

bagBig.addEventListener('click', e => {
  e.stopPropagation();
  setBagActive(!bagActive);
  if (bagActive) moveBagFloat(e.clientX, e.clientY);
  if (e.pointerType === 'touch') bagFloat.style.display = 'none';
});
document.getElementById('bag-color-name').addEventListener('click', e => {
  e.stopPropagation();
  colorPop.classList.toggle('open');
});
window.addEventListener('keydown', e => { if (e.key === 'Escape' && bagActive) setBagActive(false); });

function moveBagFloat(x, y) {
  bagFloat.style.transform = `translate(${x - 42}px, ${y - 137}px) rotate(-16deg)`;
}

function pipeAt(e) {
  const p = scene3d.pickTop(e.clientX, e.clientY, tipType === 'line' ? 0.03 : 0.045);
  // başka kata geçince yeni çizgi başlasın
  if (p && tipType === 'line' && bagStroke.lineIndex !== undefined
    && Math.abs(state.items[bagStroke.lineIndex].base - p.base) > 0.05) bagStroke.lineIndex = undefined;
  if (p && tipType === 'line') {
    // ince uç: fareyi takip eden sürekli krema çizgisi
    bagFloat.classList.add('squeezing');
    if (!bagStroke.started) { pushHistory(); bagStroke.started = true; }
    if (bagStroke.lineIndex === undefined) {
      state.items.push({ type: 'line', color: bagColor, size: tipSize, x: 0, z: 0, y: p.y, base: p.base, pts: [[p.x, p.z]] });
      bagStroke.lineIndex = state.items.length - 1;
      renderDecor();
    } else {
      const line = state.items[bagStroke.lineIndex];
      const [lx, lz] = line.pts[line.pts.length - 1];
      if (Math.hypot(p.x - lx, p.z - lz) >= 0.018) {
        line.pts.push([p.x, p.z]);
        sfx.pipe();
        scene3d.updateItem(bagStroke.lineIndex, line);
      }
    }
    return;
  }
  if (tipType === 'line') {
    bagStroke.lineIndex = undefined; // kekin dışına çıkınca çizgi biter
    bagFloat.classList.remove('squeezing');
    return;
  }
  if (p) {
    bagFloat.classList.add('squeezing');
    const gap = (tipType === 'round' ? 0.11 : 0.13) * tipSize;
    const last = bagStroke.last;
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) >= gap) {
      if (!bagStroke.started) { pushHistory(); bagStroke.started = true; }
      addDollop(p);
      bagStroke.last = p;
    }
  } else {
    bagFloat.classList.remove('squeezing');
    bagStroke.last = null;
  }
}

// ---- 3. Süsle: sepetler ----
const basketBox = document.getElementById('baskets');
for (const type in BASKETS) {
  const el = document.createElement('div');
  el.className = 'basket';
  el.innerHTML = basketSvg(type) + `<span>${BASKETS[type]}</span>`;
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (bagActive) setBagActive(false);
    startDrag(newItem(type), e);
  });
  basketBox.appendChild(el);
}

// ---- Sürükle bırak ----
let dragging = null;   // { item, fromCake }

function showGhost(item, x, y) {
  const img = scene3d.itemImage(item);
  const px = img.units * scene3d.pixelsPerUnit(); // resmin ekrandaki boyu
  ghost.innerHTML = `<img src="${img.url}" width="${px}" height="${px}" alt="">`;
  ghost.style.display = 'block';
  ghost.dataset.dx = img.ox * px;
  ghost.dataset.dy = img.oy * px;
  moveGhost(x, y);
}
function moveGhost(x, y) {
  ghost.style.transform = `translate(${x - parseFloat(ghost.dataset.dx)}px, ${y - parseFloat(ghost.dataset.dy)}px)`;
}

// Dokunmatik ekranda süs parmağın altında kalmasın: sürükledikçe biraz yukarı kayar
function dragPoint(e) {
  const far = Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y);
  return { x: e.clientX, y: e.clientY - (e.pointerType === 'touch' ? Math.min(45, far) : 0) };
}

function startDrag(item, e, fromCake = false) {
  dragging = { item, fromCake, x: e.clientX, y: e.clientY };
  showGhost(item, e.clientX, e.clientY);
  document.body.style.cursor = 'grabbing';
}

scene3d.canvas.addEventListener('pointerdown', e => {
  if (state.step !== 2) { startTurn(e); return; }
  // Torba elimizdeyse krema sıkmaya başla (kekin dışından tutunca kek döner)
  if (bagActive) {
    if (!scene3d.hitsCake(e.clientX, e.clientY)) { startTurn(e); return; }
    e.preventDefault();
    bagStroke = { started: false, last: null };
    bagFloat.style.display = 'block';
    moveBagFloat(e.clientX, e.clientY);
    pipeAt(e);
    return;
  }
  // Kekin üstündeki bir süsü tutup taşı
  const i = scene3d.pickItem(e.clientX, e.clientY);
  if (i >= 0) {
    e.preventDefault();
    pushHistory();
    const [item] = state.items.splice(i, 1);
    renderDecor();
    startDrag(item, e, true);
  } else startTurn(e);
});

// ---- Keki 360° çevirme ----
let turning = null;   // { x, time }
let pointer = null;   // imlecin son yeri (kek dönerken krema sıkmak için)

function startTurn(e) {
  if (!scene3d.canTurn) return;
  e.preventDefault();
  turning = { x: e.clientX, time: performance.now() };
  scene3d.grabbed = true;
  scene3d.spin = 0;
  gameScreen.classList.add('turning');
}
window.addEventListener('pointermove', e => {
  pointer = { clientX: e.clientX, clientY: e.clientY };
  if (!turning) return;
  const now = performance.now(), rad = (e.clientX - turning.x) * 0.009;
  scene3d.turn(rad);
  // bırakınca aynı hızla biraz daha dönsün
  scene3d.spin = Math.max(-5, Math.min(5, rad / Math.max(0.008, (now - turning.time) / 1000)));
  turning = { x: e.clientX, time: now };
});
function endTurn() {
  if (turning) {
    if (performance.now() - turning.time > 80) scene3d.spin = 0; // durup bıraktı
    turning = null;
    scene3d.grabbed = false;
    gameScreen.classList.remove('turning');
  }
  scene3d.turnDir = 0;
}
window.addEventListener('pointerup', endTurn);
window.addEventListener('pointercancel', () => {
  endTurn();
  bagStroke = null;
  if (!dragging) return;
  // sürükleme sistem tarafından kesildi: kekten alınan süs yerine dönsün
  if (dragging.fromCake) { state.items.push(dragging.item); renderDecor(); }
  dragging = null;
  ghost.style.display = 'none';
  document.body.style.cursor = '';
});
document.querySelectorAll('#turner button').forEach(b => {
  b.addEventListener('pointerdown', e => { e.preventDefault(); scene3d.turnDir = +b.dataset.turn; });
});
window.addEventListener('keydown', e => {
  if (!gameScreen.classList.contains('active') || document.getElementById('gallery').classList.contains('open')) return;
  if (e.key === 'ArrowLeft') scene3d.turnDir = -1;
  else if (e.key === 'ArrowRight') scene3d.turnDir = 1;
  else return;
  e.preventDefault();
});
window.addEventListener('keyup', e => { if (e.key.startsWith('Arrow')) scene3d.turnDir = 0; });
window.addEventListener('blur', endTurn);
// Kek dönerken torba basılıysa krema sıkmaya devam et (döner tabla gibi)
scene3d.onTurn = () => { if (bagActive && bagStroke && pointer) pipeAt(pointer); };

function addDollop(p) {
  sfx.pipe();
  state.items.push({ type: 'dollop', tip: tipType, color: bagColor, size: tipSize, x: p.x, y: p.y, base: p.base, z: p.z, fresh: 'squeeze' });
  renderDecor();
}

window.addEventListener('pointermove', e => {
  if (bagActive) {
    moveBagFloat(e.clientX, e.clientY);
    if (bagStroke) pipeAt(e);
    return;
  }
  if (dragging) { const p = dragPoint(e); moveGhost(p.x, p.y); }
});

window.addEventListener('pointerup', e => {
  if (bagActive) {
    bagStroke = null;
    bagFloat.classList.remove('squeezing');
    if (e.pointerType === 'touch') bagFloat.style.display = 'none'; // parmak kalkınca kekin önünü kapatmasın
    return;
  }
  if (!dragging) return;
  const { item, fromCake } = dragging, at = dragPoint(e);
  dragging = null;
  ghost.style.display = 'none';
  document.body.style.cursor = '';

  // kremanın ya da başka bir süsün üstüne bırakılabilir
  const p = scene3d.pickSurface(at.x, at.y, 0.05);
  if (p) {
    if (!fromCake) pushHistory();
    state.items.push({ ...item, x: p.x, y: p.y, base: p.base, z: p.z, fresh: fromCake ? null : 'fall' });
    sfx.pop();
  } else if (fromCake) {
    sfx.whoosh();
  }
  // kekin dışına bırakılırsa silinmiş olur
  renderDecor();
});

// ---- Sağ panel ----
document.getElementById('undo-btn').addEventListener('click', () => {
  if (!state.history.length) return;
  state.items = JSON.parse(state.history.pop());
  renderDecor();
});
document.getElementById('clear-btn').addEventListener('click', () => {
  if (!state.items.length) return;
  pushHistory();
  state.items = [];
  renderDecor();
});
document.getElementById('finish-btn').addEventListener('click', () => goToStep(3));

// ---- 4. Bitti ----
function finish() {
  sfx.tada();
  const counts = {};
  state.items.forEach(it => counts[it.type] = (counts[it.type] || 0) + 1);
  const parts = Object.entries(counts).map(([t, n]) => `${n} ${TYPE_NAMES[t].toLowerCase()}`);
  const tiers = state.tiers > 1 ? `${state.tiers} katlı ` : '';
  let text = `${FROSTINGS[state.frosting].name} kaplamalı, içi ${FLAVORS[state.flavor].name.toLowerCase()} ${tiers}${SHAPE_NAMES[state.shape]} kekin hazır`;
  text += parts.length ? `. Üstünde ${parts.join(', ')} var.` : '.';
  document.getElementById('summary').textContent = text;
  const slice = document.getElementById('slice-btn');
  slice.disabled = false;
  slice.textContent = 'Dilimle';
  saveToGallery();
  scene3d.celebrate(true);
  confetti();
}

// Biten kek kendiliğinden galeriye eklenir
async function saveToGallery() {
  scene3d.finishFalls();
  const shot = scene3d.capture();
  const { shape, frosting, flavor, tiers, items } = state;
  const data = JSON.parse(JSON.stringify({ shape, frosting, flavor, tiers, items }));
  const title = `${FROSTINGS[frosting].name} ${SHAPE_NAMES[shape]} kek${tiers > 1 ? `, ${tiers} katlı` : ''}`;
  const note = document.getElementById('saved-note');
  note.textContent = '';
  const photo = await composePhoto(shot, 420);
  state.savedId = saveCake(state.savedId, photo.toDataURL('image/jpeg', 0.82), title, data);
  note.textContent = state.savedId ? 'Kekin Galerim bölümüne kaydedildi.' : 'Tarayıcıda yer kalmadığı için galeriye kaydedilemedi.';
}

document.getElementById('photo-btn').addEventListener('click', async () => {
  const photo = await composePhoto(scene3d.capture(), 1080, 'Bake it. Pipe it. Love it.');
  download(photo, 'kekim.png');
});

// Dilimle: ikinci basışta kek yeniden bütün olur
document.getElementById('slice-btn').addEventListener('click', e => {
  const b = e.currentTarget;
  if (scene3d.slice) {
    scene3d.clearSlice();
    scene3d.celebrate(true);
    b.textContent = 'Dilimle';
    return;
  }
  document.getElementById('confetti').innerHTML = '';
  scene3d.startSlice(state.flavor);
  b.disabled = true;
  b.textContent = 'Kesiliyor...';
});
scene3d.onSlice = cue => {
  if (cue === 'done') {
    const b = document.getElementById('slice-btn');
    b.disabled = false;
    b.textContent = 'Keki birleştir';
    sfx.pop();
  } else if (cue === 'serve') sfx.whoosh();
  else sfx.slice();
};

// Galeriden bir keki aç
onOpenCake(entry => {
  closeBake();
  Object.assign(state, JSON.parse(JSON.stringify(entry.data)), { savedId: entry.id, history: [] });
  syncOptions();
  enterGame(2);
  renderCake('pop');
});

function confetti() {
  const box = document.getElementById('confetti');
  box.innerHTML = '';
  const colors = ['#ff8fb3', '#ffd166', '#8fd3ff', '#b8f0a8', '#d7c1f7', '#ffffff'];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('i');
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[i % colors.length];
    c.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    c.style.animationDelay = Math.random() * 1.5 + 's';
    box.appendChild(c);
  }
}

// ---- İleri / Geri / Baştan ----
panels.forEach(panel => {
  panel.querySelector('.next')?.addEventListener('click', () => goToStep(state.step + 1));
  panel.querySelector('.back')?.addEventListener('click', () => goToStep(state.step - 1));
});

document.querySelector('.restart').addEventListener('click', () => {
  Object.assign(state, { shape: 'round', frosting: 'chocolate', flavor: 'vanilla', tiers: 1, items: [], history: [], savedId: null });
  syncOptions();
  goToStep(0);
  renderCake();
  bakeCake();
});

// Geliştirme ve test için konsoldan erişim
Object.assign(window, { bakeDebug, bakeCake, state, goToStep, renderCake, renderDecor, scene3d, updateBag, panels, stepItems, startScreen, gameScreen, setBagColor: k => { bagColor = k; updateBag(); }, setBagActive });

// ---- Sesler ----
// Tüm butonlarda tık sesi
document.addEventListener('pointerdown', e => {
  if (e.target.closest('button, .basket, .bag-big, .shade-dot')) sfx.click();
}, true);

// Ses aç/kapa düğmesi
const soundBtn = document.createElement('button');
soundBtn.className = 'sound-btn';
const paintSound = () => {
  soundBtn.textContent = sfx.muted ? '🔇' : '🔊';
  soundBtn.title = sfx.muted ? 'Sesi aç' : 'Sesi kapat';
};
paintSound();
soundBtn.addEventListener('click', () => { sfx.setMuted(!sfx.muted); paintSound(); if (!sfx.muted) sfx.click(); });
document.body.appendChild(soundBtn);
