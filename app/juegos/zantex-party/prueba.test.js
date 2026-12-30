// Las reglas del juego sin navegador: node --test juegos/zantex-party/prueba.test.js (desde app/)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirJuego } from '../../servidor/bd.js';
import montar from './servidor.js';
import { numero } from './concursos.js';

class Fallo extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const dir = mkdtempSync(join(tmpdir(), 'zantex-')), gente = { 1: 'Pre', 2: 'Ana', 3: 'Zoe' };
const bd = abrirJuego(dir, 'zantex-party'); let con = [1, 2, 3], rutas, sala, avisos = [];
const arrancar = () => { rutas = []; montar({ bd, Fallo, emitir(d, a) { avisos.push([d, a]); }, conectados: () => con, usuario: id => gente[id] ? { id, nombre: gente[id] } : null, ruta: (m, p, n, f) => rutas.push([m, new RegExp('^' + p.replaceAll(':n', '(\\d+)') + '$'), f]) }); };
arrancar(); after(() => { bd.cerrar(); rmSync(dir, { recursive: true, force: true }); });
// lo que no es de los concursos ni de la lista va a la partida en la que se está probando
const pide = (m, id, u, d = {}) => { if (!/^\/(concurso|imagen|partida)/.test(u)) u = `/partida/${sala}${u}`; for (const [m2, re, f] of rutas) { const ok = m === m2 && u.match(re); if (ok) return f({ yo: { id, nombre: gente[id] }, d }, ...ok.slice(1).map(Number)); } throw new Error('sin ruta ' + u); };
const ve = (id, u = '/estado') => pide('GET', id, u), haz = (id, u, d) => pide('POST', id, u, d), falla = (e, f) => assert.throws(f, x => x.estado === e);
const puntos = () => Object.fromEntries(ve(1).jugadores.map(j => [j.usuario.nombre, j.puntos]));
let id, img;

test('un concurso se edita por piezas y solo lo toca su autor', () => {
  id = haz(1, '/concursos', { nombre: ' Mío ' }).id; const u = `/concurso/${id}`;
  assert.equal(ve(1, u).nombre, 'Mío'); assert.equal(ve(1, u).pruebas[0].categorias.length, 5);
  falla(404, () => ve(2, u)); falla(404, () => haz(2, u + '/casilla', { p: 0, c: 0, f: 0, valor: 1 })); falla(404, () => haz(1, '/concurso/0/ajustes', { nombre: 'x' }));
  haz(1, u + '/tamano', { p: 0, categorias: 2, filas: 2 }); haz(1, u + '/fila', { p: 0, f: 1, valor: 250 }); haz(1, u + '/categoria', { p: 0, c: 0, nombre: 'Banderas' });
  haz(1, u + '/casilla', { p: 0, c: 0, f: 0, valor: 50, texto: 'P', respuesta: 'R' });
  haz(1, u + '/tamano', { p: 0, categorias: 3, filas: 3 }); const c = ve(1, u).pruebas[0].categorias;
  assert.deepEqual(c[0].casillas[0], { valor: 50, texto: 'P', respuesta: 'R', imagen: null, video: null, comodin: null }); assert.deepEqual(c[2].casillas.map(x => x.valor), [50, 250, 450]);
  for (const d of [{ c: 9, f: 0, valor: 1 }, { c: 0, f: 0, valor: -1 }, { c: 0, f: 0, valor: 1.5 }, { c: 0, f: 0, valor: 1, imagen: 99 }]) falla(400, () => haz(1, u + '/casilla', { p: 0, ...d }));
  falla(400, () => haz(1, u + '/tamano', { p: 0, categorias: 9, filas: 1 }));
});
test('las imágenes llegan a trozos y no se adelantan', () => {
  const datos = Buffer.alloc(30000, 7).toString('base64'), r = haz(1, `/concurso/${id}/imagen`, { tipo: 'image/jpeg', tam: datos.length }); img = r.id;
  const trozo = i => datos.slice(i * r.trozo, (i + 1) * r.trozo), pon = () => haz(1, `/concurso/${id}/casilla`, { p: 0, c: 1, f: 1, valor: 250, texto: '', respuesta: 'Foto', imagen: img });
  haz(1, `/imagen/${img}/trozo`, { i: 0, datos: trozo(0) }); falla(400, pon); falla(404, () => haz(2, `/imagen/${img}/trozo`, { i: 1, datos: trozo(1) }));
  falla(400, () => haz(1, `/imagen/${img}/trozo`, { i: 1, datos: '<b>' }));
  for (let i = 1; i * r.trozo < datos.length; i++) haz(1, `/imagen/${img}/trozo`, { i, datos: trozo(i) });
  pon(); assert.equal(ve(1, `/imagen/${img}`).datos, datos); falla(404, () => ve(2, `/imagen/${img}`));
  falla(400, () => haz(1, `/concurso/${id}/imagen`, { tipo: 'image/svg+xml', tam: 10 })); falla(400, () => haz(1, `/concurso/${id}/imagen`, { tipo: 'image/gif', tam: 9e6 }));
});
test('compartir y duplicar', () => {
  falla(404, () => haz(2, `/concurso/${id}/duplicar`)); haz(1, `/concurso/${id}/ajustes`, { compartido: true });
  const copia = haz(2, `/concurso/${id}/duplicar`).id, x = ve(2, `/concurso/${copia}`).pruebas[0].categorias[1].casillas[1];
  assert.notEqual(x.imagen, img); assert.equal(ve(2, `/imagen/${x.imagen}`).datos, ve(1, `/imagen/${img}`).datos);
  haz(2, `/concurso/${copia}/borrar`); falla(404, () => ve(2, `/imagen/${x.imagen}`)); assert.ok(ve(1, `/imagen/${img}`));
  assert.ok(haz(2, '/concurso/0/duplicar').id, 'el de ejemplo también');
});
test('los concursos de serie están completos, se copian con sus dibujos y no se adelantan', () => {
  const fichas = ve(2, '/concursos').concursos.filter(c => !c.autor && c.id); assert.equal(fichas.length, 4);
  for (const f of fichas) {
    assert.equal(f.llenas, f.casillas); falla(404, () => ve(2, `/concurso/${f.id}`)); falla(404, () => haz(2, `/concurso/${f.id}/borrar`));
    const copia = haz(2, `/concurso/${f.id}/duplicar`).id, { pruebas } = ve(2, `/concurso/${copia}`), casillas = pruebas[0].categorias.flatMap(c => c.casillas);
    assert.equal(casillas.length, 25); assert.ok(pruebas[0].categorias.every(c => c.nombre.length <= 40));
    for (const x of pruebas.flatMap(p => p.tipo === 'tablero' ? casillas : [p, ...p.laminas])) {
      assert.ok(x.texto.length <= 400 && (x.respuesta || '').length <= 150); if ('respuesta' in x && x.modo !== 'libre') assert.ok(x.respuesta);
      if (x.video) assert.ok(/^[\w-]{11}$/.test(x.video.id) && x.video.a > x.video.de);
    }
    const fotos = casillas.filter(x => x.imagen); assert.equal(fotos.length, 5);
    for (const x of fotos) { const i = ve(2, `/imagen/${x.imagen}`); assert.match(Buffer.from(i.datos, 'base64').toString(), /^<svg [\s\S]*<\/svg>\s*$/); }
    haz(2, `/concurso/${copia}/borrar`);
  }
  falla(404, () => ve(2, `/imagen/${1e9 + 1}`));
});
test('partida: elegir concurso, casillas vacías, imagen en pantalla y secreto', () => {
  sala = haz(1, '/partidas').id; haz(2, '/unirse'); haz(3, '/unirse'); falla(409, () => haz(1, '/elegir', { n: 0 })); falla(403, () => haz(2, '/preparar', { concurso: id }));
  falla(409, () => haz(1, '/preparar', { concurso: haz(1, '/concursos', {}).id })); haz(1, '/preparar', { concurso: id });
  falla(400, () => haz(1, '/elegir', { n: 1 })); haz(1, '/elegir', { n: 4 });
  assert.equal(ve(2).pista.respuesta, undefined); assert.equal(ve(1).pista.respuesta, 'Foto'); assert.ok(ve(2, `/imagen/${img}`).datos);
  haz(1, '/abrir'); assert.ok(haz(2, '/pulsar').ok); assert.equal(haz(3, '/pulsar').ok, false); haz(1, '/juzgar', { bien: false }); haz(3, '/pulsar'); haz(1, '/juzgar', { bien: true });
  assert.deepEqual(puntos(), { Ana: -250, Zoe: 250 }); haz(1, '/volver'); falla(404, () => ve(2, `/imagen/${img}`));
});
test('puntos a mano, pasar y deshacer', () => {
  falla(403, () => haz(2, '/puntos', { a: 2, cuanto: 5 })); haz(1, '/puntos', { a: 2, cuanto: 300 }); haz(1, '/pasar', { de: 3, a: 2, cuanto: 100 });
  assert.deepEqual(puntos(), { Ana: 150, Zoe: 150 }); assert.equal(ve(1).ultimo, 'Zoe −100, Ana +100'); assert.equal('ultimo' in ve(2), false);
  haz(1, '/deshacer'); assert.deepEqual(puntos(), { Ana: 50, Zoe: 250 });
  for (const d of [{ a: 1, cuanto: 5 }, { a: 2, cuanto: 0 }, { a: 2, cuanto: 1.5 }]) falla(400, () => haz(1, '/puntos', d));
  falla(400, () => haz(1, '/pasar', { de: 2, a: 2, cuanto: 5 })); falla(400, () => haz(1, '/pasar', { de: 2, a: 3, cuanto: -5 }));
});
test('la partida sobrevive a un reinicio y a que borren el concurso', () => {
  haz(1, `/concurso/${id}/ajustes`, { restar: false }); haz(1, `/concurso/${id}/borrar`); arrancar();
  assert.deepEqual(puntos(), { Ana: 50, Zoe: 250 }); assert.equal(ve(2).prueba.categorias[1].casillas[1].libre, false);
  haz(1, '/elegir', { n: 0 }); haz(1, '/resolver'); haz(1, '/volver'); assert.equal(ve(1).terminado, true);
  con = [1, 2]; haz(1, '/reiniciar'); assert.deepEqual(puntos(), { Ana: 0 }); assert.equal(ve(1).fase, 'eleccion');
});
test('sin restar, fallar no quita puntos', () => {
  const d = haz(1, '/concurso/0/duplicar').id; haz(1, `/concurso/${d}/ajustes`, { restar: false }); haz(1, '/preparar', { concurso: d });
  haz(1, '/elegir', { n: 0 }); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: false }); assert.deepEqual(puntos(), { Ana: 0 }); assert.equal(ve(2).fase, 'resuelta');
});

