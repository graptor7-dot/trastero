/* Prepara personajes.json y las imágenes de web/img a partir de lista.txt.
   Uso, desde la carpeta del juego: node datos/traer.js [categoría …]   (con --paginas, solo comprueba los enlaces)
   Comprueba en la wiki de cada uno que la página existe, guarda su enlace y se trae una imagen
   pequeña de la fuente que diga la lista (las de Fandom no: su servidor no admite programas). Solo descarga lo que falta: para cambiar una imagen, bórrala y repite.
   Una imagen puesta a mano (web/img/<categoría>/<id>.webp, .png o .jpg) se respeta. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url)), IMG = join(AQUI, '..', 'web', 'img'), SALIDA = join(AQUI, 'personajes.json');
const AGENTE = { 'User-Agent': 'Mozilla/5.0 (compatible; juego-de-amigos/1.0)' }, LADO = 330;
const TIPOS = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' };
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const espera = ms => new Promise(r => setTimeout(r, ms));
async function pedir(url, extra, opciones) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...opciones, headers: { ...AGENTE, ...extra }, signal: AbortSignal.timeout(20000) }).catch(e => ({ status: 0, statusText: e.message }));
    if (r.ok) return r;
    if (i === 5 || ![0, 429, 500, 502, 503].includes(r.status)) throw new Error(`${r.status} ${r.statusText} en ${url}`);
    await espera(Math.max(+r.headers?.get('retry-after') || 0, 3 * (i + 1)) * 1000);
  }
}
/** Hace f con cada cosa, unas pocas a la vez para no abusar de los servidores. */
async function enTandas(cosas, f, aLaVez = 6) { const cola = [...cosas.entries()]; await Promise.all(Array.from({ length: aLaVez }, async () => { for (let x; (x = cola.shift());) await f(x[1], x[0]); })); }
const trozos = (v, n) => Array.from({ length: Math.ceil(v.length / n) }, (_, i) => v.slice(i * n, i * n + n));

/* ---------- los que vienen todos juntos ---------- */
const json = async u => (await pedir(u)).json(), LOL = 'https://ddragon.leagueoflegends.com/', AC = 'https://raw.githubusercontent.com/alexislours/ACNHAPI/master/', AMIIBO = 'https://raw.githubusercontent.com/N3evin/AmiiboAPI/master/';
const deGolpe = {
  lol: async () => Object.values((await json(`${LOL}cdn/${(await json(LOL + 'api/versions.json'))[0]}/data/es_ES/champion.json`)).data).map(x => ({ id: slug(x.name), nombre: x.name, obra: 'League of Legends', wiki: 'leagueoflegends', pagina: x.name, fuente: 'lol', origen: `${LOL}cdn/img/champion/loading/${x.id}_0.jpg` })),
  vecinos: async () => { const v = Object.values(await json(AC + 'villagers.json')).map(x => [x.name['name-EUes'], x['file-name']]); return v.map(([nombre, f]) => ({ id: slug(nombre), nombre, obra: 'Animal Crossing', wiki: 'animalcrossing', pagina: nombre, fuente: 'enlace', imagen: `${AC}images/villagers/${f}.png` })); }
};

/* ---------- la lista ---------- */
const categorias = [], FUENTES = 'en|anilist|heroes|smash|amiibo|simpsons|hp'; let cat, wiki, obra, fuente;
for (const l of readFileSync(join(AQUI, 'lista.txt'), 'utf8').split(/\r?\n/).map(l => l.trim())) {
  if (!l || l.startsWith(';')) continue;
  const [a, b, f] = l.replace(/^(==|@|\+|\*)/, '').split('|').map(s => s.trim());
  if (l.startsWith('==')) categorias.push(cat = { id: a, nombre: b, grupo: f, incluye: [], personajes: [] });
  else if (l.startsWith('+')) cat.incluye.push(...a.split(';').map(s => s.trim()).filter(Boolean));
  else if (l.startsWith('*')) cat.personajes.push(...await deGolpe[a]());
  else if (l.startsWith('@')) { wiki = a; obra = b; fuente = f || 'wiki'; }
  else for (const p of l.split(';').map(s => s.trim()).filter(Boolean)) { const [izq, img] = p.split(/\s+~\s+/), [nombre, pag = nombre] = izq.split(/\s+=\s+/), [, otra, clave] = (img || nombre).match(new RegExp(`^(?:(${FUENTES}):)?(.+)$`)), [, w, pagina] = pag.match(/^(?:([a-z0-9-]+):)?(.+)$/); cat.personajes.push({ id: slug(nombre), nombre, obra, wiki: w || wiki, pagina, fuente: otra || fuente, clave }); }
}
for (const c of categorias) { const v = c.personajes.map(p => p.id), rep = v.filter((x, i) => v.indexOf(x) !== i); if (rep.length) throw new Error(`Repetidos en ${c.id}: ${rep}`); }

