/* Fırın adımının paneli ve akışı */
import { BakeScene, ingredientList } from './bake3d.js';
import { FLAVORS } from './slice3d.js';
import { sfx } from './sound.js';

const $ = id => document.getElementById(id);
const screen = $('bake-screen');
let scene = null, flavor = 'vanilla', onDone = null, stage = 'add';

const TEXT = {
  add:   ['Hamuru hazırla', 'Malzemeleri tutup kaseye sürükle.'],
  mix:   ['Karıştır', 'Kasenin içinde basılı tutup daireler çiz.'],
  mixed: ['Hamur hazır!', 'Pürüzsüz oldu. Şimdi sıra fırında.'],
  bake:  ['Fırında', 'Kekin kabarıyor, biraz bekle...'],
  baked: ['Kekin pişti!', 'Şimdi şekil verip süsleyebilirsin.']
};

function setStage(s) {
  stage = s;
  $('bake-title').textContent = TEXT[s][0];
  $('bake-hint').textContent = TEXT[s][1];
  $('flavor-row').hidden = s !== 'add';
  $('recipe').hidden = s !== 'add';
  $('bake-progress').hidden = s === 'add' || s === 'mixed' || s === 'baked';
  $('bake-bar').style.width = '0';
  const b = $('bake-action');
  b.hidden = s !== 'mixed' && s !== 'baked';
  b.textContent = s === 'mixed' ? 'Fırına ver' : 'Şekil ver →';
  $('bake-skip').hidden = s === 'baked';
}

function reset() {
  setStage('add');
  $('recipe').innerHTML = '';
  ingredientList(flavor).forEach(i => {
    const li = document.createElement('li');
    li.dataset.id = i.id; li.textContent = i.name;
    $('recipe').appendChild(li);
  });
  document.querySelectorAll('#bake-flavors button').forEach(b => b.classList.toggle('selected', b.dataset.flavor === flavor));
  scene.setFlavor(flavor);
}

for (const key in FLAVORS) {
  const b = document.createElement('button');
  b.dataset.flavor = key;
  b.innerHTML = `<i style="background:${FLAVORS[key].sponge}"></i>`;
  b.append(FLAVORS[key].name);
  b.addEventListener('click', () => { if (key !== flavor) { flavor = key; reset(); } });
  $('bake-flavors').appendChild(b);
}

const events = {
  added(id) {
    document.querySelector(`#recipe [data-id="${id}"]`)?.classList.add('done');
    if (document.querySelectorAll('#recipe .done').length === 6) setTimeout(() => {
      if (stage !== 'add' || document.querySelectorAll('#recipe .done').length < 6) return;
      setStage('mix'); scene.startMix();
    }, 900);
  },
  mix(p) { $('bake-bar').style.width = p * 100 + '%'; },
  mixed() { sfx.pop(); setStage('mixed'); },
  bake(p) { $('bake-bar').style.width = p * 100 + '%'; },
  baked() { sfx.ding(); setStage('baked'); },
  sound(name, amount) { sfx[name]?.(amount); }
};

function leave() {
  scene.stop();
  screen.classList.remove('active');
  onDone(flavor);
}
$('bake-action').addEventListener('click', () => {
  if (stage === 'mixed') { setStage('bake'); scene.startBake(); } else leave();
});
$('bake-skip').addEventListener('click', leave);

export function openBake(startFlavor, done) {
  flavor = startFlavor; onDone = done;
  screen.classList.add('active');
  scene ??= new BakeScene($('bake-canvas'), $('bake-labels'), events);
  reset();
  scene.start(flavor);
}
export const closeBake = () => { scene?.stop(); screen.classList.remove('active'); };
export const bakeDebug = () => scene;