test('las pruebas se añaden, se ordenan y se borran', () => {
  id = haz(1, '/concursos', {}).id; const u = `/concurso/${id}`, tipos = () => ve(1, u).pruebas.map(p => p.tipo).join();
  assert.equal(haz(1, u + '/prueba/nueva', { tipo: 'final' }).p, 1); assert.equal(haz(1, u + '/prueba/nueva', { tipo: 'tablero' }).p, 1, 'antes de la final'); haz(1, u + '/prueba/nueva', { tipo: 'pregunta' });
  assert.equal(tipos(), 'tablero,tablero,pregunta,final'); assert.equal(ve(1, u).pruebas[1].categorias[0].casillas[4].valor, 1000);
  haz(1, u + '/prueba/mover', { p: 2, a: 0 }); assert.equal(tipos(), 'pregunta,tablero,tablero,final'); haz(1, u + '/prueba/mover', { p: 0, a: 2 }); assert.equal(tipos(), 'tablero,tablero,pregunta,final');
  haz(1, u + '/prueba/nombre', { p: 3, nombre: 'Historia' }); falla(400, () => haz(1, u + '/prueba/nueva', { tipo: 'toString' })); falla(400, () => haz(1, u + '/casilla', { p: 2, c: 0, f: 0, valor: 1 })); falla(400, () => haz(1, u + '/pregunta', { p: 0, valor: 1 }));
  haz(1, u + '/tamano', { p: 0, categorias: 1, filas: 1 }); haz(1, u + '/casilla', { p: 0, c: 0, f: 0, valor: 100, texto: 'uno', respuesta: 'r1' });
  haz(1, u + '/pregunta', { p: 2, valor: 400, texto: 'extra', respuesta: 'r2' }); haz(1, u + '/pregunta', { p: 3, valor: 200, texto: 'última', respuesta: 'r3' });
  while (ve(1, u).pruebas.length < 12) haz(1, u + '/prueba/nueva', { tipo: 'pregunta' }); falla(409, () => haz(1, u + '/prueba/nueva', { tipo: 'pregunta' }));
  const otro = haz(1, '/concursos', {}).id; falla(409, () => haz(1, `/concurso/${otro}/prueba/borrar`, { p: 0 })); falla(404, () => haz(2, u + '/prueba/borrar', { p: 0 }));
});
test('un concurso entero: tablero, extra y final con apuesta secreta', () => {
  con = [1, 2, 3]; haz(1, '/reiniciar'); haz(3, '/unirse'); haz(1, '/preparar', { concurso: id });
  assert.equal(ve(2).concurso.pruebas, 3, 'las vacías no se juegan'); assert.equal(ve(2).prueba.sigue, 'Pregunta extra');
  haz(1, '/elegir', { n: 0 }); falla(409, () => haz(1, '/siguiente')); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: true }); haz(1, '/volver'); assert.equal(ve(1).terminado, true); assert.equal(ve(1).fase, 'tablero');
  falla(403, () => haz(2, '/siguiente')); haz(1, '/siguiente'); assert.equal(ve(2).fase, 'leyendo'); assert.equal(ve(2).pista.texto, 'extra'); assert.equal(ve(2).pista.respuesta, undefined);
  haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: true }); falla(409, () => haz(1, '/volver')); assert.deepEqual(puntos(), { Ana: 500, Zoe: 0 });
  haz(1, '/siguiente'); let v = ve(3); assert.equal(v.fase, 'apuestas'); assert.equal(v.pista, null); assert.equal(v.prueba.titulo, 'Historia'); assert.equal(v.final.tope, 200); assert.equal(ve(2).final.tope, 500);
  for (const n of [201, -1, 1.5, '5']) falla(400, () => haz(3, '/apostar', { cuanto: n })); falla(403, () => haz(1, '/apostar', { cuanto: 1 }));
  haz(3, '/apostar', { cuanto: 200 }); haz(2, '/apostar', { cuanto: 300 }); assert.ok(!JSON.stringify(ve(3)).includes('300') && !JSON.stringify(ve(1).final).includes('300'), 'la apuesta es secreta'); assert.deepEqual(ve(1).jugadores.map(j => j.listo), [true, true]);
  haz(1, '/cerrar'); falla(409, () => haz(2, '/apostar', { cuanto: 0 })); assert.equal(ve(2).pista.texto, 'última'); assert.equal(ve(2).pista.respuesta, undefined);
  haz(2, '/responder', { texto: 'mal', listo: true }); haz(3, '/responder', { texto: 'r3' }); assert.deepEqual(ve(1).jugadores.map(j => j.listo), [true, false]); assert.ok(!JSON.stringify(ve(1).final).includes('mal'));
  arrancar(); haz(1, '/cerrar'); v = ve(2); assert.deepEqual(v.final.destapes, [{ id: 3, respuesta: 'r3' }], 'primero quien va por detrás, y vale el borrador'); assert.equal(v.final.quedan, 1); assert.equal(v.pista.respuesta, undefined);
  falla(409, () => haz(1, '/destapar')); haz(1, '/veredicto', { bien: true }); falla(409, () => haz(1, '/veredicto', { bien: true })); assert.deepEqual(puntos(), { Ana: 500, Zoe: 200 });
  haz(1, '/destapar'); haz(1, '/veredicto', { bien: false }); assert.deepEqual(puntos(), { Ana: 200, Zoe: 200 }); haz(1, '/destapar');
  assert.equal(ve(2).fase, 'resuelta'); assert.equal(ve(2).pista.respuesta, 'r3'); haz(1, '/siguiente'); assert.equal(ve(2).fase, 'fin'); assert.equal(ve(2).terminado, true); falla(409, () => haz(1, '/siguiente'));
});
test('si alguien se va en plena final, la partida sigue', () => {
  haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: id }); haz(1, '/siguiente'); haz(1, '/resolver'); haz(1, '/siguiente'); haz(1, '/cerrar'); haz(1, '/cerrar');
  assert.equal(ve(1).final.quedan, 1); haz(1, '/veredicto', { bien: false }); assert.deepEqual(puntos(), { Ana: 0, Zoe: 0 }, 'sin apuesta no pierde nada');
  haz(ve(1).final.destapes[0].id, '/salir'); assert.equal(ve(1).fase, 'revelar'); assert.equal(ve(1).final.destapes.length, 1); haz(ve(1).final.destapes[0].id, '/salir'); assert.equal(ve(1).fase, 'resuelta');
});
test('presentaciones: el host pasa las diapositivas y nadie las adelanta', () => {
  con = [1, 2, 3]; haz(1, '/reiniciar'); for (const j of [2, 3]) haz(j, '/unirse');
  id = haz(1, '/concursos', {}).id; const u = `/concurso/${id}`, foto = () => { const n = haz(1, u + '/imagen', { tipo: 'image/png', tam: 4 }).id; haz(1, `/imagen/${n}/trozo`, { i: 0, datos: 'AAAA' }); return n; };
  const p = haz(1, u + '/prueba/nueva', { tipo: 'pregunta' }).p, [a, b] = [foto(), foto()];
  falla(400, () => haz(1, u + '/lamina/nueva', { p, texto: ' ' })); falla(400, () => haz(1, u + '/lamina/nueva', { p, imagen: 9999 })); falla(400, () => haz(1, u + '/lamina/nueva', { p: 0, texto: 'x' }));
  haz(1, u + '/lamina/nueva', { p, imagen: a }); haz(1, u + '/lamina/nueva', { p, imagen: b, texto: 'dos' }); haz(1, u + '/lamina/nueva', { p, texto: 'tres' });
  haz(1, u + '/lamina/mover', { p, i: 2, a: 0 }); haz(1, u + '/lamina/cambiar', { p, i: 0, texto: 'uno' }); assert.deepEqual(ve(1, u).pruebas[p].laminas, [{ texto: 'uno', imagen: null, video: null }, { texto: '', imagen: a, video: null }, { texto: 'dos', imagen: b, video: null }]);
  haz(1, u + '/lamina/nueva', { p, texto: 'sobra' }); haz(1, u + '/lamina/borrar', { p, i: 3 }); falla(400, () => haz(1, u + '/lamina/borrar', { p, i: 3 }));
  falla(409, () => haz(1, '/preparar', { concurso: id })); haz(1, u + '/prueba/modo', { p, presenta: true }); haz(1, u + '/pregunta', { p, valor: 300, respuesta: 'R' });
  const copia = haz(1, u + '/duplicar').id; assert.notEqual(ve(1, `/concurso/${copia}`).pruebas[p].laminas[1].imagen, a);
  haz(1, '/preparar', { concurso: id }); assert.equal(ve(2).fase, 'leyendo'); assert.equal(ve(2).pista.texto, 'uno'); assert.equal('lamina' in ve(2), false); assert.deepEqual(ve(1).lamina, { n: 0, de: 3, luego: a });
  falla(403, () => haz(2, '/lamina', { n: 1 })); falla(400, () => haz(1, '/lamina', { n: 3 })); falla(404, () => ve(2, `/imagen/${a}`)); haz(1, '/lamina', { n: 1 }); assert.ok(ve(2, `/imagen/${a}`)); falla(404, () => ve(2, `/imagen/${b}`));
  haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/lamina', { n: 2 }); assert.equal(ve(3).pista.imagen, b); assert.equal(ve(3).fase, 'turno'); haz(1, '/juzgar', { bien: true }); assert.deepEqual(puntos(), { Ana: 300, Zoe: 0 });
  // un concurso compartido que presenta otra persona: solo ella puede ir cargando la siguiente
  haz(1, u + '/ajustes', { compartido: true }); haz(1, '/reiniciar'); haz(1, '/salir'); haz(3, '/presentar'); haz(1, '/unirse'); haz(3, '/preparar', { concurso: id }); assert.ok(ve(3, `/imagen/${a}`)); falla(404, () => ve(2, `/imagen/${a}`)); falla(404, () => ve(3, u));
  haz(3, '/reiniciar'); haz(3, '/salir'); haz(1, '/presentar'); haz(3, '/unirse'); haz(1, u + '/ajustes', { compartido: false });
});
test('todos por escrito y sin respuesta', () => {
  haz(1, '/reiniciar'); const u = `/concurso/${id}`, p = 1; for (const m of ['x', 'constructor']) falla(400, () => haz(1, u + '/prueba/modo', { p, modo: m }));
  haz(1, u + '/prueba/modo', { p, modo: 'escrito' }); haz(1, '/preparar', { concurso: id }); assert.equal(ve(2).fase, 'respuestas'); assert.equal('tope' in ve(2).final, false); falla(409, () => haz(2, '/apostar', { cuanto: 1 }));
  haz(2, '/responder', { texto: 'mal', listo: true }); haz(1, '/cerrar'); haz(1, '/veredicto', { bien: false }); haz(1, '/destapar'); haz(1, '/veredicto', { bien: false }); assert.deepEqual(puntos(), { Ana: -300, Zoe: 0 }, 'quien no contesta no pierde');
  assert.deepEqual(ve(3).final.destapes.map(d => d.puntos).sort(), [-300, 0]);
  haz(1, '/reiniciar'); haz(1, u + '/prueba/modo', { p, modo: 'libre' }); haz(1, '/preparar', { concurso: id }); assert.equal(ve(2).fase, 'libre'); assert.equal(ve(2).pista.respuesta, undefined); assert.equal(ve(2).pista.valor, null);
  haz(1, '/lamina', { n: 2 }); haz(1, '/puntos', { a: 3, cuanto: 50 }); haz(1, '/resolver'); assert.equal(ve(2).pista.respuesta, 'R'); haz(1, '/siguiente'); assert.equal(ve(2).fase, 'fin'); assert.deepEqual(puntos(), { Ana: 0, Zoe: 50 });
});
test('quien más se acerque: gana solo, y si empatan, todos', () => {
  for (const [a, b] of [['1993', 1993], ['1.500', 1500], ['1.234.567,5', 1234567.5], ['3,5', 3.5], ['3.5', 3.5], ['26 episodios', 26], ['−4', -4], ['ni idea', null], ['', null], [undefined, null]]) assert.equal(numero(a), b, String(a));
  const c = haz(1, '/concursos', { nombre: 'Cerca' }).id, u = '/concurso/' + c, texto = '¿Cuántos?'; haz(1, u + '/prueba/nueva', { tipo: 'pregunta' });
  haz(1, u + '/prueba/modo', { p: 1, modo: 'cerca' }); haz(1, u + '/pregunta', { p: 1, texto, respuesta: '151', valor: 300 }); haz(1, u + '/prueba/borrar', { p: 0 });
  const juega = (ana, zoe) => { haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: c }); for (const [i, x] of [[2, ana], [3, zoe]]) if (x) haz(i, '/responder', { texto: x, listo: true }); haz(1, '/cerrar'); return puntos(); };
  assert.deepEqual(juega('150', '140'), { Ana: 300, Zoe: 0 }); assert.equal(ve(2).fase, 'resuelta'); assert.deepEqual(ve(2).final.destapes.map(d => [d.id, d.respuesta, d.bien]), [[2, '150', true], [3, '140', false]]);
  haz(1, '/deshacer'); assert.deepEqual(puntos(), { Ana: 0, Zoe: 0 });
  assert.deepEqual(juega('150', '152'), { Ana: 300, Zoe: 300 }); assert.deepEqual(juega('', '9000'), { Ana: 0, Zoe: 300 }); assert.deepEqual(juega('', ''), { Ana: 0, Zoe: 0 }); assert.equal(ve(1).fase, 'resuelta');
  haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: c }); falla(400, () => haz(2, '/responder', { texto: 'muchos', listo: true })); haz(2, '/responder', { texto: '100' }); assert.equal(ve(3).final.destapes.length, 0, 'nadie ve lo de los demás'); haz(1, '/cerrar'); assert.deepEqual(puntos(), { Ana: 300, Zoe: 0 }, 'cuenta aunque no le dé a enviar');
  haz(1, u + '/pregunta', { p: 0, texto, respuesta: 'muchos', valor: 300 }); juega('1', '2'); assert.equal(ve(1).fase, 'revelar', 'sin número al que acercarse, juzga el host'); haz(1, '/reiniciar'); haz(1, u + '/borrar');
});
test('quitar a quien se ha ido', () => {
  haz(1, '/reiniciar'); falla(409, () => haz(1, '/quitar', { a: 3 })); con = [1, 2]; falla(403, () => haz(2, '/quitar', { a: 3 })); haz(1, '/quitar', { a: 3 }); assert.deepEqual(puntos(), { Ana: 0 });
  falla(400, () => haz(1, '/quitar', { a: 3 })); con = [1, 2, 3]; haz(3, '/unirse');
});
test('en reserva: se lanza cuando se quiera y el concurso sigue donde estaba', () => {
  haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: 0 }); assert.equal(ve(1).concurso.pruebas, 3); assert.equal('reserva' in ve(2), false); assert.deepEqual(ve(1).reserva, [{ n: 0, titulo: 'Desempate', usada: false }]);
  haz(1, '/elegir', { n: 0 }); falla(409, () => haz(1, '/aparte', { n: 0 })); haz(1, '/resolver'); haz(1, '/volver');
  falla(403, () => haz(2, '/aparte', { n: 0 })); falla(400, () => haz(1, '/aparte', { n: 1 })); haz(1, '/aparte', { n: 0 }); assert.equal(ve(2).fase, 'respuestas'); assert.equal(ve(2).prueba.titulo, 'Desempate'); falla(409, () => haz(1, '/volver'));
  haz(2, '/responder', { texto: '88', listo: true }); arrancar(); haz(1, '/cerrar'); while (ve(1).fase === 'revelar') { haz(1, '/veredicto', { bien: ve(1).final.destapes.at(-1).respuesta === '88' }); haz(1, '/destapar'); }
  falla(409, () => haz(1, '/siguiente')); falla(409, () => haz(1, '/aparte', { n: 0 })); haz(1, '/volver'); const v = ve(1); assert.equal(v.fase, 'tablero'); assert.equal(v.prueba.categorias[0].casillas[0].libre, false); assert.equal(v.prueba.categorias[0].casillas[1].libre, true); assert.equal(v.reserva[0].usada, true); assert.deepEqual(puntos(), { Ana: 200, Zoe: 0 });
  haz(1, '/siguiente'); assert.equal(ve(2).prueba.titulo, 'Adivina la película'); haz(1, '/resolver'); haz(1, '/siguiente'); haz(1, '/cerrar'); haz(1, '/cerrar'); while (ve(1).fase === 'revelar') { haz(1, '/veredicto', { bien: false }); haz(1, '/destapar'); } haz(1, '/siguiente'); assert.equal(ve(1).fase, 'fin');
  haz(1, '/aparte', { n: 0 }); haz(1, '/cerrar'); while (ve(1).fase === 'revelar') { haz(1, '/veredicto', { bien: true }); haz(1, '/destapar'); } haz(1, '/volver'); assert.equal(ve(1).fase, 'fin', 'también sirve para desempatar'); assert.deepEqual(puntos(), { Ana: 400, Zoe: 200 });
  const u = `/concurso/${haz(1, '/concurso/0/duplicar').id}`; falla(400, () => haz(1, u + '/prueba/modo', { p: 2, reserva: true })); assert.equal(haz(1, u + '/prueba/nueva', { tipo: 'pregunta' }).p, 2, 'antes de la final aunque haya reserva detrás');
});
test('pulsadores que se abren solos al salir la pista', () => {
  haz(1, '/reiniciar'); id = haz(1, '/concurso/0/duplicar').id; const u = `/concurso/${id}`; assert.deepEqual(ve(1, u).pruebas.map(p => p.directo), [false, false, false, false]);
  falla(404, () => haz(2, u + '/prueba/directo', { p: 0, directo: true })); for (const p of [0, 1]) haz(1, u + '/prueba/directo', { p, directo: true });
  haz(1, '/preparar', { concurso: id }); haz(1, '/elegir', { n: 0 }); assert.equal(ve(2).fase, 'abierta'); assert.ok(haz(2, '/pulsar').ok); haz(1, '/juzgar', { bien: true }); haz(1, '/volver');
  haz(1, '/siguiente'); assert.equal(ve(2).fase, 'abierta'); falla(409, () => haz(1, '/abrir')); haz(1, '/resolver'); haz(1, '/siguiente'); assert.equal(ve(2).fase, 'apuestas', 'la final no cambia');
});
test('fragmentos de YouTube: se guardan inicio y fin, y nadie sabe qué vídeo es hasta que se pone', () => {
  haz(1, '/reiniciar'); id = haz(1, '/concursos', {}).id; const u = `/concurso/${id}`, video = { id: 'dQw4w9WgXcQ', de: 43, a: 58, tapado: true }, pon = (v, mas) => haz(1, u + '/casilla', { p: 0, c: 0, f: 0, valor: 100, respuesta: 'R', video: v, ...mas });
  for (const v of [{ ...video, id: 'x' }, { ...video, id: '"><script>a' }, { ...video, a: 43 }, { ...video, de: -1 }, { ...video, de: 1.5 }, 'hola', { id: video.id }]) falla(400, () => pon(v));
  pon(video, { imagen: 9999 }); assert.deepEqual(ve(1, u).pruebas[0].categorias[0].casillas[0], { valor: 100, respuesta: 'R', texto: '', imagen: null, video, comodin: null });
  const p = haz(1, u + '/prueba/nueva', { tipo: 'pregunta' }).p; haz(1, u + '/prueba/modo', { p, presenta: true }); haz(1, u + '/lamina/nueva', { p, video: { ...video, tapado: 1 } }); haz(1, u + '/lamina/nueva', { p, texto: 'dos' });
  haz(1, '/preparar', { concurso: id }); haz(1, '/elegir', { n: 0 }); assert.deepEqual(ve(2).pista.video, { n: 0, largo: 15, tapado: true }); assert.deepEqual(ve(1).pista.video, { n: 0, largo: 15, ...video });
  falla(403, () => haz(2, '/video', { va: true })); haz(1, '/video', { va: true }); const n = ve(2).pista.video.n; assert.ok(n > 0); assert.equal(ve(2).pista.video.id, video.id); haz(1, '/video', { va: true }); assert.ok(ve(2).pista.video.n > n, 'se puede repetir');
  haz(1, '/abrir'); assert.ok(ve(2).pista.video.n, 'abrir pulsadores no lo corta'); haz(2, '/pulsar'); assert.equal(ve(2).pista.video.n, 0, 'pulsar sí'); falla(409, () => haz(1, '/video', { va: true })); haz(1, '/juzgar', { bien: true }); haz(1, '/video', { va: true }); haz(1, '/volver'); assert.equal(ve(2).pista, null);
  haz(1, '/siguiente'); assert.deepEqual(ve(2).pista.video, { n: 0, largo: 15, tapado: true }); haz(1, '/video', { va: true }); haz(1, '/lamina', { n: 1 }); assert.equal(ve(2).pista.video, null); falla(400, () => haz(1, '/video', { va: true })); haz(1, '/lamina', { n: 0 }); assert.equal(ve(2).pista.video.id, undefined);
});
test('comodines: escondidos hasta que se abren, doble, apuesta, robar y restar', () => {
  con = [1, 2, 3]; haz(1, '/reiniciar'); haz(3, '/unirse'); id = haz(1, '/concursos', {}).id; const u = `/concurso/${id}`, abre = n => { haz(1, '/elegir', { n }); assert.equal(ve(2).fase, 'comodin'); assert.equal(ve(1).pista, null); };
  const acierta = j => { haz(1, '/comodin'); haz(1, '/abrir'); haz(j, '/pulsar'); haz(1, '/juzgar', { bien: true }); };
  haz(1, u + '/tamano', { p: 0, categorias: 1, filas: 6 }); falla(400, () => haz(1, u + '/casilla', { p: 0, c: 0, f: 0, valor: 1, comodin: 'x' }));
  for (const [f, comodin] of ['doble', 'apuesta', 'robar', 'restar', 'apuesta', 'robar'].entries()) haz(1, u + '/casilla', { p: 0, c: 0, f, valor: 100, texto: 't', respuesta: 'R', comodin });
  haz(1, '/ajustes'.replace(/^/, u), { restar: false }); haz(1, '/preparar', { concurso: id }); assert.ok(!/doble|robar|comodin":"/.test(JSON.stringify([ve(1), ve(2)])), 'ni el host sabe dónde están');
  abre(0); assert.equal(ve(2).comodin.tipo, 'doble'); falla(403, () => haz(2, '/comodin')); acierta(2); assert.deepEqual(puntos(), { Ana: 200, Zoe: 0 }); assert.equal(ve(2).fase, 'resuelta'); haz(1, '/volver'); assert.equal(ve(2).comodin, null);
  abre(1); falla(400, () => haz(1, '/comodin', { a: 9 })); haz(1, '/comodin', { a: 3 }); haz(1, '/comodin'); assert.equal(ve(1).fase, 'comodin'); haz(1, '/comodin', { a: 3 }); assert.equal(ve(3).comodin.tope, 100); assert.equal('tope' in ve(2).comodin, false);
  falla(403, () => haz(2, '/apostar', { cuanto: 5 })); falla(400, () => haz(3, '/apostar', { cuanto: 101 })); haz(3, '/apostar', { cuanto: 80 }); let v = ve(2); assert.equal(v.fase, 'turno'); assert.equal(v.turno, 3); assert.equal(v.pista.valor, 80); assert.equal(v.pista.respuesta, undefined);
  arrancar(); haz(1, '/juzgar', { bien: false }); assert.equal(ve(2).fase, 'resuelta', 'juega solo quien apuesta'); assert.deepEqual(puntos(), { Ana: 200, Zoe: -80 }, 'lo apostado se pierde aunque fallar no reste'); haz(1, '/volver');
  abre(2); acierta(3); v = ve(2); assert.equal(v.fase, 'blanco'); assert.equal(v.pista.respuesta, 'R'); assert.deepEqual(v.comodin.blancos, [{ id: 2, n: 100 }]); falla(403, () => haz(2, '/blanco', { a: 3 })); falla(400, () => haz(3, '/blanco', { a: 3 }));
  haz(3, '/blanco', { a: 2 }); assert.deepEqual(puntos(), { Ana: 100, Zoe: 120 }); assert.deepEqual(ve(2).comodin.golpe, { a: 2, n: 100 }); haz(1, '/deshacer'); assert.deepEqual(puntos(), { Ana: 200, Zoe: 20 }); haz(1, '/puntos', { a: 2, cuanto: -200 }); haz(1, '/volver');
  abre(3); acierta(3); haz(1, '/blanco', { a: 2 }); assert.deepEqual(puntos(), { Ana: -100, Zoe: 120 }, 'restar deja en negativo'); haz(1, '/volver');
  abre(5); acierta(3); assert.equal(ve(1).fase, 'resuelta', 'no se roba a quien no tiene'); haz(1, '/volver');
  abre(4); haz(1, '/comodin', { a: 3 }); haz(3, '/salir'); assert.equal(ve(1).fase, 'comodin'); haz(1, '/comodin', { a: 2 }); haz(2, '/apostar', { cuanto: 0 }); haz(1, '/juzgar', { bien: true }); assert.deepEqual(puntos(), { Ana: -100 }); haz(1, '/volver'); assert.equal(ve(1).fase, 'fin');
  haz(1, '/reiniciar'); haz(2, '/salir'); haz(1, '/preparar', { concurso: id }); haz(1, '/elegir', { n: 1 }); assert.equal(ve(1).fase, 'leyendo', 'sin nadie jugando no hay comodín que valga'); assert.ok(ve(1).pista); haz(2, '/unirse');
});
test('una partida guardada con la versión anterior se puede seguir', () => {
  const categorias = [{ nombre: 'A', casillas: [{ valor: 100, texto: 'x', respuesta: 'y', imagen: null }] }];
  bd.haz('DELETE FROM sala'); sala = 1; bd.haz('INSERT INTO sala VALUES (1, ?)', JSON.stringify({ presentador: 1, concurso: { id: 5, nombre: 'V', restar: true, categorias }, puntos: [[2, 70]], hechas: [], fase: 'tablero', pista: null, turno: null, fallado: [], acierto: null, historial: [] }));
  arrancar(); assert.deepEqual(puntos(), { Ana: 70 }); haz(1, '/elegir', { n: 0 }); haz(1, '/resolver'); haz(1, '/volver'); assert.equal(ve(1).fase, 'fin');
});
test('rectificar: vuelve a antes del juicio, con sus puntos', () => {
  const cs = () => haz(1, '/preparar', { concurso: 0 }); haz(1, '/reiniciar'); haz(2, '/unirse'); haz(3, '/unirse'); cs(); falla(409, () => haz(1, '/rectificar'));
  haz(1, '/elegir', { n: 0 }); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: false }); assert.deepEqual(puntos(), { Ana: -100, Zoe: 0 }); assert.equal('rectifica' in ve(2), false);
  haz(1, '/puntos', { a: 3, cuanto: 50 }); haz(3, '/pulsar'); falla(403, () => haz(2, '/rectificar')); haz(1, '/rectificar'); // Zoe ya había pulsado: deja de contar
  assert.deepEqual(puntos(), { Ana: 0, Zoe: 50 }, 'los puntos a mano no se tocan'); assert.equal(ve(1).fase, 'turno'); assert.equal(ve(1).turno, 2); assert.equal(ve(1).queda, null); assert.equal(ve(1).jugadores[0].fallado, false); assert.equal(ve(1).rectifica, false);
  haz(1, '/juzgar', { bien: false }); haz(3, '/pulsar'); haz(1, '/juzgar', { bien: false }); assert.equal(ve(1).fase, 'resuelta'); arrancar(); haz(1, '/rectificar'); assert.equal(ve(1).turno, 3); haz(1, '/rectificar'); assert.equal(ve(1).turno, 2); assert.deepEqual(puntos(), { Ana: 0, Zoe: 50 });
  haz(1, '/juzgar', { bien: true }); haz(1, '/deshacer'); haz(1, '/rectificar'); assert.deepEqual(puntos(), { Ana: 0, Zoe: 50 }, 'lo ya deshecho no se quita dos veces'); haz(1, '/juzgar', { bien: true }); haz(1, '/volver'); falla(409, () => haz(1, '/rectificar'));
  haz(1, '/elegir', { n: 11 }); haz(1, '/comodin'); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: true }); assert.equal(ve(1).fase, 'blanco'); haz(1, '/blanco', { a: 3 }); assert.deepEqual(puntos(), { Ana: 450, Zoe: 0 });
  haz(1, '/rectificar'); assert.equal(ve(1).fase, 'blanco'); assert.equal(ve(1).comodin.golpe, null); haz(1, '/rectificar'); assert.equal(ve(1).fase, 'turno'); assert.deepEqual(puntos(), { Ana: 100, Zoe: 50 });
  haz(1, '/juzgar', { bien: false }); haz(2, '/salir'); falla(409, () => haz(1, '/rectificar')); haz(2, '/unirse');
  haz(1, '/reiniciar'); cs(); haz(1, '/siguiente'); haz(1, '/resolver'); haz(1, '/siguiente'); haz(1, '/puntos', { a: 3, cuanto: 10 }); haz(2, '/apostar', { cuanto: 200 }); haz(1, '/cerrar'); haz(1, '/cerrar'); const quien = () => ve(1).final.destapes.at(-1).id; assert.equal(quien(), 2);
  haz(1, '/veredicto', { bien: false }); haz(1, '/destapar'); assert.equal(quien(), 3); haz(1, '/rectificar'); assert.equal(quien(), 2); assert.deepEqual(puntos(), { Ana: 0, Zoe: 10 }); haz(1, '/veredicto', { bien: true }); assert.deepEqual(puntos(), { Ana: 200, Zoe: 10 });
});
test('volver sin gastar la casilla ni la prueba', () => {
  const nueva = () => { haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: 0 }); }, libre = n => { const v = ve(1); assert.equal(v.fase, 'tablero'); assert.equal(v.pista, null); assert.equal(v.turno, null); assert.equal(v.hechas, 0); assert.ok(v.prueba.categorias[Math.floor(n / 3)].casillas[n % 3].libre); };
  nueva(); falla(409, () => haz(1, '/atras')); assert.equal('atras' in ve(2), false);
  haz(1, '/elegir', { n: 0 }); falla(403, () => haz(2, '/atras')); assert.equal(ve(1).atras, true); arrancar(); haz(1, '/atras'); libre(0);
  haz(1, '/elegir', { n: 0 }); haz(1, '/abrir'); haz(1, '/atras'); libre(0); assert.deepEqual(haz(2, '/pulsar'), { ok: false });
  haz(1, '/elegir', { n: 0 }); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: false }); assert.equal(ve(1).atras, false, 'ya se han movido puntos'); falla(409, () => haz(1, '/atras')); haz(1, '/rectificar'); haz(1, '/atras'); libre(0); assert.deepEqual(puntos(), { Ana: 0, Zoe: 0 });
  haz(1, '/elegir', { n: 7 }); assert.equal(ve(1).fase, 'comodin'); haz(1, '/atras'); libre(7); haz(1, '/elegir', { n: 7 }); haz(1, '/comodin', { a: 2 }); haz(1, '/atras'); libre(7); haz(1, '/elegir', { n: 7 }); haz(1, '/comodin', { a: 2 }); haz(2, '/apostar', { cuanto: 50 }); assert.equal(ve(1).fase, 'turno'); haz(1, '/atras'); libre(7);
  haz(1, '/elegir', { n: 0 }); haz(1, '/resolver'); falla(409, () => haz(1, '/atras')); haz(1, '/volver');
  haz(1, '/siguiente'); assert.equal(ve(1).prueba.n, 2); haz(1, '/atras'); let v = ve(1); assert.equal(v.prueba.n, 1); assert.equal(v.hechas, 1); assert.equal(v.atras, false);
  haz(1, '/aparte', { n: 0 }); haz(2, '/responder', { texto: '88', listo: true }); haz(1, '/atras'); v = ve(1); assert.equal(v.hechas, 1); assert.equal(v.reserva[0].usada, false); haz(1, '/aparte', { n: 0 }); assert.equal(ve(2).final.respuesta, ''); haz(1, '/atras');
  haz(1, '/siguiente'); haz(1, '/abrir'); haz(2, '/pulsar'); haz(1, '/juzgar', { bien: true }); haz(1, '/siguiente'); assert.equal(ve(1).fase, 'apuestas'); haz(2, '/apostar', { cuanto: 10 }); haz(1, '/cerrar'); haz(1, '/atras'); v = ve(1); assert.equal(v.fase, 'resuelta'); assert.equal(v.acierto, 2); assert.deepEqual(puntos(), { Ana: 500, Zoe: 0 });
  haz(1, '/siguiente'); haz(1, '/cerrar'); haz(1, '/cerrar'); falla(409, () => haz(1, '/atras')); haz(1, '/reiniciar');
});
test('cuenta atrás: empieza al pulsar y solo avisa', () => {
  const c = haz(1, '/concurso/0/duplicar').id, u = '/concurso/' + c; assert.equal(ve(1, u).segundos, 10); for (const segundos of [7, -5, '10', null]) falla(400, () => haz(1, u + '/ajustes', { segundos }));
  const empieza = segundos => { haz(1, u + '/ajustes', { segundos }); haz(1, '/reiniciar'); haz(1, '/preparar', { concurso: c }); haz(1, '/elegir', { n: 0 }); haz(1, '/abrir'); assert.equal(ve(2).queda, null); haz(2, '/pulsar'); };
  empieza(5); const { queda } = ve(3); assert.ok(queda > 4000 && queda <= 5000); haz(1, '/juzgar', { bien: false }); assert.equal(ve(1).queda, null); haz(3, '/pulsar'); assert.ok(ve(1).queda > 4000, 'cada persona tiene su tiempo');
  empieza(0); assert.equal(ve(1).queda, null); haz(1, '/reiniciar'); haz(1, u + '/borrar');
});
test('varias partidas a la vez, y cada persona en una como mucho', () => {
  const mira = (id, n, u = '/estado') => pide('GET', id, `/partida/${n}${u}`), en = (id, n, u, d) => pide('POST', id, `/partida/${n}${u}`, d), abiertas = id => ve(id, '/partidas').partidas;
  haz(1, '/borrar'); falla(404, () => ve(1)); assert.deepEqual(abiertas(1), []); con = [1, 2, 3, 4]; gente[4] = 'Leo';
  const a = haz(1, '/partidas', { concurso: 0 }).id, b = haz(2, '/partidas').id; assert.notEqual(a, b); falla(404, () => haz(3, '/partidas', { concurso: 777 }));
  en(3, a, '/unirse'); en(4, b, '/unirse'); en(1, a, '/elegir', { n: 0 }); assert.equal(mira(3, a).fase, 'leyendo'); assert.equal(mira(4, b).fase, 'eleccion'); falla(403, () => en(2, a, '/abrir'));
  assert.deepEqual(abiertas(3).map(p => [p.id, p.soy, p.concurso, p.fase, p.jugadores.length]), [[a, 'jugador', 'Concurso de ejemplo', 'jugando', 1], [b, null, null, 'eleccion', 1]]);
  arrancar(); assert.equal(mira(3, a).fase, 'leyendo', 'las dos sobreviven a un reinicio'); assert.equal(mira(4, b).fase, 'eleccion');
  en(1, a, '/puntos', { a: 3, cuanto: 70 }); assert.deepEqual(mira(3, b).otra, { host: false, puntos: 70 }); assert.deepEqual(mira(1, b).otra, { host: true, puntos: 0 }); assert.equal(mira(3, a).otra, null);
  en(3, b, '/unirse'); assert.deepEqual(mira(1, a).jugadores, []); assert.equal(mira(2, b).jugadores.length, 2, 'al entrar en una se deja la otra');
  en(1, b, '/unirse'); falla(404, () => mira(1, a)); assert.equal(abiertas(1).length, 1, 'sin nadie, se cierra'); falla(403, () => en(1, b, '/borrar'));
  en(2, b, '/salir'); assert.equal(mira(1, b).presentador, null); en(1, b, '/presentar'); assert.equal(mira(3, b).presentador.id, 1); assert.equal(mira(3, b).jugadores.length, 2);
  // sin nadie conectado solo la ve quien estaba, y al cabo de unas horas se olvida
  con = [2]; assert.deepEqual(abiertas(2), []); assert.equal(abiertas(3).length, 1); const ahora = Date.now; Date.now = () => ahora() + 13 * 3600e3; try { assert.deepEqual(abiertas(3), []); } finally { Date.now = ahora; } falla(404, () => mira(1, b)); con = [1, 2, 3, 4];
});
test('invitar, cambiar de concurso con la misma gente y terminar antes de tiempo', () => {
  sala = haz(1, '/partidas').id; haz(2, '/unirse'); const otra = haz(4, '/partidas').id; falla(409, () => haz(1, '/terminar'));
  falla(403, () => ve(3, '/libres')); assert.deepEqual(ve(1, '/libres').libres.map(l => [l.usuario.id, l.ocupado]), [[3, false], [4, true]]);
  falla(403, () => haz(3, '/invitar', { a: 4 })); falla(400, () => haz(1, '/invitar', { a: 2 })); falla(400, () => haz(1, '/invitar', { a: 9 })); avisos = []; haz(1, '/invitar', { a: 3 }); assert.deepEqual(avisos, [[{ invita: { partida: sala, de: { id: 1, nombre: 'Pre' }, concurso: null } }, [3]]]); falla(429, () => haz(1, '/invitar', { a: 3 }));
  haz(1, '/preparar', { concurso: 0 }); haz(1, '/puntos', { a: 2, cuanto: 90 }); haz(1, '/aparte', { n: 0 }); falla(403, () => haz(2, '/terminar')); haz(1, '/terminar'); let v = ve(2); assert.equal(v.fase, 'fin'); assert.equal(v.prueba.aparte, false); assert.deepEqual(puntos(), { Ana: 90 }); falla(409, () => haz(1, '/terminar'));
  falla(404, () => haz(1, '/reiniciar', { concurso: 777 })); assert.equal(ve(1).fase, 'fin'); haz(1, '/reiniciar', { concurso: 0 }); v = ve(2); assert.equal(v.fase, 'tablero'); assert.deepEqual(puntos(), { Ana: 0 });
  haz(1, '/borrar'); pide('POST', 4, `/partida/${otra}/salir`); assert.deepEqual(ve(1, '/partidas').partidas, []);
});
test('mirar un concurso sin duplicarlo', () => {
  const serie = ve(3, '/concursos').concursos.find(c => !c.autor && c.id), { pruebas } = ve(3, `/concurso/${serie.id}/ver`), foto = pruebas[0].categorias.flatMap(c => c.casillas).find(x => x.imagen);
  assert.ok(foto.respuesta); assert.ok(ve(3, `/concurso/${serie.id}/imagen/${foto.imagen}`).datos); falla(404, () => ve(3, `/concurso/0/imagen/${foto.imagen}`));
  const c = haz(1, '/concursos', {}).id; falla(404, () => ve(3, `/concurso/${c}/ver`)); haz(1, `/concurso/${c}/ajustes`, { compartido: true }); assert.ok(ve(3, `/concurso/${c}/ver`).pruebas); falla(404, () => ve(3, `/concurso/${c}`));
});
