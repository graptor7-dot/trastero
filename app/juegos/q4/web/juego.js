/* La página de Q4. Pinta lo que manda el servidor; las reglas están en servidor.js.
   /q4 es la lista y /q4/<número>, una partida. */
'use strict';
let yo = null; // lo usa comun.js
const N = +(location.pathname.match(/^\/q4\/(\d+)$/) || [])[1] || null, RUTA = `/q4/partida/${N}`;
const RESP = { si: 'Sí', no: 'No', ambos: 'Ambos', nose: 'No lo sé', null: '…' }, TITULO = document.title;
let p = null, tachados = null, eligiendo = false, intentos = 0, pedida = 0, pintada = 0, ajenas = false;

const ver = id => { for (const x of ['inicio', 'espera', 'partida']) $('#' + x).hidden = x !== id; };
// las fotos (.jpg) llenan la carta; las figuras recortadas (.webp y .png) van enteras sobre el color
const foto = (c, perezosa) => `<img class="${/\.jpe?g$/i.test(c.imagen) ? 'foto' : 'fig'}" src="${h(c.imagen)}" alt="" data-ini="${h(c.nombre[0])}"${perezosa ? ' loading="lazy"' : ''}>`;
const palo = i => (i * 3 + Math.floor(i / 10) * 2) % 5; // el color de cada carta: ninguna igual que la de al lado
const carton = (c, k, clase = '') => `<span class="carton k${k} ${clase}">${foto(c)}</span>`;
const DORSO = '<span class="carton dorso" aria-hidden="true">?</span>';
const enlaceWiki = c => `<a href="${h(c.wiki)}" target="_blank" rel="noopener">Wiki</a>`;
// si una imagen no carga, queda la inicial
document.addEventListener('error', e => { if (e.target.dataset?.ini) e.target.replaceWith(e.target.dataset.ini); }, true);

/* ---------- la lista ---------- */
let cats = [], abanico = null, grupo = null;
async function pintarInicio() {
  const n = ++pedida, d = await leer('/q4/inicio'); if (n < pintada) return; pintada = n;
  const elegidas = new Set($$('.cats input:checked').map(i => i.value)); cats = d.categorias; abanico ||= d.abanico;
  const nombre = x => x.rival ? h(x.rival.nombre) : 'Sin rival';
  const estado = x => x.fase === 'espera' ? 'En espera' : x.fase === 'fin' ? (x.gano ? 'Victoria' : 'Derrota') : x.toca ? 'Tu turno' : 'Turno rival';
  const manojo = x => `<span class="manojo">${x.categorias.slice(0, 4).map(c => cats.findIndex(k => k.nombre === c)).filter(i => i >= 0).map(i => carton(cats[i], i % 5)).join('')}</span>`;
  const ficha = (x, texto, clase) => `<a class="ficha ${clase}" href="/q4/${x.id}">${manojo(x)}<span class="de">${x.rival ? avatar(x.rival) : ''}<b>${nombre(x)}</b></span><span class="suave">${h(x.categorias.length > 2 ? `${x.categorias.length} categorías` : lista(x.categorias))}</span><span class="chapa">${texto}</span></a>`;
  const orden = x => x.toca ? 0 : x.fase === 'juego' ? 1 : x.fase === 'espera' ? 2 : 3;
  const grupos = [...new Set(cats.map(c => c.grupo))]; grupo ||= grupos[0];
  ver('inicio');
  pon($('#inicio'), `<div class="portada"><h1>Qué o Quién <em>es</em> Qué o Quién</h1>
      <div class="abanico" aria-hidden="true">${abanico.map((c, i) => carton(c, i)).join('')}</div></div>
    ${d.abiertas.length ? `<section><h2>Partidas empezadas</h2><div class="fichas">${d.abiertas.map(x => ficha(x, 'Unirse', 'toca')).join('')}</div></section>` : ''}
    <form id="nueva">
      <div class="grupos" role="group" aria-label="Grupos">${grupos.map(g => `<button type="button" data-grupo="${h(g)}">${h(g)}<b></b></button>`).join('')}</div>
      <div class="cats" role="group" aria-label="Categorías">${cats.map((c, i) => `<label class="carton k${i % 5}" data-de="${h(c.grupo)}"><input type="checkbox" value="${h(c.id)}">${foto(c)}<span class="nom">${h(c.nombre)}</span></label>`).join('')}</div>
      <div class="crear"><button class="pri grande" id="crear">Crear partida</button></div></form>
    ${d.mias.length ? `<section><h2>Tus partidas</h2><div class="fichas">${d.mias.sort((a, b) => orden(a) - orden(b)).map(x => ficha(x, estado(x), x.toca ? 'toca' : x.fase)).join('')}</div></section>` : ''}
    <p class="derechos">Personajes e imágenes pertenecen a sus respectivos dueños. <a href="/q4/creditos.txt" target="_blank">Créditos</a></p>`);
  for (const i of $$('.cats input')) i.checked = elegidas.has(i.value);
  pintarGrupo();
}
/** Se ve un grupo de categorías cada vez; en cada pestaña, cuántas llevas elegidas de ese grupo. */
function pintarGrupo() {
  for (const l of $$('.cats label')) l.hidden = l.dataset.de !== grupo;
  for (const b of $$('.grupos button')) { const n = $$('.cats input:checked').filter(i => i.closest('label').dataset.de === b.dataset.grupo).length; b.setAttribute('aria-pressed', b.dataset.grupo === grupo); $('b', b).textContent = n || ''; }
  $('#crear').disabled = !$('.cats input:checked');
}
$('#inicio').addEventListener('change', pintarGrupo);
$('#inicio').addEventListener('submit', e => {
  e.preventDefault();
  conBoton($('#crear'), async () => location.assign('/q4/' + (await enviar('/q4/partidas', { categorias: $$('.cats input:checked').map(i => i.value) })).id));
});

