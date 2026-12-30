/* La página: pide el estado cada vez que el servidor avisa de un cambio y lo pinta.
   Sin nada detrás de la dirección salen las partidas abiertas; #partida-7 es una de ellas y #pantalla-7,
   la misma como se ve en la tele: sin mandos y sin chivar la respuesta. */
'use strict';
const JUEGO = 'zantex-party';
let yo = null, e = null, sala = null; // sala: la partida abierta; se conserva mientras se mira el editor. e: su estado
const aSala = (que, datos) => enviar(`/${JUEGO}/partida/${sala}/${que}`, datos);
const Dib = {
  menos: svg('<path d="M5 12h14"/>'), mas: svg('<path d="M12 5v14M5 12h14"/>'), atras: svg('<path d="M14.500 6l-6 6 6 6"/>'), sigue: svg('<path d="M9.500 6l6 6-6 6"/>'),
  puntos: svg('<g fill="currentColor" stroke="none"><circle cx="5.500" cy="12" r="1.800"/><circle cx="12" cy="12" r="1.800"/><circle cx="18.500" cy="12" r="1.800"/></g>'),
  video: svg('<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="M10.500 9.500l4 2.500-4 2.500z" fill="currentColor"/>'), lapiz: svg('<path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z"/>'), tele: svg('<rect x="3" y="5" width="18" height="12" rx="1.500"/><path d="M8.500 20.500h7"/>'), nueva: svg('<path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500v4h-4"/>'),
  lista: svg('<path d="M4 6.500h16M4 12h16M4 17.500h16"/>'), gente: svg('<circle cx="10" cy="8.500" r="3.500"/><path d="M3.500 19.500c.500-3.500 3-5.500 6.500-5.500s6 2 6.500 5.500M19 8v6M16 11h6"/>'), fin: svg('<path d="M6 21V4M6 5h12l-2.500 4L18 13H6"/>'),
  salir: svg('<path d="M14 4H5.500v16H14M10.500 12h10M17 8.500l3.500 3.500-3.500 3.500"/>'), sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600L7 7M17 17l1.400 1.400M18.400 5.600L17 7M7 17l-1.400 1.400"/>'), luna: svg('<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/>')
};
const COMODINES = { doble: 'Vale doble', apuesta: 'Apuesta', robar: 'Robar puntos', restar: 'Restar a otro' };
const boton = (accion, texto, clase = '', datos = '') => `<button type="button" class="${clase}" data-a="${accion}" ${datos}>${texto}</button>`;
const jugador = id => e.jugadores.find(j => j.usuario.id === id);
const nombre = id => h(jugador(id)?.usuario.nombre || 'Alguien');
const conCara = id => jugador(id) ? avatar(jugador(id).usuario) : '';
const enEditor = () => /^#(concurso|ver-)/.test(location.hash);
/** Como aviso(), pero se ve también por encima de un diálogo abierto. */
function avisar(texto, malo) { const t = $('#toast'); if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } aviso(texto, malo); }

function final() {
  const max = Math.max(...e.jugadores.map(j => j.puntos)), ganan = e.jugadores.filter(j => j.puntos === max);
  return `<div class="pista final"><p class="de">Fin</p><div class="caras">${ganan.map(j => avatar(j.usuario)).join('')}</div>
    <p class="txt">${ganan.length > 1 ? 'Empate entre ' : 'Gana '}${h(lista(ganan.map(j => j.usuario.nombre)))}</p><p class="res">${max} puntos</p></div>`;
}

/** Entre prueba y prueba: cómo va cada uno. */
function clasificacion() {
  return `<div class="pista resuelta"><div class="dentro"><p class="de">Clasificación</p><ol class="clasif">${[...e.jugadores].sort((a, b) => b.puntos - a.puntos).map(j => `<li>${avatar(j.usuario)}<span>${h(j.usuario.nombre)}</span><b>${j.puntos}</b></li>`).join('')}</ol></div>${e.prueba.sigue ? `<p class="estado">Siguiente: ${h(e.prueba.sigue)}</p>` : ''}</div>`;
}
/** Quien se está destapando en la final: primero su respuesta y, ya juzgada, su apuesta. */
/** Lo que ha puesto cada uno, de más cerca a más lejos. */
function cercania() {
  return `<ol class="clasif">${e.final.destapes.filter(d => jugador(d.id)).map(d => `<li class="${d.bien ? 'gana' : ''}">${conCara(d.id)}<span>${nombre(d.id)}</span><b>${h(d.respuesta || '–')}</b></li>`).join('')}</ol>`;
}
function destape() {
  const d = e.final.destapes.at(-1), hecho = 'bien' in d;
  return `<div class="pista ${hecho ? 'resuelta' : 'turno'}"><div class="dentro"><p class="de">${h((!e.lamina && e.pista.texto) || e.pista.categoria)}</p><p class="txt">${h(d.respuesta || 'Sin respuesta')}</p>${hecho ? `<p class="res">${d.puntos ? (d.puntos > 0 ? '+' : '−') + Math.abs(d.puntos) : '0'}</p>` : ''}</div><p class="estado">${conCara(d.id)} ${hecho ? (d.bien ? 'Acierta ' : 'Falla ') : ''}${nombre(d.id)}</p></div>`;
}

/* ---------- imágenes: llegan por la API y se guardan para no pedirlas dos veces ---------- */
const imagenes = new Map(), concursoDe = new Map(); // concursoDe: las que se miran en un concurso, y no en la partida
const direccion = id => concursoDe.has(id) ? `concurso/${concursoDe.get(id)}/imagen/${id}` : `imagen/${id}`;
// imagenes: id → dirección, null (en camino) o false (ha fallado)
async function traerImagen(id) {
  const { tipo, datos } = await leer(`/${JUEGO}/${direccion(id)}`);
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(datos), c => c.charCodeAt(0))], { type: tipo }));
}
function imagen(id, alListo = pintar) {
  const u = imagenes.get(id);
  if (u) return `<img class="foto" src="${u}" alt="Imagen de la pista">`;
  if (u === false) return '<p class="cargando">La imagen no se ha podido cargar.</p>';
  if (u === undefined) {
    imagenes.set(id, null);
    traerImagen(id).then(x => imagenes.set(id, x), () => { imagenes.set(id, false); setTimeout(() => imagenes.delete(id), 4000); }).then(() => alListo());
  }
  return '<p class="cargando">Cargando imagen…</p>';
}

