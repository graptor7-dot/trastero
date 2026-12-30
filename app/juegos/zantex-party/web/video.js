/* Fragmentos de YouTube: el vídeo no se descarga ni se corta; se reproduce en su sitio desde un segundo hasta otro.
   Lo usan el editor, para elegir el trozo, y la partida. */
'use strict';
let ytListo;
function cargarYT() {
  return ytListo ||= new Promise((ok, mal) => {
    window.onYouTubeIframeAPIReady = () => ok(window.YT);
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytListo = null; s.remove(); mal(new Error('No se puede cargar YouTube. Revisa la conexión o si algún bloqueador lo impide.')); };
    document.head.append(s);
  });
}
const SIN_PERMISO = 'Ese vídeo no existe o YouTube no deja verlo en otras webs. Prueba con otro.', NO_ESTA = 'Ese vídeo no existe o es privado.';

/** '1:05' o '65' → 65; null si no es un tiempo. */
function aSegundos(t) {
  const p = String(t).trim().split(':'); if (p.length > 3 || !p.every(x => /^\d{1,5}$/.test(x)) || p.slice(1).some(x => +x > 59)) return null;
  return p.reduce((n, x) => n * 60 + +x, 0);
}
const aTiempo = s => { const m = Math.floor(s / 60), dos = n => String(n).padStart(2, '0'); return m >= 60 ? `${Math.floor(m / 60)}:${dos(m % 60)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`; };
/** Saca el vídeo de cualquier enlace de YouTube, y el momento si lo lleva (…&t=1m5s). */
function leerEnlace(texto) {
  let u; try { u = new URL(/^https?:\/\//i.test(texto.trim()) ? texto.trim() : 'https://' + texto.trim()); } catch { return null; }
  const donde = u.hostname.replace(/^(www|m|music)\./, ''), p = u.pathname.split('/');
  const id = donde === 'youtu.be' ? p[1] : ['youtube.com', 'youtube-nocookie.com'].includes(donde) ? u.searchParams.get('v') || (['shorts', 'embed', 'live', 'v'].includes(p[1]) ? p[2] : null) : null;
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const t = (u.searchParams.get('t') || u.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) || [];
  return { id, de: (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) };
}

/** Pone un reproductor en `sitio`. Devuelve { tramo(de, a), momento(), largo(), volumen(n), quitar() }.
    solo: sin controles y arrancando ya el tramo. volumen(): el que hay que ponerle al empezar. alAcabar(): el tramo ha llegado al final. alFallar(texto): no se puede ver. */
async function ponerVideo(sitio, { id, de = 0, a = null }, { solo = false, volumen, alListo, alAcabar, alFallar } = {}) {
  const YT = await cargarYT(); if (!sitio.isConnected) return null;
  const div = document.createElement('div'); sitio.replaceChildren(div);
  let listo = false, fin = a, reloj = 0, vivo = true;
  const parar = () => { clearInterval(reloj); reloj = 0; }, acaba = () => { parar(); if (!vivo) return; if (!solo) yt.pauseVideo(); alAcabar?.(); };
  // YouTube también sabe parar solo, pero en segundos justos y a veces tarde: se mira aquí
  const vigilar = () => { parar(); reloj = setInterval(() => { if (fin !== null && yt.getCurrentTime() >= fin - .05) acaba(); }, 100); };
  const yt = new YT.Player(div, {
    videoId: id, width: '100%', height: '100%',
    playerVars: { controls: solo ? 0 : 1, disablekb: solo ? 1 : 0, autoplay: solo ? 1 : 0, start: de, rel: 0, fs: 0, playsinline: 1, iv_load_policy: 3, origin: location.origin },
    events: {
      onReady() { if (!vivo) return; listo = true; if (volumen) yt.setVolume(volumen()); if (solo) { yt.getIframe().title = 'Vídeo'; /* YouTube pone ahí el título */ yt.playVideo(); vigilar(); } alListo?.(); },
      onStateChange(ev) { if (!vivo) return; if (solo) sitio.classList.toggle('va', ev.data === 1); if (solo) yt.getIframe().title = 'Vídeo'; if (solo && ev.data === 1) yt.unloadModule?.('captions'); /* los subtítulos pueden chivar la respuesta */ if (ev.data === 0 && solo) acaba(); },
      onError(ev) { if (vivo) alFallar?.(ev.data === 100 ? NO_ESTA : [101, 150, 153].includes(ev.data) ? SIN_PERMISO : 'YouTube no puede reproducir ese vídeo.'); }
    }
  });
  return {
    tramo(desde, hasta) { if (!listo) return; fin = hasta; yt.seekTo(desde, true); yt.playVideo(); setTimeout(() => { if (vivo) vigilar(); }, 500); },
    suelto() { parar(); }, volumen(n) { if (listo) yt.setVolume(n); }, momento: () => listo ? Math.floor(yt.getCurrentTime()) : 0, largo: () => listo ? Math.floor(yt.getDuration()) : 0,
    quitar() { vivo = false; parar(); try { yt.destroy(); } catch { /* aún se estaba montando */ } sitio.replaceChildren(); sitio.classList.remove('va'); }
  };
}
