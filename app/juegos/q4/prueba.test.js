// Las reglas del juego sin navegador: node --test juegos/q4/prueba.test.js (desde app/)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirJuego } from '../../servidor/bd.js';
import montar from './servidor.js';

class Fallo extends Error { constructor(estado, texto) { super(texto); this.estado = estado; } }
const dir = mkdtempSync(join(tmpdir(), 'q4-')), gente = { 1: 'Ana', 2: 'Leo', 3: 'Zoe' }, bd = abrirJuego(dir, 'q4');
let rutas = [], avisos = [];
montar({ bd, Fallo, emitir: (d, a) => avisos.push([d, a]), usuario: id => gente[id] ? { id, nombre: gente[id] } : null, ruta: (m, p, n, f) => rutas.push([m, new RegExp('^' + p.replaceAll(':n', '(\\d+)') + '$'), f]) });
after(() => { bd.cerrar(); rmSync(dir, { recursive: true, force: true }); });
const pide = (m, id, u, d = {}) => { for (const [m2, re, f] of rutas) { const ok = m === m2 && u.match(re); if (ok) return f({ yo: { id, nombre: gente[id] }, d }, ...ok.slice(1).map(Number)); } throw new Error('sin ruta ' + u); };
const ve = (id, u) => pide('GET', id, u), haz = (id, u, d) => pide('POST', id, u, d), falla = (e, f) => assert.throws(f, x => x.estado === e);
/** Una partida empezada: { u: su dirección, a: a quien le toca, b: el otro } */
function nueva(categorias = ['animales']) {
  const u = '/partida/' + haz(1, '/partidas', { categorias }).id; haz(2, u + '/entrar');
  const a = ve(1, u).turno; return { u, a, b: 3 - a };
}