/* ---------- las partidas abiertas ---------- */
let partidas = null, callado = false; // callado: la partida la cierro yo, así que no hace falta que me avisen
function inicio() {
  if (!partidas) return '<p class="nota">Cargando…</p>';
  const fila = p => `<li>${p.host ? avatar(p.host) : ''}<div><b>${h(p.concurso || 'Eligiendo concurso')}</b><small>${[p.host ? h(p.host.nombre) : 'Sin host', p.fase === 'fin' ? 'Terminado' : p.fase === 'jugando' && p.pruebas > 1 && `Prueba ${p.prueba} de ${p.pruebas}`, cuantas(p.jugadores.length, 'jugador', 'jugadores')].filter(Boolean).join(' · ')}</small></div>
    ${p.jugadores.length ? `<span class="caritas">${p.jugadores.slice(0, 5).map(avatar).join('')}</span>` : ''}${p.soy ? `<a class="btn" href="#partida-${p.id}">Volver</a>` : `<a class="btn sec" href="#partida-${p.id}">Mirar</a><button type="button" data-i="unirse" data-id="${p.id}">Unirme</button>`}</li>`;
  return `<div class="barra"><h1>Partidas</h1><div class="fila-b"><a class="btn sec" href="#concursos">Mis concursos</a><button type="button" data-i="nueva">Nueva partida</button></div></div>
    ${partidas.length ? `<ul class="lista">${partidas.map(fila).join('')}</ul>` : '<div class="espera"><p>Ninguna abierta</p></div>'}`;
}
/** Se está en una partida como mucho: si entrar en otra cuesta algo, se pregunta. */
const dejar = async o => !(o?.host || o?.puntos) || confirmar('Dejar la otra partida', o.host ? 'Dejas de ser su host.' : 'Pierdes tus puntos.', 'Dejarla');
const laMia = async () => (await leer(`/${JUEGO}/partidas`)).partidas.find(p => p.soy);
const loQueDejo = p => p && { host: p.soy === 'host' && (p.concurso || p.jugadores.length), puntos: p.puntos };
/** Empieza una partida, con un concurso ya elegido o no. Si ya soy host, el concurso cambia en la mía y sigue la misma gente. */
async function jugar(concurso = null) {
  const mia = await laMia();
  if (mia?.soy === 'host' && (concurso !== null || mia.fase === 'eleccion')) {
    if (concurso !== null) { if (mia.fase === 'jugando' && !await confirmar('Cambiar de concurso', 'Los puntos vuelven a cero.', 'Cambiar')) return; await enviar(`/${JUEGO}/partida/${mia.id}/reiniciar`, { concurso }); }
    location.hash = 'partida-' + mia.id; return;
  }
  if (await dejar(loQueDejo(mia))) location.hash = 'partida-' + (await enviar(`/${JUEGO}/partidas`, { concurso })).id;
}
async function unirme(id) {
  const mia = await laMia(); if (mia?.id !== id) { if (!await dejar(loQueDejo(mia))) return; await enviar(`/${JUEGO}/partida/${id}/unirse`); }
  location.hash = 'partida-' + id;
}
$('#inicio').addEventListener('click', async ev => {
  const b = ev.target.closest('[data-i]'); if (!b || b._ocupado) return; b._ocupado = true;
  try { await (b.dataset.i === 'nueva' ? jugar() : unirme(+b.dataset.id)); } catch (x) { avisar(x.message, true); refrescar(); } finally { b._ocupado = false; }
});

/* ---------- invitar ---------- */
function abrirInvitar() {
  const n = sala, url = `${location.origin}${location.pathname}#partida-${n}`, avisados = new Set();
  const d = dialogo('Invitar', `<div class="escribe"><input readonly value="${h(url)}" aria-label="Enlace de la partida"><button type="button" data-copia>Copiar</button></div>${navigator.share ? '<button type="button" class="sec ancho" data-comparte>Compartir</button>' : ''}<div class="libres"></div>`);
  const ver = async () => {
    try {
      const { libres } = await leer(`/${JUEGO}/partida/${n}/libres`);
      pon($('.libres', d), libres.length ? `<h3>Conectados ahora</h3><ul>${libres.map(l => `<li>${avatar(l.usuario)}<span>${h(l.usuario.nombre)}${l.ocupado ? '<small>En otra partida</small>' : ''}</span><button type="button" class="sec" data-avisa="${l.usuario.id}"${avisados.has(l.usuario.id) ? ' disabled' : ''}>${avisados.has(l.usuario.id) ? 'Avisado' : 'Avisar'}</button></li>`).join('')}</ul>` : '');
    } catch { /* se vuelve a mirar en unos segundos */ }
  };
  d.addEventListener('click', async ev => {
    const b = ev.target.closest('button'), i = $('input', d); if (!b) return;
    if ('copia' in b.dataset) { try { await navigator.clipboard.writeText(url); } catch { i.select(); document.execCommand('copy'); } avisar('Enlace copiado'); }
    if ('comparte' in b.dataset) navigator.share({ title: 'Zantex Party', url }).catch(() => {});
    if (b.dataset.avisa) { const a = +b.dataset.avisa; b.disabled = true; try { await enviar(`/${JUEGO}/partida/${n}/invitar`, { a }); avisados.add(a); } catch (x) { avisar(x.message, true); } ver(); }
  });
  const cada = setInterval(ver, 4000); d.addEventListener('close', () => clearInterval(cada)); ver();
}
async function invitado({ partida, de, concurso }) {
  if (enTele() || partida === sala && participo()) return;
  const texto = `${de.nombre} te invita a ${concurso ? `jugar «${concurso}»` : 'su partida'}.`; if (navigator.vibrate) navigator.vibrate(60);
  if ($('dialog[open]') || participo() && !['eleccion', 'fin'].includes(e.fase)) return avisar(texto); // sin tapar el pulsador ni lo que se esté haciendo; la partida sale en la pantalla de inicio
  if (await confirmar('Invitación', texto, 'Unirme')) try { await unirme(partida); } catch (x) { avisar(x.message, true); }
}

/* ---------- elegir concurso ---------- */
let concursos = null;
async function traerConcursos() { try { concursos = (await leer(`/${JUEGO}/concursos`)).concursos; } catch (x) { avisar(x.message, true); } pintar(); }
function eleccion(presento) {
  if (!presento) return `<div class="espera"><p>${e.presentador ? 'Eligiendo concurso' : 'Sin host'}</p></div>`;
  return `<div class="elige"><h1>¿Qué concurso jugamos?</h1><div class="fichas">${(concursos || []).map(c => `<button type="button" class="ficha" data-a="preparar" data-id="${c.id}"${c.llenas ? '' : ' disabled'}><b>${h(c.nombre)}</b><small>${c.llenas ? `${c.pruebas > 1 ? c.pruebas + ' pruebas · ' : ''}${cuantas(c.llenas, 'pista', 'pistas')}` : 'Aún sin pistas'}${c.mio ? '' : c.autor ? ' · de ' + h(c.autor) : ''}</small>${Dib.sigue}</button>`).join('')}</div></div>`;
}