/* ---------- la partida ---------- */
const enElAire = () => { const j = p.jugadas.at(-1); return j && !j.respuesta ? j : null; };
const meToca = () => p.fase === 'juego' && (enElAire() ? !enElAire().mia : p.turno === yo.id);
const rival = () => p.rival?.nombre || 'Tu rival';

async function pintarPartida() {
  const n = ++pedida, d = await leer(RUTA); if (n < pintada) return; pintada = n;
  const antes = p, acaba = antes?.fase === 'juego' && d.fase === 'fin', pendiente = antes?.fase === 'juego' && enElAire()?.mia ? antes.jugadas.length - 1 : -1; p = d;
  if (p.fase === 'espera') return pintarEspera();
  const fallados = p.jugadas.filter(j => j.mia && j.tipo === 'intento' && j.respuesta === 'no').length;
  if (!tachados) tachados = new Set(p.tachados); // desde aquí manda lo que se toca en esta página
  else if (fallados > intentos) tachados.add(p.jugadas.findLast(j => j.mia && j.tipo === 'intento').casilla); // un intento fallado se tacha solo
  intentos = fallados;
  if (!meToca() || enElAire()) eligiendo = false;
  document.title = (meToca() ? '● Tu turno · ' : '') + TITULO;
  $('#partida').classList.toggle('acabada', p.fase === 'fin');
  ver('partida'); pintarDuelo(); pintarTablero(); pintarMando(); pintarRegistro(); pintarFinal(acaba);
  if (acaba) scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' });
  else if (p.jugadas[pendiente]?.respuesta) golpe(p.jugadas[pendiente]);
}

/** La respuesta que estabas esperando, en grande y un momento. */
let relojGolpe;
function golpe(j) {
  const g = $('#golpe'), texto = j.tipo === 'intento' ? `¿Es ${p.tablero[j.casilla].nombre}?` : j.texto;
  clearTimeout(relojGolpe); g.innerHTML = `<div class="r-${j.respuesta}"><span>${h(texto)}</span><b>${RESP[j.respuesta]}</b></div>`;
  relojGolpe = setTimeout(() => g.replaceChildren(), 2300);
}

function pintarEspera() {
  ver('espera');
  const mesa = (a, b) => `<div class="cara-a-cara"><span class="puesto">${a}</span><span class="puesto vacio">${b}</span></div>`, info = `<p class="suave">${h(lista(p.categorias))}</p>`;
  pon($('#espera'), p.dentro
    ? `${mesa(DORSO, '')}<h1>${p.rival ? `Esperando a ${h(p.rival.nombre)}` : 'Esperando rival'}</h1>${info}${enlaceHTML(location.href, 'enlace')}<button type="button" class="leve" data-salir>Cancelar</button>`
    : `${mesa(DORSO, '')}<h1>Partida de ${h(rival())}</h1>${info}<button type="button" class="pri grande" data-entrar>Unirse</button>`);
}

function pintarDuelo() {
  const s = p.secreto, d = $('#duelo'); d.hidden = p.fase === 'fin'; if (d.hidden) return;
  pon(d, `<div class="mio">${carton(s, palo(s.casilla))}<div><b>${h(s.nombre)}</b><span class="suave">${h(s.obra)}</span>${enlaceWiki(s)}</div></div>
    <div class="suyo">${DORSO}<span class="de">${p.rival ? avatar(p.rival) : ''}<b>${h(rival())}</b></span></div>`);
}

