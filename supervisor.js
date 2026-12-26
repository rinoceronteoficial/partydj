// ===== SUPERVISOR DE PARTY DJ =====
// Revisa todo el tiempo que la música no se pare, que la mezcla sea suave y que se respete lo programado.
// Si algo se sale, lo corrige solo y lo anota. No depende de la pantalla: trabaja aunque minimices.
window.Supervisor = (() => {
  'use strict';
  let A = null, log = [], fixes = 0, okMix = 0, songs = 0, sil = 0, heard = false, last = null, mixing = null, stuck = { l: null, c: 0, n: 0 }, low = 0, extra = 0, tStart = Date.now(), warnFd = 0;
  const T = () => new Date().toLocaleTimeString('es-MX', { hour12: false });
  function nota(tipo, txt) { // ok · fix (corregido) · ojo
    if (tipo === 'fix') fixes++;
    const p = log[0]; if (p && p.x === txt && Date.now() - p.d < 4000) return;
    log.unshift({ t: T(), d: Date.now(), k: tipo, x: txt }); if (log.length > 200) log.length = 200;
    if (A && A.pinta) A.pinta();
  }
  // --- música viva: cada segundo
  function vida() {
    if (!A) return; const s = A.estado();
    if (s.nx && ['load', 'seek', 'start', 'arm2'].includes(s.nx.st) && performance.now() - s.nx.t > 8000) { if (s.nx.st === 'arm2') s.nx.st = 'ready'; else { nota('fix', 'La siguiente no cargaba: elegí otra'); A.falla(s.nx) } }
    if (!s.want) { stuck.l = null; sil = 0; return }
    if (s.ac && s.ac.state !== 'running') { s.ac.resume().catch(() => {}); nota('fix', 'El audio se había dormido: lo reactivé') }
    const l = s.curL; if (!l) return; const el = l.el;
    if (el.ended) { if (!s.nx) { nota('fix', 'Terminó la canción sin relevo: puse la siguiente'); A.siguiente(false) } return }
    if (el.paused && !(s.nx && s.nx.now)) { nota('fix', 'La música se pausó sola: la reactivé'); el.play().catch(() => {}) }
    if (!l.env && l.xg && l.xg.gain.value < .9) { nota('fix', 'El volumen quedó abajo al terminar la mezcla: lo subí'); A.nivel(l) }
    // canción encimada que no debía seguir sonando
    const sobra = s.L.filter(x => x !== l && !x.env && !x.el.paused && !(s.nx && s.nx.l === x));
    if (sobra.length) { if (++extra >= 2) { extra = 0; sobra.forEach(A.quita); nota('fix', 'Quité una canción que se quedó encimada') } } else extra = 0;
    // velocidad correcta fuera de la mezcla
    if (!s.fading && !l.sy && !l.gl && !s.jog && Math.abs(el.playbackRate - s.dk[l.sd || 0].tp) > .003) { A.tempo(l); nota('fix', 'Regresé la velocidad a la que tienes puesta') }
    // pista atorada
    if (stuck.l !== l || Math.abs(el.currentTime - stuck.c) > .02) stuck = { l, c: el.currentTime, n: 0 };
    else { stuck.n++; if (stuck.n === 2) { try { el.currentTime += .1 } catch (e) {} el.play().catch(() => {}); nota('fix', 'La pista se trabó: le di un empujón') } if (stuck.n >= 4) { stuck.n = 0; nota('fix', 'La pista no respondió: pasé a la siguiente'); A.siguiente(false) } }
    // fader abajo
    if (s.dk[l.sd || 0].fd < .05) { if (Date.now() - warnFd > 20000) { warnFd = Date.now(); A.aviso('El fader del Plato ' + 'AB'[l.sd || 0] + ' está abajo: por eso no se oye') } }
    // silencio largo dentro de la canción
    const db = A.salidaDb(); if (db > -50) { heard = true; sil = 0 } else if (db > -300 && s.vol > .03 && s.dk[l.sd || 0].fd > .05 && !s.fading) { sil++;
      if (sil === 6) { nota('ojo', 'Silencio de 6 segundos dentro de “' + s.nombre + '”'); if (s.auto && !s.nxMano) { nota('fix', 'Entré antes con la siguiente para no dejar silencio'); A.siguiente(true) } } } else if (s.fading) sil = 0;
  }
  // --- calidad de la mezcla: 10 veces por segundo
  function mezcla() {
    if (!A) return; const s = A.estado();
    if (s.curL && s.curL.it && s.curL.it !== last) { last = s.curL.it; songs++ }
    if (s.fading && mixing) {
      const p = s.L.filter(l => l.it && !l.el.paused).reduce((a, l) => a + Math.pow(A.env(l), 2), 0); mixing.min = Math.min(mixing.min, p);
      if (p < .45 && s.want) { if (++low === 5) { low = 0; nota('fix', 'Hueco en la mezcla: subí la que entra'); A.apura() } } else low = 0;
      if (s.curL && s.curL.sy && s.curL.sy.err != null) { mixing.err = Math.round(Math.abs(s.curL.sy.err) * 1000); if (mixing.err > 60) mixing.mal++ }
    }
    if (!s.fading && mixing) { const mal = mixing.err != null && (mixing.err > 45 || mixing.mal > 10); if (!mal) okMix++; nota(mal ? 'ojo' : 'ok', (mal ? 'Golpes corridos · mezcla de ' : 'Mezcla de ') + mixing.d.toFixed(0) + ' s terminada' + (mixing.err != null ? ' · golpes a ' + mixing.err + ' milésimas' : ' · ritmos distintos, sin forzar velocidad') + (mixing.min > .6 ? ' · sin huecos' : ' · volumen mínimo ' + Math.round(mixing.min * 100) + '%')); mixing = null }
  }
  return {
    start(api) { A = api; api.cada(1000, vida); api.cada(100, mezcla); nota('ok', 'Supervisor activo') },
    mezclaInicia(d, quedaban, prog, emp) { mixing = { d, min: 1, err: null, mal: 0, emp }; low = 0; if (prog && d < prog - 1.5) nota('ojo', 'Mezcla más corta (' + d.toFixed(0) + ' s): a la canción solo le quedaban ' + Math.max(0, quedaban).toFixed(0) + ' s de música') },
    // lo programado: la mezcla a mano o automática nunca baja del mínimo si la canción alcanza
    duracion(d, prog, max) { const m = Math.min(prog, max); if (d < m - .6) { nota('fix', 'La mezcla iba a durar ' + d.toFixed(1) + ' s: la dejé en ' + m.toFixed(0) + ' s'); return m } return d },
    nota, log: () => log, resumen: () => ({ fixes, okMix, songs, mins: Math.round((Date.now() - tStart) / 60000) }),
    reporte() { const r = this.resumen(); return `PARTY DJ · Supervisor\n${new Date().toLocaleString('es-MX')} · ${r.mins} min · ${r.songs} canciones · ${r.okMix} mezclas buenas · ${r.fixes} correcciones\n` + log.map(e => `${e.t} ${{ ok: '✔', fix: '🔧', ojo: '⚠' }[e.k]} ${e.x}`).join('\n') }
  };
})();