/* ---------- vídeos: los pone el host y se ven donde suenan; quien juega desde lejos puede verlos también en su pantalla ---------- */
let aqui = false, cine = null, puesto; // cine: lo que se está viendo { clave, video }; puesto: la última vez que el host le dio a reproducir
const veVideo = () => !!e && !enEditor() && (enTele() || (e.presentador?.id === yo.id ? !hayTele : aqui));
const tapado = () => !!e.pista?.video?.tapado && !['blanco', 'resuelta'].includes(e.fase);
const jugandoSolo = () => e.comodin?.tipo === 'apuesta'; // con el comodín de apuesta, la pista es solo para quien ha apostado
const claveDe = v => v?.id ? [v.id, v.de, v.a].join() : null;
function hueco(presento) {
  const v = e.pista.video, juega = !presento && !enTele();
  return `<div class="hueco${juega && !aqui ? ' corto' : ''}"><p>${tapado() ? I.sonido + 'Sonido' : Dib.video + 'Vídeo'}, ${aTiempo(v.largo)}</p>${juega ? `<button type="button" class="sec" id="aqui">${tapado() ? aqui ? 'No oírlo aquí' : 'Oírlo aquí' : aqui ? 'No verlo aquí' : 'Verlo aquí'}</button>` : ''}</div>`;
}
function quitarCine() { cine?.video?.quitar(); cine = null; $('#cine').hidden = true; $('#cine').replaceChildren(); }
/** El reproductor va encima del hueco y fuera de él: así no se corta cuando la pista se vuelve a pintar. */
function colocarCine() {
  const s = $('.hueco'), c = $('#cine'); if (!cine || !s) return; $('.tapa', c).hidden = !tapado();
  const r = s.getBoundingClientRect(), m = $('main').getBoundingClientRect(); Object.assign(c.style, { left: r.left - m.left + 'px', top: r.top - m.top + 'px', width: r.width + 'px', height: r.height + 'px' });
}
async function llevarCine(ya) {
  const v = e.pista?.video, clave = claveDe(v), mando = enTele() || e.presentador?.id === yo.id, nuevo = !!v?.n && puesto !== undefined && v.n !== puesto; puesto = v?.n || 0;
  // a quien juega no se le corta porque a los demás ya se les haya acabado, pero sí si alguien pulsa
  if (cine && (!veVideo() || !$('.hueco') || clave !== cine.clave || (mando ? !v.n : e.fase === 'turno' && !jugandoSolo()))) quitarCine();
  if (!(nuevo || ya && (e.fase !== 'turno' || jugandoSolo())) || !clave || !veVideo() || !$('.hueco')) return colocarCine();
  quitarCine(); const este = cine = { clave, video: null }, caja = document.createElement('div'); $('#cine').append(caja);
  // tapado como en Kofufu, con unas barras que se mueven mientras suena. La tapa deja pasar los toques: si el navegador no arranca el sonido solo, se toca y suena
  $('#cine').insertAdjacentHTML('beforeend', `<div class="tapa"><div class="barras">${'<i></i>'.repeat(17)}</div><p>Toca para que suene</p></div>`); $('#cine').hidden = false; colocarCine();
  const acaba = () => { if (cine !== este) return; quitarCine(); if (mando && e.pista?.video?.n) aSala('video', { va: false }).then(refrescar, () => {}); };
  try { const r = await ponerVideo(caja, v, { solo: true, volumen: () => Volumen.de('videos'), alAcabar: acaba, alFallar(texto) { avisar(texto, true); acaba(); } }); if (cine === este) este.video = r; else r?.quitar(); } catch (x) { avisar(x.message, true); acaba(); }
}

/** El comodín que escondía la casilla, antes de que salga la pista. */
function descubierto() {
  const c = e.comodin;
  return `<div class="pista comodin${e.turno ? ' turno' : ''}"><div class="dentro"><p class="de">${h([c.categoria, c.valor].filter(x => x || x === 0).join(' · '))}</p><p class="txt">${COMODINES[c.tipo]}</p></div>${e.turno ? `<p class="estado">${conCara(e.turno)} Apuesta ${nombre(e.turno)}</p>` : ''}</div>`;
}
/** Qué ha pasado con el comodín de quien ha acertado. */
const golpe = () => { const { tipo, golpe: g } = e.comodin; return tipo === 'robar' ? `${conCara(e.acierto)} ${nombre(e.acierto)} roba ${g.n} a ${nombre(g.a)}` : `${conCara(g.a)} ${nombre(g.a)} pierde ${g.n}`; };
const victimas = () => e.comodin.blancos.filter(b => jugador(b.id)).map(b => boton('blanco', `${conCara(b.id)}<span>${nombre(b.id)}</span> −${b.n}`, 'sec persona', `data-id="${b.id}"`));

function escena(presento) {
  if (e.fase === 'eleccion') return eleccion(presento);
  if (e.fase === 'fin') return e.jugadores.length ? final() : '<div class="espera"><p>Fin</p></div>';
  if (e.terminado && e.jugadores.length) return e.prueba.sigue ? clasificacion() : final();
  if (e.fase === 'apuestas') return `<div class="pista abierta"><div class="dentro">${e.prueba.titulo === e.prueba.clase ? '' : `<p class="de">${e.prueba.clase}</p>`}<p class="txt">${h(e.prueba.titulo)}</p></div><p class="estado">Apuestas abiertas</p></div>`;
  if (e.fase === 'revelar') return destape();
  if (e.fase === 'comodin' || e.fase === 'apostando') return descubierto();
  if (!e.pista) {
    const cs = e.prueba.categorias, filas = cs[0].casillas.length;
    return `${e.prueba.titulo === 'Tablero' ? '' : `<h1 class="ronda">${h(e.prueba.titulo)}</h1>`}<div class="tablero" style="--n:${cs.length};--f:${filas}">${cs.map(c => `<div class="cat">${h(c.nombre)}</div>`).join('')}${cs[0].casillas.map((_, f) => cs.map((c, i) => {
      const x = c.casillas[f];
      return `<button type="button" data-a="elegir" data-n="${i * filas + f}" aria-label="${h(c.nombre)}, ${x.valor}${x.libre ? '' : ', no disponible'}" class="${x.libre ? '' : 'hecha'}"${x.libre && presento ? '' : ' disabled'}>${x.valor}</button>`;
    }).join('')).join('')}</div>`;
  }
  const aciertan = e.final ? e.final.destapes.filter(d => d.bien && jugador(d.id)).map(d => jugador(d.id).usuario.nombre) : [];
  const cerca = e.prueba.modo === 'cerca';
  const estado = aciertan.length && cerca ? `Más cerca: ${h(lista(aciertan))}` : aciertan.length ? `${aciertan.length > 1 ? 'Aciertan' : 'Acierta'} ${h(lista(aciertan))}` : { respuestas: 'Respuestas abiertas', leyendo: 'Pulsadores cerrados', abierta: 'Pulsadores abiertos', turno: `${conCara(e.turno)} Responde ${nombre(e.turno)}${e.queda === null ? '' : '<b class="reloj" role="timer"></b>'}`, blanco: `${conCara(e.acierto)} ${nombre(e.acierto)} elige a quién`, resuelta: e.comodin?.golpe ? golpe() : e.acierto ? `${conCara(e.acierto)} Acierta ${nombre(e.acierto)}` : e.prueba.modo === 'libre' ? '' : cerca ? 'Nadie ha contestado' : 'Nadie ha acertado' }[e.fase];
  const respuesta = ['blanco', 'resuelta'].includes(e.fase) && e.pista.respuesta ? `<p class="res">${h(e.pista.respuesta)}</p>` : '';
  return `<div class="pista ${{ respuestas: 'abierta', blanco: 'turno' }[e.fase] || e.fase}${e.pista.imagen || e.pista.video ? ' con-foto' : ''}"><div class="dentro"><p class="de">${h([e.pista.categoria, jugandoSolo() ? `Apuesta: ${e.pista.valor}` : e.pista.valor, !jugandoSolo() && e.comodin && COMODINES[e.comodin.tipo]].filter(x => x || x === 0).join(' · '))}</p>${e.pista.imagen ? imagen(e.pista.imagen) : e.pista.video ? hueco(presento) : ''}${e.pista.texto ? `<p class="txt">${h(e.pista.texto)}</p>` : ''}${respuesta}${cerca && e.fase === 'resuelta' ? cercania() : ''}</div>${estado ? `<p class="estado">${estado}</p>` : ''}</div>`;
}

