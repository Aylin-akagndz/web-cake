/* =========================================================
   Kek dilimleme: katlı kek parçaları, iç tat dokusu, bıçak ve servis tabağı
   ========================================================= */
import * as THREE from 'three';

// Katlar: s = ölçek (alt kat 1), h = yükseklik
export const TIER_SETS = {
  1: [{ s: 1, h: 0.8 }],
  2: [{ s: 1, h: 0.6 }, { s: 0.64, h: 0.52 }],
  3: [{ s: 1, h: 0.52 }, { s: 0.7, h: 0.46 }, { s: 0.42, h: 0.42 }]
};

// İç tatlar: pandispanya rengi, koyu/açık kırıntı, ara krema, varsa meyve parçası
export const FLAVORS = {
  vanilla:    { name: 'Vanilyalı',  sponge: '#efcf8c', dark: '#cf9f52', light: '#fbe9ba', cream: '#fff8ec', fruit: '#d8213f', raw: '#f3dda2', baked: '#d79a4b' },
  chocolate:  { name: 'Çikolatalı', sponge: '#5a301b', dark: '#331608', light: '#7d4a2e', cream: '#f3dcc0', fruit: null,      raw: '#7a4a30', baked: '#4a2615' },
  redvelvet:  { name: 'Kırmızı kadife', sponge: '#a51c2b', dark: '#700d19', light: '#c9404c', cream: '#fffaf2', fruit: null,  raw: '#c23545', baked: '#8c1a26' },
  strawberry: { name: 'Çilekli',    sponge: '#f3a3b0', dark: '#d9707f', light: '#ffd0d6', cream: '#fff6f3', fruit: '#d8213f', raw: '#f9bcc6', baked: '#dd8f86' }
};

const texCache = {};

// Kesit dokusu. u: merkezden kenara, v: alttan üste
function cutTexture(flavorKey, frosting) {
  const key = flavorKey + frosting.join();
  if (texCache[key]) return texCache[key];
  const f = FLAVORS[flavorKey];
  const W = 1024, H = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const col = mk(), bump = mk();
  const g = col.getContext('2d'), b = bump.getContext('2d');

  g.fillStyle = f.sponge; g.fillRect(0, 0, W, H);
  b.fillStyle = '#909090'; b.fillRect(0, 0, W, H);
  // kırıntılar ve hava kabarcıkları
  for (let i = 0; i < 15000; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 0.6 + Math.random() * 2.4;
    g.globalAlpha = 0.16 + Math.random() * 0.3;
    g.fillStyle = Math.random() < 0.5 ? f.dark : f.light;
    g.beginPath(); g.ellipse(x, y, r * 1.4, r, Math.random() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 1.2 + Math.random() * 3.6;
    g.globalAlpha = 0.5; g.fillStyle = f.dark;
    g.beginPath(); g.ellipse(x, y, r * 1.3, r, 0, 0, 7); g.fill();
    b.globalAlpha = 0.8; b.fillStyle = '#303030';
    b.beginPath(); b.ellipse(x, y, r * 1.3, r, 0, 0, 7); b.fill();
  }
  g.globalAlpha = b.globalAlpha = 1;

  // dalgalı kenarlı yatay krema bandı
  const band = (y, h, color) => {
    [[g, color], [b, '#c8c8c8']].forEach(([c, fill]) => {
      c.fillStyle = fill;
      c.beginPath(); c.moveTo(0, y);
      for (let x = 0; x <= W; x += 16) c.lineTo(x, y + Math.sin(x * 0.021 + y) * 3 + Math.sin(x * 0.067) * 2);
      for (let x = W; x >= 0; x -= 16) c.lineTo(x, y + h + Math.sin(x * 0.026 + y * 2) * 3 + Math.sin(x * 0.059) * 2);
      c.closePath(); c.fill();
    });
  };
  const top = 34, layer = (H - top) / 3;
  for (let k = 1; k <= 2; k++) {
    const y = top + layer * k - 20;
    band(y, 38, f.cream);
    if (f.fruit) for (let i = 0; i < 15; i++) {
      const x = 30 + i * 66 + Math.random() * 26, r = 11 + Math.random() * 5;
      g.fillStyle = f.fruit;
      g.beginPath(); g.ellipse(x, y + 19, r * 1.3, r, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,190,195,.75)';
      g.beginPath(); g.ellipse(x, y + 19, r * 0.55, r * 0.4, 0, 0, 7); g.fill();
    }
  }
  // dış kaplama: üstte ve dış kenarda
  g.fillStyle = frosting[1]; b.fillStyle = '#d0d0d0';
  [g, b].forEach(c => { c.fillRect(0, 0, W, top); c.fillRect(W * 0.955, 0, W * 0.045, H); });

  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const bumpMap = new THREE.CanvasTexture(bump);
  return (texCache[key] = { map, bumpMap });
}

export function cutMaterial(flavor, frosting) {
  const t = cutTexture(flavor, frosting);
  return new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.bumpMap, bumpScale: 5, roughness: 0.92, side: THREE.DoubleSide });
}

