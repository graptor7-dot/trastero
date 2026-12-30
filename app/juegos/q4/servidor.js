/* Qué o Quién es Qué o Quién (Q4): quién es quién para dos, con preguntas escritas.
   Las reglas y los secretos viven aquí; a cada jugador solo se le manda lo que puede ver.
   Cada partida se guarda entera en cada cambio: se puede dejar a medias y seguir otro día. */
import { readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

const CASILLAS = 50, MAX_TEXTO = 200, MAX_ESPERANDO = 5, DIA = 864e5, OLVIDO = 60 * DIA;
const RESPUESTAS = { pregunta: ['si', 'no', 'ambos', 'nose'], intento: ['si', 'no'] };
const HOME = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/home/';

/* ---------- los personajes ---------- */
const crudo = JSON.parse(readFileSync(new URL('./datos/personajes.json', import.meta.url), 'utf8'));
const pokes = crudo.pokemon.map(([nombre, wiki], i) => ({ ref: `pokemon/${i + 1}`, nombre, obra: 'Pokémon', imagen: `${HOME}${i + 1}.png`, wiki })).filter(p => p.wiki);
const suyas = crudo.categorias.map(c => [c, c.personajes.map(p => ({ ref: `${c.id}/${p.id}`, nombre: p.nombre, obra: p.obra, imagen: p.imagen.startsWith('https:') ? p.imagen : `/q4/img/${c.id}/${p.imagen}`, wiki: p.wiki }))]);
const FICHAS = new Map([...pokes, ...suyas.flatMap(([, v]) => v)].map(f => [f.ref, f]));
/** Quien comparte una categoría con otra: «videojuegos/mario», o «videojuegos:Super Mario» para todos los de esa obra. */
const compartidos = x => { const [, id, obra] = x.match(/^([a-z0-9-]+):(.+)$/) || []; return obra ? suyas.find(([c]) => c.id === id)?.[1].filter(f => f.obra === obra) || [] : [FICHAS.get(x)].filter(Boolean); };
const entre = (...tramos) => pokes.filter(p => tramos.some(([a, b = a]) => +p.ref.slice(8) >= a && +p.ref.slice(8) <= b));
const INICIALES = [1, 152, 252, 387, 495, 650, 722, 810, 906].map(n => [n, n + 8]);
const LEGENDARIOS = [[144, 146], [150, 151], [243, 245], [249, 251], [377, 386], [480, 494], [638, 649], [716, 721], [772, 773], [785, 792], [800, 802], [807, 809], [888, 898], [905], [1001, 1004], [1007, 1010], [1014, 1017], [1020, 1025]];
const CATEGORIAS = new Map([
  ...[
    ['pokemon', 'Pokémon', pokes], ['kanto', 'Kanto', entre([1, 151])], ['johto', 'Johto', entre([152, 251])], ['hoenn', 'Hoenn', entre([252, 386])],
    ['sinnoh', 'Sinnoh', entre([387, 493])], ['teselia', 'Teselia', entre([494, 649])], ['kalos', 'Kalos', entre([650, 721])], ['alola', 'Alola', entre([722, 809])],
    ['galar', 'Galar', entre([810, 905])], ['paldea', 'Paldea', entre([906, 1025])], ['iniciales', 'Iniciales', entre(...INICIALES)], ['legendarios', 'Legendarios', entre(...LEGENDARIOS)]
  ].map(([id, nombre, fichas]) => [id, { nombre, grupo: 'Pokémon', fichas }]),
  ...suyas.map(([c, propias]) => [c.id, { nombre: c.nombre, grupo: c.grupo, fichas: [...new Map([...(c.incluye || []).flatMap(compartidos), ...propias].map(f => [f.ref, f])).values()] }])
]);
const GRUPOS = ['Pokémon', 'Videojuegos', 'Anime', 'Dibujos y cine', 'Superhéroes', 'Mundo real'];
// la cara de cada categoría en la portada; si alguna faltara, sale la primera que haya
const CARAS = {
  pokemon: 'pokemon/25', kanto: 'pokemon/6', johto: 'pokemon/157', hoenn: 'pokemon/254', sinnoh: 'pokemon/448', teselia: 'pokemon/571', kalos: 'pokemon/658', alola: 'pokemon/778', galar: 'pokemon/887', paldea: 'pokemon/1000', iniciales: 'pokemon/1', legendarios: 'pokemon/150',
  videojuegos: 'videojuegos/pac-man', smash: 'smash/captain-falcon', 'super-mario': 'videojuegos/mario', zelda: 'videojuegos/link', nintendo: 'videojuegos/kirby', playstation: 'videojuegos/crash-bandicoot', 'final-fantasy': 'videojuegos/cloud-strife', sonic: 'videojuegos/sonic', lucha: 'videojuegos/ryu', lol: 'lol/teemo', 'animal-crossing': 'videojuegos/canela',
  anime: 'anime/doraemon', 'dragon-ball': 'anime/son-goku', 'one-piece': 'anime/monkey-d-luffy', naruto: 'anime/naruto-uzumaki', bleach: 'anime/ichigo-kurosaki', 'my-hero-academia': 'anime/izuku-midoriya', jojo: 'anime/jotaro-kujo', 'hunter-x-hunter': 'anime/killua-zoldyck', 'ataque-a-los-titanes': 'anime/levi-ackerman', 'kimetsu-no-yaiba': 'anime/tanjiro-kamado', 'jujutsu-kaisen': 'anime/satoru-gojo',
  animacion: 'animacion/bob-esponja', 'disney-y-pixar': 'animacion/stitch', 'los-simpson': 'animacion/homer-simpson', cine: 'cine/indiana-jones', 'star-wars': 'cine/darth-vader', 'harry-potter': 'cine/harry-potter', superheroes: 'superheroes/deadpool', marvel: 'superheroes/spider-man', dc: 'superheroes/batman',
  famosos: 'famosos/salvador-dali', musica: 'famosos/freddie-mercury', deporte: 'famosos/lionel-messi', animales: 'animales/leon', cosas: 'cosas/lavadora', monumentos: 'cosas/torre-eiffel', comida: 'cosas/pizza'
};
const caraDe = (id, c) => (FICHAS.get(CARAS[id]) || c.fichas[0])?.imagen;
// las cinco del abanico de la portada salen de aquí, distintas cada vez
const ABANICO = ['pokemon/6', 'pokemon/143', 'pokemon/150', 'pokemon/7', 'videojuegos/kirby', 'videojuegos/yoshi', 'videojuegos/crash-bandicoot', 'videojuegos/spyro', 'videojuegos/samus-aran', 'videojuegos/sonic', 'videojuegos/toad', 'animacion/shrek', 'animacion/homer-simpson', 'animacion/stitch', 'animacion/bender', 'animacion/snoopy', 'animacion/patricio-estrella', 'anime/agumon', 'cine/bb-8', 'cine/chewbacca', 'animales/rana', 'cosas/game-boy'];
const barajar = v => { v = [...v]; for (let i = v.length - 1; i > 0; i--) { const j = randomInt(i + 1); [v[i], v[j]] = [v[j], v[i]]; } return v; };
/** Un tablero con las categorías elegidas a partes iguales, sin repetir a nadie ni juntar a dos que se llamen igual.
    Si entre todas no llegan a 50, salen los que haya. */
function repartir(ids) {
  const montones = ids.map(id => barajar((CATEGORIAS.get(id) || CATEGORIAS.get('pokemon')).fichas)), tablero = new Map();
  while (tablero.size < CASILLAS && montones.some(m => m.length)) for (const m of montones) { let f; while ((f = m.pop()) && tablero.has(f.nombre)); if (f && tablero.size < CASILLAS) tablero.set(f.nombre, f); }
  return barajar(tablero.values());
}

const lucidas = ABANICO.map(r => FICHAS.get(r)).filter(Boolean).map(({ nombre, imagen }) => ({ nombre, imagen }));

export default function ({ ruta, bd, emitir, usuario, Fallo }) {
  /* Una partida: { id, categorias, jugadores: [id, id], para, fase, tablero, secretos, turno, jugadas, tachados, ganador, motivo, siguiente }
     fase: espera → juego → fin
     jugadas: [{ de, tipo: 'pregunta' | 'intento', texto | casilla, respuesta }]. La última sin respuesta es la que está en el aire.
     secretos y tachados van por id de jugador y guardan posiciones del tablero. */
  bd.crear('CREATE TABLE IF NOT EXISTS partidas (id INTEGER PRIMARY KEY AUTOINCREMENT, datos TEXT NOT NULL, cambiada INTEGER NOT NULL)');
  /** El tablero guarda las fichas del día en que empezó; si alguna ha cambiado de foto o de enlace, vale la de ahora. */
  const abrir = f => { const p = { ...JSON.parse(f.datos), id: f.id, cambiada: f.cambiada }; p.tablero = (p.tablero || []).map(x => FICHAS.get(x.ref) || x); return p; };
  const todas = () => bd.todos('SELECT * FROM partidas ORDER BY cambiada DESC').map(abrir);
  const guardar = p => { const { id, cambiada, ...d } = p; bd.haz('UPDATE partidas SET datos = ?, cambiada = ? WHERE id = ?', JSON.stringify(d), Date.now(), id); };
  const borrar = p => bd.haz('DELETE FROM partidas WHERE id = ?', p.id);
  const avisar = p => { emitir({ partida: p.id }, p.jugadores); return { ok: true }; }, avisarLista = () => emitir({ lista: true });
  const partida = id => { const f = bd.uno('SELECT * FROM partidas WHERE id = ?', id); if (!f) throw new Fallo(404, 'Esa partida ya no existe.'); return abrir(f); };
  const rival = (p, yo) => p.jugadores.find(j => j !== yo) ?? null;
  const enElAire = p => { const u = p.jugadas.at(-1); return u && !u.respuesta ? u : null; };
  const casilla = (p, n) => { if (!Number.isInteger(n) || !p.tablero[n]) throw new Fallo(400, 'Ese personaje no está en el tablero.'); return n; };
  const terminar = (p, ganador, motivo) => { p.fase = 'fin'; p.ganador = ganador; p.motivo = motivo; };

  /** Declara una ruta de una partida en marcha en la que estás. */
  const enJuego = (camino, f) => ruta('POST', '/partida/:n' + camino, 1, ({ yo, d }, id) => {
    const p = partida(id);
    if (!p.jugadores.includes(yo.id)) throw new Fallo(403, 'No estás en esta partida.');
    if (p.fase !== 'juego') throw new Fallo(409, p.fase === 'fin' ? 'La partida ya ha terminado.' : 'La partida no ha empezado.');
    return f(p, yo.id, d);
  });
  const miTurno = (p, yo) => { if (p.turno !== yo) throw new Fallo(409, 'No es tu turno.'); if (enElAire(p)) throw new Fallo(409, 'Espera a que te contesten.'); };

  function crear(yo, categorias, para = null) {
    const id = Number(bd.haz('INSERT INTO partidas (datos, cambiada) VALUES (?, ?)', '{}', Date.now()).lastInsertRowid);
    const p = { id, categorias, jugadores: [yo], para, fase: 'espera', tablero: [], secretos: {}, turno: null, jugadas: [], tachados: {}, ganador: null, motivo: null, siguiente: null };
    guardar(p); return p;
  }
  function empezar(p, yo) {
    p.jugadores.push(yo); p.fase = 'juego'; p.tablero = repartir(p.categorias);
    const [a, b] = barajar(p.tablero.keys()); // cada uno el suyo, nunca el mismo
    p.secretos = { [p.jugadores[0]]: a, [yo]: b }; p.tachados = { [p.jugadores[0]]: [], [yo]: [] };
    p.turno = p.jugadores[randomInt(2)];
    guardar(p); avisar(p);
  }

  /* ---------- la lista ---------- */
  const nombres = p => p.categorias.map(c => CATEGORIAS.get(c)?.nombre || 'Pokémon');
  ruta('GET', '/inicio', 1, ({ yo }) => {
    bd.haz('DELETE FROM partidas WHERE cambiada < ?', Date.now() - OLVIDO);
    const v = todas(), resumen = p => ({
      id: p.id, categorias: nombres(p), fase: p.fase, cambiada: p.cambiada, rival: usuario(rival(p, yo.id) ?? p.para),
      ...(p.fase === 'fin' ? { gano: p.ganador === yo.id } : {}), ...(p.fase === 'juego' ? { toca: enElAire(p) ? p.turno !== yo.id : p.turno === yo.id } : {})
    });
    return {
      categorias: [...CATEGORIAS].map(([id, c]) => ({ id, nombre: c.nombre, grupo: c.grupo, total: c.fichas.length, imagen: caraDe(id, c) })).sort((a, b) => GRUPOS.indexOf(a.grupo) - GRUPOS.indexOf(b.grupo)),
      abanico: barajar(lucidas).slice(0, 5),
      mias: v.filter(p => p.jugadores.includes(yo.id)).slice(0, 20).map(resumen),
      abiertas: v.filter(p => p.fase === 'espera' && !p.jugadores.includes(yo.id) && (!p.para || p.para === yo.id)).map(resumen)
    };
  });
  ruta('POST', '/partidas', 1, ({ yo, d }) => {
    const c = Array.isArray(d.categorias) ? [...new Set(d.categorias)] : [];
    if (!c.length || c.some(x => !CATEGORIAS.has(x))) throw new Fallo(400, 'Elige al menos una categoría.');
    if (todas().filter(p => p.fase === 'espera' && p.jugadores[0] === yo.id).length >= MAX_ESPERANDO) throw new Fallo(409, 'Ya tienes varias partidas esperando rival. Cancela alguna antes.');
    const p = crear(yo.id, c); avisarLista(); return { id: p.id };
  });
  ruta('POST', '/partida/:n/entrar', 1, ({ yo }, id) => {
    const p = partida(id);
    if (p.jugadores.includes(yo.id)) return { ok: true };
    if (p.fase !== 'espera') throw new Fallo(409, 'Esa partida ya está completa.');
    if (p.para && p.para !== yo.id) throw new Fallo(403, 'Esa revancha es para otra persona.');
    empezar(p, yo.id); avisarLista(); return { ok: true };
  });
  /** Cancela la que espera rival; en una empezada es rendirse. */
  ruta('POST', '/partida/:n/salir', 1, ({ yo }, id) => {
    const p = partida(id);
    if (!p.jugadores.includes(yo.id)) throw new Fallo(403, 'No estás en esta partida.');
    if (p.fase === 'espera') { borrar(p); avisarLista(); } else if (p.fase === 'juego') { terminar(p, rival(p, yo.id), 'abandono'); guardar(p); avisar(p); }
    return { ok: true };
  });
  ruta('POST', '/partida/:n/revancha', 1, ({ yo }, id) => {
    const p = partida(id), otro = rival(p, yo.id);
    if (!p.jugadores.includes(yo.id)) throw new Fallo(403, 'No estás en esta partida.');
    if (p.fase !== 'fin') throw new Fallo(409, 'Primero hay que acabar esta.');
    const s = p.siguiente && bd.uno('SELECT * FROM partidas WHERE id = ?', p.siguiente), hay = s && abrir(s);
    if (hay) { if (!hay.jugadores.includes(yo.id)) empezar(hay, yo.id); return { id: hay.id }; }
    const n = crear(yo.id, p.categorias, otro); p.siguiente = n.id; guardar(p); avisar(p); avisarLista(); return { id: n.id };
  });

  /* ---------- la partida ---------- */
  ruta('GET', '/partida/:n', 1, ({ yo }, id) => {
    const p = partida(id), dentro = p.jugadores.includes(yo.id), otro = dentro ? rival(p, yo.id) : p.jugadores[0], fin = p.fase === 'fin';
    if (!dentro && (p.fase !== 'espera' || p.para && p.para !== yo.id)) throw new Fallo(403, 'Esa partida ya está completa.');
    const base = { id: p.id, fase: p.fase, dentro, categorias: nombres(p), rival: usuario(otro ?? p.para) };
    if (p.fase === 'espera') return base;
    const ver = n => ({ casilla: n, ...p.tablero[n] }); // con el enlace a su wiki
    return {
      ...base, turno: p.turno, tablero: p.tablero.map(({ nombre, obra, imagen }) => ({ nombre, obra, imagen })), secreto: ver(p.secretos[yo.id]), tachados: p.tachados[yo.id],
      jugadas: p.jugadas.map(j => ({ mia: j.de === yo.id, tipo: j.tipo, texto: j.texto ?? null, casilla: j.casilla ?? null, respuesta: j.respuesta })),
      ...(fin ? { gano: p.ganador === yo.id, motivo: p.motivo, suyo: ver(p.secretos[otro]), revancha: revanchaDe(p, yo.id) } : {})
    };
  });
  /** null si nadie la ha pedido; si no, quién la pidió y si aún se puede entrar. */
  function revanchaDe(p, yo) {
    const f = p.siguiente && bd.uno('SELECT * FROM partidas WHERE id = ?', p.siguiente); if (!f) return null;
    const s = abrir(f); return { id: s.id, mia: s.jugadores[0] === yo, fase: s.fase };
  }
  enJuego('/preguntar', (p, yo, d) => {
    miTurno(p, yo);
    const texto = String(d.texto ?? '').replace(/\s+/g, ' ').trim();
    if (!texto) throw new Fallo(400, 'Escribe la pregunta.');
    if (texto.length > MAX_TEXTO) throw new Fallo(400, `La pregunta es muy larga: como mucho ${MAX_TEXTO} letras.`);
    p.jugadas.push({ de: yo, tipo: 'pregunta', texto, respuesta: null }); guardar(p); return avisar(p);
  });
  enJuego('/resolver', (p, yo, d) => {
    miTurno(p, yo); const n = casilla(p, d.casilla);
    if (n === p.secretos[yo]) throw new Fallo(400, 'Ese es el tuyo. El de tu rival es otro.');
    p.jugadas.push({ de: yo, tipo: 'intento', casilla: n, respuesta: null }); guardar(p); return avisar(p);
  });
  enJuego('/responder', (p, yo, d) => {
    const j = enElAire(p);
    if (!j || j.de === yo) throw new Fallo(409, 'No tienes nada que contestar.');
    if (d.jugada !== p.jugadas.length - 1) throw new Fallo(409, 'Esa ya estaba contestada.');
    if (!RESPUESTAS[j.tipo].includes(d.respuesta)) throw new Fallo(400, 'Esa respuesta no vale.');
    if (j.tipo === 'intento') { // lo confirma el rival, pero sin equivocarse: aquí se sabe cuál es
      const acierta = j.casilla === p.secretos[yo];
      if (acierta !== (d.respuesta === 'si')) throw new Fallo(400, acierta ? 'Míralo bien: sí que es el tuyo.' : 'Míralo bien: ese no es el tuyo.');
      if (acierta) terminar(p, j.de, 'acierto');
      else if (!p.tachados[j.de].includes(j.casilla)) p.tachados[j.de].push(j.casilla);
    }
    j.respuesta = d.respuesta;
    if (d.respuesta !== 'nose') p.turno = yo; // con un «no lo sé» no se gasta el turno
    guardar(p); return avisar(p);
  });
  enJuego('/tachar', (p, yo, d) => {
    const n = casilla(p, d.casilla), sin = p.tachados[yo].filter(x => x !== n);
    p.tachados[yo] = d.si ? [...sin, n] : sin; guardar(p); return { ok: true };
  });
}