function pintarFinal(acaba) {
  const f = $('#final'); f.hidden = p.fase !== 'fin'; if (f.hidden) return;
  const él = h(rival()), r = p.revancha, rendido = p.motivo === 'abandono';
  const lado = (c, quien) => `<div>${carton(c, palo(c.casilla))}<span class="suave">${quien}</span><b>${h(c.nombre)}</b>${enlaceWiki(c)}</div>`;
  f.classList.toggle('gano', p.gano);
  const nuevo = pon(f, `<h1>${p.gano ? '¡Victoria!' : 'Derrota'}</h1>${rendido ? `<p>${p.gano ? `${él} se ha rendido` : 'Te has rendido'}</p>` : ''}
    <div class="finales">${lado(p.suyo, él)}${lado(p.secreto, 'Tú')}</div>
    <div class="botones"><button type="button" class="pri grande" data-revancha>${r && !r.mia && r.fase === 'espera' ? 'Aceptar revancha' : r ? 'Ir a la revancha' : 'Revancha'}</button><a class="btn sec grande" href="/q4">Otra partida</a></div>`);
  if (nuevo && acaba && p.gano && !quieto) f.insertAdjacentHTML('beforeend', `<div class="lluvia" aria-hidden="true">${Array.from({ length: 34 }, (_, i) => `<i class="k${i % 5}" style="left:${(i * 37 + 5) % 100}%;animation-delay:${(i * 83) % 1100}ms;--g:${(i % 2 ? 1 : -1) * (200 + i * 23 % 400)}deg"></i>`).join('')}</div>`);
}

function pintarTablero() {
  const t = $('#tablero');
  pon(t, p.tablero.map((c, i) => `<button type="button" class="carta k${palo(i)}" data-n="${i}" style="--i:${i}" title="${h(`${c.nombre} · ${c.obra}`)}"><span class="naipe${/\S{12}/.test(c.nombre) ? ' largo' : ''}"><span class="cara">${foto(c)}<span class="nom">${h(c.nombre)}</span></span><span class="reves" aria-hidden="true"><span>${h(c.nombre)}</span></span></span></button>`).join(''));
  t.classList.toggle('eligiendo', eligiendo); t.classList.toggle('ocultar', $('#ocultar').checked);
  for (const b of t.children) {
    const n = +b.dataset.n, mio = n === p.secreto.casilla, suyo = p.suyo?.casilla === n, fuera = tachados.has(n), marca = mio ? 'Tuyo' : suyo ? 'Suyo' : '';
    b.classList.toggle('fuera', fuera && !suyo); b.setAttribute('aria-pressed', fuera);
    b.disabled = p.fase === 'fin' || eligiendo && mio;
    if (($('.es', b)?.textContent || '') !== marca) { $('.es', b)?.remove(); if (marca) b.insertAdjacentHTML('afterbegin', `<span class="es">${marca}</span>`); }
  }
  $('#quedan').innerHTML = `<strong>${p.tablero.length - tachados.size}</strong> / ${p.tablero.length}`;
}

function pintarMando() {
  const m = $('#jugada'), j = enElAire(), él = h(rival()), toca = meToca(); $('#mando').hidden = p.fase === 'fin';
  const boton = r => `<button type="button" class="b-${r}" data-resp="${r}">${RESP[r]}</button>`;
  const rendirse = '<button type="button" class="leve" data-salir>Rendirse</button>';
  $('#mando').classList.toggle('toca', toca);
  pon($('#estado'), (toca && !j ? avatar(yo) : p.rival ? avatar(p.rival) : '') + `<span>${j && !j.mia ? `${él} ${j.tipo === 'intento' ? 'resuelve' : 'pregunta'}` : eligiendo ? '¿Quién es?' : toca ? 'Tu turno' : `Turno de ${él}`}</span>`);
  if (j && !j.mia) {
    const c = p.tablero[j.casilla];
    pon(m, j.tipo === 'pregunta' ? `<p class="pregunta">${h(j.texto)}</p><div class="resp">${['si', 'no', 'ambos', 'nose'].map(boton).join('')}</div>`
      : `<p class="pregunta">¿Es ${h(c.nombre)}?</p><div class="resp dos">${boton('si')}${boton('no')}</div>`);
  } else if (j) pon(m, `<p class="pregunta">${j.tipo === 'pregunta' ? h(j.texto) : `¿Es ${h(p.tablero[j.casilla].nombre)}?`}</p><div class="pie">${rendirse}</div>`);
  else if (eligiendo) pon(m, '<div class="pie"><button type="button" class="sec" data-elegir="0">Cancelar</button></div>');
  else if (toca) pon(m, `<form id="preguntar"><input type="text" id="texto" maxlength="200" autocomplete="off" enterkeyhint="send" placeholder="¿Es humano?" aria-label="Tu pregunta"><button class="pri" id="mandar">Preguntar</button></form><div class="pie"><button type="button" class="sec" data-elegir="1">Resolver</button>${rendirse}</div>`);
  else pon(m, `<div class="pie">${rendirse}</div>`);
}

