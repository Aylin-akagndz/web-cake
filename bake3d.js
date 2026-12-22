/* =========================================================
   Fırın mini oyunu (3D): malzemeleri kaseye dök, karıştır, pişir
   ========================================================= */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { FLAVORS } from './slice3d.js';

const TAU = Math.PI * 2;
const ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const mat = o => new THREE.MeshPhysicalMaterial(o);
const lathe = (pts, m, seg = 72) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), m);

// Kasenin iç yarıçapı (yüksekliğe göre)
const BOWL_H = 0.72;
const bowlR = y => 0.86 * Math.sqrt(Math.min(1, (y + 0.1) / (BOWL_H + 0.1)));

// Lezzete göre altıncı malzeme
const SPECIAL = {
  vanilla:    { name: 'Vanilya',         color: '#e8c27a' },
  chocolate:  { name: 'Kakao',           color: '#4a2412' },
  redvelvet:  { name: 'Kırmızı renk',    color: '#b3122a' },
  strawberry: { name: 'Çilek püresi',    color: '#e5405a' }
};

export function ingredientList(flavor) {
  return [
    { id: 'flour',   name: 'Un',       color: '#fbf6ec', kind: 'powder' },
    { id: 'sugar',   name: 'Şeker',    color: '#ffffff', kind: 'powder', shiny: true },
    { id: 'egg',     name: 'Yumurta',  color: '#f3c9a0', kind: 'egg' },
    { id: 'butter',  name: 'Tereyağı', color: '#ffe07a', kind: 'butter' },
    { id: 'milk',    name: 'Süt',      color: '#fffdf8', kind: 'liquid' },
    { id: 'special', ...SPECIAL[flavor], kind: flavor === 'chocolate' || flavor === 'redvelvet' ? 'powder' : 'liquid' }
  ];
}

const SPOTS = [[-1.42, -1.1], [-1.55, 0], [-1.42, 1.1], [1.42, -1.1], [1.55, 0], [1.42, 1.1]];

