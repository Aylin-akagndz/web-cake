/* =========================================================
   Fotoğraf ve galeri. Kekler bu tarayıcıda (localStorage) saklanır.
   ========================================================= */
const KEY = 'kek-galeri';
const LIMIT = 30;
let list = [];
try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { list = []; }

function store() {
  // yer dolarsa en eski keklerden silerek tekrar dene
  for (;;) {
    try { localStorage.setItem(KEY, JSON.stringify(list)); return true; }
    catch { if (list.length <= 1) return false; list.pop(); }
  }
}

// Kekin fotoğrafı: pötikare zemin, başlık ve kek
export async function composePhoto(cake, size, caption) {
  await document.fonts?.load('40px Pacifico').catch(() => {});
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'), u = size / 1080, cell = 54 * u;
  g.fillStyle = '#fff3f6'; g.fillRect(0, 0, size, size);
  g.fillStyle = 'rgba(240,120,160,.28)';
  for (let i = 0; i < size; i += cell * 2) { g.fillRect(0, i, size, cell); g.fillRect(i, 0, cell, size); }
  const v = g.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.75);
  v.addColorStop(0, 'rgba(190,70,110,0)'); v.addColorStop(1, 'rgba(190,70,110,.22)');
  g.fillStyle = v; g.fillRect(0, 0, size, size);
  const top = caption ? 130 * u : 0, room = size - top;
  const k = Math.max(size / cake.width, room / cake.height), w = cake.width * k, h = cake.height * k;
  const fit = Math.min(1, room * 1.02 / h);
  g.drawImage(cake, (size - w * fit) / 2, top + (room - h * fit) / 2, w * fit, h * fit);
  if (caption) {
    g.font = `${74 * u}px Pacifico, "Brush Script MT", cursive`;
    g.textAlign = 'center'; g.lineJoin = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = 16 * u; g.strokeText(caption, size / 2, 118 * u);
    g.fillStyle = '#d6336c'; g.fillText(caption, size / 2, 118 * u);
  }
  return c;
}

export function download(canvas, name) {
  canvas.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
}

// Aynı kek yeniden bitirilirse kaydı güncellenir
export function saveCake(id, img, title, data) {
  const old = list.find(e => e.id === id);
  if (old) Object.assign(old, { img, title, data });
  else {
    id = Date.now();
    list.unshift({ id, img, title, data });
    list.length = Math.min(list.length, LIMIT);
  }
  const ok = store();
  paint();
  return ok ? id : null;
}

// ---- Pencere ----
const modal = document.getElementById('gallery');
const grid = document.getElementById('gallery-grid');
const btn = document.getElementById('gallery-btn');
let onOpen = () => {};
export const onOpenCake = fn => { onOpen = fn; };

function paint() {
  btn.querySelector('b').textContent = list.length || '';
  grid.innerHTML = '';
  document.getElementById('gallery-empty').hidden = list.length > 0;
  list.forEach(e => {
    const card = document.createElement('div');
    card.className = 'cake-card';
    const img = document.createElement('img'); img.src = e.img; img.alt = e.title;
    const name = document.createElement('strong'); name.textContent = e.title;
    const date = document.createElement('small');
    date.textContent = new Date(e.id).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    const row = document.createElement('div');
    const open = document.createElement('button'); open.textContent = 'Aç ve düzenle';
    open.addEventListener('click', () => { closeGallery(); onOpen(e); });
    const del = document.createElement('button'); del.textContent = 'Sil'; del.className = 'del';
    del.addEventListener('click', () => {
      // yanlışlıkla silinmesin: ikinci tıklama onaylar
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Emin misin?'; setTimeout(() => { delete del.dataset.sure; del.textContent = 'Sil'; }, 2500); return; }
      list = list.filter(x => x !== e); store(); paint();
    });
    row.append(open, del);
    card.append(img, name, date, row);
    grid.appendChild(card);
  });
}
export function openGallery() { paint(); modal.classList.add('open'); }
function closeGallery() { modal.classList.remove('open'); }
btn.addEventListener('click', openGallery);
document.getElementById('gallery-close').addEventListener('click', closeGallery);
modal.addEventListener('click', e => { if (e.target === modal) closeGallery(); });
window.addEventListener('keydown', e => { if (e.key === 'Escape') closeGallery(); });
paint();