/* ---------- páginas ---------- */
const API = { en: 'https://en.wikipedia.org/w/api.php', wikipedia: 'https://es.wikipedia.org/w/api.php', wikidex: 'https://www.wikidex.net/api.php', hieloyfuego: 'https://hieloyfuego.fandom.com/api.php', bobesponja: 'https://bobesponja.fandom.com/api.php' };
const apiDe = w => API[w] || `https://${w}.fandom.com/es/api.php`;
/** Busca hasta 40 páginas de una vez y devuelve título → { titulo, url, imagen }, o nada si no existe. */
async function paginas(w, titulos) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, redirects: 1, titles: titulos.join('|'), prop: 'info|pageimages|pageprops', inprop: 'url', ppprop: 'disambiguation', pithumbsize: LADO, pilimit: 50, pilicense: 'any' });
  const r = (await (await pedir(`${apiDe(w)}?${q}`)).json()).query, salto = new Map([...(r.normalized || []), ...(r.redirects || [])].map(x => [x.from, x.to])), por = new Map((r.pages || []).map(p => [p.title, p]));
  return new Map(titulos.map(t => { let f = t; for (let i = 0; i < 4 && salto.has(f); i++) f = salto.get(f); const p = por.get(f); return [t, p && !p.missing && !p.invalid ? { titulo: p.title, url: p.fullurl, imagen: p.thumbnail?.source, dudosa: !!p.pageprops && 'disambiguation' in p.pageprops } : null]; }));
}

const soloPaginas = process.argv.includes('--paginas'), pedidas = process.argv.slice(2).filter(a => !a.startsWith('--')), antes = existsSync(SALIDA) ? JSON.parse(readFileSync(SALIDA, 'utf8')) : { categorias: [] }, fallos = [];
const haz = categorias.filter(c => !pedidas.length || pedidas.includes(c.id)), lotes = [];
for (const w of new Set(haz.flatMap(c => c.personajes.map(p => p.wiki)))) for (const t of trozos(haz.flatMap(c => c.personajes.filter(p => p.wiki === w)), 40)) lotes.push([w, t]);
await enTandas(lotes, async ([w, ps]) => {
  try { const r = await paginas(w, ps.map(p => p.pagina)); for (const p of ps) p.ficha = r.get(p.pagina); } catch (e) { fallos.push(`${w}: ${e.message}`); }
});