/** La barra de abajo: a un lado la respuesta, si toca, y al otro las acciones. Lo que se usa poco está en las opciones. */
const barra = (texto, ...botones) => (texto ? `<div class="dice">${texto}</div>` : '') + (botones.some(Boolean) ? `<div class="acciones">${botones.join('')}</div>` : '');
function mando(presento, juego) {
  if (presento) {
    const puntos = e.jugadores.length ? '<button type="button" class="sec" id="puntos">Puntos</button>' : '';
    const chuleta = `<small>Respuesta</small><b>${h(e.pista?.respuesta || 'Sin escribir')}</b>`;
    const sigue = e.prueba?.aparte ? boton('volver', 'Volver al concurso') : boton('siguiente', e.prueba?.sigue ? 'Siguiente' : 'Terminar');
    const reserva = e.reserva.length && !e.prueba?.aparte ? '<button type="button" class="sec" id="reserva">En reserva</button>' : '';
    const rectificar = e.rectifica ? boton('rectificar', 'Rectificar', 'leve') : '', atras = e.atras ? boton('atras', 'Volver', 'leve') : '';
    const l = e.lamina, pasa = l ? `<div class="cuenta">${boton('lamina', Dib.atras, 'sec', `data-n="${l.n - 1}" aria-label="Diapositiva anterior"${l.n ? '' : ' disabled'}`)}<b>${l.n + 1} / ${l.de}</b>${boton('lamina', Dib.sigue, 'sec', `data-n="${l.n + 1}" aria-label="Diapositiva siguiente"${l.n < l.de - 1 ? '' : ' disabled'}`)}</div>` : '';
    const v = e.pista?.video, video = v ? boton('video', (v.n ? 'Parar ' : 'Reproducir ') + (tapado() ? 'sonido' : 'vídeo'), 'sec', `data-va="${v.n ? 0 : 1}"`) : '';
    return {
      eleccion: () => barra('', '<a class="btn sec" href="#concursos">Crear o editar concursos</a>', `<a class="btn sec" href="#pantalla-${sala}" target="_blank" rel="noopener">Pantalla para la tele</a>`, '<button type="button" data-invitar>Invitar</button>'),
      tablero: () => barra('', e.terminado ? '' : boton('terminar', 'Terminar concurso', 'leve'), reserva, puntos, e.jugadores.length ? '' : '<button type="button" data-invitar>Invitar</button>', e.terminado ? sigue : ''),
      apuestas: () => barra('', atras, puntos, boton('cerrar', 'Enseñar pista')),
      respuestas: () => barra(chuleta, atras, pasa, video, puntos, boton('cerrar', 'Cerrar respuestas')),
      revelar: () => 'bien' in e.final.destapes.at(-1) ? barra(chuleta, rectificar, puntos, boton('destapar', e.final.quedan ? 'Siguiente' : 'Ver respuesta')) : barra(chuleta, rectificar, boton('veredicto', 'Fallo', 'mal', 'data-bien="0"'), boton('veredicto', 'Acierto', 'bien', 'data-bien="1"')),
      libre: () => barra(e.pista?.respuesta ? chuleta : '', e.prueba.aparte ? '' : atras, pasa, video, puntos, e.pista?.respuesta ? boton('resolver', 'Enseñar respuesta', 'sec') : '', sigue),
      fin: () => barra('', boton('borrar', 'Cerrar partida', 'leve'), reserva, puntos, boton('reiniciar', 'Otro concurso')),
      leyendo: () => barra(chuleta, atras, pasa, video, puntos, boton('resolver', 'Enseñar respuesta', 'sec'), boton('abrir', 'Abrir pulsadores')),
      abierta: () => barra(chuleta, atras, rectificar, pasa, video, puntos, boton('resolver', 'Nadie la sabe', 'sec')),
      comodin: () => jugandoSolo() ? barra('<b>¿Quién apuesta?</b>', atras, ...e.jugadores.map(j => boton('comodin', `${avatar(j.usuario)}<span>${h(j.usuario.nombre)}</span>`, 'sec persona', `data-id="${j.usuario.id}"`))) : barra('', atras, boton('comodin', 'Enseñar pista')),
      apostando: () => barra('', atras, boton('comodin', 'Cambiar jugador', 'sec')),
      blanco: () => barra(`<b>${COMODINES[e.comodin.tipo]}</b>`, rectificar, boton('blanco', 'A nadie', 'leve'), ...victimas()),
      turno: () => barra(chuleta, jugandoSolo() ? atras : '', rectificar, pasa, jugandoSolo() ? video : '', boton('juzgar', 'Fallo', 'mal', 'data-bien="0"'), boton('juzgar', 'Acierto', 'bien', 'data-bien="1"')),
      resuelta: () => barra('', rectificar, pasa, video, reserva, puntos, e.prueba.tipo === 'tablero' ? boton('volver', 'Volver al tablero') : sigue)
    }[e.fase]();
  }
  const relevo = e.presentador && e.presente ? '' : boton('presentar', 'Ser host', 'sec');
  if (!juego) return barra('', relevo, boton('unirse', 'Unirme'));
  const tope = e.fase === 'apuestas' ? e.final.tope : e.comodin?.tope;
  if (tope !== undefined) return `<form class="papeleta" data-final="apostar"><label for="mia">Tu apuesta <small>Máximo ${tope}</small></label><div class="escribe"><input id="mia" type="number" inputmode="numeric" min="0" max="${tope}" step="1" required autocomplete="off"><button type="button" class="sec" data-cuanto="${Math.floor(tope / 2)}">Mitad</button><button type="button" class="sec" data-cuanto="${tope}">Todo</button></div><button type="submit">Apostar</button><p id="enviado" role="status"></p></form>${barra('', relevo)}`;
  if (e.fase === 'respuestas') return `<form class="papeleta" data-final="responder"><label for="mia">${e.prueba.modo === 'cerca' ? 'Tu número' : 'Tu respuesta'}</label><input id="mia" maxlength="150" autocomplete="off" enterkeyhint="send"${e.prueba.modo === 'cerca' ? ' inputmode="decimal"' : ''}><button type="submit">Enviar</button><p id="enviado" role="status"></p></form>${barra('', relevo)}`;
  if (e.fase === 'blanco' && e.acierto === yo.id) return barra(`<b>${COMODINES[e.comodin.tipo]}</b>`, ...victimas());
  if (['tablero', 'eleccion', 'comodin', 'apostando', 'blanco', 'revelar', 'fin'].includes(e.fase) || e.prueba.modo !== 'pulsador' || jugandoSolo() && e.turno !== yo.id && e.acierto !== yo.id && !juego.fallado) return barra('', relevo);
  const mio = e.turno === yo.id, puede = e.fase === 'abierta' && !juego.fallado;
  const texto = mio ? 'Responde' : puede ? 'Pulsa' : juego.fallado ? 'Has fallado' : { turno: 'Se te han adelantado', leyendo: 'Espera' }[e.fase] || (e.acierto === yo.id ? 'Has acertado' : 'Resuelta');
  return `<button type="button" class="pulsador${mio ? ' mio' : ''}" data-a="pulsar"${puede ? '' : ' disabled'}>${texto}</button>${barra('', relevo)}`;
}