test('todas las categorías dan para jugar, con nombre, imagen y wiki', () => {
  const { categorias } = ve(1, '/inicio'); assert.ok(categorias.length >= 45); assert.equal(new Set(categorias.map(c => c.id)).size, categorias.length);
  for (const c of categorias) { assert.ok(c.total >= 24, `${c.id} tiene ${c.total}`); assert.ok(c.imagen && c.grupo, c.id); }
  const d = JSON.parse(readFileSync(new URL('./datos/personajes.json', import.meta.url), 'utf8'));
  for (const c of d.categorias) for (const p of c.personajes) {
    assert.ok(p.nombre && p.obra, p.id); assert.match(p.wiki, /^https:\/\/(es\.wikipedia\.org\/|[\w-]+\.fandom\.com\/)/, p.id);
    assert.ok(p.imagen.startsWith('https://raw.githubusercontent.com/') || existsSync(new URL(`./web/img/${c.id}/${p.imagen}`, import.meta.url)), `falta la imagen de ${p.id}`);
  }
  // lo que una categoría comparte con otra tiene que existir
  for (const c of d.categorias) for (const x of c.incluye || []) { const [id, resto] = x.split(/[/:](.+)/), v = d.categorias.find(k => k.id === id)?.personajes; assert.ok(id === 'pokemon' ? d.pokemon[resto - 1] : v?.some(p => x.includes(':') ? p.obra === resto : p.id === resto), `${c.id} comparte ${x}`); }
  for (const [n, w] of d.pokemon) assert.match(w || '', /^https:\/\/www\.wikidex\.net\/wiki\//, n);
});
test('se crea, se espera rival y empieza al entrar', () => {
  falla(400, () => haz(1, '/partidas', { categorias: [] })); falla(400, () => haz(1, '/partidas', { categorias: ['nada'] })); falla(400, () => haz(1, '/partidas'));
  const u = '/partida/' + haz(1, '/partidas', { categorias: ['animales'] }).id;
  assert.equal(ve(1, u).fase, 'espera'); assert.equal(ve(2, '/inicio').abiertas.length, 1); assert.equal(ve(1, '/inicio').abiertas.length, 0);
  falla(409, () => haz(1, u + '/preguntar', { texto: 'x' })); haz(1, u + '/entrar'); assert.equal(ve(1, u).fase, 'espera', 'no se juega contra uno mismo');
  haz(2, u + '/entrar'); assert.equal(ve(1, u).fase, 'juego'); falla(409, () => haz(3, u + '/entrar')); falla(403, () => ve(3, u)); falla(403, () => haz(3, u + '/tachar', { casilla: 0, si: true }));
  const x = ve(1, u), y = ve(2, u); assert.equal(x.tablero.length, 50); assert.deepEqual(x.tablero, y.tablero); assert.equal(new Set(x.tablero.map(c => c.nombre)).size, 50);
  assert.notEqual(x.secreto.casilla, y.secreto.casilla); assert.equal(x.tablero[x.secreto.casilla].nombre, x.secreto.nombre); assert.match(x.secreto.wiki, /^https:/);
});
test('el secreto del rival no se manda hasta el final', () => {
  const { u } = nueva(), x = ve(1, u); assert.ok(!('suyo' in x) && !('secretos' in x)); assert.ok(x.tablero.every(c => !('wiki' in c)));
});
test('mezclar categorías las reparte a partes iguales', () => {
  const { u } = nueva(['pokemon', 'animales']), t = ve(1, u).tablero; assert.equal(t.filter(c => c.obra === 'Pokémon').length, 25);
  const v = ve(1, nueva(['pokemon', 'kanto']).u).tablero; assert.equal(new Set(v.map(c => c.nombre)).size, 50);
});
test('las categorías que comparten gente no la repiten, y una pequeña juega con los que tiene', () => {
  const t = ve(1, nueva(['videojuegos', 'smash', 'super-mario', 'nintendo', 'zelda']).u).tablero; assert.equal(t.length, 50); assert.equal(new Set(t.map(c => c.nombre)).size, 50);
  const total = ve(1, '/inicio').categorias.find(c => c.id === 'sonic').total, s = ve(1, nueva(['sonic']).u).tablero; assert.equal(s.length, Math.min(50, total));
});
test('preguntas por turnos, con las cuatro respuestas apuntadas para los dos', () => {
  const { u, a, b } = nueva(); let n = 0;
  falla(409, () => haz(b, u + '/preguntar', { texto: '¿vuela?' })); falla(400, () => haz(a, u + '/preguntar', { texto: '  ' })); falla(400, () => haz(a, u + '/preguntar', { texto: 'x'.repeat(201) }));
  const turno = (de, r) => { haz(de, u + '/preguntar', { texto: `  ¿${r}?\n ` }); falla(409, () => haz(de, u + '/preguntar', { texto: 'otra' })); falla(409, () => haz(de, u + '/responder', { respuesta: 'si', jugada: n })); haz(3 - de, u + '/responder', { respuesta: r, jugada: n++ }); };
  turno(a, 'si'); turno(b, 'no'); turno(a, 'ambos'); turno(b, 'nose'); assert.equal(ve(b, u).turno, b, 'con «no lo sé» se repite'); turno(b, 'si');
  haz(a, u + '/preguntar', { texto: 'y' }); falla(400, () => haz(b, u + '/responder', { respuesta: 'quizá', jugada: n })); falla(409, () => haz(b, u + '/responder', { respuesta: 'si', jugada: n - 1 }));
  assert.deepEqual(ve(a, u).jugadas.slice(0, 5).map(j => [j.mia, j.texto, j.respuesta]), [[true, '¿si?', 'si'], [false, '¿no?', 'no'], [true, '¿ambos?', 'ambos'], [false, '¿nose?', 'nose'], [false, '¿si?', 'si']]);
});
test('tachar es de cada uno y se guarda', () => {
  const { u } = nueva(); haz(1, u + '/tachar', { casilla: 3, si: true }); haz(1, u + '/tachar', { casilla: 3, si: true }); haz(1, u + '/tachar', { casilla: 4, si: true }); haz(1, u + '/tachar', { casilla: 4, si: false });
  assert.deepEqual(ve(1, u).tachados, [3]); assert.deepEqual(ve(2, u).tachados, []); for (const casilla of [50, -1, '3', null]) falla(400, () => haz(1, u + '/tachar', { casilla, si: true }));
});
test('resolver: lo confirma el rival, no puede equivocarse y se sigue hasta acertar', () => {
  const { u, a, b } = nueva(), suyo = ve(b, u).secreto.casilla, mio = ve(a, u).secreto.casilla, mal = [0, 1, 2].find(n => n !== suyo && n !== mio);
  falla(400, () => haz(a, u + '/resolver', { casilla: mio })); haz(a, u + '/resolver', { casilla: mal });
  falla(400, () => haz(b, u + '/responder', { respuesta: 'si', jugada: 0 })); falla(400, () => haz(b, u + '/responder', { respuesta: 'ambos', jugada: 0 })); haz(b, u + '/responder', { respuesta: 'no', jugada: 0 });
  assert.equal(ve(a, u).fase, 'juego'); assert.deepEqual(ve(a, u).tachados, [mal]); assert.equal(ve(a, u).turno, b);
  haz(b, u + '/preguntar', { texto: 'x' }); haz(a, u + '/responder', { respuesta: 'no', jugada: 1 });
  haz(a, u + '/resolver', { casilla: suyo }); falla(400, () => haz(b, u + '/responder', { respuesta: 'no', jugada: 2 })); haz(b, u + '/responder', { respuesta: 'si', jugada: 2 });
  const x = ve(a, u), y = ve(b, u); assert.equal(x.fase, 'fin'); assert.equal(x.gano, true); assert.equal(y.gano, false); assert.equal(x.suyo.casilla, suyo); assert.match(x.suyo.wiki, /^https:/);
  falla(409, () => haz(b, u + '/preguntar', { texto: 'x' }));
});
test('rendirse, cancelar y la revancha', () => {
  const { u, a, b } = nueva(); falla(409, () => haz(a, u + '/revancha')); haz(a, u + '/salir'); assert.deepEqual([ve(b, u).gano, ve(b, u).motivo], [true, 'abandono']);
  const r = haz(a, u + '/revancha').id; assert.equal(haz(a, u + '/revancha').id, r); assert.equal(ve(3, '/inicio').abiertas.length, 0); falla(403, () => haz(3, `/partida/${r}/entrar`));
  assert.equal(ve(b, u).revancha.mia, false); assert.equal(haz(b, u + '/revancha').id, r); assert.equal(ve(b, `/partida/${r}`).fase, 'juego');
  const e = '/partida/' + haz(1, '/partidas', { categorias: ['cosas'] }).id; falla(403, () => haz(3, e + '/salir')); haz(1, e + '/salir'); falla(404, () => ve(1, e));
  for (let i = 0; i < 5; i++) haz(3, '/partidas', { categorias: ['cosas'] }); falla(409, () => haz(3, '/partidas', { categorias: ['cosas'] }));
});
test('los avisos de una partida solo llegan a sus jugadores', () => { for (const [d, a] of avisos) if (d.partida) assert.ok(a?.length >= 1 && a.length <= 2); });
