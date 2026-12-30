/* Quita el fondo blanco a las imágenes de web/img, para que queden bien sobre las cartas oscuras, y encoge las fotos grandes.
   Se pasa después de traer.js.
   Uso, desde la carpeta del juego: node datos/recortar.js y abre http://127.0.0.1:3989 en el navegador.
   Enseña cómo quedaría cada una: toca las que salgan mal para dejarlas como foto y dale a Guardar.
   Las figuras se guardan en .webp o .png con transparencia y las fotos en .jpg: así sabe la página cómo pintarlas.
   Las que se dejan como foto se apuntan en sin-recortar.txt para no volver a preguntar. */
import { createServer } from 'node:http';
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url)), IMG = join(AQUI, '..', 'web', 'img'), JSON_ = join(AQUI, 'personajes.json'), NO = join(AQUI, 'sin-recortar.txt'), PUERTO = 3989;
const noTocar = () => existsSync(NO) ? readFileSync(NO, 'utf8').split(/\r?\n/).filter(Boolean) : [];
const cuerpo = async q => { const v = []; for await (const t of q) v.push(t); return Buffer.concat(v); };

function pagina() {
  const h = document.querySelector('#h'), cuenta = document.querySelector('#cuenta'), hechas = [];
  const alfa = (d, i) => d[i * 4 + 3], claro = (d, i) => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const lienzo = (im, lado) => { const e = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * e)); c.height = Math.max(1, Math.round(im.naturalHeight * e)); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height); return [c, x]; };
  /** Rellena desde los bordes lo que sea casi blanco y suaviza el contorno. */
  function recorta(im) {
    const [c, x] = lienzo(im, 300), w = c.width, n = w * c.height, D = x.getImageData(0, 0, w, c.height), d = D.data, borde = [];
    for (let i = 0; i < w; i++) borde.push(i, n - w + i); for (let j = 0; j < n; j += w) borde.push(j, j + w - 1);
    let huecos = 0; for (let i = 0; i < n; i++) if (alfa(d, i) < 20) huecos++;
    if (huecos / n > .02) return { tipo: 'figura', url: c.toDataURL('image/webp', .88) }; // ya venía recortada: solo se encoge
    if (borde.filter(i => claro(d, i) > 238).length / borde.length < .55) return { tipo: 'foto' };
    const fuera = new Uint8Array(n), cerca = new Uint8Array(n), cola = [], vecinos = i => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w].filter(k => k >= 0 && k < n);
    const mete = i => { if (!fuera[i] && claro(d, i) > 236) { fuera[i] = 1; cola.push(i); } };
    borde.forEach(mete); while (cola.length) vecinos(cola.pop()).forEach(mete);
    for (let v = 0; v < 2; v++) { const s = cerca.slice(); for (let i = 0; i < n; i++) if (!fuera[i] && vecinos(i).some(k => fuera[k] || s[k])) cerca[i] = 1; }
    for (let i = 0; i < n; i++) if (fuera[i]) d[i * 4 + 3] = 0; else if (cerca[i]) { const a = Math.max(.02, Math.min(1, (255 - claro(d, i)) / 110)); for (let k = 0; k < 3; k++) d[i * 4 + k] = (d[i * 4 + k] - 255 * (1 - a)) / a; d[i * 4 + 3] = a * 255; }
    x.putImageData(D, 0, 0); return { tipo: 'recorte', url: c.toDataURL('image/webp', .88) };
  }
  const aFoto = im => { const [c, x] = lienzo(im, 300); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .85); };
  window.lista = (async () => {
    const { fotos, no } = await (await fetch('/lista')).json();
    for (const f of fotos) {
      const im = new Image(); im.src = '/img/' + f; await im.decode(); const clave = f.replace(/\.\w+$/, ''), r = no.includes(clave) ? { tipo: 'foto' } : recorta(im);
      if (r.tipo === 'recorte') { const b = document.createElement('button'); b.title = clave; b.innerHTML = '<img><small></small>'; b.firstChild.src = r.url; b.lastChild.textContent = clave.split('/')[1]; b.onclick = () => b.classList.toggle('mal'); h.append(b); hechas.push({ clave, im, b, url: r.url }); }
      else if (r.tipo === 'figura') { if (Math.max(im.naturalWidth, im.naturalHeight) > 300) hechas.push({ clave, im, url: r.url, figura: true }); }
      else if (r.tipo === 'foto' && (!f.endsWith('.jpg') || Math.max(im.naturalWidth, im.naturalHeight) > 300)) hechas.push({ clave, im }); // foto grande o en otro formato: pasa a .jpg de 300 px
    }
    cuenta.textContent = `${hechas.length} por arreglar, ${h.children.length} para recortar. Toca las que salgan mal y guarda.`; return hechas.length;
  })();
  window.guardar = document.querySelector('#guardar').onclick = async () => {
    for (const { clave, im, b, url, figura } of hechas.splice(0)) { const foto = !figura && (!b || b.classList.contains('mal')); await fetch(`/guardar?f=${clave}&tipo=${foto ? 'jpg' : 'webp'}${b && foto ? '&no=1' : ''}`, { method: 'POST', headers: { 'x-q4': '1' }, body: foto ? aFoto(im) : url }); }
    h.replaceChildren(); cuenta.textContent = 'Guardado. Ya puedes cerrar esto.';
  };
}
const HTML = `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><title>Recortar imágenes de Q4</title><style>body{margin:0;background:#1f3227;color:#ece6d4;font:14px system-ui}header{position:sticky;top:0;background:#14211a;padding:10px;display:flex;gap:16px;align-items:center}#h{display:grid;grid-template-columns:repeat(auto-fill,100px);gap:6px;padding:8px}#h button{background:#2b4a3a;border:0;color:inherit;padding:4px;height:122px;overflow:hidden}#h img{width:92px;height:96px;object-fit:contain;display:block}#h small{font-size:11px}.mal{outline:4px solid #e08672;opacity:.45}</style><header><b id="cuenta">Mirando las imágenes…</b><button id="guardar">Guardar</button></header><div id="h"></div><script>(${pagina})()</script></html>`;

createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), m = u.pathname.match(/^\/img\/([a-z0-9-]+)\/([a-z0-9-]+\.\w+)$/);
  try {
    if (u.pathname === '/') { r.setHeader('Content-Type', 'text/html; charset=utf-8'); return r.end(HTML); }
    if (u.pathname === '/lista') return r.end(JSON.stringify({ no: noTocar(), fotos: readdirSync(IMG).flatMap(d => readdirSync(join(IMG, d)).map(f => `${d}/${f}`)) }));
    if (m) return r.end(readFileSync(join(IMG, m[1], m[2])));
    const f = u.searchParams.get('f')?.match(/^([a-z0-9-]+)\/([a-z0-9-]+)$/), tipo = u.searchParams.get('tipo');
    if (q.method !== 'POST' || q.headers['x-q4'] !== '1' || !f || !['jpg', 'webp'].includes(tipo)) { r.statusCode = 404; return r.end(); }
    const datos = Buffer.from((await cuerpo(q)).toString().split(',')[1], 'base64'), nueva = `${f[2]}.${tipo}`, d = join(IMG, f[1]);
    if (datos.length < 1000) throw new Error(`${f[0]} ha salido vacía`);
    for (const v of readdirSync(d)) if (v.replace(/\.\w+$/, '') === f[2] && v !== nueva) rmSync(join(d, v));
    writeFileSync(join(d, nueva), datos); if (u.searchParams.has('no')) appendFileSync(NO, f[0] + '\n');
    const j = JSON.parse(readFileSync(JSON_, 'utf8')), p = j.categorias.find(c => c.id === f[1])?.personajes.find(p => p.id === f[2]); if (p) { p.imagen = nueva; writeFileSync(JSON_, JSON.stringify(j, null, 1)); }
    r.end('ok');
  } catch (e) { console.error(e.message); r.statusCode = 500; r.end(); }
}).listen(PUERTO, '127.0.0.1', () => console.log(`Abre http://127.0.0.1:${PUERTO}`));