/* ---------- por escrito desde el móvil: apostar y responder ---------- */
/** El formulario no se vuelve a pintar mientras se escribe; aquí se pone lo que ya había y si ha llegado. */
function rellenar(nuevo) {
  const mia = $('#mia'); if (!mia || !e.final) return;
  const apuesta = e.fase === 'apuestas', llego = apuesta ? e.final.apuesta !== null : e.final.enviada;
  if (nuevo) mia.value = apuesta ? e.final.apuesta ?? '' : e.final.respuesta;
  $('#enviado').textContent = !llego ? '' : apuesta ? `Apuesta: ${e.final.apuesta}` : 'Enviada';
}
let borrador = 0;
document.addEventListener('input', ev => {
  if (ev.target.id !== 'mia' || e.fase !== 'respuestas') return;
  clearTimeout(borrador); borrador = setTimeout(() => { if (e.fase === 'respuestas' && $('#mia')) aSala('responder', { texto: $('#mia').value, listo: e.final.enviada }).catch(() => {}); }, 500);
});
document.addEventListener('submit', async ev => {
  const que = ev.target.dataset.final; if (!que) return; ev.preventDefault(); clearTimeout(borrador);
  const b = $('[type="submit"]', ev.target), v = $('#mia').value; if (b.disabled) return; b.disabled = true;
  try { await aSala(que, que === 'apostar' ? { cuanto: Number(v) } : { texto: v, listo: true }); $('#mia')?.blur(); } catch (x) { avisar(x.message, true); } finally { b.disabled = false; }
  refrescar();
});

/* ---------- opciones: lo que no hace falta tener siempre a la vista ---------- */
function pintarOpciones() {
  const presento = !!e && !enTele() && e.presentador?.id === yo.id, dentro = !!e && !enTele() && (presento || jugador(yo.id)), oscuro = Tema.actual() === 'oscuro';
  const foco = $('#opciones').contains(document.activeElement) && document.activeElement.id;
  pon($('#opciones'), `${enTele() ? '' : `${sala ? `<a href="#">${Dib.lista}Partidas</a>` : ''}<a href="#concursos">${Dib.lapiz}Mis concursos</a>`}${dentro ? `<button type="button" data-invitar>${Dib.gente}Invitar</button>` : ''}${presento ? `<a href="#pantalla-${sala}" target="_blank" rel="noopener">${Dib.tele}Pantalla para la tele</a>` : ''}${presento && e.fase === 'tablero' && e.atras ? boton('atras', Dib.atras + 'Volver a la prueba anterior') : ''}${presento && e.fase === 'tablero' && !e.terminado && e.prueba.sigue ? boton('siguiente', Dib.sigue + 'Saltar a la siguiente prueba') : ''}${presento && e.concurso && e.fase !== 'fin' ? boton('reiniciar', Dib.nueva + 'Cambiar de concurso') + (e.fase === 'tablero' && !e.terminado ? '' : boton('terminar', Dib.fin + 'Terminar concurso')) : ''}
    <button type="button" id="tema">${oscuro ? Dib.sol : Dib.luna}${oscuro ? 'Modo claro' : 'Modo oscuro'}</button>${[['efectos', 'Efectos'], ['videos', 'Vídeos']].map(([k, t]) => `<div class="vol"><button type="button" id="mudo-${k}" data-mudo="${k}" aria-label="Silenciar ${t.toLowerCase()}"></button><label for="vol-${k}">${t}</label><input type="range" id="vol-${k}" data-vol="${k}" min="0" max="100" step="5"></div>`).join('')}
    ${dentro ? boton('salir', Dib.salir + (presento ? 'Dejar de ser host' : 'Salir de la partida')) : ''}${presento ? boton('borrar', I.x + 'Cerrar partida') : ''}`);
  pintarVolumen(); if (foco) $('#' + foco)?.focus();
}
/** Aparte del resto del menú, para no volver a pintar la barra mientras se arrastra. */
function pintarVolumen() {
  for (const i of $$('[data-vol]')) { const v = Volumen.de(i.dataset.vol), b = i.parentElement.firstElementChild; if (+i.value !== v) i.value = v; i.style.setProperty('--p', v + '%'); pon(b, v ? I.sonido : I.mudo); b.setAttribute('aria-pressed', !v); }
  cine?.video?.volumen(Volumen.de('videos'));
}
function abrirOpciones(si) { $('#opciones').hidden = !si; $('#mas').setAttribute('aria-expanded', si); if (si && para !== null) abrirPanel(null); }

/* ---------- preguntas en reserva ---------- */
function abrirReserva() {
  const d = dialogo('En reserva', `<div class="tipos">${e.reserva.map(r => `<button type="button" class="ficha" data-a="aparte" data-n="${r.n}"><b>${h(r.titulo)}</b>${r.usada ? '<small>Ya jugada</small>' : ''}${Dib.sigue}</button>`).join('')}</div>`);
  d.addEventListener('click', ev => { if (ev.target.closest('[data-a]')) d.close(); });
}

