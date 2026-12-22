/* =========================================================
   3D kek sahnesi (Three.js)
   Kek, altlık ve süsler burada gerçek 3D olarak çiziliyor.
   Birimler: yuvarlak kekin yarıçapı = 1
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { TIER_SETS, cutMaterial, sectorGeometry, makeKnife, makeDessertPlate } from './slice3d.js';

const CAKE_H = 0.8;      // kek yüksekliği
const BEVEL = 0.028;     // üst kenarın yuvarlaklığı (küçük = belirgin kenar)
const STAND_H = 0.3;     // kek standının yüksekliği
const PLATE_T = 0.045;   // stand tablasının kalınlığı
const BOARD_Y = STAND_H + PLATE_T; // kekin oturduğu yükseklik
const PLATE_R = 1.22;    // stand tablasının yarıçapı

// ---------------------------------------------------------
// Şekiller (üstten bakış, x sağ / y arka)
// ---------------------------------------------------------
function makeShape(kind) {
  const s = new THREE.Shape();
  if (kind === 'round') {
    s.absarc(0, 0, 1, 0, Math.PI * 2, false);
  } else if (kind === 'square') {
    // köşesi bize bakan, yuvarlatılmış kare
    const h = 0.8, r = 0.16;
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      pts.push([Math.cos(a) * h * Math.SQRT2, Math.sin(a) * h * Math.SQRT2]);
    }
    // köşeleri yuvarlat
    for (let i = 0; i < 4; i++) {
      const p = pts[i], prev = pts[(i + 3) % 4], next = pts[(i + 1) % 4];
      const toPrev = [prev[0] - p[0], prev[1] - p[1]], toNext = [next[0] - p[0], next[1] - p[1]];
      const lp = Math.hypot(...toPrev), ln = Math.hypot(...toNext);
      const a = [p[0] + (toPrev[0] / lp) * r * 1.6, p[1] + (toPrev[1] / lp) * r * 1.6];
      const b = [p[0] + (toNext[0] / ln) * r * 1.6, p[1] + (toNext[1] / ln) * r * 1.6];
      if (i === 0) s.moveTo(a[0], a[1]); else s.lineTo(a[0], a[1]);
      s.quadraticCurveTo(p[0], p[1], b[0], b[1]);
    }
    s.closePath();
    s.rotate?.(0);
  } else if (kind === 'heart') {
    const n = 120;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      const px = x / 15.5, py = (y + 2.5) / 15.5;
      if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
    }
  }
  return s;
}

// Kare şekli 45° döndürülmüş olsun diye noktaları kendimiz hesapladık (yukarıda).

const SHAPE_CACHE = {};
function shapePoints(kind) {
  if (!SHAPE_CACHE[kind]) SHAPE_CACHE[kind] = makeShape(kind).getPoints(80);
  return SHAPE_CACHE[kind];
}

// Nokta şeklin içinde mi? (x, z dünya koordinatı; şekilde y = -z)
export function insideShape(kind, x, z, margin = 0) {
  const pts = shapePoints(kind);
  const px = x, py = -z;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > py) !== (b.y > py) && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  if (!inside || margin <= 0) return inside;
  // kenara olan uzaklık
  let min = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-12) continue; // üst üste binen noktalar (kare şeklin köşelerinde) sonucu bozmasın
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
    min = Math.min(min, Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy)));
  }
  return min >= margin;
}

// ---------------------------------------------------------
// Dokular (tuvalde üretiliyor)
// ---------------------------------------------------------
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

// Krema dokusu: yumuşak lekeler + spatula çizgileri
const creamBump = canvasTex(512, (g, n) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * n, y = Math.random() * n, r = 1 + Math.random() * 7;
    const v = 128 + (Math.random() - 0.5) * 70;
    g.fillStyle = `rgba(${v},${v},${v},0.18)`;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // spatula izleri
  for (let i = 0; i < 26; i++) {
    const y = Math.random() * n;
    const v = Math.random() < 0.5 ? 165 : 95;
    g.strokeStyle = `rgba(${v},${v},${v},0.35)`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(-10, y);
    g.bezierCurveTo(n * 0.3, y + (Math.random() - 0.5) * 30, n * 0.7, y + (Math.random() - 0.5) * 30, n + 10, y + (Math.random() - 0.5) * 20);
    g.stroke();
  }
}, 2);

// Yan yüzey dokusu: çok hafif yatay spatula izleri
const sideBump = canvasTex(512, (g, n) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 900; i++) {
    const v = 128 + (Math.random() - 0.5) * 40;
    g.fillStyle = `rgba(${v},${v},${v},0.25)`;
    g.beginPath(); g.ellipse(Math.random() * n, Math.random() * n, 4 + Math.random() * 14, 1 + Math.random() * 3, 0, 0, Math.PI * 2); g.fill();
  }
}, 1);

// Altlık: kabartmalı halkalar ve nokta deseni
const boardBump = canvasTex(1024, (g, n) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  const c = n / 2;
  g.lineWidth = 3;
  [0.94, 0.9, 0.86].forEach((r, i) => {
    g.strokeStyle = i === 1 ? '#c8c8c8' : '#4a4a4a';
    g.beginPath(); g.arc(c, c, c * r, 0, Math.PI * 2); g.stroke();
  });
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const x = c + Math.cos(a) * c * 0.8, y = c + Math.sin(a) * c * 0.8;
    g.fillStyle = '#d0d0d0';
    g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    // küçük yaprak motifi
    g.save(); g.translate(c + Math.cos(a) * c * 0.73, c + Math.sin(a) * c * 0.73); g.rotate(a);
    g.fillStyle = '#b8b8b8';
    g.beginPath(); g.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  for (let i = 0; i < 6000; i++) {
    const v = 128 + (Math.random() - 0.5) * 30;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * n, Math.random() * n, 2, 2);
  }
});
boardBump.wrapS = boardBump.wrapT = THREE.ClampToEdgeWrapping;

// Ayak için yatay oyma çizgileri ve küçük motifler
const engraveBump = canvasTex(512, (g, n) => {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 16; i++) {
    const x = (i / 16) * n;
    g.strokeStyle = '#c0c0c0'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, n); g.stroke();
    g.fillStyle = '#4a4a4a';
    for (let y = 16; y < n; y += 32) { g.beginPath(); g.ellipse(x + n / 32, y, 5, 9, 0, 0, Math.PI * 2); g.fill(); }
  }
});

// Kekin tabanındaki temas gölgesi
const aoTex = canvasTex(256, (g, n) => {
  const gr = g.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2);
  gr.addColorStop(0, 'rgba(40,10,20,0.55)');
  gr.addColorStop(0.45, 'rgba(40,10,20,0.18)');
  gr.addColorStop(1, 'rgba(40,10,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
});
aoTex.wrapS = aoTex.wrapT = THREE.ClampToEdgeWrapping;

// Çilek çekirdekleri
const strawberryBump = canvasTex(256, (g, n) => {
  g.fillStyle = '#909090';
  g.fillRect(0, 0, n, n);
  for (let y = 0; y < n; y += 22) {
    for (let x = (y / 22) % 2 ? 11 : 0; x < n; x += 22) {
      g.fillStyle = '#303030';
      g.beginPath(); g.ellipse(x, y, 4, 6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e0e0e0';
      g.beginPath(); g.ellipse(x, y, 2, 3, 0, 0, Math.PI * 2); g.fill();
    }
  }
});

// Mum çizgileri
function candleTex(color) {
  return canvasTex(128, (g, n) => {
    g.fillStyle = color;
    g.fillRect(0, 0, n, n);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 14;
    for (let i = -2; i < 4; i++) {
      g.beginPath(); g.moveTo(0, i * 48); g.lineTo(n, i * 48 + 70); g.stroke();
    }
  });
}

// ---------------------------------------------------------
// Süs geometrileri
// ---------------------------------------------------------
// Yıldız uçlu krema (beze) geometrisi
function dollopGeometry() {
  const seg = 72, rings = 30;
  const pos = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const y = t * 1.0;
    const base = Math.pow(1 - t, 0.85) * (0.88 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.4)));
    const ridge = 0.2 * Math.pow(1 - t, 0.5);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const r = base * (1 + ridge * Math.cos(8 * (a + t * 1.4)));
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const DOLLOP_GEO = dollopGeometry();

// Yuvarlak uçla sıkılan damla (öpücük şekli)
function kissGeometry() {
  const pts = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const r = Math.pow(1 - t, 1.3) * (1 + 0.25 * Math.sin(Math.PI * t * 0.9)) * 0.85;
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), t * 0.95));
  }
  return new THREE.LatheGeometry(pts, 48);
}
const KISS_GEO = kissGeometry();

// Düz tabanlı süs taşı (rhinestone): taban düz, üstü yüzeyli (faset)
function gemOutline2D(kind, n = 32) {
  const pts = [];
  const push = (x, y) => pts.push([x, y]);
  if (kind === 'heart') {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      push(x / 16, (y + 2) / 16);
    }
    pts.reverse(); // diğer şekillerle aynı dönüş yönü
  } else if (kind === 'pear') {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      push(0.78 * Math.sin(t) * Math.pow(Math.sin(t / 2), 0.9), -1.05 * Math.cos(t));
    }
  } else if (kind === 'marquise') {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      push(0.6 * Math.sin(t) * Math.abs(Math.sin(t)) * 1.1, -1.1 * Math.cos(t));
    }
  } else if (kind === 'square') {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => push(x * 0.78, y * 0.78));
  } else if (kind === 'emerald') {
    const w = 0.72, h = 1.0, c = 0.24;
    [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].forEach(([x, y]) => push(x, y));
  } else if (kind === 'star') {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = i % 2 ? 0.62 : 1;
      push(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else if (kind === 'oval') {
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; push(0.72 * Math.cos(t), 1.0 * Math.sin(t)); }
  } else { // round, glitter
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2; push(Math.cos(t), Math.sin(t)); }
  }
  return pts;
}

function rhinestoneGeometry(kind) {
  const out = gemOutline2D(kind, kind === 'heart' ? 28 : 24);
  const n = out.length;
  const girdle = 0.12;                        // yan kenar kalınlığı
  const pyramid = kind === 'square';          // kare taşlar piramit gibi
  const crownH = pyramid ? 0.62 : 0.42;
  const inner = out.map(([x, y]) => [x * 0.55, y * 0.55]);
  const pos = [];
  // (x, y) → (x, h, -y) aynalama yaptığı için üçgen sırası ters çevrildi
  const tri = (a, b, c) => pos.push(...a, ...c, ...b);
  const P = ([x, y], h) => [x, h, -y];
  // taban
  for (let i = 1; i < n - 1; i++) tri(P(out[0], 0), P(out[i + 1], 0), P(out[i], 0));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // yan kenar
    tri(P(out[i], 0), P(out[i], girdle), P(out[j], girdle));
    tri(P(out[i], 0), P(out[j], girdle), P(out[j], 0));
    if (pyramid) {
      tri(P(out[i], girdle), [0, crownH, 0], P(out[j], girdle));
    } else {
      // taç yüzeyleri (iki sıra üçgen: daha çok parıltı)
      const mid = [(out[i][0] + out[j][0]) / 2 * 0.8, (out[i][1] + out[j][1]) / 2 * 0.8];
      tri(P(out[i], girdle), P(mid, crownH * 0.7), P(out[j], girdle));
      tri(P(out[i], girdle), P(inner[i], crownH), P(mid, crownH * 0.7));
      tri(P(mid, crownH * 0.7), P(inner[j], crownH), P(out[j], girdle));
      tri(P(inner[i], crownH), P(inner[j], crownH), P(mid, crownH * 0.7));
      // tabla (düz üst)
      tri([0, crownH, 0], P(inner[j], crownH), P(inner[i], crownH));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
const GEM_GEOS = {};
['oval', 'round', 'pear', 'marquise', 'emerald', 'heart', 'square', 'star', 'glitter'].forEach(k => {
  GEM_GEOS[k] = rhinestoneGeometry(k);
});

// Simli taş için pırıltılı doku
const glitterTex = canvasTex(256, (g, n) => {
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5000; i++) {
    const v = Math.random() * 255;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * n, Math.random() * n, 2, 2);
  }
}, 3);

function heartGeometry() {
  const s = makeShape('heart');
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.18, bevelSize: 0.14, bevelSegments: 6, curveSegments: 24 });
  g.center();
  return g;
}
function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.45 : 1;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 4 });
  g.center();
  return g;
}
const HEART_GEO = heartGeometry();
const STAR_GEO = starGeometry();

const strawR = t => Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - t * 0.35) * 0.62 + 0.0001;
function strawberryGeometry() {
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    pts.push(new THREE.Vector2(strawR(t), t));
  }
  return new THREE.LatheGeometry(pts, 48);
}
// Çilek çekirdekleri (yüzeye dizili)
function strawberrySeeds() {
  const geo = new THREE.SphereGeometry(0.018, 6, 4);
  geo.scale(0.7, 1.4, 0.7);
  const n = 70;
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#f2d36b', roughness: 0.4 }), n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const t = 0.12 + (i / n) * 0.8;
    const a = i * 2.4;
    const r = strawR(t) * 1.01;
    o.position.set(Math.cos(a) * r, t, Math.sin(a) * r);
    o.lookAt(Math.cos(a) * r * 3, t + 0.3, Math.sin(a) * r * 3);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  }
  return im;
}
const SEEDS = strawberrySeeds();
const STRAWBERRY_GEO = strawberryGeometry();

// Ortak malzemeler
const M = {
  cherry: new THREE.MeshPhysicalMaterial({ color: '#8f0018', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.03, sheen: 0.2, sheenColor: '#ff5060' }),
  stem: new THREE.MeshStandardMaterial({ color: '#5b4a1e', roughness: 0.7 }),
  pearl: new THREE.MeshPhysicalMaterial({ color: '#fff8f2', roughness: 0.18, clearcoat: 1, iridescence: 0.9, iridescenceIOR: 1.6, sheen: 0.5 }),
  strawberry: new THREE.MeshPhysicalMaterial({ color: '#c90d2c', roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.15, bumpMap: strawberryBump, bumpScale: 3, sheen: 0.3, sheenColor: '#ff8a9a' }),
  blueberry: new THREE.MeshPhysicalMaterial({ color: '#2b2f5c', roughness: 0.55, sheen: 1, sheenColor: '#9fb3e6', sheenRoughness: 0.5 }),
  blueberryCrown: new THREE.MeshStandardMaterial({ color: '#1a1530', roughness: 0.8 }),
  chip: new THREE.MeshPhysicalMaterial({ color: '#3a1d0e', roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#3d8a35', roughness: 0.6, side: THREE.DoubleSide }),
  gold: new THREE.MeshStandardMaterial({ color: '#f2c14e', metalness: 1, roughness: 0.22 }),
  wick: new THREE.MeshStandardMaterial({ color: '#222', roughness: 1 }),
  flame: new THREE.MeshBasicMaterial({ color: '#ff9d2e', toneMapped: false, transparent: true, opacity: 0.9 }),
  flameCore: new THREE.MeshBasicMaterial({ color: '#fff3c4', toneMapped: false }),
  glow: new THREE.SpriteMaterial({ map: canvasTex(128, (g, n) => {
    const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    gr.addColorStop(0, 'rgba(255,220,120,0.9)'); gr.addColorStop(1, 'rgba(255,160,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, n, n);
  }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
};
const matCache = {};
function cachedMat(key, make) {
  return matCache[key] || (matCache[key] = make());
}

const SPRINKLE_COLORS = ['#ff6b9a', '#ffd166', '#5ec8f2', '#7ee0a1', '#b388ff', '#ffffff'];

function rand(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Bir süsün 3D nesnesini oluştur (yerel 0,0,0 noktası krema yüzeyinde)
export function makeItem(item, bags) {
  const g = new THREE.Group();
  switch (item.type) {
    case 'cherry': {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.095, 32, 24), M.cherry);
      s.scale.set(1, 0.9, 1);
      s.position.y = 0.08;
      // sapın girdiği çukur
      const dimple = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 8), cachedMat('dimple', () => new THREE.MeshStandardMaterial({ color: '#5c0010', roughness: 0.4 })));
      dimple.position.set(0, 0.16, 0); dimple.scale.set(1, 0.4, 1);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.155, 0), new THREE.Vector3(0.01, 0.23, 0), new THREE.Vector3(0.05, 0.3, -0.02), new THREE.Vector3(0.09, 0.34, -0.03)
      ]);
      const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.007, 6), M.stem);
      g.add(s, dimple, stem);
      break;
    }
    case 'strawberry': {
      const b = new THREE.Mesh(STRAWBERRY_GEO, M.strawberry);
      const seeds = SEEDS.clone();
      const berry = new THREE.Group();
      berry.add(b, seeds);
      berry.scale.setScalar(0.17);
      g.add(berry);
      for (let i = 0; i < 7; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6), M.leaf);
        leaf.scale.set(1, 0.12, 0.38);
        const a = (i / 7) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.065, 0.012, Math.sin(a) * 0.065);
        leaf.rotation.y = -a;
        leaf.rotation.z = 0.25;
        g.add(leaf);
      }
      break;
    }
    case 'gem': {
      const gm = item.g;
      const glitter = gm.kind === 'glitter';
      const mat = cachedMat('gem' + gm.color + glitter, () => glitter
        ? new THREE.MeshPhysicalMaterial({ color: '#d9dde4', metalness: 0.9, roughness: 0.35, bumpMap: glitterTex, bumpScale: 6, roughnessMap: glitterTex, flatShading: true, envMapIntensity: 2 })
        : new THREE.MeshPhysicalMaterial({
            color: gm.color, roughness: 0.04, metalness: 0.05, flatShading: true,
            transmission: 0.3, thickness: 0.6, ior: 1.75, attenuationColor: gm.color, attenuationDistance: 0.3,
            clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 2.8, specularIntensity: 1,
            emissive: gm.color, emissiveIntensity: 0.08
          }));
      const m = new THREE.Mesh(GEM_GEOS[gm.kind], mat);
      const s = gm.size * 0.0072;
      m.scale.set(s, s * 0.9, s);
      m.rotation.y = gm.rot * 2;
      m.position.y = 0.003;
      // taşın altına hafif batmış krema halkası etkisi: gölge zaten var
      g.add(m);
      break;
    }
    case 'pearl': {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), M.pearl);
      p.position.y = 0.036;
      g.add(p);
      break;
    }
    case 'candle': {
      const colors = ['#8fd3ff', '#ffb3c7', '#b8f0a8', '#ffe08a'];
      const c = colors[item.c % colors.length];
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 24),
        cachedMat('candle' + c, () => new THREE.MeshPhysicalMaterial({ map: candleTex(c), roughness: 0.35, clearcoat: 0.4 })));
      body.position.y = 0.17;
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6), M.wick);
      wick.position.y = 0.36;
      const flame = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), M.flame);
      outer.scale.set(1, 2.4, 1);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), M.flameCore);
      core.scale.set(1, 2, 1); core.position.y = -0.012;
      const glow = new THREE.Sprite(M.glow);
      glow.scale.setScalar(0.22);
      flame.add(outer, core, glow);
      flame.position.y = 0.42;
      flame.userData.flame = true;
      g.add(body, wick, flame);
      break;
    }
    case 'heart': {
      const col = item.r > 0.5 ? '#ff3f78' : '#ff8fb3';
      const m = new THREE.Mesh(HEART_GEO, cachedMat('heart' + col, () => new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 1 })));
      m.scale.setScalar(0.07 + item.r * 0.03);
      m.rotation.x = -Math.PI / 2 + 0.35;
      m.rotation.z = (item.r - 0.5) * 1.2;
      m.position.y = 0.035;
      g.add(m);
      break;
    }
    case 'star': {
      const m = new THREE.Mesh(STAR_GEO, M.gold);
      m.scale.setScalar(0.075 + item.r * 0.03);
      m.rotation.x = -Math.PI / 2 + 0.3;
      m.rotation.z = item.r * 3;
      m.position.y = 0.02;
      g.add(m);
      break;
    }
    case 'sprinkles': {
      // dağınık serpme: geniş alana rastgele saçılmış, farklı boy ve açılarda
      const geo = new THREE.CapsuleGeometry(0.011, 0.05, 4, 8);
      const n = 34;
      const im = new THREE.InstancedMesh(geo, cachedMat('sprinkle', () => new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.6 })), n);
      const o = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const a = rand(item.seed + i) * Math.PI * 2;
        // birkaçı merkeze yakın, çoğu dışarı doğru saçılmış
        const d = 0.04 + Math.pow(rand(item.seed + i + 40), 0.7) * 0.42;
        const len = 0.7 + rand(item.seed + i + 120) * 0.6;
        o.position.set(Math.cos(a) * d, 0.011, Math.sin(a) * d);
        o.rotation.set(Math.PI / 2 + (rand(item.seed + i + 160) - 0.5) * 0.5, 0, rand(item.seed + i + 80) * Math.PI * 2);
        o.scale.set(1, len, 1);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, col.set(SPRINKLE_COLORS[Math.floor(rand(item.seed + i + 200) * SPRINKLE_COLORS.length)]));
      }
      im.userData.sprinkles = true;
      g.add(im);
      break;
    }
    case 'blueberry': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.048, 32, 24), M.blueberry);
      b.scale.set(1, 0.88, 1);
      b.position.y = 0.04;
      // üstteki taç
      const crown = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.005, 6, 5), M.blueberryCrown);
      crown.rotation.x = Math.PI / 2;
      crown.position.y = 0.081;
      g.add(b, crown);
      g.rotation.z = (rand(item.x * 50) - 0.5) * 0.8;
      break;
    }
    case 'chip': {
      const geo = new THREE.CylinderGeometry(0.004, 0.04, 0.05, 32, 4);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) + 0.025;
        const k = 1 + 0.6 * Math.pow(1 - y / 0.05, 3); // tabanı biraz yayvan
        p.setX(i, p.getX(i) * (y < 0.004 ? 1 : k * 0.8));
        p.setZ(i, p.getZ(i) * (y < 0.004 ? 1 : k * 0.8));
        // ucu hafif kıvrık
        p.setX(i, p.getX(i) + Math.pow(y / 0.05, 3) * 0.008);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, M.chip);
      m.position.y = 0.024;
      m.rotation.y = rand(item.x * 33) * 6;
      g.add(m);
      break;
    }
    case 'line': {
      const [, mid] = bags[item.color].color;
      const mat = cachedMat('dollop' + item.color, () => new THREE.MeshPhysicalMaterial({
        color: mid, roughness: 0.5, sheen: 0.15, sheenColor: '#ffffff', bumpMap: creamBump, bumpScale: 1.2
      }));
      const r = 0.017 * item.size;
      const pts = item.pts.map(([x, z]) => new THREE.Vector3(x, r * 0.75, z));
      if (pts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 4), r, 12), mat);
        tube.scale.y = 1;
        g.add(tube);
      }
      // yuvarlak uçlar
      [pts[0], pts[pts.length - 1]].forEach(p => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
        cap.position.copy(p);
        g.add(cap);
      });
      break;
    }
    case 'dollop': {
      const [, mid] = bags[item.color].color;
      if (item.tip === 'round') {
        const m = new THREE.Mesh(KISS_GEO, cachedMat('dollop' + item.color, () => new THREE.MeshPhysicalMaterial({
          color: mid, roughness: 0.5, sheen: 0.15, sheenColor: '#ffffff', bumpMap: creamBump, bumpScale: 1.2
        })));
        const s = 0.075 * item.size;
        m.scale.set(s, s * 1.1, s);
        g.add(m);
        break;
      }
      const m = new THREE.Mesh(DOLLOP_GEO, cachedMat('dollop' + item.color, () => new THREE.MeshPhysicalMaterial({
        color: mid, roughness: 0.5, sheen: 0.15, sheenColor: '#ffffff', bumpMap: creamBump, bumpScale: 1.2
      })));
      const s = 0.1 * item.size;
      m.scale.set(s, s * 1.55, s);
      m.rotation.y = rand(item.x * 100 + item.z * 37) * 3;
      g.add(m);
      break;
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ---------------------------------------------------------
// Sahne
// ---------------------------------------------------------
// Yazı çizgisinin ortası (dilimlerken hangi parçada kalacağını bulmak için)
function lineCenter(pts) {
  const n = pts.length;
  return { x: pts.reduce((a, p) => a + p[0], 0) / n, z: pts.reduce((a, p) => a + p[1], 0) / n };
}

export class CakeScene {
  constructor(container, bags) {
    this.bags = bags;
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.canvas = this.renderer.domElement;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;

    // Kamera: üst yüzey bize dönük
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    const elev = THREE.MathUtils.degToRad(40), dist = 6.0;
    this.elev = elev;
    this.view = { x: 0, y: 0.5, z: 0, dist };        // kameranın şu anki bakışı
    this.viewGoal = { ...this.view };                // yavaşça gideceği bakış
    this.placeCamera();

    // Işıklar
    const hemi = new THREE.HemisphereLight('#ffffff', '#c9a7b3', 0.45);
    const key = new THREE.DirectionalLight('#fff3ea', 2.4);
    key.position.set(-3, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -2.4;
    key.shadow.camera.right = key.shadow.camera.top = 2.4;
    key.shadow.radius = 6;
    key.shadow.blurSamples = 16;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight('#ffe3ee', 1.1);
    rim.position.set(4, 3, -3);
    // stüdyo dolgu ışığı (sağ önden, yumuşak)
    const fill = new THREE.DirectionalLight('#fff8f2', 0.6);
    fill.position.set(4, 2.5, 5);
    this.scene.add(hemi, key, rim, fill);

    // Zemin: sadece gölge düşsün (sayfanın pötikaresi görünsün)
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.22 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Tüm kek grubu (altlık + kek + süsler)
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.root.add(this.makeStand());

    this.cakeGroup = new THREE.Group();
    this.cakeGroup.position.y = BOARD_Y;
    this.root.add(this.cakeGroup);
    this.decoGroup = new THREE.Group();
    this.cakeGroup.add(this.decoGroup);

    this.raycaster = new THREE.Raycaster();
    this.anim = null;
    this.celebrating = false;
    this.clock = new THREE.Clock();
    this.itemObjs = [];
    this.cakeMeshes = [];
    this.tiers = TIER_SETS[1];
    this.slice = null;

    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // Kekin toplam yüksekliği (tüm katlar)
  get cakeHeight() { return this.tiers.reduce((sum, t) => sum + t.h + BEVEL, 0); }
  get topY() { return BOARD_Y + this.cakeHeight; }

  placeCamera() {
    const v = this.view;
    this.camera.position.set(v.x, Math.sin(this.elev) * v.dist + v.y + 0.05, v.z + Math.cos(this.elev) * v.dist);
    this.camera.lookAt(v.x, v.y, v.z);
    this.camera.updateMatrixWorld();
  }
  // Katlı kekler ekrana sığsın diye kamera geri çekilir
  cakeView() {
    const extra = this.cakeHeight - (CAKE_H + BEVEL);
    return { x: 0, y: 0.5 + extra * 0.5, z: 0, dist: 6 + extra * 1.5 };
  }

  // Cilalı, oymalı gümüş ayaklı kek standı
  makeStand() {
    const g = new THREE.Group();
    const metal = new THREE.MeshPhysicalMaterial({
      color: '#eef0f3', metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1,
      bumpMap: boardBump, bumpScale: 3, envMapIntensity: 2.6
    });
    const metalPlain = new THREE.MeshPhysicalMaterial({
      color: '#eef0f3', metalness: 1, roughness: 0.18, clearcoat: 0.6, envMapIntensity: 2.6,
      bumpMap: engraveBump, bumpScale: 2.5
    });

    // tırtıklı tabla
    const s = new THREE.Shape();
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      if (i === 0) s.moveTo(Math.cos(a0) * PLATE_R, Math.sin(a0) * PLATE_R);
      s.quadraticCurveTo(Math.cos(am) * PLATE_R * 1.06, Math.sin(am) * PLATE_R * 1.06, Math.cos(a1) * PLATE_R, Math.sin(a1) * PLATE_R);
    }
    const geo = new THREE.ExtrudeGeometry(s, { depth: PLATE_T - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.014, bevelSegments: 3, curveSegments: 6 });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, STAND_H + 0.01, 0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (PLATE_R * 2.15) + 0.5, uv.getY(i) / (PLATE_R * 2.15) + 0.5);
    const plate = new THREE.Mesh(geo, metal);

    // ayak: vazo profili (alttan üste)
    const prof = [
      [0.0, 0.0], [0.62, 0.0], [0.64, 0.015], [0.62, 0.035], [0.5, 0.05], [0.36, 0.075], [0.24, 0.1],
      [0.15, 0.13], [0.11, 0.16], [0.1, 0.19], [0.13, 0.21], [0.1, 0.23], [0.11, 0.26], [0.22, 0.29], [0.34, 0.305], [0.0, 0.305]
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const foot = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), metalPlain);

    g.add(plate, foot);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // kekin altında yumuşak temas gölgesi (ortam kapanması etkisi)
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), new THREE.MeshBasicMaterial({
      map: aoTex, transparent: true, depthWrite: false, toneMapped: false
    }));
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = BOARD_Y + 0.002;
    g.add(ao);
    return g;
  }

  setCake(shape, colors, tierCount = 1) {
    this.clearSlice();
    this.shape = shape;
    this.colors = colors;
    this.tiers = TIER_SETS[tierCount];
    this.cakeMeshes.forEach(m => { this.cakeGroup.remove(m); m.geometry.dispose(); });
    const [light, mid] = colors;
    if (!this.cakeMat) {
      this.cakeMat = new THREE.MeshPhysicalMaterial({
        roughness: 0.55, roughnessMap: creamBump, sheen: 0.06, bumpMap: creamBump, bumpScale: 4, clearcoat: 0.05
      });
      // yan yüzey: daha pürüzsüz, hafif spatula izi
      this.sideMat = new THREE.MeshPhysicalMaterial({
        roughness: 0.5, sheen: 0.06, bumpMap: sideBump, bumpScale: 1.6, clearcoat: 0.05
      });
    }
    this.sideMat.color.set(mid);
    this.sideMat.sheenColor.set(light);
    this.cakeMat.color.set(mid);
    this.cakeMat.sheenColor.set(light);

    let y = 0;
    this.cakeMeshes = this.tiers.map(t => {
      const geo = new THREE.ExtrudeGeometry(makeShape(shape), {
        depth: t.h - BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL * 0.8,
        bevelSegments: 4, curveSegments: 128, steps: 1
      });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, BEVEL + y, 0);
      geo.scale(t.s, 1, t.s);
      y += t.h + BEVEL;
      const mesh = new THREE.Mesh(geo, [this.cakeMat, this.sideMat]);
      mesh.castShadow = mesh.receiveShadow = true;
      this.cakeGroup.add(mesh);
      return mesh;
    });
    this.viewGoal = this.cakeView();
  }

  // (x, z) noktasındaki krema yüzeyinin yüksekliği (hangi kata denk geliyorsa)
  surfaceY(x, z) {
    let y = 0, best = 0;
    for (const t of this.tiers) {
      y += t.h + BEVEL;
      if (insideShape(this.shape, x / t.s, z / t.s)) best = y - 0.004;
    }
    return best;
  }

  // Süsleri yeniden kur
  setItems(items) {
    this.decoGroup.clear();
    this.itemObjs = [];
    items.forEach((it, i) => {
      const obj = makeItem(it, this.bags);
      obj.position.set(it.x, it.y || 0, it.z);
      if (it.pts) obj.userData.center = lineCenter(it.pts);
      obj.userData.baseY = it.y || 0;
      obj.userData.index = i;
      if (it.fresh === 'fall') obj.userData.fall = 0;
      if (it.fresh === 'squeeze') obj.userData.grow = 0;
      this.decoGroup.add(obj);
      this.itemObjs.push(obj);
      delete it.fresh;
    });
  }

  // Tek bir süsü yenile (yazı yazarken her harekette)
  updateItem(i, item) {
    const old = this.itemObjs[i];
    if (old) this.decoGroup.remove(old);
    const obj = makeItem(item, this.bags);
    obj.position.set(item.x, item.y || 0, item.z);
    if (item.pts) obj.userData.center = lineCenter(item.pts);
    obj.userData.baseY = item.y || 0;
    obj.userData.index = i;
    this.decoGroup.add(obj);
    this.itemObjs[i] = obj;
  }

  // Süsü bırakacağımız yer: kremanın/süsün üstü ya da kekin yüzeyi.
  // base: o noktadaki kek yüzeyinin yüksekliği, y: süsün oturacağı yükseklik
  pickSurface(clientX, clientY, margin = 0.04) {
    this.setRay(clientX, clientY);
    const cakeHit = this.raycaster.intersectObjects(this.cakeMeshes)[0];
    const hits = this.raycaster.intersectObjects(this.itemObjs, true);
    for (const h of hits) {
      if (cakeHit && h.distance > cakeHit.distance) break; // üst katın arkasında kalıyor
      // sadece yukarı bakan yüzeylere otur (yanlardan değil)
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null;
      if (n && n.y < 0.25) continue;
      const local = this.decoGroup.worldToLocal(h.point.clone());
      if (!insideShape(this.shape, local.x, local.z, 0)) continue;
      const base = this.surfaceY(local.x, local.z);
      return { x: local.x, z: local.z, base, y: Math.max(base, local.y - 0.012) };
    }
    return this.pickTop(clientX, clientY, margin);
  }

  // Ekran noktasını kekin (herhangi bir katın) üst yüzeyine çevir
  pickTop(clientX, clientY, margin = 0.04) {
    this.setRay(clientX, clientY);
    const h = this.raycaster.intersectObjects(this.cakeMeshes)[0];
    if (!h || h.face.normal.y < 0.7) return null;
    const { x, z } = this.decoGroup.worldToLocal(h.point.clone());
    const i = this.cakeMeshes.indexOf(h.object), t = this.tiers[i], up = this.tiers[i + 1];
    if (!insideShape(this.shape, x / t.s, z / t.s, margin / t.s)) return null;
    // üst katın dibine fazla yaklaşma
    if (up && insideShape(this.shape, x / (up.s + margin), z / (up.s + margin))) return null;
    const y = this.surfaceY(x, z);
    return { x, z, y, base: y };
  }
  pickItem(clientX, clientY) {
    this.setRay(clientX, clientY);
    const cakeHit = this.raycaster.intersectObjects(this.cakeMeshes)[0];
    const hit = this.raycaster.intersectObjects(this.itemObjs, true)[0];
    if (!hit || (cakeHit && cakeHit.distance < hit.distance - 0.03)) return -1;
    let o = hit.object;
    while (o && o.userData.index === undefined) o = o.parent;
    return o ? o.userData.index : -1;
  }
  setRay(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(v, this.camera);
  }
  // Kekin üstünde 1 birimin ekranda kaç piksel olduğu
  pixelsPerUnit() {
    const r = this.canvas.getBoundingClientRect();
    const a = new THREE.Vector3(-0.5, this.topY, 0).project(this.camera);
    const b = new THREE.Vector3(0.5, this.topY, 0).project(this.camera);
    return ((b.x - a.x) / 2) * r.width;
  }

  // Animasyonlar
  drop() { this.anim = { type: 'drop', t: 0 }; }
  pop() { this.anim = { type: 'pop', t: 0 }; }
  celebrate(on) {
    this.celebrating = on;
    this.spin = 0;
    if (!on) this.root.rotation.y = 0;
  }

  // ---- Dilimleme ----
  // Keki iki parçaya ayırır, bıçak keser, dilim servis tabağına gider
  startSlice(flavor) {
    this.clearSlice();
    this.finishFalls();
    this.celebrating = false;
    this.spin = 0;
    const half = THREE.MathUtils.degToRad(27), mid = Math.PI / 2; // öne bakan dilim
    const a0 = mid - half, a1 = mid + half;
    const mats = [this.cakeMat, this.sideMat, cutMaterial(flavor, this.colors)];
    const wedge = new THREE.Group(), rest = new THREE.Group();
    const outline = shapePoints(this.shape);
    let y = 0;
    for (const t of this.tiers) {
      const h = t.h + BEVEL;
      wedge.add(new THREE.Mesh(sectorGeometry(outline, t.s, y, h, a0, a1, BEVEL), mats));
      rest.add(new THREE.Mesh(sectorGeometry(outline, t.s, y, h, a1, a0 + Math.PI * 2, BEVEL), mats));
      y += h;
    }
    [wedge, rest].forEach(g => g.children.forEach(m => { m.castShadow = m.receiveShadow = true; }));
    // dilimin üstündeki süsler dilimle birlikte gitsin
    const moved = this.itemObjs.filter(o => {
      const p = o.userData.center || o.position;
      const a = Math.atan2(p.z, p.x);
      return a > a0 && a < a1;
    });
    const knife = makeKnife(), plate = makeDessertPlate();
    knife.visible = false;
    plate.position.set(0.95, 0, 1.75);
    plate.scale.setScalar(0.001);
    this.root.add(plate, knife);
    // kesmeden önce kek kısa yoldan öne döner
    const full = Math.PI * 2, r = this.root.rotation;
    r.y -= Math.round(r.y / full) * full;
    this.slice = { t: 0, turn: r.y, a0, a1, wedge, rest, moved, knife, plate, cut: false, mat: mats[2], cues: {} };
    const v = this.cakeView();
    this.viewGoal = { x: 0.25, y: v.y - 0.12, z: 0.45, dist: v.dist + 0.9 };
  }

  clearSlice() {
    const s = this.slice;
    if (!s) return;
    this.slice = null;
    this.root.remove(s.plate, s.knife);
    if (s.cut) {
      s.moved.forEach(o => this.decoGroup.add(o));
      this.cakeGroup.remove(s.wedge, s.rest);
      this.cakeMeshes.forEach(m => { m.visible = true; });
    }
    [...s.wedge.children, ...s.rest.children].forEach(m => m.geometry.dispose());
    s.mat.dispose();
    this.viewGoal = this.cakeView();
  }

  tickSlice(dt) {
    const s = this.slice;
    s.t += dt;
    const t = s.t, ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    const cue = (name, at) => { if (t >= at && !s.cues[name]) { s.cues[name] = true; this.onSlice?.(name); } };
    cue('cut1', 0.75); cue('cut2', 2.05); cue('serve', 3.1); cue('done', 4.9);
    if (t < 0.45) this.root.rotation.y = s.turn * (1 - ease(t / 0.4));
    s.plate.scale.setScalar(Math.max(0.001, ease(t / 0.6)));

    // iki kesik: bıçak iner, kalkar
    const cutting = [[0.4, s.a0], [1.7, s.a1]].find(([st]) => t >= st && t < st + 1.25);
    s.knife.visible = !!cutting;
    if (cutting) {
      const k = (t - cutting[0]) / 1.25, H = this.cakeHeight;
      const down = k < 0.6 ? ease(k / 0.6) : 1 - ease((k - 0.6) / 0.4);
      s.knife.rotation.y = -cutting[1];
      s.knife.position.set(0, BOARD_Y + 0.01 + (1 - down) * (H + 0.7), 0);
      s.knife.translateX(Math.sin(k * 16) * 0.05);
    }
    if (t >= 1.15 && !s.cut) {
      s.cut = true;
      this.cakeMeshes.forEach(m => { m.visible = false; });
      this.cakeGroup.add(s.wedge, s.rest);
      s.moved.forEach(o => s.wedge.add(o));
    }
    if (s.cut) {
      // dilim öne çıkar, tabağa doğru döner ve oturur
      const out = ease((t - 3.0) / 0.8), go = ease((t - 3.6) / 1.3), end = s.plate.position;
      const phi = -1.75 * go;
      // tabağa oturunca dilimin ortası tabağın ortasında olsun
      const c = 0.52, ex = end.x - Math.sin(phi) * c, ez = end.z - Math.cos(phi) * c;
      const lift = Math.sin(go * Math.PI) * 0.35 + Math.sin(out * Math.PI) * 0.04;
      s.wedge.rotation.y = phi;
      s.wedge.position.set(ex * go, lift + (0.025 - BOARD_Y) * go, out * 0.75 * (1 - go) + ez * go);
    }
  }

  // Yarım kalmış düşme/sıkma animasyonlarını bitir
  finishFalls() {
    this.itemObjs.forEach(o => {
      if (o.userData.fall !== undefined) { delete o.userData.fall; o.position.y = o.userData.baseY; }
      if (o.userData.grow !== undefined) { delete o.userData.grow; o.scale.set(1, 1, 1); }
    });
  }

  // O anki sahnenin saydam arka planlı fotoğrafı
  capture() {
    this.renderer.render(this.scene, this.camera);
    const c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    return c;
  }

  // ---- 360° çevirme ----
  get canTurn() { return !this.slice || this.slice.t > 4.9; }
  turn(rad) {
    if (!this.canTurn) return;
    this.celebrating = false;
    this.root.rotation.y += rad;
    this.root.updateMatrixWorld(true);
  }
  // Bu ekran noktasında kek ya da süs var mı?
  hitsCake(clientX, clientY) {
    this.setRay(clientX, clientY);
    return this.raycaster.intersectObjects([...this.cakeMeshes, ...this.itemObjs], true).length > 0;
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // dar ekranda (telefon) kek yanlardan kesilmesin
    const need = 0.95, half = Math.tan(THREE.MathUtils.degToRad(15));
    this.camera.fov = w / h < need ? 2 * THREE.MathUtils.radToDeg(Math.atan((half * need) / (w / h))) : 30;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera); // boyut değişince bir an boş görünmesin
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;

    // kek düşüşü / zıplama
    if (this.anim) {
      const a = this.anim;
      a.t += dt;
      if (a.type === 'drop') {
        const T = 1.0, t = Math.min(a.t / T, 1);
        let y;
        if (t < 0.55) y = 4 * (1 - Math.pow(t / 0.55, 2));
        else { const k = (t - 0.55) / 0.45; y = Math.abs(Math.sin(k * Math.PI * 2)) * 0.25 * (1 - k); }
        this.cakeGroup.position.y = BOARD_Y + y;
        const squash = t > 0.55 && t < 0.7 ? 1 - Math.sin(((t - 0.55) / 0.15) * Math.PI) * 0.08 : 1;
        this.cakeGroup.scale.set(2 - squash, squash, 2 - squash);
        if (t >= 1) { this.anim = null; this.cakeGroup.position.y = BOARD_Y; this.cakeGroup.scale.set(1, 1, 1); }
      } else if (a.type === 'pop') {
        const t = Math.min(a.t / 0.45, 1);
        const s = 1 - Math.sin(t * Math.PI) * 0.08 * (1 - t);
        this.cakeGroup.scale.set(2 - s, s, 2 - s);
        if (t >= 1) { this.anim = null; this.cakeGroup.scale.set(1, 1, 1); }
      }
    }

    // süslerin düşüşü ve kremanın sıkılması
    for (const o of this.itemObjs) {
      if (o.userData.fall !== undefined) {
        o.userData.fall += dt / 0.45;
        const t = Math.min(o.userData.fall, 1);
        o.position.y = (o.userData.baseY || 0) + (t < 0.7 ? 0.6 * (1 - Math.pow(t / 0.7, 2)) : Math.sin(((t - 0.7) / 0.3) * Math.PI) * 0.03);
        if (t >= 1) { delete o.userData.fall; o.position.y = o.userData.baseY || 0; }
      }
      if (o.userData.grow !== undefined) {
        o.userData.grow += dt / 0.22;
        const t = Math.min(o.userData.grow, 1);
        const e = 1 - Math.pow(1 - t, 3);
        o.scale.set(0.6 + 0.4 * e, e * (1 + Math.sin(t * Math.PI) * 0.12), 0.6 + 0.4 * e);
        if (t >= 1) { delete o.userData.grow; o.scale.set(1, 1, 1); }
      }
      o.traverse(c => {
        if (c.userData.flame) {
          c.scale.set(1 + Math.sin(time * 23 + o.id) * 0.06, 1 + Math.sin(time * 17 + o.id) * 0.12, 1);
          c.rotation.z = Math.sin(time * 9 + o.id) * 0.08;
        }
      });
    }

    if (this.celebrating) this.root.rotation.y += dt * 0.5;
    if (this.slice) this.tickSlice(dt);
    // düğme/ok tuşu basılıyken döner; bırakınca yavaşlayarak durur
    if (this.turnDir) this.spin = (this.spin || 0) + (this.turnDir * 1.5 - (this.spin || 0)) * (1 - Math.exp(-dt * 8));
    else if (this.spin && !this.grabbed) this.spin *= Math.exp(-dt * 4);
    if (this.spin && !this.grabbed) {
      if (Math.abs(this.spin) < 0.01) this.spin = 0;
      else { this.turn(this.spin * dt); this.onTurn?.(); }
    }

    // kamera yumuşakça hedef bakışa gitsin
    const k = 1 - Math.exp(-dt * 4);
    for (const key in this.view) this.view[key] += (this.viewGoal[key] - this.view[key]) * k;
    this.placeCamera();

    this.renderer.render(this.scene, this.camera);
  }

  // Süsler için küçük 3D fotoğraf çekici (sepetler ve sürüklenen süs)
  initSnap() {
    if (this.snapRenderer) return;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(2);
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 0.95;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    sc.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    sc.environmentIntensity = 0.6;
    const key = new THREE.DirectionalLight('#fff3ea', 2.2);
    key.position.set(-2, 5, 4);
    const fill = new THREE.DirectionalLight('#ffeef4', 0.8);
    fill.position.set(3, 2, 3);
    sc.add(new THREE.HemisphereLight('#ffffff', '#c9a7b3', 0.5), key, fill);
    this.snapRenderer = r;
    this.snapScene = sc;
  }

  snap(group, camera, w, h) {
    this.initSnap();
    this.snapRenderer.setSize(w, h, false);
    this.snapScene.add(group);
    this.snapRenderer.render(this.snapScene, camera);
    const url = this.snapRenderer.domElement.toDataURL();
    this.snapScene.remove(group);
    return url;
  }

  // Sepetin içindeki yığın: items = [{...süs, x, y, z}]
  basketImage(items, w = 300, h = 160) {
    const g = new THREE.Group();
    items.forEach(it => {
      const o = makeItem(it, this.bags);
      o.position.set(it.x, it.y || 0, it.z);
      if (it.tilt) { o.rotation.x = it.tilt[0]; o.rotation.z = it.tilt[1]; }
      g.add(o);
    });
    const cam = new THREE.PerspectiveCamera(24, w / h, 0.05, 20);
    cam.position.set(0, 0.36, 0.98);
    cam.lookAt(0, 0.04, 0);
    return this.snap(g, cam, w, h);
  }

  // Sürüklenen tek süsün görüntüsü; ox/oy: süsün taban noktasının resimdeki yeri (0..1)
  itemImage(item, size = 160) {
    const g = new THREE.Group();
    g.add(makeItem({ ...item, x: 0, z: 0 }, this.bags));
    const half = 0.25;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 20);
    const dir = new THREE.Vector3().subVectors(this.camera.position, new THREE.Vector3(this.view.x, this.view.y, this.view.z)).normalize();
    cam.position.copy(dir.multiplyScalar(5).add(new THREE.Vector3(0, 0.12, 0)));
    cam.lookAt(0, 0.12, 0);
    cam.updateMatrixWorld();
    const p = new THREE.Vector3(0, 0, 0).project(cam);
    const url = this.snap(g, cam, size, size);
    return { url, ox: (p.x + 1) / 2, oy: (1 - p.y) / 2, units: half * 2 };
  }

  // Şekil seçim panelindeki küçük önizleme (ayrı küçük bir çizici ile)
  thumbnail(shape, colors, w = 150, h = 120) {
    if (!this.thumbRenderer) {
      this.thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.thumbRenderer.setPixelRatio(2);
      this.thumbRenderer.setSize(w, h, false);
      this.thumbRenderer.toneMapping = THREE.NeutralToneMapping;
      this.thumbRenderer.toneMappingExposure = 0.92;
      this.thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
      this.thumbScene = new THREE.Scene();
      const pm = new THREE.PMREMGenerator(this.thumbRenderer);
      this.thumbScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.thumbScene.environmentIntensity = 0.45;
      const key = new THREE.DirectionalLight('#fff3ea', 2.4);
      key.position.set(-3, 6, 4);
      this.thumbScene.add(new THREE.HemisphereLight('#ffffff', '#c9a7b3', 0.45), key);
      this.thumbScene.add(this.makeStand());
    }
    const geo = new THREE.ExtrudeGeometry(makeShape(shape), {
      depth: CAKE_H - BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL * 0.9, bevelSegments: 6, curveSegments: 64
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, BEVEL + BOARD_Y, 0);
    const mat = new THREE.MeshPhysicalMaterial({ color: colors[1], sheen: 0.06, sheenColor: colors[0], roughness: 0.55, bumpMap: creamBump, bumpScale: 4 });
    const mesh = new THREE.Mesh(geo, mat);
    this.thumbScene.add(mesh);
    const cam = this.camera.clone();
    cam.position.set(0, Math.sin(this.elev) * 6 + 0.55, Math.cos(this.elev) * 6);
    cam.lookAt(0, 0.5, 0);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    this.thumbRenderer.render(this.thumbScene, cam);
    const url = this.thumbRenderer.domElement.toDataURL();
    this.thumbScene.remove(mesh);
    geo.dispose(); mat.dispose();
    return url;
  }
}