// pütürlü toz dokusu
function grainBump() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = Math.random() * 255 | 0;
    g.fillStyle = `rgba(${v},${v},${v},.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  return t;
}

export class BakeScene {
  // on: { added(id), mix(0..1), mixed(), bake(0..1), baked(), sound(ad) }
  constructor(container, labelBox, on) {
    this.container = container; this.labelBox = labelBox; this.on = on;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 0.92;
    container.appendChild(r.domElement);
    this.canvas = r.domElement;
    this.scene = new THREE.Scene();
    this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    const key = new THREE.DirectionalLight('#fff3ea', 2.3);
    key.position.set(-3, 6, 3.5); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6 });
    key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    this.key = key;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#c9a7b3', 0.5), key);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.2 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    this.scene.add(ground);

    this.grain = grainBump();
    this.ray = new THREE.Raycaster();
    this.clock = new THREE.Clock();
    this.counter = new THREE.Group();   // kase ve malzemeler
    this.scene.add(this.counter);
    this.makeBowl();
    this.makeWhisk();
    this.makeOven();
    this.loose = new THREE.Group();   // kabından çıkan yumurtalar
    this.counter.add(this.loose);

    this.handlers = {
      pointerdown: e => this.down(e), pointermove: e => this.move(e), pointerup: () => this.up(), pointercancel: () => this.up()
    };
    this.canvas.addEventListener('pointerdown', this.handlers.pointerdown);
    ['pointermove', 'pointerup', 'pointercancel'].forEach(n => window.addEventListener(n, this.handlers[n]));
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  start(flavor) {
    this.setFlavor(flavor);
    this.renderer.setAnimationLoop(() => this.tick());
  }
  stop() { this.renderer.setAnimationLoop(null); this.labelBox.innerHTML = ''; }

  // Baştan: tüm malzemeler tezgâha
  setFlavor(flavor) {
    this.flavor = FLAVORS[flavor];
    this.phase = 'add';
    this.mix = 0; this.added = 0; this.held = null; this.stirring = false;
    this.pours = []; this.level = 0.06;
    this.dishes?.forEach(d => this.counter.remove(d.group));
    this.inBowl.clear();
    this.inBowl.rotation.y = this.spin = 0;
    this.loose.clear();
    this.batter.visible = false;
    this.whisk.visible = false;
    this.oven.visible = false;
    this.counter.visible = true;
    this.key.intensity = 2.3;
    this.labelBox.innerHTML = '';
    this.dishes = ingredientList(flavor).map((ing, i) => {
      const d = this.makeDish(ing);
      d.home = new THREE.Vector3(SPOTS[i][0], 0, SPOTS[i][1]);
      d.group.position.copy(d.home);
      d.group.traverse(o => { o.dish = d; if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
      this.counter.add(d.group);
      d.label = document.createElement('span');
      d.label.textContent = ing.name;
      this.labelBox.appendChild(d.label);
      return d;
    });
    this.setCam(0, 0.25, 0.1, 7.6, 46);
    this.resize();
  }

  setCam(x, y, z, dist, elev) {
    const e = THREE.MathUtils.degToRad(elev);
    this.camGoal = { pos: new THREE.Vector3(x, y + Math.sin(e) * dist, z + Math.cos(e) * dist), look: new THREE.Vector3(x, y, z) };
    if (!this.camLook || this.phase === 'add') { this.camera.position.copy(this.camGoal.pos); this.camLook = this.camGoal.look.clone(); }
  }

  // ---- Modeller ----
  makeBowl() {
    const ceramic = mat({ color: '#fff4f7', roughness: 0.18, clearcoat: 1 });
    const pts = [];
    for (let i = 0; i <= 24; i++) { const y = (i / 24) * BOWL_H; pts.push([i ? bowlR(y) : 0, y + 0.03]); }
    pts.push([bowlR(BOWL_H) + 0.03, BOWL_H + 0.045], [bowlR(BOWL_H) + 0.06, BOWL_H + 0.02]);
    for (let i = 22; i >= 2; i--) { const y = (i / 24) * BOWL_H; pts.push([bowlR(y) + 0.045, y]); }
    pts.push([0.36, 0], [0, 0]);
    const bowl = lathe(pts.reverse(), ceramic, 96);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(bowlR(0.56) + 0.047, 0.014, 12, 96), mat({ color: '#e75b8a', roughness: 0.3, clearcoat: 0.8 }));
    stripe.rotation.x = Math.PI / 2; stripe.position.y = 0.56;
    [bowl, stripe].forEach(m => { m.castShadow = m.receiveShadow = true; });
    this.inBowl = new THREE.Group();

    this.batterCanvas = document.createElement('canvas');
    this.batterCanvas.width = this.batterCanvas.height = 512;
    this.batterTex = new THREE.CanvasTexture(this.batterCanvas);
    this.batterTex.colorSpace = THREE.SRGBColorSpace;
    this.batter = new THREE.Mesh(new THREE.CircleGeometry(1, 96), mat({ map: this.batterTex, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25 }));
    this.batter.rotation.x = -Math.PI / 2;
    this.batter.receiveShadow = true;
    this.counter.add(bowl, stripe, this.inBowl, this.batter);
  }

  makeDish(ing) {
    const group = new THREE.Group(), content = new THREE.Group();
    const glass = mat({ color: '#ffffff', roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.3, emissive: '#ffe9f0', emissiveIntensity: 0.12 });
    if (ing.kind === 'liquid') {
      // küçük sürahi
      group.add(lathe([[0, 0], [0.2, 0], [0.24, 0.05], [0.25, 0.18], [0.19, 0.34], [0.2, 0.42], [0.18, 0.42], [0.17, 0.34], [0.23, 0.18], [0.22, 0.05], [0, 0.03]], glass));
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 12, 32, Math.PI * 1.1), glass);
      h.position.set(0.22, 0.22, 0); h.rotation.z = -Math.PI / 2 - 0.15;
      group.add(h);
      const top = new THREE.Mesh(new THREE.CircleGeometry(0.175, 40), mat({ color: ing.color, roughness: 0.15, clearcoat: 1 }));
      top.rotation.x = -Math.PI / 2; top.position.y = 0.36;
      content.add(top);
    } else if (ing.kind === 'butter') {
      group.add(lathe([[0, 0.015], [0.24, 0.015], [0.36, 0.05], [0.37, 0.04], [0.25, 0], [0, 0]].reverse(), glass));
      const m = mat({ color: ing.color, roughness: 0.42, clearcoat: 0.25 });
      [[-0.09, 0.09, 0], [0.09, 0.09, 0.02], [0, 0.23, 0.01]].forEach(([x, y, z], i) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.14, 0.24), m);
        b.position.set(x, y, z); b.rotation.y = i * 0.3 - 0.15;
        content.add(b);
      });
    } else {
      group.add(lathe([[0, 0.02], [0.24, 0.02], [0.3, 0.19], [0.32, 0.2], [0.335, 0.18], [0.27, 0], [0, 0]].reverse(), glass));
      if (ing.kind === 'egg') {
        [[-0.1, 0.03], [0.11, -0.03]].forEach(([x, z], i) => {
          const e = this.makeEgg(ing.color);
          e.position.set(x, 0.17, z); e.rotation.set(0, i ? -1 : 1.1, i ? 0.45 : 0.55);
          content.add(e);
        });
      } else content.add(this.mound(ing, 0.285, 0.15, 0.13));
    }
    group.add(content);
    return { ing, group, content, used: false };
  }

  mound(ing, r, h, y) {
    const pts = [];
    for (let i = 0; i <= 20; i++) { const k = i / 20; pts.push([r * k, h * Math.pow(Math.cos(k * Math.PI / 2), 1.3)]); }
    const m = lathe(pts.reverse(), mat({ color: ing.color, roughness: ing.shiny ? 0.5 : 0.95, sheen: ing.shiny ? 0.6 : 0, bumpMap: this.grain, bumpScale: 2.5, side: THREE.DoubleSide }), 48);
    m.position.y = y;
    return m;
  }

  // Yumurta: ekseni x boyunca, ortadan tırtıklı ayrılan iki yarım kabuk
  makeEgg(color) {
    const outer = mat({ color, roughness: 0.5, bumpMap: this.grain, bumpScale: 0.3 });
    const inner = mat({ color: '#fffaf2', roughness: 0.6, side: THREE.BackSide });
    const half = (dir, len) => {
      const n = 14, seg = 48, pts = [];
      for (let i = 0; i <= n; i++) {
        const k = dir < 0 ? i / n : 1 - i / n, a = (k * Math.PI) / 2; // k: 0 uç, 1 orta
        pts.push(new THREE.Vector2(Math.sin(a) * 0.125, dir * Math.cos(a) * len));
      }
      const geo = new THREE.LatheGeometry(pts, seg), p = geo.attributes.position, edge = dir < 0 ? n : 0;
      for (let i = 0; i <= seg; i++) {
        const q = i % seg;
        p.setY(i * (n + 1) + edge, (q % 2 ? 1 : -1) * (0.005 + 0.009 * Math.abs(Math.sin(q * 5.3))));
      }
      geo.rotateZ(-Math.PI / 2);
      const g = new THREE.Group(), lining = new THREE.Mesh(geo, inner);
      lining.scale.setScalar(0.95);
      g.add(new THREE.Mesh(geo, outer), lining);
      return g;
    };
    const e = new THREE.Group();
    e.a = half(-1, 0.15); e.b = half(1, 0.185);
    e.add(e.a, e.b);
    return e;
  }

  // Yumurtanın içi: sarısı ve akı
  makeYolk() {
    const g = new THREE.Group();
    const y = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 20), mat({ color: '#ffac1c', roughness: 0.12, clearcoat: 1 }));
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.2, 40, 16), mat({ color: '#fff3d0', roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.4 }));
    y.castShadow = true;
    g.add(y, w);
    g.yolk = y; g.white = w;
    return g;
  }

  // İki yumurtayı sırayla kasenin kenarında kır
  crackEggs(p) {
    const { d } = p;
    d.group.position.lerpVectors(p.from, d.home, ease(p.t / 0.4));
    if (!p.eggs) {
      p.eggs = [...d.content.children].map((e, i) => {
        const home = e.position.clone().add(d.home);
        this.loose.attach(e);
        return { e, i, home, from: e.position.clone(), pos: e.position.clone(), rot: e.quaternion.clone(), cues: {} };
      });
    }
    const T = 2.05; // ikinci yumurta birincinin ardından başlar
    // sırasını bekleyen yumurta kabına geri döner
    const w = p.eggs[1];
    if (p.t < T) { w.pos.lerpVectors(w.from, w.home, ease(p.t / 0.4)); w.e.position.copy(w.pos); }
    p.eggs.forEach(q => this.crackOne(q, p.t - q.i * T, d));
    if (p.t > T + 2.05 && !p.done) { p.done = true; this.on.added(d.ing.id); }
    return p.t < T + 2.9;
  }

  crackOne(q, t, d) {
    if (t < 0) return;
    const { e, i } = q, cue = (n, at, fn) => { if (t >= at && !q.cues[n]) { q.cues[n] = true; fn(); } };
    const yaw = Math.atan2(-d.home.z, d.home.x);           // yumurtanın ekseni kasenin merkezine baksın
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const face = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const rim = dir.clone().multiplyScalar(bowlR(BOWL_H) + 0.03).setY(BOWL_H + 0.045 + 0.122);
    const land = new THREE.Vector3(i ? 0.13 : -0.12, 0, i ? 0.03 : -0.05);
    const over = land.clone().setY(1.12);

    // kenara git, iki kez vur, kasenin üstüne geç
    const come = ease(t / 0.5), go = ease((t - 1.1) / 0.35);
    const lift = t < 0.6 ? 1 : t < 0.7 ? 1 - ease((t - 0.6) / 0.1) : t < 0.88 ? ease((t - 0.7) / 0.18) : t < 0.97 ? 1 - ease((t - 0.88) / 0.09) : 0;
    const pos = rim.clone().add(new THREE.Vector3(0, lift * 0.17, 0));
    e.position.lerpVectors(q.pos, pos, come).lerp(over, go);
    e.position.y += Math.sin(come * Math.PI) * 0.35 + Math.sin(go * Math.PI) * 0.1;
    e.quaternion.slerpQuaternions(q.rot, face, come);
    cue('tap', 0.69, () => this.on.sound('crack', 0.5));
    cue('crack', 0.96, () => this.on.sound('crack', 1));

    // çatlak, sonra iki yarım açılır
    const open = ease((t - 1.42) / 0.3), gap = t >= 0.96 ? 0.007 : 0;
    const back = ease((t - 2.05) / 0.6);
    e.a.position.set(-gap - open * 0.09, open * 0.03, 0);
    e.b.position.set(gap + open * 0.09, open * 0.03, 0);
    e.a.rotation.z = -open * 1.15; e.b.rotation.z = open * 1.15;

    // içi kaseye düşer
    cue('drop', 1.5, () => { q.yolk = this.makeYolk(); this.inBowl.add(q.yolk); });
    if (q.yolk && !q.landed) {
      const k = Math.min(1, (t - 1.5) / 0.42), y0 = 1.08, y1 = this.level + 0.1;
      q.yolk.position.set(land.x, y0 + (y1 - y0) * k * k, land.z);
      const s = Math.sin(k * Math.PI);
      q.yolk.yolk.scale.set(1 - s * 0.12, 1 + s * 0.2, 1 - s * 0.12);
      q.yolk.white.scale.set(0.5, 0.6 + s * 0.6, 0.5);
      q.yolk.white.position.y = s * 0.07;
      if (k >= 1) {
        q.landed = t;
        this.level += 0.014;
        this.on.sound('pop');
      }
    }
    if (q.landed && this.mix === 0) {
      // kasede yayılır, hafifçe titrer
      const u = t - q.landed, f = ease(u / 0.35), w = Math.exp(-u * 5) * Math.sin(u * 26) * 0.12;
      q.yolk.yolk.scale.set(1 - w * 0.5, 1 - 0.4 * f + w, 1 - w * 0.5);
      q.yolk.white.scale.set(0.5 + 0.85 * f, 0.6 - 0.35 * f, 0.5 + 0.85 * f);
      q.yolk.white.position.y = -0.02 * f;
    }

    // boş kabuklar kendi kabına döner, ağızları yukarı bakar
    if (back > 0) {
      const rest = d.home.clone().add(new THREE.Vector3(i ? 0.02 : -0.02, 0.17, i ? -0.11 : 0.11));
      e.position.lerpVectors(over, rest, back);
      e.position.y += Math.sin(back * Math.PI) * 0.35;
      e.quaternion.slerpQuaternions(face, new THREE.Quaternion(), back);
      e.a.rotation.z = -1.15 + back * 2.5; e.b.rotation.z = 1.15 - back * 2.5;
      e.a.position.set(-0.097 - back * 0.01, 0.03 * (1 - back), 0);
      e.b.position.set(0.097 + back * 0.01, 0.03 * (1 - back), 0);
    }
  }

  makeWhisk() {
    const g = new THREE.Group();
    const steel = mat({ color: '#eef0f3', metalness: 1, roughness: 0.18, envMapIntensity: 2.2 });
    for (let i = 0; i < 6; i++) {
      const pts = [];
      for (let k = 0; k <= 24; k++) { const a = (k / 24) * TAU; pts.push(new THREE.Vector3(Math.sin(a) * 0.19 * Math.sin(a / 2), 0.62 * (1 - Math.pow(Math.sin(a / 2), 1.1)), 0)); }
      const w = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.009, 8), steel);
      w.rotation.y = (i / 6) * Math.PI;
      g.add(w);
    }
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.6, 8, 24), mat({ color: '#f08fb0', roughness: 0.25, clearcoat: 1 }));
    handle.position.y = 0.97;
    g.add(handle);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.rotation.z = -0.28; g.rotation.x = -0.12;
    this.whisk = g;
    this.counter.add(g);
  }

  makeOven() {
    const o = this.oven = new THREE.Group();
    const enamel = mat({ color: '#f7b3c8', roughness: 0.22, clearcoat: 1 });
    const steel = mat({ color: '#e8eaee', metalness: 1, roughness: 0.22, envMapIntensity: 2 });
    const round = (S, w, h, r, cy) => {
      const x = -w / 2, y = cy - h / 2;
      S.moveTo(x + r, y); S.lineTo(x + w - r, y); S.quadraticCurveTo(x + w, y, x + w, y + r); S.lineTo(x + w, y + h - r);
      S.quadraticCurveTo(x + w, y + h, x + w - r, y + h); S.lineTo(x + r, y + h); S.quadraticCurveTo(x, y + h, x, y + h - r);
      S.lineTo(x, y + r); S.quadraticCurveTo(x, y, x + r, y);
      return S;
    };
    const face = round(new THREE.Shape(), 3.3, 2.75, 0.18, 1.38);
    face.holes.push(round(new THREE.Path(), 2.6, 1.6, 0.14, 1.05));
    const front = new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: 0.12, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 5 }), enamel);
    front.position.z = 0.95;
    const trim = round(new THREE.Shape(), 2.72, 1.72, 0.18, 1.05);
    trim.holes.push(round(new THREE.Path(), 2.56, 1.56, 0.13, 1.05));
    const trimM = new THREE.Mesh(new THREE.ExtrudeGeometry(trim, { depth: 0.05, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01 }), steel);
    trimM.position.z = 1.08;
    const inside = new THREE.Mesh(new THREE.BoxGeometry(2.66, 1.66, 1.9), new THREE.MeshStandardMaterial({ color: '#4a3a38', roughness: 0.7, side: THREE.BackSide, envMapIntensity: 0.25 }));
    inside.position.set(0, 1.05, 0.02);
    o.add(front, trimM, inside);
    // kol ve düğmeler
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 1.9, 8, 20), steel);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, 2.02, 1.25);
    o.add(bar);
    for (let i = 0; i < 5; i++) {
      const k = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.1, 40), i === 2 ? steel : mat({ color: '#ffffff', roughness: 0.2, clearcoat: 1 }));
      k.rotation.x = Math.PI / 2; k.position.set((i - 2) * 0.55, 2.4, 1.14);
      const mark = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.09, 0.012), mat({ color: '#d6336c' }));
      mark.position.set((i - 2) * 0.55, 2.43, 1.195);
      o.add(k, mark);
    }
    // ızgara
    for (let i = -6; i <= 6; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 10), steel);
      b.rotation.x = Math.PI / 2; b.position.set(i * 0.2, 0.5, 0.05); o.add(b);
    }
    [-0.7, 0.8].forEach(z => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.6, 10), steel);
      b.rotation.z = Math.PI / 2; b.position.set(0, 0.49, z); o.add(b);
    });
    // rezistans ve sıcak ışık
    this.heater = new THREE.MeshStandardMaterial({ color: '#401008', emissive: '#ff4a12', emissiveIntensity: 0 });
    [-0.8, -0.27, 0.27, 0.8].forEach(x => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.5, 14), this.heater);
      b.rotation.x = Math.PI / 2; b.position.set(x, 1.76, 0); o.add(b);
    });
    this.warm = new THREE.PointLight('#ffa04d', 0, 6, 1.4);
    this.warm.position.set(0, 1.62, 0.7);
    this.warm2 = new THREE.PointLight('#ffc58a', 0, 5, 1.4);
    this.warm2.position.set(0, 1.1, 1.5);
    o.add(this.warm, this.warm2);

    // kalıp ve kek
    this.tin = new THREE.Group();
    this.tin.add(lathe([[0, 0.02], [0.72, 0.02], [0.76, 0.4], [0.8, 0.41], [0.8, 0.39], [0.775, 0.38], [0.74, 0], [0, 0]].reverse(),
      mat({ color: '#b9bcc4', metalness: 1, roughness: 0.32, envMapIntensity: 1.4 }), 96));
    const dome = [];
    for (let i = 0; i <= 30; i++) { const k = i / 30; dome.push([0.755 * k, Math.pow(1 - Math.pow(k, 2.6), 0.8)]); }
    this.cakeTop = lathe(dome.reverse(), mat({ roughness: 0.75, bumpMap: this.grain, bumpScale: 1.5, side: THREE.DoubleSide }), 96);
    this.tin.add(this.cakeTop);
    this.tin.position.set(0, 0.52, 0.1);
    o.add(this.tin);
    this.scene.add(o);
    o.visible = false;
  }

  // Hamur yüzeyi: karıştıkça lekeler kaybolur
  paintBatter() {
    const g = this.batterCanvas.getContext('2d'), n = 512, f = this.flavor, p = this.mix;
    g.globalAlpha = 1;
    g.fillStyle = '#' + new THREE.Color('#fffaf0').lerp(new THREE.Color(f.raw), ease(p * 1.15)).getHexString();
    g.fillRect(0, 0, n, n);
    const fade = Math.max(0, 1 - p * 1.05), cols = [f.dark, '#ffffff', '#ffd75e', f.raw];
    g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const r0 = 12 + (i * 37) % 235, a0 = i * 2.4;
      g.globalAlpha = fade * 0.55 * Math.min(1, p * 8);
      g.strokeStyle = cols[i % 4]; g.lineWidth = 5 + (i * 7) % 16;
      g.beginPath(); g.arc(n / 2, n / 2, r0, a0, a0 + 1 + (i % 5) * 0.4); g.stroke();
    }
    // çırpıcının bıraktığı yumuşak halkalar
    for (let k = 0; k < 2; k++) {
      g.globalAlpha = 0.07; g.lineWidth = 9; g.strokeStyle = k ? '#ffffff' : f.dark;
      g.beginPath();
      for (let a = 0; a < TAU * 6; a += 0.1) { const r = 14 + a * 6.2 + k * 8; g.lineTo(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r); }
      g.stroke();
    }
    this.batterTex.needsUpdate = true;
    this.paintedMix = p;
  }

  // ---- Etkileşim ----
  setRay(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
  }
  onPlane(e, y) {
    this.setRay(e);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }
  down(e) {
    if (this.phase === 'add') {
      this.setRay(e);
      const hit = this.ray.intersectObjects(this.dishes.filter(d => !d.used).map(d => d.group), true)[0];
      if (!hit) return;
      e.preventDefault();
      this.held = hit.object.dish;
      this.held.back = null;
      this.moved = 0;
      this.start0 = [e.clientX, e.clientY];
      this.canvas.style.cursor = 'grabbing';
    } else if (this.phase === 'mix') {
      e.preventDefault();
      this.stirring = true;
      this.lastStir = null;
      this.move(e);
    }
  }
  move(e) {
    if (this.held) {
      const p = this.onPlane(e, 0.9);
      if (p) this.held.group.position.lerp(p, 0.6);
      this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.start0[0], e.clientY - this.start0[1]));
    } else if (this.phase === 'add' && e.target === this.canvas) {
      this.setRay(e);
      this.canvas.style.cursor = this.ray.intersectObjects(this.dishes.filter(d => !d.used).map(d => d.group), true).length ? 'grab' : '';
    } else if (this.phase === 'mix' && this.stirring) {
      const p = this.onPlane(e, 0.4);
      if (!p) return;
      const l = Math.hypot(p.x, p.z), m = 0.48;
      if (l > m) { p.x *= m / l; p.z *= m / l; }
      if (this.lastStir) {
        const d = Math.hypot(p.x - this.lastStir.x, p.z - this.lastStir.z);
        this.mix = Math.min(1, this.mix + d / 16);
        this.spin = (this.spin || 0) + (this.lastStir.x * p.z - this.lastStir.z * p.x) * 5;
        if (d > 0.004) this.on.sound('stir', d * 9);
        this.on.mix(this.mix);
        if (this.mix >= 1) { this.stirring = false; this.phase = 'mixed'; this.on.mixed(); }
      }
      this.lastStir = p;
      this.whisk.position.set(p.x, this.level + 0.04, p.z);
    }
  }
  up() {
    this.stirring = false;
    const d = this.held;
    if (!d) return;
    this.held = null;
    this.canvas.style.cursor = '';
    // kaseye bırakıldıysa ya da sadece tıklandıysa dök, yoksa yerine dönsün
    if (Math.hypot(d.group.position.x, d.group.position.z) < 1.15 || this.moved < 6) this.pour(d);
    else d.back = d.group.position.clone(), d.backT = 0;
  }

  pour(d) {
    d.used = true;
    d.label.classList.add('used');
    const side = d.home.x < 0 ? -1 : 1, a = this.added * 1.05 + 0.4;
    this.pours.push({ d, t: 0, side, from: d.group.position.clone(), spot: new THREE.Vector3(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14) });
    this.added++;
  }

  // Dökülen malzemenin kasedeki hali
  landed(d, spot) {
    const { ing } = d, g = new THREE.Group();
    if (ing.kind === 'powder') g.add(this.mound(ing, 0.3, 0.16, 0));
    else if (ing.kind === 'liquid') {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.31, 48), mat({ color: ing.color, roughness: 0.1, clearcoat: 1 }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.1; g.add(m);
    } else {
      const c = d.content.clone(); c.position.set(0, 0, 0); c.rotation.set(0.3, 0.6, 0.2); c.scale.setScalar(0.9); g.add(c);
    }
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(spot.x, this.level + 0.02, spot.z);
    g.userData.y = g.position.y;
    this.inBowl.add(g);
  }

  startMix() {
    this.phase = 'mix';
    this.batter.visible = true;
    this.whisk.visible = true;
    this.whisk.position.set(0.3, this.level + 0.04, 0.1);
    this.paintBatter();
  }

  startBake() {
    this.phase = 'bake';
    this.bakeT = 0;
    this.counter.visible = false;
    this.oven.visible = true;
    this.labelBox.innerHTML = '';
    this.tin.position.z = 1.9;
    this.camera.position.set(0, 2.6, 7.6);
    this.setCam(0, 1.3, 0, 7.4, 9);
  }

  // ---- Her kare ----
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05), time = this.clock.elapsedTime;
    const k = 1 - Math.exp(-dt * 5);

    this.pours = this.pours.filter(p => {
      p.t += dt;
      if (p.d.ing.kind === 'egg') return this.crackEggs(p);
      const { d, side } = p, over = new THREE.Vector3(side * 0.55 + p.spot.x * 0.4, 1.15, p.spot.z);
      const come = ease(p.t / 0.35), tilt = ease((p.t - 0.3) / 0.3), back = ease((p.t - 1.25) / 0.45);
      d.group.position.lerpVectors(p.from, over, come).lerp(d.home, back);
      d.group.rotation.z = side * 2 * tilt * (1 - back);
      if (p.t > 0.5 && !p.falling) {
        p.falling = true;
        d.content.visible = false;
        const solid = d.ing.kind === 'butter';
        p.bits = solid ? d.content.clone() : this.makeBits(d.ing);
        p.bits.visible = true;
        this.counter.add(p.bits);
        this.on.sound(d.ing.kind === 'powder' ? 'powder' : d.ing.kind === 'liquid' ? 'pour' : 'plop');
      }
      if (p.bits) {
        const q = (p.t - 0.5) / 0.6;
        if (q >= 1) {
          this.counter.remove(p.bits); p.bits = null;
        } else if (p.bits.isInstancedMesh) this.moveBits(p.bits, q, over, p.spot);
        else { p.bits.position.lerpVectors(over, new THREE.Vector3(p.spot.x, 0.1, p.spot.z), Math.min(1, q * q * 2)); p.bits.rotation.x = q * 3; }
      }
      if (p.t > 0.85 && !p.done) {
        p.done = true;
        this.level += 0.028;
        this.landed(d, p.spot);
        this.on.added(d.ing.id);
      }
      if (p.t < 1.75) return true;
      d.group.position.copy(d.home); d.group.rotation.z = 0;
      return false;
    });

    for (const d of this.dishes) {
      if (d.back) {
        d.backT += dt / 0.3;
        d.group.position.lerpVectors(d.back, d.home, ease(d.backT));
        if (d.backT >= 1) d.back = null;
      }
    }

    if (this.phase === 'mix' || this.phase === 'mixed') {
      const lvl = 0.2 + this.mix * 0.16;
      this.level += (lvl - this.level) * k;
      this.batter.position.y = this.level + 0.03;
      this.batter.scale.setScalar(bowlR(this.level) + 0.004);
      this.batter.rotation.z = -(this.spin || 0);
      if (Math.abs(this.mix - this.paintedMix) > 0.03 || (this.mix === 1 && this.paintedMix !== 1)) this.paintBatter();
      this.inBowl.rotation.y = -(this.spin || 0) * 0.6;
      this.inBowl.children.forEach(g => {
        const s = Math.max(0.001, 1 - this.mix * 1.7);
        g.scale.setScalar(s);
        g.position.y = this.level - 0.03 + 0.03 * s;
        g.visible = s > 0.01;
      });
      if (!this.stirring && this.mix === 0) this.whisk.position.set(Math.cos(time * 2) * 0.28, this.level + 0.04, Math.sin(time * 2) * 0.28);
    }

    if (this.phase === 'bake') {
      this.bakeT += dt;
      const t = this.bakeT, T = 7.5, p = Math.max(0, Math.min(1, (t - 1.1) / (T - 1.1)));
      this.tin.position.z = 1.9 - 1.8 * ease(t / 1.1);
      const heat = ease((t - 0.7) / 1) * (0.92 + Math.sin(time * 5) * 0.05);
      this.heater.emissiveIntensity = heat * 2.4; this.warm.intensity = heat * 7; this.warm2.intensity = heat * 2.2;
      const raw = new THREE.Color(this.flavor.raw), baked = new THREE.Color(this.flavor.baked);
      this.cakeTop.material.color.copy(raw).lerp(baked, ease((p - 0.25) / 0.75));
      this.cakeTop.material.roughness = 0.35 + 0.45 * p;
      this.cakeTop.position.y = 0.24 + ease(p * 1.2) * 0.12;
      this.cakeTop.scale.y = 0.015 + ease((p - 0.1) / 0.85) * 0.24;
      this.on.bake(p);
      if (t >= T) { this.phase = 'baked'; this.bakeT = 0; this.on.baked(); }
    } else if (this.phase === 'baked') {
      this.bakeT += dt;
      this.tin.position.z = 0.1 + 1.75 * ease(this.bakeT / 1.2);
      const heat = 1 - ease(this.bakeT / 2) * 0.6;
      this.heater.emissiveIntensity = heat * 2; this.warm.intensity = heat * 7;
    }

    this.camera.position.lerp(this.camGoal.pos, k * 0.7);
    this.camLook.lerp(this.camGoal.look, k);
    this.camera.lookAt(this.camLook);
    if (this.phase === 'add') this.placeLabels();
    this.renderer.render(this.scene, this.camera);
  }

  makeBits(ing) {
    const liquid = ing.kind === 'liquid', n = liquid ? 90 : 170;
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(liquid ? 0.034 : 0.016, 8, 6), mat({ color: ing.color, roughness: liquid ? 0.15 : 0.9 }), n);
    m.userData.liquid = liquid;
    m.frustumCulled = false;
    return m;
  }
  moveBits(m, q, from, spot) {
    const o = new THREE.Object3D(), wide = m.userData.liquid ? 0.015 : 0.13;
    for (let i = 0; i < m.count; i++) {
      const r1 = Math.sin(i * 91.7) * 0.5, r2 = Math.sin(i * 47.3 + 2) * 0.5, f = q * 1.7 - (i / m.count) * 0.7;
      const v = Math.max(0, Math.min(1, f));
      o.position.set(
        from.x - Math.sign(from.x) * 0.2 + (spot.x - from.x + Math.sign(from.x) * 0.2) * v + r1 * wide * (0.3 + v),
        from.y - 0.05 + (this.level + 0.08 - from.y) * v * v, from.z + (spot.z - from.z) * v + r2 * wide * (0.3 + v));
      o.scale.setScalar(f <= 0 || f >= 1 ? 0.0001 : 1);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }

  placeLabels() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.updateMatrixWorld();
    for (const d of this.dishes) {
      const p = new THREE.Vector3(d.home.x, 0, d.home.z + 0.36).project(this.camera);
      d.label.style.left = ((p.x + 1) / 2) * w + 'px';
      d.label.style.top = ((1 - p.y) / 2) * h + 'px';
    }
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // dar ekranda yanlardaki malzemeler kesilmesin
    this.camera.fov = w / h < 1.05 ? 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * 1.05 / (w / h))) : 30;
    this.camera.updateProjectionMatrix();
  }
}