/* ---------- puntos a mano ---------- */
let puntos = null; // el diálogo, si está abierto
function abrirPuntos() {
  puntos = dialogo('Puntos', `<label class="cuanto">Cantidad <input type="number" inputmode="numeric" min="1" max="100000" step="1" value="${e.pista?.valor || 100}"></label>
    <ul class="ajuste"></ul>
    <div class="pasar"><span>De</span><select aria-label="Quitar puntos a"></select><span>a</span><select aria-label="Dar puntos a"></select><button type="button" class="sec" data-pasar>Pasar</button></div>
    <button type="button" class="leve" data-deshacer></button>`);
  puntos.addEventListener('close', () => { puntos = null; });
  puntos.addEventListener('click', async ev => {
    const b = ev.target.closest('button'); if (!b || b._ocupado) return;
    const cuanto = Number($('input', puntos).value), [de, a] = $$('select', puntos).map(x => +x.value);
    const pide = b.dataset.quitar ? ['quitar', { a: +b.dataset.quitar }] : b.dataset.suma ? ['puntos', { a: +b.dataset.id, cuanto: cuanto * b.dataset.suma }] : 'pasar' in b.dataset ? ['pasar', { de, a, cuanto }] : 'deshacer' in b.dataset ? ['deshacer', {}] : null;
    if (!pide) return;
    if (!['deshacer', 'quitar'].includes(pide[0]) && !(Number.isInteger(cuanto) && cuanto > 0)) return avisar('Pon una cantidad de puntos entera y mayor que cero.', true);
    b._ocupado = true;
    try { await aSala(pide[0], pide[1]); } catch (x) { avisar(x.message, true); } finally { b._ocupado = false; }
    refrescar();
  });
  pintarPuntos();
}
function pintarPuntos() {
  if (!puntos) return;
  if (e?.presentador?.id !== yo.id) return puntos.close();
  pon($('.ajuste', puntos), e.jugadores.map(j => `<li>${avatar(j.usuario)}<span>${h(j.usuario.nombre)}${j.conectado ? '' : `<button type="button" class="leve" data-quitar="${j.usuario.id}" aria-label="Quitar de la partida a ${h(j.usuario.nombre)}">Quitar</button>`}</span><b class="${j.puntos < 0 ? 'neg' : ''}">${j.puntos}</b><button type="button" class="sec cuadro" data-suma="-1" data-id="${j.usuario.id}" aria-label="Quitar puntos a ${h(j.usuario.nombre)}">${Dib.menos}</button><button type="button" class="sec cuadro" data-suma="1" data-id="${j.usuario.id}" aria-label="Dar puntos a ${h(j.usuario.nombre)}">${Dib.mas}</button></li>`).join(''));
  const op = e.jugadores.map(j => `<option value="${j.usuario.id}">${h(j.usuario.nombre)}</option>`).join('');
  $$('select', puntos).forEach((s, i) => { const v = s.value; if (pon(s, op)) { s.value = v; if (!s.value) s.selectedIndex = Math.min(i, s.options.length - 1); } });
  $('.pasar', puntos).hidden = e.jugadores.length < 2;
  const d = $('[data-deshacer]', puntos); d.hidden = !e.ultimo; d.textContent = 'Deshacer: ' + e.ultimo;
}

/* ---------- emotes: las animaciones son de Kofufu; aquí van el panel y el envío ---------- */
let para = null, hasta = 0, hayTele = false; // para: a quién apunta el panel (null = cerrado)
const enTele = () => location.hash.startsWith('#pantalla-');
const gente = () => [...(e.presentador ? [e.presentador] : []), ...e.jugadores.map(j => j.usuario)];
const participo = () => !!e && !enTele() && gente().some(u => u.id === yo.id);
// suena la pantalla de la tele y, si no la ha abierto, el ordenador de quien presenta; los móviles no
const suena = () => enTele() || (e.presentador?.id === yo.id && !hayTele && innerWidth > 700);

function pintarPanel() {
  if (para !== null && (!participo() || !gente().some(u => u.id === para))) para = null;
  $('#emotes').hidden = !participo(); $('#emotes').setAttribute('aria-expanded', para !== null);
  $('#panel').hidden = para === null;
  if (para === null) return;
  const mio = para === yo.id, todos = gente().sort((a, b) => (b.id === yo.id) - (a.id === yo.id));
  pon($('#panel'), `<header><h2>${mio ? 'Tú solo' : 'Contra ' + h(todos.find(u => u.id === para).nombre)}</h2><button type="button" class="sec" data-panel="" aria-label="Cerrar emotes">${I.x}</button></header>
    <div class="para" role="group" aria-label="A quién">${todos.map(u => `<button type="button" class="sec" data-panel="${u.id}" aria-pressed="${u.id === para}">${avatar(u)}<span>${u.id === yo.id ? 'Yo' : h(u.nombre)}</span></button>`).join('')}</div>
    <div class="emos">${Emotes.botones(mio ? Emotes.PROPIOS : Emotes.CONTRA)}</div>`);
}
function abrirPanel(id) { para = id; pintarPanel(); }
async function mandarEmote(tipo) {
  if (Date.now() < hasta) return avisar('Espera un momento antes de mandar otro.');
  hasta = Date.now() + 1600;
  const a = para === yo.id ? null : para;
  abrirPanel(null); // se cierra para que se vea la animación
  try { await aSala('emote', { tipo, a }); } catch (x) { avisar(x.message, true); }
}

function pintar() {
  const edita = enEditor(), espera = !edita && !sala;
  for (const s of ['#escena', '#mando', '#marcador']) $(s).hidden = edita || espera;
  $('#editor').hidden = !edita; $('#inicio').hidden = !espera;
  document.body.classList.toggle('tele', enTele());
  if (espera) pon($('#inicio'), inicio());
  if (edita || espera) { quitarCine(); pintarOpciones(); pon($('#mando'), ''); pintarPanel(); pintarPuntos(); despertar(); return; } // sin pulsador escondido mientras se escribe
  if (!e) return;
  if (e.fase === 'eleccion' && e.presentador?.id === yo.id && !enTele() && !concursos) traerConcursos();
  const tele = enTele(), presento = !tele && e.presentador?.id === yo.id;
  pon($('#escena'), escena(presento));
  const nuevo = pon($('#mando'), tele ? (document.fullscreenElement || !document.documentElement.requestFullscreen ? '' : '<div class="acciones"><button type="button" class="sec" id="completa">Pantalla completa</button></div>') : mando(presento, jugador(yo.id)));
  rellenar(nuevo); llevarCine();
  $('#mando').classList.toggle('entrada', !tele && !participo());
  const ultimo = e.fase === 'revelar' && e.final.destapes.at(-1), destapa = ultimo && !('bien' in ultimo) ? ultimo.id : null;
  const ficha = (u, clase, dato) => `<li class="${clase}"><button type="button" data-j="${u.id}" data-panel="${u.id}"${participo() ? '' : ' disabled'} title="Emotes">${avatar(u)}${clase.startsWith('pres') ? `<div><span>${h(u.nombre)}</span>${dato}</div>` : `<span>${h(u.nombre)}</span>${dato}`}</button></li>`;
  pon($('#marcador'), (e.presentador ? ficha(e.presentador, e.presente ? 'pres' : 'pres fuera', '<small>Host</small>') : '') + [...e.jugadores].sort((a, b) => b.puntos - a.puntos).map(j => ficha(j.usuario, `${j.usuario.id === (e.turno ?? destapa) ? 'turno' : ''} ${j.fallado ? 'fallado' : ''} ${j.conectado ? '' : 'fuera'}`, `${j.listo ? svg('<path d="M5 12.500l4.600 4.600L19 7.500"/>', 'role="img" aria-label="Listo"') : ''}<b class="${j.puntos < 0 ? 'neg' : ''}">${j.puntos}</b>`)).join(''));
  if (e.lamina?.luego && e.presentador?.id === yo.id) imagen(e.lamina.luego); // la siguiente, para que salga sin esperar
  pintarPanel(); pintarPuntos(); pintarOpciones(); despertar();
}