function pintarRegistro() {
  const linea = j => `<li><span>${j.tipo === 'intento' ? `¿Es ${h(p.tablero[j.casilla].nombre)}?` : h(j.texto)}</span><span class="r r-${j.respuesta}">${RESP[j.respuesta]}</span></li>`;
  const mias = p.jugadas.filter(j => j.mia), suyas = p.jugadas.filter(j => !j.mia), v = ajenas ? suyas : mias;
  const solapa = (de, texto, n) => `<button type="button" data-lista="${de}" aria-pressed="${ajenas === !!de}">${texto} <span>${n}</span></button>`;
  pon($('#registro'), `<div class="solapas">${solapa(0, 'Tú', mias.length)}${solapa(1, h(rival()), suyas.length)}</div>${v.length ? `<ol class="reg">${v.map(linea).reverse().join('')}</ol>` : ''}`);
}

const mandar = async (camino, datos) => { try { return await enviar(RUTA + camino, datos); } finally { await pintarPartida().catch(() => {}); } };
$('#partida').addEventListener('submit', e => { e.preventDefault(); const texto = $('#texto').value; if (texto.trim()) conBoton($('#mandar'), () => mandar('/preguntar', { texto })); else $('#texto').focus(); });
$('#ocultar').onchange = pintarTablero;
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (d.copiar) copiar(d.copiar);
  else if (d.grupo) { grupo = d.grupo; pintarGrupo(); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: quieto ? 'auto' : 'smooth' }); }
  else if (d.lista) { ajenas = d.lista === '1'; pintarRegistro(); $(`[data-lista="${d.lista}"]`).focus(); }
  else if ('entrar' in d) conBoton(b, () => mandar('/entrar'));
  else if ('revancha' in d) conBoton(b, async () => location.assign('/q4/' + (await enviar(RUTA + '/revancha')).id));
  else if (d.resp) conBoton(b, () => mandar('/responder', { respuesta: d.resp, jugada: p.jugadas.length - 1 }));
  else if (d.elegir) { eligiendo = d.elegir === '1'; pintarTablero(); pintarMando(); if (eligiendo && innerWidth < 900) $('#mesa').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth' }); }
  else if ('salir' in d) {
    if (p.fase === 'espera') conBoton(b, async () => { await enviar(RUTA + '/salir'); location.assign('/q4'); });
    else if (await confirmar('¿Te rindes?', '', 'Rendirme')) conBoton(b, () => mandar('/salir'));
  } else if (d.n) {
    const n = +d.n, c = p.tablero[n];
    if (eligiendo) { if (await confirmar(`¿Es ${c.nombre}?`, 'Si fallas, pierdes el turno.', 'Resolver')) conBoton(b, () => mandar('/resolver', { casilla: n })); return; }
    const si = !tachados.has(n), pone = v => { v ? tachados.add(n) : tachados.delete(n); pintarTablero(); };
    pone(si); try { await enviar(RUTA + '/tachar', { casilla: n, si }); } catch (x) { pone(!si); aviso(x.message, true); }
  }
});

/* ---------- en marcha ---------- */
(async () => {
  yo = (await leer('/yo')).yo;
  if (!yo) return location.replace('/entrar?a=' + encodeURIComponent(location.pathname));
  $('#quien').innerHTML = `${avatar(yo)}<b>${h(yo.nombre)}</b>`;
  $('#volver').innerHTML = N ? svg('<path d="M15 5l-7 7 7 7"/>') : I.menu;
  if (N) { $('#volver').href = '/q4'; $('#volver').title = 'Volver a las partidas'; $('#volver').setAttribute('aria-label', 'Volver a las partidas'); }
  const pintar = async () => { try { await (N ? pintarPartida() : pintarInicio()); } catch (e) {
    if (N && !p && [403, 404].includes(e.estado)) { ver('espera'); pon($('#espera'), `<h1>${h(e.message)}</h1><a class="btn pri grande" href="/q4">Ir a las partidas</a>`); } else aviso(e.message, true);
  } };
  const canal = new EventSource('/api/q4/eventos');
  canal.onopen = pintar; // también al reconectar, por si se ha perdido algo
  canal.onmessage = e => { const d = JSON.parse(e.data); if (N ? d.partida === N : d.lista || d.partida) pintar(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pintar(); });
})();