/* ---------- imágenes ---------- */
const todos = haz.flatMap(c => c.personajes.map(p => [c, p])), quien = ([c, p]) => `${c.id} · ${p.nombre}`;
for (const [c, p] of todos) {
  mkdirSync(join(IMG, c.id), { recursive: true });
  p.imagen ||= Object.values(TIPOS).map(x => `${p.id}.${x}`).find(f => existsSync(join(IMG, c.id, f)));
  if (!p.ficha) fallos.push(`sin página: ${quien([c, p])} (${p.wiki}: ${p.pagina})`);
  else if (p.ficha.dudosa) { fallos.push(`es una desambiguación: ${quien([c, p])} (${p.wiki}: ${p.pagina})`); p.ficha = null; }
}
if (soloPaginas) { console.log(`${todos.length} personajes, ${fallos.length} sin página:\n` + fallos.sort().join('\n')); process.exit(); }
// cada fuente dice de dónde sale la imagen de cada uno: la deja en p.origen
const faltan = todos.filter(([, p]) => p.ficha && !p.imagen), de = f => faltan.filter(([, p]) => p.fuente === f || p.fuente.startsWith(f + ':'));
for (const [, p] of de('wiki')) p.origen = p.ficha.imagen;
const HEROES = 'https://raw.githubusercontent.com/akabab/superhero-api/master/api/';
const deHeroes = todos.filter(([, p]) => p.fuente === 'heroes');
if (deHeroes.length) { const v = await (await pedir(HEROES + 'all.json')).json(); for (const [, p] of deHeroes) { const x = v.find(x => x.slug === p.clave || x.name === p.clave); p.imagen = x ? `${HEROES}images/sm/${x.slug}.jpg` : null; } } // se enlazan, no se copian
for (const [, p] of de('smash')) p.origen = `https://www.smashbros.com/assets_v2/img/fighter/thumb_a/${p.clave}.png`;
for (const [, p] of de('simpsons')) p.origen = `https://cdn.thesimpsonsapi.com/500/character/${p.clave}.webp`;
for (const [, p] of todos) if (p.fuente === 'hp') p.imagen = `https://raw.githubusercontent.com/KostaSav/hp-api/master/public/images/${p.clave}`; // y estas
const deAmiibo = todos.filter(([, p]) => p.fuente === 'amiibo');
if (deAmiibo.length) { const v = Object.entries((await json(AMIIBO + 'database/amiibo.json')).amiibos); for (const [, p] of deAmiibo) { const x = v.find(([, a]) => a.name === p.clave); if (x) p.imagen = `${AMIIBO}images/icon_${x[0].slice(2, 10)}-${x[0].slice(10)}.png`; else fallos.push(`sin amiibo: ${p.clave}`); } } // también se enlazan
const baja = async ([c, p]) => {
  if (!p.origen) return void fallos.push(`sin imagen: ${quien([c, p])} (${p.fuente}: ${p.clave})`);
  try {
    const r = await pedir(p.origen, { Accept: 'image/webp,image/*' }), tipo = TIPOS[r.headers.get('content-type')?.split(';')[0]];
    if (!tipo) return void fallos.push(`imagen de tipo raro: ${quien([c, p])}`);
    writeFileSync(join(IMG, c.id, p.imagen = `${p.id}.${tipo}`), Buffer.from(await r.arrayBuffer()));
  } catch (e) { p.imagen = null; fallos.push(`${quien([c, p])}: ${e.message}`); }
};
/** Algunos artículos no declaran imagen principal: se busca la primera que haya en la ficha del principio. */
async function deLaFicha(t) {
  const api = async q => (await (await pedir(`${API.en}?${new URLSearchParams({ action: 'query', format: 'json', formatversion: 2, ...q })}`)).json()).query;
  const textos = new Map((await api({ titles: t.map(([, p]) => p.articulo).join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' })).pages.map(p => [p.title, p.revisions?.[0].slots.main.content.slice(0, 6000) || '']));
  for (const [, p] of t) p.archivo = textos.get(p.articulo)?.match(/\|\s*image\d?\s*=[^\n|]*?(?:File:|Image:)?([^\n|[\]{}:<>=]+\.(?:png|jpe?g|webp|svg|gif))/i)?.[1].trim();
  const con = t.filter(([, p]) => p.archivo); if (!con.length) return;
  const r = await api({ titles: con.map(([, p]) => 'File:' + p.archivo).join('|'), prop: 'imageinfo', iiprop: 'url', iiurlwidth: LADO }), a = new Map((r.normalized || []).map(x => [x.from, x.to])), urls = new Map(r.pages.map(p => [p.title, p.imageinfo?.[0].thumburl]));
  for (const [, p] of con) { const f = 'File:' + p.archivo; p.origen = urls.get(a.get(f) || f); }
}
async function wikipedias() {
  await enTandas(trozos(de('en'), 40), async t => { const r = await paginas('en', t.map(([, p]) => p.clave)); for (const [, p] of t) { const f = r.get(p.clave); if (f && !f.dudosa && !f.titulo.startsWith('List of')) { p.origen = f.imagen; p.articulo = f.titulo; } } });
  await enTandas(trozos(de('en').filter(([, p]) => p.articulo && !p.origen), 40), t => deLaFicha(t).catch(e => fallos.push(`fichas de Wikipedia: ${e.message}`)), 1);
  await enTandas([...de('wiki'), ...de('en')], async x => { await baja(x); await espera(900); }, 1); // a una por segundo: Wikimedia corta a quien va más deprisa
}
/** AniList admite pocas consultas por minuto: van varias personas en cada una, y si dice que esperemos, se espera. */
async function anilist() {
  for (const t of trozos(de('anilist'), 10)) {
    const query = `{${t.map(([, p], i) => `p${i}: Page(perPage: 6) { characters(${p.clave[0] === '#' ? `id: ${+p.clave.slice(1)}` : `search: ${JSON.stringify(p.clave)}, sort: FAVOURITES_DESC`}) { image { large } media(perPage: 8) { nodes { title { romaji english } } } } }`).join(' ')}}`;
    try {
      const d = (await (await pedir('https://graphql.anilist.co', { 'Content-Type': 'application/json' }, { method: 'POST', body: JSON.stringify({ query }) })).json()).data;
      t.forEach(([, p], i) => { const obra = (p.fuente.split(/:(.+)/)[1] || p.obra).replace('The Legend of ', '').toLowerCase(); p.origen = d[`p${i}`].characters.find(x => p.clave[0] === '#' || x.media.nodes.some(m => `${m.title.romaji} ${m.title.english}`.toLowerCase().includes(obra)))?.image.large; });
    } catch (e) { fallos.push(`AniList: ${e.message}`); }
    await enTandas(t, baja, 3); console.log(`AniList: ${t.map(([, p]) => p.nombre).join(', ')}`);
  }
}
await Promise.all([wikipedias(), anilist(), enTandas(faltan.filter(([, p]) => ['smash', 'simpsons', 'lol'].includes(p.fuente)), async x => { await baja(x); await espera(200); }, 2)]);
for (const [c, p] of deHeroes) if (!p.imagen) fallos.push(`sin imagen: ${quien([c, p])} (heroes: ${p.clave})`);

/* ---------- Pokémon ---------- */
let pokemon = antes.pokemon;
if (!pokemon || pedidas.includes('pokemon')) {
  const pk = JSON.parse(readFileSync(join(AQUI, '..', '..', '..', 'web', 'pokemon', 'datos.json'), 'utf8')).pk; pokemon = Array(pk.length);
  await enTandas(trozos(pk.map((nombre, i) => ({ nombre, i })), 40), async t => { const r = await paginas('wikidex', t.map(p => p.nombre)); for (const p of t) { const f = r.get(p.nombre); if (!f) fallos.push(`sin página en WikiDex: ${p.nombre}`); pokemon[p.i] = [p.nombre, f?.url || null]; } });
}

const listas = categorias.map(c => haz.includes(c) ? { id: c.id, nombre: c.nombre, grupo: c.grupo, incluye: c.incluye, personajes: c.personajes.filter(p => p.imagen && p.ficha).map(p => ({ id: p.id, nombre: p.nombre, obra: p.obra, imagen: p.imagen, wiki: p.ficha.url })) } : antes.categorias.find(a => a.id === c.id)).filter(Boolean);
writeFileSync(SALIDA, JSON.stringify({ pokemon, categorias: listas }, null, 1));
const usadas = new Set(listas.flatMap(c => c.personajes.map(p => `${c.id}/${p.imagen}`)));
for (const c of listas) { mkdirSync(join(IMG, c.id), { recursive: true }); const s = readdirSync(join(IMG, c.id)).filter(f => !usadas.has(`${c.id}/${f}`)); console.log(`${c.id}: ${c.personajes.length} propios${s.length ? ' — imágenes sin usar: ' + s.join(', ') : ''}`); }
console.log(`pokemon: ${pokemon.length}`); if (fallos.length) console.log(`\n${fallos.length} por arreglar:\n` + fallos.sort().join('\n'));