/* ---------- cuenta atrás para responder: la lleva cada pantalla con lo que le dice el servidor que queda ---------- */
let acaba = null, reloj = 0, dicho = null; // acaba: en el tiempo de esta página; dicho: el último segundo que ha sonado
function ponerReloj(antes) {
  if (e.queda === null) { clearInterval(reloj); reloj = 0; acaba = dicho = null; return; }
  const fin = performance.now() + e.queda;
  if (acaba === null || antes?.turno !== e.turno || Math.abs(fin - acaba) > 1000) { acaba = fin; dicho = null; } // si no, sigue como iba, sin saltos
  if (!reloj) reloj = setInterval(tic, 100);
  tic();
}
function tic() {
  const falta = Math.max(0, acaba - performance.now()), s = Math.ceil(falta / 1000), r = $('.reloj');
  if (r) { r.textContent = s || 'Tiempo'; r.parentElement.style.setProperty('--queda', falta / 1000 / (e.concurso.segundos || 1)); }
  if (dicho === s) return; const primero = dicho === null; dicho = s;
  if (!primero && suena() && !enEditor()) s ? s <= 3 && Sonido.prisa(s % 2) : Sonido.campana(2);
}

/* cada cambio de fase suena en la tele o en casa de quien presenta; a los demás, solo su propio pulsador */
function sonar(antes, ahora) {
  if (!antes) return;
  const vistos = x => (x.final?.destapes || []).filter(d => 'bien' in d), v = vistos(ahora);
  if (v.length > vistos(antes).length) { if (suena()) (ahora.prueba.modo === 'cerca' ? v.some(d => d.bien) : v.at(-1).bien) ? Sonido.gana() : Sonido.empate(); return; }
  if (antes.fase === ahora.fase && antes.turno === ahora.turno) return;
  if (ahora.fase === 'tablero' && !ahora.terminado || ahora.fase === 'resuelta' && (antes.prueba?.n !== ahora.prueba.n || antes.prueba?.aparte !== ahora.prueba.aparte)) return; // el host ha vuelto a donde estaba
  const mio = ahora.turno === yo.id && antes.turno !== yo.id;
  if (!suena()) { if (mio) Sonido.miVoto(); else if (['abierta', 'apuestas', 'respuestas'].includes(ahora.fase) && jugador(yo.id) && navigator.vibrate) navigator.vibrate(40); return; }
  if (['leyendo', 'comodin', 'apuestas', 'libre'].includes(ahora.fase) || antes.fase === 'apostando') Sonido.emote('brillo');
  else if (ahora.fase === 'turno') Sonido.voto(4);
  else if (antes.fase === 'blanco') { if (ahora.comodin?.golpe) Sonido.emote('zas'); }
  else if (['blanco', 'resuelta'].includes(ahora.fase) && ahora.acierto) Sonido.gana();
  else if (antes.fase === 'turno') Sonido.empate();
  else if (ahora.fase === 'abierta' || ahora.fase === 'respuestas') Sonido.campana(1);
  else if (ahora.terminado) Sonido.campana(3);
}