// a0 ile a1 açıları arasındaki kek parçası (açılar xz düzleminde).
// Gruplar: 0 üst, 1 dış yan, 2 kesit
export function sectorGeometry(outline, scale, y0, h, a0, a1, bevel) {
  const ring = outline.map(p => ({ x: p.x * scale, z: -p.y * scale }));
  const hitAt = ang => {
    const dx = Math.cos(ang), dz = Math.sin(ang);
    let best = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const ex = b.x - a.x, ez = b.z - a.z, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (a.x * ez - a.z * ex) / den, u = (a.x * dz - a.z * dx) / den;
      if (t > best && u >= -1e-6 && u <= 1 + 1e-6) best = t;
    }
    return { x: dx * best, z: dz * best };
  };
  const steps = Math.max(8, Math.ceil(((a1 - a0) / (Math.PI * 2)) * 240));
  const pts = [];
  for (let i = 0; i <= steps; i++) pts.push(hitAt(a0 + ((a1 - a0) * i) / steps));

  const normals = pts.map((p, i) => {
    const q = pts[Math.max(0, i - 1)], r = pts[Math.min(steps, i + 1)];
    const tx = r.x - q.x, tz = r.z - q.z, l = Math.hypot(tx, tz) || 1;
    return { x: tz / l, z: -tx / l };
  });
  const out = pts.map((p, i) => ({ x: p.x + normals[i].x * bevel * 0.8, z: p.z + normals[i].z * bevel * 0.8 }));

  const pos = [], nor = [], uv = [], geo = new THREE.BufferGeometry();
  const tri = (A, B, C) => [A, B, C].forEach(v => { pos.push(...v.p); nor.push(...v.n); uv.push(...v.t); });
  const yT = y0 + h, yS = yT - bevel;

  // üst ve alt yüz
  const cap = (y, ny, src) => {
    const V = p => ({ p: [p.x, y, p.z], n: [0, ny, 0], t: [p.x, -p.z] });
    const O = V({ x: 0, z: 0 });
    for (let i = 0; i < steps; i++) ny > 0 ? tri(O, V(src[i + 1]), V(src[i])) : tri(O, V(src[i]), V(src[i + 1]));
  };
  cap(yT, 1, pts);
  const nTop = pos.length / 3;

  // dış yan + yuvarlak üst kenar
  let len = 0;
  for (let i = 0; i < steps; i++) {
    const A = out[i], B = out[i + 1], l2 = len + Math.hypot(B.x - A.x, B.z - A.z);
    const n = k => [normals[k].x, 0, normals[k].z], m = k => [normals[k].x * 0.6, 0.8, normals[k].z * 0.6];
    const a = { p: [A.x, y0, A.z], n: n(i), t: [len, 0] }, b = { p: [B.x, y0, B.z], n: n(i + 1), t: [l2, 0] };
    const c = { p: [B.x, yS, B.z], n: n(i + 1), t: [l2, h] }, d = { p: [A.x, yS, A.z], n: n(i), t: [len, h] };
    tri(a, c, b); tri(a, d, c);
    const e = { p: [pts[i + 1].x, yT, pts[i + 1].z], n: m(i + 1), t: [l2, h] }, f = { p: [pts[i].x, yT, pts[i].z], n: m(i), t: [len, h] };
    tri(d, e, c); tri(d, f, e);
    len = l2;
  }
  cap(y0, -1, out);
  const nSide = pos.length / 3 - nTop;

  // iki kesit yüzü
  [[out[0], pts[0], a0, -1], [out[steps], pts[steps], a1, 1]].forEach(([p, q, ang, s]) => {
    const n = [-Math.sin(ang) * s, 0, Math.cos(ang) * s];
    const a = { p: [0, y0, 0], n, t: [0, 0] }, b = { p: [p.x, y0, p.z], n, t: [1, 0] };
    const c = { p: [p.x, yS, p.z], n, t: [1, 1 - bevel / h] }, e = { p: [q.x, yT, q.z], n, t: [0.99, 1] }, d = { p: [0, yT, 0], n, t: [0, 1] };
    if (s > 0) { tri(a, b, c); tri(a, c, e); tri(a, e, d); } else { tri(a, c, b); tri(a, e, c); tri(a, d, e); }
  });
  const nCut = pos.length / 3 - nTop - nSide;

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.addGroup(0, nTop, 0);
  geo.addGroup(nTop, nSide, 1);
  geo.addGroup(nTop + nSide, nCut, 2);
  return geo;
}

// Pasta bıçağı: bıçak ağzı x ekseni boyunca, keskin kenar y = 0
export function makeKnife() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.12, 0.06); s.quadraticCurveTo(-0.05, 0, 0.1, 0);
  s.lineTo(1.45, 0); s.lineTo(1.45, 0.2); s.lineTo(0.05, 0.2); s.quadraticCurveTo(-0.08, 0.17, -0.12, 0.06);
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 }),
    new THREE.MeshPhysicalMaterial({ color: '#f1f3f6', metalness: 1, roughness: 0.16, envMapIntensity: 2.4 })
  );
  blade.position.z = -0.006;
  const handle = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.06, 0.5, 8, 20),
    new THREE.MeshPhysicalMaterial({ color: '#f3a9c2', roughness: 0.3, clearcoat: 0.8 })
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.set(1.8, 0.12, 0);
  handle.scale.z = 0.6;
  g.add(blade, handle);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Porselen servis tabağı
export function makeDessertPlate() {
  const prof = [[0, 0.02], [0.36, 0.02], [0.4, 0.028], [0.62, 0.085], [0.645, 0.09], [0.64, 0.075], [0.42, 0.005], [0.36, 0], [0, 0]].reverse()
    .map(([x, y]) => new THREE.Vector2(x, y));
  const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 96),
    new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.15, clearcoat: 1 }));
  m.castShadow = m.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.642, 0.009, 12, 96),
    new THREE.MeshStandardMaterial({ color: '#eec06a', metalness: 1, roughness: 0.25 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.088;
  const g = new THREE.Group();
  g.add(m, rim);
  return g;
}
