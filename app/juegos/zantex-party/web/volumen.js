/* El volumen de los efectos y el de los vídeos, por separado. Se recuerda en este dispositivo y vale para todas sus pestañas:
   desde la del host se puede bajar la de la tele.
   Los efectos son los de Kofufu, que no tienen volumen: aquí se les pone un mando a la salida, sin tocar su archivo. */
'use strict';
const Volumen = (() => {
  const CLAVE = 'zantex-party-volumen', DE_SERIE = { efectos: 50, videos: 80 }, mandos = [];
  let v, antes = { ...DE_SERIE };
  const leer = () => { v = { ...DE_SERIE }; try { const g = JSON.parse(localStorage.getItem(CLAVE)); for (const k in v) if (g?.[k] >= 0 && g[k] <= 100) v[k] = g[k]; } catch { /* sin almacenamiento */ } };
  const fuerza = () => (v.efectos / 100) ** 2; // el oído no va en línea recta: así, la mitad de la barra suena a la mitad
  const Contexto = window.AudioContext || window.webkitAudioContext;
  if (Contexto) window.AudioContext = class extends Contexto {
    constructor(...a) { super(...a); const m = this.createGain(); m.gain.value = fuerza(); m.connect(super.destination); this.mando = m; mandos.push(m); }
    get destination() { return this.mando || super.destination; }
  };
  const V = {
    alCambiar: null,
    // quien los tuviera silenciados del todo en Kofufu, aquí los ve a cero
    de: que => que === 'efectos' && !Sonido.activo() ? 0 : v[que],
    poner(que, n) {
      v[que] = n; if (n) { antes[que] = n; if (que === 'efectos' && !Sonido.activo()) Sonido.alternar(); }
      try { localStorage.setItem(CLAVE, JSON.stringify(v)); } catch { /* vale solo para esta visita */ } aplicar();
    },
    alternar(que) { V.poner(que, V.de(que) ? 0 : v[que] || antes[que]); }
  };
  function aplicar() { for (const m of mandos) m.gain.setTargetAtTime(fuerza(), m.context.currentTime, .02); V.alCambiar?.(); }
  addEventListener('storage', e => { if (e.key === CLAVE) { leer(); aplicar(); } });
  leer(); return V;
})();