/** Abre la partida que diga la dirección, o la pantalla de inicio. */
function situar() {
  const n = +(location.hash.match(/^#(?:partida|pantalla)-(\d+)$/) || [])[1] || null; if (enEditor() || n === sala) return;
  $$('dialog').forEach(d => d.close()); // los de la partida anterior
  sala = n; e = null; hayTele = aqui = callado = false; puesto = undefined; clearInterval(reloj); reloj = 0; acaba = dicho = null; quitarCine();
  for (const s of ['#escena', '#mando', '#marcador']) pon($(s), '');
}
function cerrada() {
  if (!callado) avisar('La partida se ha cerrado.'); callado = false;
  if (enEditor()) { sala = e = null; puntos?.close(); pintar(); if (location.hash === '#concursos') verEditor(); return; } // sin tocar lo que se esté escribiendo
  history.replaceState(null, '', location.pathname); cambiaVista();
}
async function refrescar() {
  const en = sala;
  if (!en) { if (enEditor()) return; try { partidas = (await leer(`/${JUEGO}/partidas`)).partidas; } catch (x) { return avisar(x.message, true); } if (!sala) pintar(); return; }
  try { const n = await leer(`/${JUEGO}/partida/${en}/estado`); if (en !== sala) return; if (!e || n.version >= e.version) { /* que el panel no tape el pulsador */ if (['abierta', 'apuestas', 'apostando', 'blanco', 'respuestas'].includes(n.fase) && e?.fase !== n.fase) para = null; const antes = e; e = n; pintar(); ponerReloj(antes); sonar(antes, n); } } catch (x) { if (en === sala) x.estado === 404 ? cerrada() : avisar(x.message, true); }
}

async function hacer(b) {
  const a = b.dataset.a, datos = a === 'preparar' ? { concurso: +b.dataset.id } : ['elegir', 'aparte', 'lamina'].includes(a) ? { n: +b.dataset.n } : ['comodin', 'blanco'].includes(a) ? { a: +b.dataset.id || null } : a === 'video' ? { va: b.dataset.va === '1' } : a === 'juzgar' || a === 'veredicto' ? { bien: b.dataset.bien === '1' } : {};
  if (b._ocupado) return; // un doble toque no cuenta dos veces
  if (a === 'siguiente' && e.fase === 'tablero' && !e.terminado && !await confirmar('Saltar a la siguiente prueba', 'Quedan casillas sin jugar.', 'Saltar')) return;
  if (a === 'atras' && ['apuestas', 'respuestas'].includes(e.fase) && e.jugadores.some(j => j.listo) && !await confirmar('Volver', 'Se pierde lo que ya han enviado.', 'Volver')) return;
  const faltan = a === 'cerrar' ? e.jugadores.filter(j => j.conectado && !j.listo).map(j => j.usuario.nombre) : [];
  if (faltan.length && !await confirmar(e.fase === 'apuestas' ? 'Cerrar apuestas' : 'Cerrar respuestas', `Todavía ${faltan.length > 1 ? 'faltan' : 'falta'} ${lista(faltan)}.`, 'Cerrar')) return;
  if (a === 'reiniciar' && e.fase !== 'fin' && (e.hechas || e.fase !== 'tablero' || e.prueba.n > 1) && !await confirmar('Cambiar de concurso', 'Los puntos vuelven a cero.', 'Cambiar')) return;
  if (a === 'terminar' && !await confirmar('Terminar concurso', 'Se verá quién gana con los puntos que hay ahora.', 'Terminar')) return;
  if (a === 'borrar' && e.jugadores.length && !await confirmar('Cerrar partida', 'Se cerrará para todos.', 'Cerrar')) return;
  if (['presentar', 'unirse'].includes(a) && !await dejar(e.otra)) return;
  if (a === 'presentar' && jugador(yo.id)?.puntos && !await confirmar('Ser host', 'Dejas de jugar y pierdes tus puntos.', 'Ser host')) return;
  if (a === 'salir' && jugador(yo.id)?.puntos && !await confirmar('Salir de la partida', 'Perderás tus puntos.', 'Salir')) return;
  const fuera = a === 'salir' && !!jugador(yo.id); b._ocupado = true; callado = a === 'borrar' || a === 'salir';
  try { await aSala(a, datos); if (fuera) location.hash = ''; } catch (x) { callado = false; avisar(x.message, true); } finally { b._ocupado = false; }
  await refrescar(); callado = false;
}

function cambiaVista() { concursos = null; para = null; situar(); pintar(); if (enEditor()) verEditor(); else refrescar(); scrollTo(0, 0); }

/** Mientras se juega, la pantalla no se apaga: un móvil bloqueado se queda sin pulsador. */
let despierta = null, pidiendo = false;
async function despertar() {
  const toca = !!e && document.visibilityState === 'visible' && (enTele() || participo()) && !enEditor() && !['eleccion', 'fin'].includes(e.fase);
  if (pidiendo) return; pidiendo = true;
  try {
    if (toca && (!despierta || despierta.released)) { despierta = null; despierta = await navigator.wakeLock?.request('screen') || null; }
    else if (!toca && despierta) { const d = despierta; despierta = null; await d.release(); }
  } catch { /* sin permiso o con poca batería */ } finally { pidiendo = false; }
}

/** Las flechas del teclado y los mandos de presentaciones pasan las diapositivas, también desde la pantalla de la tele. */
function pasarLamina(ev) {
  const mas = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[ev.key], l = e?.lamina;
  if (!mas || !l || e.presentador?.id !== yo.id || ev.ctrlKey || ev.altKey || ev.metaKey || ev.target.matches?.('input, select, textarea')) return false;
  const n = l.n + mas; if (n >= 0 && n < l.de && e.fase !== 'revelar') aSala('lamina', { n }).then(refrescar, x => avisar(x.message, true));
  return true;
}

(async () => {
  try { yo = (await leer('/yo')).yo; } catch (x) { return avisar(x.message, true); }
  if (!yo) return location.replace('/entrar?a=' + encodeURIComponent(location.pathname + location.hash));
  $('#quien').innerHTML = `${avatar(yo)}<b>${h(yo.nombre)}</b>`; $('#emotes').innerHTML = I.emote; $('#menu').innerHTML = I.menu; $('#mas').innerHTML = Dib.puntos;
  Tema.alCambiar = pintarOpciones; Volumen.alCambiar = pintarVolumen; pintarOpciones();
  document.addEventListener('input', ev => { const k = ev.target.dataset.vol; if (k) Volumen.poner(k, +ev.target.value); });
  document.addEventListener('change', ev => { if (ev.target.dataset.vol === 'efectos' && Volumen.de('efectos')) Sonido.voto(4); }); // para oír cómo queda
  document.addEventListener('fullscreenchange', pintar);
  document.addEventListener('click', ev => {
    const b = ev.target.closest('button, a');
    if (b?.hash?.startsWith('#pantalla')) hayTele = true;
    if (b?.id === 'completa') return document.documentElement.requestFullscreen().catch(() => {});
    if (b?.id === 'mas') return abrirOpciones($('#opciones').hidden);
    if (b?.id === 'tema') return Tema.alternar();
    if (b?.dataset.mudo) return Volumen.alternar(b.dataset.mudo);
    if (!$('#opciones').hidden && (b || !$('#opciones').contains(ev.target))) abrirOpciones(false);
    if (b?.dataset.cuanto) { $('#mia').value = b.dataset.cuanto; return; }
    if (b && 'invitar' in b.dataset) return abrirInvitar();
    if (b?.id === 'puntos') return abrirPuntos();
    if (b?.id === 'reserva') return abrirReserva();
    if (b?.id === 'aqui') { aqui = !aqui; pintar(); if (aqui) llevarCine(true); return; }
    if (b?.id === 'emotes') return abrirPanel(para === null ? yo.id : null);
    if (b?.dataset.emote) return mandarEmote(b.dataset.emote);
    if (b && 'panel' in b.dataset) return abrirPanel(+b.dataset.panel || null);
    if (para !== null && !$('#panel').contains(ev.target)) abrirPanel(null);
  });
  document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (b && !b.classList.contains('pulsador')) hacer(b); });
  // el pulsador salta al tocar, sin esperar a levantar el dedo; en el ordenador vale también el espacio
  document.addEventListener('pointerdown', ev => { const b = ev.target.closest('.pulsador:enabled'); if (b) hacer(b); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#opciones').hidden) { abrirOpciones(false); return $('#mas').focus(); } if (ev.key === 'Escape' && para !== null) return abrirPanel(null); if (enEditor() || ev.target.closest?.('#panel, .cab, dialog')) return; if (pasarLamina(ev)) return ev.preventDefault(); const b = $('.pulsador:enabled'); if (b && !ev.repeat && (ev.code === 'Space' || (ev.key === 'Enter' && ev.target === b))) { ev.preventDefault(); hacer(b); } });
  addEventListener('hashchange', cambiaVista); cambiaVista();
  // las pestañas de este navegador se cuentan si hay una con la pantalla de la tele, para que no suene todo dos veces
  if (window.BroadcastChannel) {
    const teles = new BroadcastChannel(JUEGO), di = () => teles.postMessage({ que: enTele() ? 'hay' : '?', sala });
    teles.onmessage = ({ data: { que, sala: cual } }) => { if (que === '?') { if (enTele()) di(); } else if (!enTele() && cual === sala) { hayTele = que === 'hay'; if (!hayTele) di(); } };
    addEventListener('pagehide', () => { if (enTele()) teles.postMessage({ que: 'no hay', sala }); }); addEventListener('hashchange', di); di();
  }
  new ResizeObserver(colocarCine).observe($('#escena')); addEventListener('resize', colocarCine);
  let canal = null;
  const escuchar = () => { canal?.close(); canal = new EventSource(`/api/${JUEGO}/eventos`); canal.onopen = refrescar; canal.onmessage = alLlegar; };
  const alLlegar = m => {
    const d = JSON.parse(m.data); if (d.invita) return invitado(d.invita);
    if (sala && d.partida !== sala) return;
    if (!d.emote) return refrescar();
    if (!e || enEditor()) return;
    Emotes.lanzar(d.emote, gente(), { suena: suena(), raiz: $('#marcador') });
    if (d.emote.a === yo.id && !enTele() && navigator.vibrate) navigator.vibrate(60);
  };
  escuchar();
  // al volver al móvil después de tenerlo bloqueado, la conexión suele estar muerta
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { escuchar(); despertar(); } });
  setInterval(refrescar, 10000); // para enterarse de quién se ha desconectado
})();
