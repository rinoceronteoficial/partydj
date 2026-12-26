{
const $ = id => document.getElementById(id);
const stage = $('stage'), empty = $('empty');
const EXT = /\.(mp4|m4v|webm|mov|mkv|ogv|ogg|3gp)$/i;

// ---------- Estado ----------
let rit = true, autoH = true, list = [], idx = -1, shuffle = false, loop = true, xfade = 8, vol = .9;
let fading = false, seeking = false, played = new Set();
try { const s = JSON.parse(localStorage.getItem('vdj') || '{}'); if (s.xfade != null) xfade = s.xfade; if (s.vol != null) vol = s.vol; shuffle = !!s.shuffle; if (s.loop != null) loop = s.loop; rit = s.rit != null && s.v15 ? !!s.rit : true; if (s.autoH != null) autoH = !!s.autoH; xfade = Math.max(s.v21 ? 6 : 8, xfade) } catch (e) {}
const save = () => { try { localStorage.setItem('vdj', JSON.stringify({ xfade, vol, shuffle, loop, auto, eqs, dk, rit, autoH, v15: 1, v21: 1 })) } catch (e) {} };

// ---------- Capas: 3 bandejas de video ----------
const L = [
  { type: 'v', el: $('vA') }, { type: 'v', el: $('vB') }, { type: 'v', el: $('vC') }
];
const NP = 2, PN = ['A', 'B'];
let curL = null, side = 0;
const plat = k => $('p' + PN[k]);
const ptx = k => $('pt' + PN[k]);
const skipI = n => list[n].old || list[n].bad;
function lights() { const on = !!curL && !pausedL(curL); document.body.classList.toggle('on', on); plat(side).classList.toggle('spin', on); PN.forEach((n, d) => { const b = $('dkp' + n); if (!b) return; const p = on && side === d; b.textContent = p ? '❚❚' : '▶'; b.classList.toggle('on', p) }) }
setInterval(lights, 400);
const box = l => l.type === 'v' ? l.el : l.host;
const show = (l, o) => { l.op = o };
// ---------- Auto volumen (solo videos propios) ----------
let ac = null, comp = null, baja = null, auto = true, outAn = null; const outBuf = new Float32Array(2048);
function salidaDb() { if (!outAn) return -999; outAn.getFloatTimeDomainData(outBuf); let e = 0; for (const v of outBuf) e += v * v; return 10 * Math.log10(e / 2048 + 1e-12) }
const EQB = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQP = { Plano: [0,0,0,0,0,0,0,0,0,0], Bajos: [8,7,5,2,0,0,0,0,0,0], Fiesta: [6,5,3,0,-2,-1,1,3,5,6], Voz: [-3,-2,0,2,4,5,4,2,0,-1], Rock: [5,4,2,-1,-2,-1,2,4,5,5], Brillo: [0,0,0,0,0,1,3,5,6,7], '⭐ Limpio Miguel': [0,9,-10,0,0,0,0,0,10,0] };
let eqs = [0, 1].map(() => EQP.Plano.slice()); // A, B, C
let dk = [0, 1].map(() => ({ fl: 0, tp: 1, gv: 1, fd: 1, h: 0, m: 0, l: 0 })); // filtro, velocidad, trim, fader y perillas HI/MID/LOW
try { const s = JSON.parse(localStorage.getItem('vdj') || '{}'); if (Array.isArray(s.eqs)) s.eqs.forEach((e, i) => { if (i < NP && Array.isArray(e) && e.length === 10) eqs[i] = e }); if (Array.isArray(s.dk)) s.dk.forEach((d, i) => { if (i < NP && d) Object.assign(dk[i], { tp: Math.max(.84, Math.min(1.16, +d.tp || 1)), gv: d.gv != null ? +d.gv : 1 }) }) } catch (e) {}
// FILTER clásico de DJ: a la izquierda quita agudos, a la derecha quita graves, en medio no toca nada
function filtro(l, now) {
  if (!l || !l.ft) return; const v = dk[l.sd || 0].fl, t = ac.currentTime, T = now ? .001 : .025, pon = (b, f) => b.frequency.setTargetAtTime(f, t, T);
  const lp = v < 0 ? 20000 * Math.pow(160 / 20000, -v) : ac.sampleRate / 2, hp = v > 0 ? 20 * Math.pow(6000 / 20, v) : 0;
  pon(l.ft[0], lp); pon(l.ft[1], lp); pon(l.ft[2], hp); pon(l.ft[3], hp);
}
function tempoApply(l) { if (!l || l.type !== 'v') return; l.sy = l.gl = null; const r = dk[l.sd || 0].tp; l.el.defaultPlaybackRate = r; l.el.playbackRate = r; try { l.el.preservesPitch = true } catch (e) {} }
// ---------- Memoria por canción: ecualizador y volumen ----------
let defEq = null, defGv = null; // ajuste del plato para canciones sin memoria
let trk = {}; try { trk = JSON.parse(localStorage.getItem('vdj_trk') || '{}') } catch (e) {}
const trkKey = it => it && !it.yt ? it.name + '|' + (it.file ? it.file.size : '') : null;
const trkHas = it => { const k = trkKey(it); return !!(k && trk[k] && trk[k].eq) };
const trkHc = it => { const k = trkKey(it); return !!(k && trk[k] && trk[k].hc && trk[k].hc.some(x => x != null)) };
let trkT; function trkStore() { clearTimeout(trkT); trkT = setTimeout(() => { try { localStorage.setItem('vdj_trk', JSON.stringify(trk)) } catch (e) {} }, 400) }
function deckLayer(d) { return curL && curL.type === 'v' && curL.sd === d && list[idx] ? [curL, list[idx]] : null }
function trkSave(d) { if (!defEq) { defEq = eqs.map(e => e.slice()); defGv = dk.map(x => x.gv) } defEq[d] = eqs[d].slice(); defGv[d] = dk[d].gv; const x = deckLayer(d); if (!x) return; const k = trkKey(x[1]); if (!k) return; trk[k] = Object.assign(trk[k] || {}, { eq: eqs[d].slice(), gv: dk[d].gv }); trkStore(); x[0].eqv = eqs[d].slice(); x[0].gvv = dk[d].gv; if (typeof dkRender === 'function') dkRender() }
function trkLoad(l, it, d) { // al entrar una canción a su plato
  if (!defEq) { defEq = eqs.map(e => e.slice()); defGv = dk.map(x => x.gv) }
  const s0 = trk[trkKey(it)], s = s0 && s0.eq ? s0 : null;
  if (s) { eqs[d] = s.eq.slice(); dk[d].gv = s.gv != null ? s.gv : 1 } else { eqs[d] = defEq[d].slice(); dk[d].gv = defGv[d] }
  l.eqv = eqs[d].slice(); l.gvv = dk[d].gv;
  if (window.eqPaint && eqPaint[d]) eqPaint[d]();
  if (typeof kPaint === 'function') kPaint(d);
  return !!s;
}
// Margen: lo que sube la curva del ecualizador se resta (60 %) antes, para que la salida no llegue apretada
const MFQ = Float32Array.from({ length: 90 }, (_, i) => 25 * 700 ** (i / 89)), mMg = new Float32Array(90), mPh = new Float32Array(90); let mSon = null;
function margen(g) {
  if (!mSon) mSon = EQB.map((f, i) => { const b = ac.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; return b });
  const t = new Float32Array(90); mSon.forEach((b, i) => { if (!g[i]) return; b.gain.value = g[i]; b.getFrequencyResponse(MFQ, mMg, mPh); for (let k = 0; k < 90; k++) t[k] += 20 * Math.log10(mMg[k]) });
  return Math.pow(10, -.6 * Math.max(0, ...t) / 20);
}
function eqApply(l) { if (!l || !l.eqF) return; const e = l.eqv || eqs[l.sd || 0], x = l.ax, k = dk[l.sd || 0], pd = v => v < 0 ? v * 26 : v * 10, g = EQB.map((_, i) => Math.max(-30, Math.min(16, e[i] + (x ? x[i] : 0) + pd(i < 4 ? k.l : i < 7 ? k.m : k.h)))); l.eqF.forEach((b, i) => b.gain.setTargetAtTime(g[i], ac.currentTime, .03)); if (l.hd) l.hd.gain.setTargetAtTime(margen(g), ac.currentTime, .03) }
// Auto EQ: lleva cada canción hacia el balance promedio de tu música (máx ±6 dB); tu ecualizador manual va encima
let aeq = [true, true]; try { const s = JSON.parse(localStorage.getItem('vdj_aeq') || 'null'); if (s) aeq = s } catch (e) {}
function autoEqFor(it) {
  if (!it || !it.sp) return null; const sps = list.filter(x => x.sp).map(x => x.sp); if (sps.length < 3) return null;
  const med = k => { const a = sps.map(s => s[k]).sort((x, y) => x - y); return a[Math.floor(a.length / 2)] };
  const cl = v => Math.max(-6, Math.min(6, v)), dl = cl((med('l') - it.sp.l) * .7), dh = cl((med('h') - it.sp.h) * .7);
  return [dl, dl, dl * .6, 0, 0, 0, 0, dh * .6, dh, dh].map(v => Math.round(v * 10) / 10);
}
function aeqRefresh() { L.forEach(l => { if (l.type !== 'v' || !l.el.getAttribute('src') || !l.it) return; const d = l.sd || 0; const want = aeq[d] && !trkHas(l.it) ? autoEqFor(l.it) : null; if (JSON.stringify(want) !== JSON.stringify(l.ax || null)) { l.ax = want; eqApply(l) } }) }
setInterval(aeqRefresh, 2000);
try { const s = JSON.parse(localStorage.getItem('vdj') || '{}'); if (s.auto != null) auto = s.auto } catch (e) {}
const TARGET = -20; // dBFS RMS
function audioInit() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    comp = ac.createDynamicsCompressor();
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .1;
    baja = ac.createGain(); baja.gain.value = .89; comp.connect(baja); baja.connect(lim); lim.connect(ac.destination);
    outAn = ac.createAnalyser(); outAn.fftSize = 2048; lim.connect(outAn);
    L.forEach(l => {
      if (l.type !== 'v') return;
      const src = ac.createMediaElementSource(l.el);
      l.an = ac.createAnalyser(); l.an.fftSize = 2048; l.buf = new Float32Array(2048);
      l.ag = ac.createGain(); l.fv = ac.createGain(); l.xg = ac.createGain();
      src.connect(l.an);
      const G = v => { const g = ac.createGain(); g.gain.value = v; return g }, F = (type, f) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .707; return b };
      const pre = G(1); pre.channelCount = 2; pre.channelCountMode = 'explicit'; pre.channelInterpretation = 'speakers';
      src.connect(pre); l.dg = G(1); pre.connect(l.dg); l.dg.connect(l.ag); l.scIn = pre;
      l.ml = F('lowshelf', 220); l.ml.gain.value = 0; // corte de bajos durante la mezcla
      l.ag.connect(l.fv); l.fv.connect(l.xg); l.xg.connect(l.ml);
      l.ft = [['lowpass', -5.3], ['lowpass', 3.5], ['highpass', -5.3], ['highpass', 3.5]].map(([t, q]) => { const b = F(t, t === 'lowpass' ? ac.sampleRate / 2 : 0); b.Q.value = q; return b });
      l.hd = G(1); [l.ml, ...l.ft, l.hd].reduce((a, b) => (a.connect(b), b)); let node = l.hd;
      l.eqF = EQB.map((f, i) => { const b = ac.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; b.gain.value = eqs[l.sd || 0][i]; node.connect(b); node = b; return b });
      node.connect(comp);
      l.fv.gain.value = 0; l.el.volume = 1; l.lv = null; l.xv = l.env ? l.env.to : l.xv != null ? l.xv : 1; l.env = null; l.xg.gain.value = l.xv; if (l.vb != null) setVol(l, l.vb);
    });
    scrInit(); autoMode(); L.forEach(l => { filtro(l, true); eqApply(l) });
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  } catch (e) { ac = null }
}
function autoMode() {
  if (!comp) return;
  comp.threshold.value = auto ? -14 : 0; comp.ratio.value = auto ? 2 : 1; comp.knee.value = auto ? 12 : 0; comp.attack.value = .02; comp.release.value = .3; baja.gain.setTargetAtTime(auto ? 1.1 : .89, ac.currentTime, .1); // suave: conserva el golpe del bombo
  L.forEach(l => { if (l.ag) l.ag.gain.setTargetAtTime(auto && l.lv != null ? gainFor(l.lv) : 1, ac.currentTime, .3) });
}
const gainFor = lv => Math.max(.25, Math.min(4, Math.pow(10, (TARGET - lv) / 20)));
function autoTick() {
  if (!ac) return;
  L.forEach(l => {
    if (!l.an || l.el.paused) return;
    l.an.getFloatTimeDomainData(l.buf);
    let s = 0; for (let i = 0; i < l.buf.length; i++) s += l.buf[i] * l.buf[i];
    const db = 10 * Math.log10(s / l.buf.length + 1e-12); l.db = db;
    if (db < -55) return; // silencio: no mover
    const lu = l.it && l.it.lu, fast = lu == null && l.el.currentTime < 3;
    if (lu != null) { l.lv = l.lv == null ? lu : l.lv + (db - l.lv) * .004; l.lv = Math.max(lu - 3, Math.min(lu + 3, l.lv)) } // ya medida: solo corrección muy suave
    else l.lv = l.lv == null ? db : l.lv + (db - l.lv) * (fast ? .25 : .03);
    if (auto) l.ag.gain.setTargetAtTime(gainFor(l.lv), ac.currentTime, fast ? .2 : 2);
  });
}
Motor.cada(100, autoTick);
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, audioInit, { capture: true }));

function setVol(l, v) { if (l.type === 'v') { v = Math.max(0, Math.min(1, v)); l.vb = v; const g = v * (l.gvv != null ? l.gvv : l.sd != null && dk[l.sd] ? dk[l.sd].gv : 1) * (l.sd != null && dk[l.sd] ? dk[l.sd].fd : 1); if (l.fv) { const p = l.fv.gain, t = ac.currentTime; if (l.el.paused || Math.abs(p.value - g) > .3) { p.cancelScheduledValues(t); p.setValueAtTime(g, t) } else p.setTargetAtTime(g, t, .015) } else l.el.volume = Math.min(1, g * (l.env || l.xv != null ? envV(l) : 1)) } else { l.v = v; try { l.p && l.p.setVolume(Math.round(v * 100)) } catch (e) {} } }
function stopL(l) {
  show(l, 0); l.el.pause(); l.el.removeAttribute('src'); l.el.load(); l.lv = null; l.env = l.sy = l.gl = null; l.it = null; l.xv = 0;
  if (ac && l.ag) { const t = ac.currentTime; [[l.ag, 1], [l.ml, 0], [l.xg, l.xv]].forEach(([n, v]) => { n.gain.cancelScheduledValues(t); n.gain.setValueAtTime(v, t) }) }
}
function timeL(l) {
  if (!l) return [0, 0];
  if (l.type === 'v') return [l.el.currentTime || 0, l.el.duration || 0];
  try { return l.p ? [l.p.getCurrentTime() || 0, l.p.getDuration() || 0] : [0, 0] } catch (e) { return [0, 0] }
}
const pausedL = l => !l ? true : l.type === 'v' ? l.el.paused : (() => { try { return l.p.getPlayerState() !== 1 } catch (e) { return true } })();
function seekL(l, t) { if (!l) return; if (l.type === 'v') l.el.currentTime = t; else try { l.p.seekTo(t, true) } catch (e) {} }
L.forEach(l => { show(l, 0); setVol(l, vol) });

// ---------- Utilidades ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => { if (!isFinite(t)) return '0:00'; t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0') };
const coll = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
let tt; function toast(m) { let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.append(t) } t.textContent = m; t.style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => t.style.display = 'none', 2800) }

// ---------- Ajustes en pantalla ----------
$('xf').value = xfade; $('xfo').textContent = xfade + 's'; $('vol').value = vol;
const sync = () => { $('bShuf').classList.toggle('on', shuffle); $('bLoop').classList.toggle('on', loop); $('bAuto').classList.toggle('on', auto); $('bRit').classList.toggle('on', rit) }; sync();
$('bRit').onclick = () => { rit = !rit; soltarAuto(); sync(); save(); toast(rit ? 'Mismo ritmo: la siguiente pista será la de BPM más parecido' : 'Mismo ritmo apagado') };
// ---------- Platos A, B, C: perillas + ecualizador ----------
const lbl = f => f >= 1000 ? (f / 1000) + 'k' : f;
const eqHtml = n => EQB.map(f => `<label class="band"><output>0</output><input type="range" min="-12" max="12" step="1" aria-label="Plato ${n} ${lbl(f)} Hz"><span>${lbl(f)}</span></label>`).join('');
const knob = (d, k, t, tip) => `<div class="kn" ${d == null ? '' : `data-d="${d}"`} data-k="${k}" title="${tip}"><div class="dial" role="slider" tabindex="0" aria-label="${t}${d == null ? '' : ' ' + PN[d]}"><i></i></div><span>${t}</span></div>`;
const deckHtml = (n, d) => {
  const plato = `<div class="pbox"><div class="plat" id="p${n}"><div class="giro"><u></u><i></i>${[14, 27, 39, 52, 66, 79, 91].map((g, k) => `<b style="--g:-${g}deg;--k:${k}"></b>`).join("")}</div><canvas class="scr" id="scr${n}"></canvas><button class="pfs" data-d="${d}" title="Ver el video en pantalla completa en esta computadora (Esc para regresar)">⛶</button></div></div>`;
  const tempo = `<div class="tempo" title="Velocidad (doble clic: normal)"><small>VELOCIDAD</small><em>−</em><input type="range" id="tp${n}" min="-16" max="16" step=".5" value="0" aria-label="Velocidad del Plato ${n}"><em>+</em><b id="tpo${n}">+0%</b></div>`;
  return `<section class="dk" id="dk${n}">
  <div class="hd"><b class="pn">PLATO ${n}</b><span class="pt" id="pt${n}">Vacío</span></div>
  <div class="fl" id="dkc${n}"><label class="cap slot" id="slot${d + 1}"><b>📁</b><em>Cargar carpeta</em><input id="in${d + 1}" type="file" webkitdirectory directory multiple></label><button class="ctl dkt" id="dkt${n}" title="Ver canciones">📋 0</button><button class="ctl dkfo" id="dkfo${n}" title="Carpetas cargadas y su orden">📂 0</button></div>
  <ol class="dkg" id="dkg${n}" hidden></ol><button class="dkx" id="dkx${n}" hidden title="Cerrar lista">✕</button><ol class="dkl" id="dkl${n}" hidden></ol>
  <div class="mid">${d ? tempo + plato : plato + tempo}</div>
  <div class="tr"><button class="rnd cue" id="cu${n}" title="Regresar al inicio">CUE</button><button class="rnd play" id="dkp${n}" title="Play / pausa del Plato ${n}">▶</button><button class="rnd sy" id="sy${n}" title="Elegir y empatar canciones del mismo ritmo">SYNC</button></div>
  <div class="rc"><div class="eqw"><div class="eqh"><button class="ctl aeq" id="aeq${n}" title="Auto EQ: balancea graves y agudos de cada canción">🪄 Auto EQ</button><select class="ctl" id="eqp${n}" aria-label="Ajuste rápido plato ${n}"><option value="">Ajuste…</option>${Object.keys(EQP).map(k => `<option>${k}</option>`).join('')}</select></div><div class="eqb" id="eqb${n}">${eqHtml(n)}</div></div>
    <div class="vo"><div class="rem bp"><small>BPM</small><b id="bpm${n}">–</b></div><div class="rem"><small id="fal${n}">FALTAN</small><b id="rem${n}">–</b></div><div class="pads" id="pads${n}">${[1, 2, 3, 4, 5, 6, 7, 8].map(i => `<button data-i="${i - 1}" title="Clic: guardar o saltar · Shift + clic o clic derecho: borrar">${i}</button>`).join('')}</div></div></div>
</section>` };
const chHtml = (n, d) => `<div class="ch"><button class="ctl ld" id="ld${n}" title="Cargar la canción elegida, o la siguiente, en el Plato ${n}">LOAD ${n}</button>${knob(d, 'tr', 'TRIM', 'Nivel de esta canción (se guarda) · doble clic: normal')}${knob(d, 'h', 'HI', 'Agudos · doble clic: normal')}${knob(d, 'm', 'MID', 'Medios · doble clic: normal')}${knob(d, 'l', 'LOW', 'Graves · doble clic: normal')}${knob(d, 'fl', 'FILTER', 'Izquierda: quita agudos · derecha: quita graves · doble clic: normal. Si parpadea, quedó movido')}<div class="fx"><span>QUITA<br>AGUDOS</span><span>QUITA<br>GRAVES</span></div></div>`;
const vuHtml = n => `<div class="vu" id="vu${n}">${Array.from({ length: 12 }, (_, i) => `<i class="${i < 1 ? 'r' : i < 3 ? 'y' : 'g'}"></i>`).join('')}</div>`;
$('decks').innerHTML = deckHtml('A', 0) + `<section class="mx"><div class="top">${chHtml('A', 0)}<div class="cen"><div class="nm"><div class="kn" data-k="nav" title="Gira para moverte, presiona para abrir o poner la canción · clic derecho: regresar"><div class="dial" role="button" tabindex="0" aria-label="Navegar"><i></i></div><span>NAVEGAR</span></div>${knob(null, 'ms', 'MASTER', 'Volumen general')}</div>
  <div class="fds"><div class="fd"><input type="range" id="fdA" min="0" max="1" step=".01" value="1" aria-label="Volumen del Plato A"><b>A</b></div>${vuHtml('A')}${vuHtml('B')}<div class="fd"><input type="range" id="fdB" min="0" max="1" step=".01" value="1" aria-label="Volumen del Plato B"><b>B</b></div></div></div>${chHtml('B', 1)}</div>
  <div class="xfd"><b>A</b><input type="range" id="cross" min="0" max="1" step=".01" value="0" aria-label="Crossfader: llévalo al otro lado para cambiar de plato con mezcla"><b>B</b></div></section>` + deckHtml('B', 1);
// Play / pausa y lista de tracks de cada plato
PN.forEach((n, d) => {
  $('dkp' + n).onclick = () => {
    if (curL && side === d && list[idx] && list[idx].slot === d + 1) { toggle(); return }
    const its = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old && !it.bad);
    if (!its.length) { toast('Primero carga la Carpeta ' + n); return }
    if (nx && nx.auto && nx.it.slot === d + 1) { next(true, mixDur()); return }
    const n1 = its.find(([, i]) => !played.has(list[i])) || its[0];
    play(n1[1], true, mixDur());
  };
  $('cu' + n).onclick = () => cueDeck(d); $('sy' + n).onclick = () => $('bRit').click(); $('ld' + n).onclick = () => loadDeck(d);
  $('dkt' + n).onclick = () => { const l = $('dkl' + n), was = l.hidden; closeLists(); l.hidden = !was; dkRender(); listPos(); if (!l.hidden) { const c = l.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' }) } };
  $('dkl' + n).onclick = e => { if (e.target.closest('[data-sal]')) { closeLists(); return } const li = e.target.closest('li[data-i]'); if (!li) return; play(+li.dataset.i, true, mixDur()); closeLists() };
});
PN.forEach((n, d) => {
  $('dkfo' + n).onclick = () => { const was = dkgOpen[d]; closeLists(); dkgOpen[d] = !was; grpRender(); dkTxt(); listPos() };
  $('dkx' + n).onclick = () => closeLists();
});
// ---------- 🤖 Modo Automático: un solo interruptor para los dos platos ----------
// ON: salta el inicio, quita el final y sigue canción tras canción y carpeta tras carpeta. OFF: canciones completas.
let autoM = { on: true, in: 'auto', out: 'auto' }; try { const x = JSON.parse(localStorage.getItem('vdj_autom') || 'null'); if (x) autoM = Object.assign(autoM, x) } catch (e) {}
const CUEOPT = ['auto', 0, 1, ...Array.from({ length: 18 }, (_, i) => (i + 1) * 10)];
const cfmt = v => v === 'auto' ? '🤖 Auto' : v < 60 ? v + ' s' : Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0');
function trims(it, dur) { // [segundo donde entra, segundo donde sale]
  dur = dur || 1e9; if (!autoM.on) return [0, dur];
  let a = autoM.in === 'auto' ? it.ie || 0 : +autoM.in, z = autoM.out === 'auto' ? (it.oe && it.oe < dur ? dur - it.oe : 0) : +autoM.out;
  if (dur < 1e8 && a + z > dur * .6) { const k = dur * .6 / (a + z); a *= k; z *= k } // canción corta: que siempre quede música
  return [a, dur - z];
}
function autoPaint() {
  $('bAutoM').textContent = '🤖 Automático: ' + (autoM.on ? 'ON' : 'OFF'); $('bAutoM').classList.toggle('on', autoM.on); $('autoG').classList.toggle('off', !autoM.on);
  [['cueIn', 'in'], ['cueOut', 'out']].forEach(([id, k]) => { $(id).innerHTML = CUEOPT.map(v => `<option value="${v}"${String(v) === String(autoM[k]) ? ' selected' : ''}>${cfmt(v)}</option>`).join('') });
}
const autoSave = () => { try { localStorage.setItem('vdj_autom', JSON.stringify(autoM)) } catch (e) {} soltarAuto(); autoPaint() };
$('bAutoM').onclick = () => { autoM.on = !autoM.on; autoSave(); toast(autoM.on ? '🤖 Automático: salta inicios, quita finales y sigue solo' : 'En vivo: las canciones suenan completas') };
[['cueIn', 'in'], ['cueOut', 'out']].forEach(([id, k]) => $(id).onchange = e => { const v = e.target.value; autoM[k] = v === 'auto' ? v : +v; if (!autoM.on) autoM.on = true; autoSave(); toast((k === 'in' ? 'Saltar inicio: ' : 'Quitar final: ') + cfmt(autoM[k]) + ' en todas las canciones') });
autoPaint();
// ruedita del mouse en ecualizador y deslizadores
function wheelRange(el) { el.addEventListener('wheel', e => { e.preventDefault(); const st = +el.step || 1; el.value = +el.value + (e.deltaY < 0 ? st : -st); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) }, { passive: false }) }
document.querySelectorAll('.eqb input, .fd input, .tempo input, #xf').forEach(wheelRange);
// cerrar listas: clic en el encabezado del plato, clic fuera o Esc
document.addEventListener('click', e => {
  if (e.target.closest('.dkl,.dkg,.fl,.dkx,.ld,[data-k=nav],#midi,#inst,#lock,#sup')) return;
  if (PN.some((n, d) => !$('dkl' + n).hidden || dkgOpen[d])) closeLists();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLists() });
addEventListener('resize', listPos);
function dkTxt() { PN.forEach((n, d) => { const c = list.filter(it => it.slot === d + 1 && !it.old).length; $('dkt' + n).textContent = '📋 ' + c; $('dkt' + n).classList.toggle('on', !$('dkl' + n).hidden); $('dkfo' + n).textContent = '📂 ' + grp[d + 1].length; $('dkfo' + n).classList.toggle('on', !!dkgOpen[d]) }) }
const dkgOpen = [false, false], dkGid = [null, null]; // dkGid: ver solo una carpeta
function closeLists(except) { PN.forEach((n, d) => { if (except === d) return; $('dkl' + n).hidden = true; dkgOpen[d] = false; dkGid[d] = null }); grpRender(); dkTxt(); listPos() }
function listPos() { PN.forEach((n, d) => { const c = $('dkc' + n); if (!c) return; const cb = c.getBoundingClientRect().bottom + 4;
  [$('dkl' + n), $('dkg' + n), $('dkx' + n)].forEach(el => { if (!el) return; const op = el.offsetParent || el.parentElement; const pt = op.getBoundingClientRect().top; el.style.top = (cb - pt + (el.id.startsWith('dkx') ? 4 : 0)) + 'px' });
  const x = $('dkx' + n); if (x) x.hidden = !(!$('dkl' + n).hidden || dkgOpen[d]) }) }
function grpRender() {
  PN.forEach((n, d) => {
    const s = d + 1, g = grp[s], box = $('dkg' + n), cur = list[idx];
    box.hidden = !g.length || !dkgOpen[d];
    box.innerHTML = g.length ? `<li class="sal" data-sal>⬅ Salir</li><li class="gh">📂 Carpetas cargadas: ${g.length}</li>` + g.map((x, k) => {
      const c = list.filter(it => it.gid === x.id && !it.old).length, on = cur && cur.gid === x.id;
      return `<li data-g="${x.id}" class="${on ? 'on' : ''}"><span class="n">${on ? '▶' : k + 1}</span><b title="${esc(x.name)}">${esc(x.name)}</b><em>${c}</em><button data-a="up" data-g="${x.id}" title="Subir" ${k ? '' : 'disabled'}>▲</button><button data-a="dn" data-g="${x.id}" title="Bajar" ${k < g.length - 1 ? '' : 'disabled'}>▼</button><button data-a="go" data-g="${x.id}" title="Tocar esta carpeta ya">▶</button><button data-a="rm" data-g="${x.id}" title="Quitar carpeta">×</button></li>`
    }).join('') : '';
  });
}
PN.forEach((n, d) => $('dkg' + n).onclick = e => { if (e.target.closest('[data-sal]')) { closeLists(); return }
  const b = e.target.closest('button[data-a]'); if (!b) { const li = e.target.closest('li[data-g]'); if (li) verCarpeta(d, +li.dataset.g); return }
  const s = d + 1, id = +b.dataset.g, g = grp[s], k = g.findIndex(x => x.id === id); if (k < 0) return;
  if (b.dataset.a === 'up' && k > 0) { [g[k - 1], g[k]] = [g[k], g[k - 1]]; arrange(); render(); toast('Orden actualizado') }
  else if (b.dataset.a === 'dn' && k < g.length - 1) { [g[k + 1], g[k]] = [g[k], g[k + 1]]; arrange(); render(); toast('Orden actualizado') }
  else if (b.dataset.a === 'go') { const f = list.findIndex(it => it.gid === id && !it.old); if (f >= 0) { play(f, true, mixDur()) } }
  else if (b.dataset.a === 'rm') {
    const cur = list[idx];
    list = list.filter(it => { if (it.gid !== id) return true; if (it === cur) { it.old = true; return true } return false }); if (nx && nx.it.gid === id && !nx.same) cancelNx(); free();
    g.splice(k, 1); arrange(); render(); toast('Carpeta quitada');
  }
});
function verCarpeta(d, g) { closeLists(); dkGid[d] = g; $('dkl' + PN[d]).hidden = false; dkRender(); listPos() }
function dkRender() {
  grpRender();
  PN.forEach((n, d) => {
    const rows = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old && (dkGid[d] == null || it.gid === dkGid[d]));
    let lg = null;
    $('dkl' + n).innerHTML = rows.length ? rows.map(([it, i], k) => (grp[d + 1].length > 1 && it.gid !== lg ? (lg = it.gid, `<li class="gsep">📂 ${esc((grp[d + 1].find(x => x.id === it.gid) || {}).name || '')}</li>`) : '') + `<li data-i="${i}" class="${i === idx ? 'cur' : ''}"><span class="n">${i === idx ? '▶' : k + 1}</span><b>${esc(it.name)}</b>${it.bpm ? `<em>🥁 ${it.bpm}</em>` : ''}${trkHas(it) ? '<em title="Tiene su ajuste guardado">💾</em>' : ''}${trkHc(it) ? '<em title="Tiene HOT CUE guardados">📍</em>' : ''}${it.ie || it.oe ? `<em title="Intro ${fmt(it.ie || 0)} · Outro desde ${it.oe ? fmt(it.oe) : 'final'}">✂️</em>` : ''}</li>`).join('') : '<li class="none">Carpeta vacía</li>';
    $('dkl' + n).insertAdjacentHTML('afterbegin', '<li class="sal" data-sal>⬅ Salir</li>');
  });
  dkTxt();
}
// Perillas y faders
const KD = { tr: [0, 2, 1], h: [-1, 1, 0], m: [-1, 1, 0], l: [-1, 1, 0], fl: [-1, 1, 0], ms: [0, 1, .9] };
const kGet = (d, k) => k === 'ms' ? vol : k === 'tr' ? dk[d].gv : k === 'fl' ? dk[d].fl : dk[d][k];
const kShow = (k, v) => k === 'tr' || k === 'ms' ? Math.round(v * 100) + '%' : k === 'fl' ? (v < 0 ? 'Quita agudos ' + Math.round(-v * 100) + '%' : v > 0 ? 'Quita graves ' + Math.round(v * 100) + '%' : 'Normal') : (v > 0 ? '+' : '') + Math.round(v < 0 ? v * 26 : v * 10) + ' dB';
function kPaint(d) { document.querySelectorAll('.kn' + (d == null ? '' : `[data-d="${d}"]`)).forEach(el => { const k = el.dataset.k; if (k === 'nav') return; const [a, b, z] = KD[k], v = kGet(+el.dataset.d, k), p = (v - a) / (b - a); el.querySelector('i').style.transform = `rotate(${-135 + p * 270}deg)`; const dl = el.querySelector('.dial'); dl.setAttribute('aria-valuenow', Math.round(v * 100)); dl.setAttribute('aria-valuetext', kShow(k, v)); el.classList.toggle('act', k !== 'ms' && Math.abs(v - z) > .01) });
  PN.forEach((n, i) => { const p = Math.round((dk[i].tp - 1) * 1000) / 10; if (document.activeElement !== $('tp' + n) || +$('tp' + n).value !== p) $('tp' + n).value = p; $('tpo' + n).textContent = (p >= 0 ? '+' : '') + (p % 1 ? p.toFixed(1) : p) + '%'; $('fd' + n).value = dk[i].fd }) }
const capas = (d, f) => L.forEach(l => { if ((l.sd || 0) === d) f(l) });
let manoFd = 0;
function kSet(d, k, v) {
  audioInit();
  if (k === 'ms') { vol = Math.max(0, Math.min(1, v)); vL().forEach(l => setVol(l, vol)); kPaint(); save(); return }
  if (k === 'tp') { dk[d].tp = Math.abs(v - 1) < .003 ? 1 : Math.max(.84, Math.min(1.16, v)); capas(d, tempoApply); kPaint(d); save(); return }
  if (k === 'fd') { dk[d].fd = Math.max(0, Math.min(1, v)); manoFd = performance.now(); capas(d, l => l.vb != null && setVol(l, l.vb)); kPaint(d); return }
  const [a, b, z] = KD[k]; v = Math.max(a, Math.min(b, v)); if (Math.abs(v - z) < (k === 'fl' ? .1 : .04)) v = z; v = Math.round(v * 100) / 100;
  if (k === 'tr') { dk[d].gv = v; capas(d, l => { if (l === curL) l.gvv = v; if (l.vb != null) setVol(l, l.vb) }); trkSave(d); save() }
  else if (k === 'fl') { dk[d].fl = v; capas(d, l => filtro(l)) }
  else { dk[d][k] = v; capas(d, eqApply) }
  kPaint(d);
}
let kTip; function tip(el, t) { let b = $('ktip'); if (!b) { b = document.createElement('div'); b.id = 'ktip'; document.body.append(b) } const r = el.getBoundingClientRect(); b.textContent = t; b.style.left = r.left + r.width / 2 + 'px'; b.style.top = r.top - 6 + 'px'; b.style.display = 'block'; clearTimeout(kTip); kTip = setTimeout(() => b.style.display = 'none', 900) }
document.querySelectorAll('.kn:not([data-k=nav])').forEach(el => {
  const d = +el.dataset.d, k = el.dataset.k, [a, b, z] = KD[k], dial = el.querySelector('.dial'), set = v => { kSet(d, k, v); tip(dial, kShow(k, kGet(d, k))) };
  let y0 = null, v0;
  dial.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); dial.setPointerCapture(e.pointerId); y0 = e.clientY - e.clientX; v0 = kGet(d, k) });
  dial.addEventListener('pointermove', e => { if (y0 != null) set(v0 + (y0 - (e.clientY - e.clientX)) / 160 * (b - a)) });
  ['pointerup', 'pointercancel'].forEach(t => dial.addEventListener(t, () => y0 = null));
  dial.addEventListener('wheel', e => { e.preventDefault(); let v = kGet(d, k); const st = (b - a) / 40; v += e.deltaY < 0 ? st : -st; if (Math.abs(kGet(d, k) - z) < .001 && k !== 'ms') v = z + Math.sign(v - z) * Math.max(Math.abs(v - z), k === 'fl' ? .12 : .06); set(v) }, { passive: false });
  dial.addEventListener('dblclick', () => set(z));
  dial.addEventListener('keydown', e => { const u = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (u) { e.preventDefault(); e.stopPropagation(); set(kGet(d, k) + u * (b - a) / 16) } });
});
PN.forEach((n, d) => {
  $('tp' + n).oninput = e => kSet(d, 'tp', 1 + e.target.value / 100); $('tp' + n).ondblclick = () => kSet(d, 'tp', 1);
  $('fd' + n).oninput = e => kSet(d, 'fd', +e.target.value); $('fd' + n).ondblclick = () => kSet(d, 'fd', 1);
});
kPaint();
PN.forEach((n, d) => {
  const box = $('eqb' + n), pre = $('eqp' + n), sl = [...box.querySelectorAll('input')];
  const paint = () => sl.forEach((s, i) => { const v = eqs[d][i]; s.value = v; s.previousElementSibling.textContent = (v > 0 ? '+' : '') + v });
  const live = () => { audioInit(); const x = deckLayer(d); if (x) { x[0].eqv = eqs[d].slice(); eqApply(x[0]) } else L.forEach(l => { if (l.type === 'v' && (l.sd || 0) === d) { l.eqv = null; eqApply(l) } }); trkSave(d) };
  sl.forEach((s, i) => s.oninput = () => { eqs[d][i] = +s.value; live(); paint(); pre.value = ''; save() });
  pre.onchange = () => { const k = pre.value; if (!EQP[k]) return; eqs[d] = EQP[k].slice(); live(); paint(); save() };
  (window.eqPaint = window.eqPaint || [])[d] = paint;
  paint();
});
$('bAuto').onclick = () => { auto = !auto; audioInit(); autoMode(); sync(); save(); toast(auto ? 'Auto volumen activado' : 'Auto volumen apagado') };

// ---------- Carpetas A y B (se reproducen completas, una tras otra) ----------
const SLOTS = 2, EXTRA = 4; let seqN = 0;
const slotName = s => s === EXTRA ? 'Extras' : 'Carpeta ' + 'ABC'[s - 1];
// varias carpetas por plato, en el orden que programes
const grp = { 1: [], 2: [] }; let gidN = 0;
const gIdx = it => { const g = grp[it.slot]; if (!g) return 0; const k = g.findIndex(x => x.id === it.gid); return k < 0 ? -1 : k };
function arrange() {
  const cur = list[idx];
  list.sort((a, b) => a.slot - b.slot || gIdx(a) - gIdx(b) || a.seq - b.seq);
  idx = cur ? list.indexOf(cur) : -1;
  if (cur) played.add(cur);
}
function slots() {
  for (let s = 1; s <= SLOTS; s++) {
    const n = list.filter(it => it.slot === s && !it.old).length, b = $('slot' + s), cur = list[idx];
    const gc = grp[s].length, gp = (cur && cur.slot === s && grp[s].find(x => x.id === cur.gid)) || grp[s][0];
    b.querySelector('em').textContent = n ? (gp ? gp.name + (gc > 1 ? ' +' + (gc - 1) : '') + ' · ' : '') + n + ' videos' : 'Cargar carpeta';
    b.title = grp[s].map((x, k) => (k + 1) + '. ' + x.name).join('\n');
    b.classList.toggle('full', !!n); b.classList.toggle('on', !!cur && cur.slot === s);
  }
}
function add(files, slot) {
  const vids = [...files].filter(f => f.type.startsWith('video/') || EXT.test(f.name));
  if (!vids.length) { toast('No encontré videos en esa selección'); return }
  const items = vids.map(f => { const p = (f.webkitRelativePath || f.name).split('/'); return { file: f, name: p.pop().replace(/\.[^.]+$/, ''), folder: p.join(' / '), key: (f.webkitRelativePath || f.name), slot } });
  items.sort((a, b) => coll.compare(a.key, b.key)).forEach(it => it.seq = ++seqN);
  if (slot !== EXTRA) {
    // se agrega como una carpeta más del plato (no reemplaza)
    const top = (vids[0].webkitRelativePath || '').split('/')[0] || 'Videos sueltos';
    const g = { id: ++gidN, name: top }; grp[slot].push(g); items.forEach(it => it.gid = g.id);
  }
  list = list.concat(items); arrange(); render(); items.forEach(it => bq.push(it)); bpmRun();
  toast(slotName(slot) + ': ' + (slot !== EXTRA ? '📂 ' + grp[slot][grp[slot].length - 1].name + ' · ' : '') + items.length + ' videos agregados');
  if (idx < 0 && !(nx && nx.now)) play(list.indexOf(items[0]), false); tvVuelve();
}
for (let s = 1; s <= SLOTS; s++) $('in' + s).addEventListener('change', e => { add(e.target.files, s); e.target.value = '' });
// Con la TV puesta: al escoger la carpeta, la TV regresa sola a pantalla completa
async function leeDir(h, path, o) { for await (const e of h.values()) { if (e.kind === 'directory') await leeDir(e, path + e.name + '/', o); else if (EXT.test(e.name)) { const f = await e.getFile(); try { Object.defineProperty(f, 'webkitRelativePath', { value: path + e.name }) } catch (x) {} o.push(f) } } return o }
for (let s = 1; s <= SLOTS; s++) $('slot' + s).addEventListener('click', async e => {
  porque('se abrió el buscador de carpetas'); if (!tvOn() || !window.showDirectoryPicker || e.target.tagName === 'INPUT') return; e.preventDefault();
  try { const h = await showDirectoryPicker(); tvFs(); toast('📂 Leyendo ' + h.name + '…'); add(await leeDir(h, h.name + '/', []), s) } catch (x) { if (x.name === 'AbortError') tvVuelve(); else toast('No se pudo abrir esa carpeta. Arrástrala desde el Explorador al plato') }
});
// Arrastrar carpetas desde el Explorador directo a un plato (no abre ventana, la TV no sale de pantalla completa)
async function entriesToFiles(entries) {
  const out = [];
  const walk = async (en, path) => {
    if (en.isFile) { const f = await new Promise((ok, no) => en.file(ok, no)); try { Object.defineProperty(f, 'webkitRelativePath', { value: path + f.name }) } catch (e) {} out.push(f) }
    else if (en.isDirectory) { const rd = en.createReader(); let batch; do { batch = await new Promise((ok, no) => rd.readEntries(ok, no)); for (const c of batch) await walk(c, path + en.name + '/') } while (batch.length) }
  };
  for (const en of entries) await walk(en, '');
  return out;
}
PN.forEach((n, d) => { const card = $('dk' + n); if (!card) return;
  card.addEventListener('dragover', e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); card.classList.add('drop') } });
  card.addEventListener('dragleave', e => { if (!card.contains(e.relatedTarget)) card.classList.remove('drop') });
  card.addEventListener('drop', async e => { e.preventDefault(); card.classList.remove('drop');
    const ens = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    const files = ens.length ? await entriesToFiles(ens) : [...e.dataTransfer.files];
    if (files.length) add(files, d + 1) });
});
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault());
['dragenter', 'dragover'].forEach(t => stage.addEventListener(t, e => { e.preventDefault(); empty.classList.add('drag') }));
['dragleave', 'drop'].forEach(t => stage.addEventListener(t, e => { e.preventDefault(); empty.classList.remove('drag') }));
stage.addEventListener('drop', e => add(e.dataTransfer.files, EXTRA));

// ---------- Lista ----------
function render() {
  const q = $('q').value.trim().toLowerCase();
  $('count').textContent = list.length ? '· ' + list.length : '';
  const rows = list.map((it, i) => [it, i]).filter(([it]) => !it.old).filter(([it]) => !q || (it.name + ' ' + it.folder).toLowerCase().includes(q));
  let gs = 0;
  $('list').innerHTML = rows.length ? rows.map(([it, i]) => (it.slot !== gs ? (gs = it.slot, `<li class="grp${list[idx] && list[idx].slot === gs ? ' on' : ''}">📁 ${slotName(gs)}<span>${list.filter(x => x.slot === gs).length}</span></li>`) : '') + `<li data-i="${i}" class="${i === idx ? 'cur' : ''}"><span class="n">${i === idx ? '▶' : i + 1}</span><span class="t"><b>${esc(it.name)}</b>${it.yt ? `<i><span class="yt">YouTube</span>${it.list ? 'Playlist' : 'Video'}</i>` : (it.folder || it.bpm != null) ? `<i>${esc(it.folder)}${it.bpm ? ` <span class="bpm">🥁 ${it.bpm}</span>` : it.bpm === 0 ? '' : ' <span class="bpm">⏳</span>'}</i>` : ''}</span><button class="x" data-x="${i}" title="Quitar">×</button></li>`).join('')
    : `<li class="none">${list.length ? 'Sin resultados.' : 'La lista está vacía. Toca 📁 Carpeta A en el Plato A para empezar.'}</li>`;
  const c = $('list').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' });
  slots(); if (typeof dkRender === 'function') dkRender();
}
$('q').addEventListener('input', render);
$('list').addEventListener('click', e => {
  const x = e.target.closest('[data-x]');
  if (x) { const i = +x.dataset.x; const it = list[i]; if (nx && nx.it === it) cancelNx(); if (i === idx) { it.old = true; if (list.some((q, n) => !skipI(n))) next(true); else { list = []; idx = -1; stop() } } else { list.splice(i, 1); if (i < idx) idx-- } render(); return }
  const li = e.target.closest('li[data-i]'); if (li) play(+li.dataset.i, true, mixDur());
});
$('bClear').onclick = () => { list = []; idx = -1; [1, 2].forEach(s => grp[s] = []); stop(); render() };
const urls = new Set();
function urlOf(it) { if (!it.url) { it.url = URL.createObjectURL(it.file); urls.add(it) } return it.url }
function free() { urls.forEach(it => { if (!L.some(l => l.it === it)) { URL.revokeObjectURL(it.url); it.url = null; urls.delete(it) } }) }
function soltarAuto() { if (nx && nx.auto) cancelNx() }

// ---------- 🎬 Transiciones de video (se ven en la TV y a pantalla completa) ----------
const FXN = { dis: 'Disolución', cua: 'Cuadrícula', tor: 'Tornado', cor: 'Cortina', per: 'Persianas', cir: 'Círculo', zoo: 'Zoom', emp: 'Empujar', gir: 'Giro 3D', pue: 'Puertas', azar: '🎲 Sorpresa' };
let fxSel = 'dis'; try { const v = localStorage.getItem('vdj_fx'); if (FXN[v]) fxSel = v } catch (e) {}
const CEL = (() => { const a = []; for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) a.push([x, y]); let s = 7; for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]] } return a })();
const rects = rs => rs.length ? 'polygon(' + rs.map(([x, y, w, h]) => `0% 0%,${x}% ${y}%,${x + w}% ${y}%,${x + w}% ${y + h}%,${x}% ${y + h}%,${x}% ${y}%,0% 0%`).join(',') + ')' : 'inset(50%)';
// k: 0 → 1 · regresa el estilo del video que entra (e) y del que sale (s): [opacidad, movimiento, recorte]
function fxCalc(id, k) {
  const e = [1, '', ''], s = [1, '', ''], P = 'perspective(1400px) ';
  if (id === 'cua') e[2] = rects(CEL.map(([x, y], i) => { const g = Math.max(0, Math.min(1, k * 2 - i / CEL.length)); return g > 0 ? [x * 12.5 + 6.25 * (1 - g) - .05, y * 20 + 10 * (1 - g) - .05, 12.5 * g + .1, 20 * g + .1] : null }).filter(Boolean));
  else if (id === 'tor') { const q = Math.min(1, k * 2), r = Math.max(0, k * 2 - 1); s[0] = k < .5 ? 1 : 0; s[1] = `rotate(${q * q * 720}deg) scale(${1 - q * .98})`; e[0] = k < .5 ? 0 : 1; e[1] = `rotate(${(1 - r) * (1 - r) * -720}deg) scale(${.02 + r * .98})` }
  else if (id === 'cor') e[2] = `inset(0 ${(1 - k) * 100}% 0 0)`;
  else if (id === 'per') e[2] = rects(Array.from({ length: 10 }, (_, i) => [i * 10 - .05, 0, 10 * k + .1, 100]));
  else if (id === 'cir') e[2] = `circle(${k * 75}% at 50% 50%)`;
  else if (id === 'zoo') { s[1] = `scale(${1 + k * 2.5})`; e[0] = k; e[1] = `scale(${.35 + .65 * k})` }
  else if (id === 'emp') { e[1] = `translateX(${(1 - k) * 100}%)`; s[1] = `translateX(${-k * 100}%)` }
  else if (id === 'gir') { s[0] = k < .5 ? 1 : 0; s[1] = P + `rotateY(${Math.min(.5, k) * 180}deg)`; e[0] = k < .5 ? 0 : 1; e[1] = P + `rotateY(${(Math.max(.5, k) - 1) * 180}deg)` }
  else if (id === 'pue') e[2] = `inset(0 ${(1 - k) * 50}%)`;
  else e[0] = k;
  return { e, s };
}
let fxVista = null; // {in, id}
function fxPone(l, el) { // pinta una capa en la ventana que sea (PC o TV)
  let a = [l.op || 0, '', ''], z = l === curL ? 2 : 1; const c = curL;
  if (c && c.env && c.env.to && l.env && l.it) { const D = c.env.d, id = c.fx || 'dis', d = id === 'dis' ? D : Math.min(D, 3), x = Math.max(0, Math.min(1, (envK(c) * D - (D - d) / 2) / d)), k = x * x * (3 - 2 * x), q = fxCalc(id, k); if (l === c) a = q.e; else { a = q.s.slice(); a[0] = k >= 1 ? 0 : a[0] * (l.fxo != null ? l.fxo : 1) } }
  const st = el.style, o = String(Math.round(a[0] * 1000) / 1000); if (st.opacity !== o) st.opacity = o; if (el._t !== a[1]) st.transform = el._t = a[1]; if (el._c !== a[2]) st.clipPath = el._c = a[2]; if (el._z !== z) st.zIndex = el._z = z;
}
$('fxS').innerHTML = Object.entries(FXN).map(([k, n]) => `<option value="${k}"${k === fxSel ? ' selected' : ''}>${n}</option>`).join('');
$('fxS').onchange = e => { fxSel = e.target.value; try { localStorage.setItem('vdj_fx', fxSel) } catch (x) {} toast('🎬 Transición: ' + FXN[fxSel] + (tvOn() ? '' : ' · se ve en la TV o con ⛶ pantalla completa')) };
const fxElige = () => { if (fxSel !== 'azar') return fxSel; const ks = Object.keys(FXN).filter(k => k !== 'azar' && k !== fxElige.u); return fxElige.u = ks[Math.floor(Math.random() * ks.length)] };

// ---------- Motor de reproducción y mezcla ----------
// El cruce de volumen lo hace el reloj del audio (no la pantalla): sigue igual aunque minimices o cambies de ventana.
const luego = (ms, f) => Motor.luego(ms, f), HP = Math.PI / 2;
const nowA = () => ac && ac.state === 'running' ? ac.currentTime : ac ? ac.currentTime : performance.now() / 1000;
let jogOn = false, want = false, nx = null, tok = 0, lat = .05, errN = 0, vis = null;
const vL = () => L;
const envK = l => l.env ? Math.max(0, Math.min(1, (nowA() - l.env.t0) / l.env.d)) : 1;
// en mezclas largas las dos canciones conviven: la nueva sube primero y la otra se va después (sin hueco en medio)
const envAt = (e, k0) => { const k = !e.lar ? k0 : e.to > e.from ? Math.min(1, k0 / .55) : Math.max(0, (k0 - .45) / .55); return e.to > e.from ? e.to * Math.sin(Math.asin(Math.min(1, e.from / e.to)) * (1 - k) + HP * k) : e.to + (e.from - e.to) * Math.cos(k * HP) };
const envV = l => l.env ? envAt(l.env, envK(l)) : l.xv != null ? l.xv : 1;
function setX(l, v) { l.env = null; l.xv = v; if (l.xg) { const t = ac.currentTime; l.xg.gain.cancelScheduledValues(t); l.xg.gain.setValueAtTime(v, t) } else setVol(l, l.vb != null ? l.vb : vol) }
function fadeL(l, to, d, lar) {
  const from = envV(l), t0 = nowA(), o0 = l.op || 0; d = Math.max(.03, d); l.env = { from, to, t0, d, o0, lar: !!lar };
  if (l.xg) { const g = l.xg.gain, N = 48; g.cancelScheduledValues(t0); g.setValueAtTime(from, t0); for (let i = 1; i <= N; i++) g.linearRampToValueAtTime(envAt(l.env, i / N), t0 + d * i / N) }
  paintV();
}
function bassL(l, to, d, a, z) { // graves: se intercambian poco a poco para que no se empasten dos bajos
  if (!l.ml) return; const g = l.ml.gain, t = ac.currentTime, v = to < 0 ? g.value : -24;
  g.cancelScheduledValues(t); g.setValueAtTime(v, t); g.setValueAtTime(v, t + d * a); g.linearRampToValueAtTime(to, t + d * z);
}
function paintV() { vL().forEach(l => { if (l.env) { const k = envK(l); show(l, l.env.o0 + ((l.env.to ? 1 : 0) - l.env.o0) * k) } fxPone(l, l.el) }) }
(function raf() { if (fading) { paintV(); if (vis) vis() } requestAnimationFrame(raf) })();
const entrada = (it, d, dur) => trims(it, dur)[0];
const salida = (it, d, dur) => trims(it, dur)[1];
// cada carpeta toca en su plato: Carpeta A → Plato A, B → Plato B (extras: el plato que ya suena)
function sdFor(it) { return it.slot >= 1 && it.slot <= NP ? it.slot - 1 : (curL ? side : 0) }

// Posición en golpes dentro de la canción (0 = primer golpe del compás)
function golpe(it, t) {
  const g = it && it.g; if (!g || !g.per) return null;
  if (g.b && g.b.length > 1) { const b = g.b, n = b.length; if (t <= b[0]) return (t - b[0]) / g.per - g.d; if (t >= b[n - 1]) return n - 1 + (t - b[n - 1]) / g.per - g.d; let a = 0, z = n - 1; while (z - a > 1) { const m = (a + z) >> 1; if (b[m] <= t) a = m; else z = m } return a + (t - b[a]) / (b[a + 1] - b[a]) - g.d }
  return g.a == null ? null : (t - g.a) / g.per - g.d;
}
const mod = (a, m) => ((a % m) + m) % m;
// ¿se pueden empatar? Solo si basta un cambio de velocidad que no se note
function plan(outL, it, d) {
  const o = outL && outL.it; if (!o || golpe(o, 0) == null || golpe(it, 0) == null) return null;
  const T = (outL.el.playbackRate || 1) / o.g.per, tp = dk[d].tp; let b = null;
  [1, 2, .5].forEach(f => { const r = T * it.g.per / f, e = Math.abs(r / tp - 1); if (!b || e < b.e) b = { f, r, e } });
  return b.e <= .08 ? b : null;
}
function libre() { return vL().find(l => l !== curL && !l.env && !l.el.getAttribute('src')) || null }
function cancelNx() { if (!nx) return; const l = nx.l; nx = null; if (l && l !== curL) stopL(l) }
// Pide una canción: se carga y se acomoda en silencio; la que suena sigue intacta hasta que la nueva está lista
function pedir(o) {
  if (nx && nx.it === o.it && !nx.same && !o.same && nx.l) { nx.auto = o.auto; nx.dur = o.dur; nx.cut = o.cut; if (o.now) nx.now = true; return entraYa(nx) }
  cancelNx(); nx = Object.assign({ st: 'wait', id: ++tok, t: performance.now(), n: 0 }, o); bombea();
}
function entraYa(q) { if (q.st === 'roll') { if (!q.auto) intenta(q, true); return } if (q.st === 'armed' && q.lejos) { q.st = 'ready'; q.id = ++tok } bombea() }
function bombea() {
  const q = nx; if (!q) return;
  if (q.st === 'wait') {
    const l = libre();
    if (!l) { const o = vL().filter(l => l !== curL && l.env && !l.env.to).sort((a, b) => envV(a) - envV(b))[0]; if (o) { if ((1 - envK(o)) * o.env.d > .45) fadeL(o, 0, .4) } else { const s = vL().find(l => l !== curL && !l.env); if (s) stopL(s) } return }
    q.l = l; l.it = q.it; l.sd = q.same ? curL.sd : sdFor(q.it); q.s0 = q.at != null ? q.at : entrada(q.it, l.sd); q.st = 'load'; q.t = performance.now(); l.sy = l.gl = null;
    setX(l, 0); show(l, 0); const id = q.id0 = q.id;
    const el = l.el; el.preload = 'auto'; el.src = urlOf(q.it); tempoApply(l);
    const meta = () => { if (nx !== q) return; if (q.at == null) q.s0 = entrada(q.it, l.sd, el.duration); if (el.duration && q.s0 > el.duration - 3) q.s0 = q.same ? Math.max(0, el.duration - 1) : 0; q.st = 'seek'; if (q.s0 > .01) el.currentTime = q.s0 };
    if (el.readyState >= 1) meta(); else el.addEventListener('loadedmetadata', meta, { once: true });
    return;
  }
  const l = q.l, el = l.el;
  if (q.st === 'seek' && !el.seeking && el.readyState >= 3) q.st = 'ready';
  if (q.st === 'roll' && (!curL || curL.el.paused || curL.el.ended)) return entra(q, true);
  if (q.st !== 'ready') return;
  const out = curL && !curL.el.paused && !curL.el.ended && want ? curL : null;
  if (q.auto && !q.now && (!out || !q.go)) return;
  if (!out || q.cut) return arranca(q);
  const r = out.el.playbackRate || 1, quedan = ((out.el.duration || 1e9) - out.el.currentTime) / r, T = .24 + .15 * q.n, id = q.id;
  const p = q.same ? (golpe(q.it, 0) != null ? { f: 1, r } : null) : plan(out, q.it, l.sd); q.p = q.same ? null : p;
  if (!p || q.n >= 3) return arranca(q);
  const gp = q.it.g.per; let s1, w = 0; q.n++;
  if (q.same) { let db = mod(golpe(out.it, out.el.currentTime + T * r) - golpe(q.it, q.s0), 1); if (db > .5) db -= 1; if (q.s0 + db * gp < 0) db += 1; s1 = q.s0 + db * gp; q.lejos = false }
  else { // la nueva arranca callada unos segundos antes, se empata y entra justo en el golpe
    const auto1 = q.auto && !q.now, pre = Math.min(auto1 ? autoM.on ? 3 : 1.2 : 1, Math.max(.3, quedan - 5)), po = out.it.g.per / r, M = Math.min(4, 4 / p.f);
    w = T + pre; const go = t => golpe(out.it, out.el.currentTime + t * r); w += mod(-go(w), auto1 && quedan > q.dur + pre + 3 ? 4 : 1) * po;
    let db = mod(go(w) / p.f - golpe(q.it, q.s0), M); if (db > M / 2 && q.s0 - (M - db) * gp >= 0) db -= M; let sF = q.s0 + db * gp;
    s1 = sF - (w - T) * p.r; while (s1 < 0) s1 += M * gp; q.lejos = auto1;
  }
  const t0 = performance.now(), due = t0 + T * 1000; q.F = t0 + w * 1000; q.st = 'arm2'; q.t = t0;
  const listo = () => { if (nx !== q || q.id !== id) return; const e = due - performance.now() - lat * 1000; if (e < -25 && q.same) { q.st = 'ready'; bombea(); return } q.st = 'armed'; luego(Math.max(0, e), () => { if (nx === q && q.id === id && q.st === 'armed') arranca(q) }) };
  el.addEventListener('seeked', listo, { once: true }); el.currentTime = s1;
}
// llegó el momento de entrar: solo si los golpes ya van pegados; si no, espera al siguiente golpe
function intenta(q, ya) {
  if (nx !== q || q.st !== 'roll') return; const l = q.l, s = l.sy, out = curL, viva = out && !out.el.paused && !out.el.ended;
  if (viva && s && q.p) { const ok = s.err != null && Math.abs(s.err) < .02 && !s.until, quedan = ((out.el.duration || 1e9) - out.el.currentTime) / (out.el.playbackRate || 1);
    if (!ok && (q.tr = (q.tr || 0) + 1) <= (q.auto && !q.now ? 12 : 5) && quedan > Math.min(q.dur, 6)) { luego(out.it.g.per * 1000 / (out.el.playbackRate || 1), () => intenta(q)); return } }
  entra(q, true);
}
function falla(q, msg) {
  if (nx === q) { nx = null; if (q.l && q.l !== curL) stopL(q.l) }
  if (q.same) return; q.it.bad = true; errN++; toast('No se puede reproducir: ' + q.it.name);
  if (errN > Math.min(12, list.length)) { errN = 0; list.forEach(x => x.bad = false); if (!curL || curL.el.ended) stop(); return }
  if (q.now && !q.auto) { const m = list.map((x, n) => n).filter(n => list[n].slot === q.it.slot && !skipI(n) && n !== idx), n = m.find(n => !played.has(list[n])) ?? m[0]; if (n != null) { play(n, !q.cut, q.dur); return } } /* la pedida a mano está dañada: sigue otra del mismo plato */
  if (!curL || curL.el.ended || curL.el.paused) luego(500, () => { if (!nx && want) next(false) });
}
function arranca(q) {
  q.st = 'start'; q.t = performance.now(); const l = q.l, out = curL && !curL.el.paused && !curL.el.ended ? curL : null, id = q.id;
  if (!out || q.same) q.p = null; else if (!q.p) q.p = plan(out, q.it, l.sd);
  l.el.playbackRate = q.same ? out ? out.el.playbackRate : dk[l.sd].tp : q.p ? q.p.r : dk[l.sd].tp;
  let pr; try { pr = l.el.play() } catch (e) { pr = Promise.reject(e) }
  Promise.resolve(pr).then(() => {
    if (nx !== q || q.id !== id) { if (l !== curL && (!nx || nx.l !== l)) stopL(l); return }
    if (!out || q.same || q.cut) { entra(q, true); return }
    q.st = 'roll'; q.t = performance.now(); if (q.p) l.sy = { out, p: q.p, h: [], t0: q.t, hold: q.t + 200 }; // suena callada mientras se empata
    luego(Math.max(q.p ? 700 : 250, (q.F || 0) - q.t), () => intenta(q));
  }, e => { if (nx !== q || q.id !== id) return; if (e && e.name === 'NotAllowedError') { entra(q, false) } else if (e && e.name === 'AbortError') { q.ab = (q.ab || 0) + 1; if (q.ab > 4) falla(q); else q.st = 'ready' } else falla(q) });
}
function entra(q, on) { // la nueva ya está sonando (en silencio): ahora sí empieza el cruce
  if (scr) scrOff(); if (q.l.sc) q.l.sc.port.postMessage({ k: 'nuevo' }); if (!q.same && curL && curL.it && !atras) { hist.push(curL.it); if (hist.length > 60) hist.shift() } if (!q.same) atras = false;
  nx = null; const inn = q.l, it = q.it, out = curL && curL !== inn ? curL : null, vivo = out && !out.el.paused && !out.el.ended, sd = inn.sd, prev = side;
  want = on; errN = 0; const suena = vivo ? ((out.el.duration || 1e9) - out.el.currentTime) / (out.el.playbackRate || 1) - .15 : 0, D = vivo ? Math.max(.12, q.cut ? .15 : Math.min(q.dur, Math.max(.5, suena))) : .06, lar = vivo && !q.same && D > 3; // siempre la mezcla completa mientras a la otra le quede música
  if (q.same && out) { inn.lv = out.lv; inn.ax = out.ax; inn.eqv = out.eqv; inn.gvv = out.gvv; if (inn.ag) { inn.ag.gain.cancelScheduledValues(ac.currentTime); inn.ag.gain.setValueAtTime(out.ag.gain.value, ac.currentTime) } eqApply(inn); filtro(inn, true) }
  else {
    list = list.filter(x => !x.old || x === it); idx = list.indexOf(it); if (idx < 0) { list.push(it); idx = list.length - 1; it.old = true } played.add(it); if (list.every((x, n) => skipI(n) || played.has(x))) { played.clear(); played.add(it); if (list.some((x, n) => !skipI(n) && gKey(x) !== gKey(it))) list.forEach(x => gKey(x) === gKey(it) && played.add(x)) }  /* vuelta completa: sigue la primera carpeta */ side = sd;
    if (inn.ag) { inn.lv = it.lu != null ? it.lu : null; inn.ag.gain.cancelScheduledValues(ac.currentTime); inn.ag.gain.setValueAtTime(auto && it.lu != null ? gainFor(it.lu) : 1, ac.currentTime) }
    const mem = trkLoad(inn, it, sd); inn.ax = aeq[sd] && !mem ? autoEqFor(it) : null; eqApply(inn); filtro(inn, true);
    ptx(sd).textContent = it.name + (it.bpm ? ' · ' + it.bpm + ' BPM' : ''); PN.forEach((n, k) => plat(k).classList.toggle('spin', k === sd || (vivo && k === prev)));
  }
  setVol(inn, vol); empty.style.display = 'none'; inn.fx = q.same || !vivo || q.cut ? 'dis' : fxElige(); if (out) out.fxo = out.env ? Math.max(.4, out.op || 0) : 1; curL = inn; it.bad = false;
  vL().forEach(l => { if (l === inn || l === out || !l.el.getAttribute('src')) return; if (l.env) { if ((1 - envK(l)) * l.env.d > 1) fadeL(l, 0, 1) } else stopL(l) });
  const bass = vivo && !q.same && D > 2 && ac; if (inn.ml) { inn.ml.gain.cancelScheduledValues(ac.currentTime); inn.ml.gain.setValueAtTime(0, ac.currentTime) }
  if (bass) { const a = .5, z = .5 + Math.min(.12, .5 / D); bassL(inn, 0, D, a, z); bassL(out, -24, D, a, z) }
  if (out) { out.sy = out.gl = null; if (vivo) fadeL(out, 0, D, lar); else stopL(out) }
  fadeL(inn, 1, D, lar); fading = true; if (vivo && !q.same && !q.cut) Supervisor.mezclaInicia(D, suena, q.dur, !!q.p); if (autoM.on && dk[sd].fd < .05) { kSet(sd, 'fd', 1); manoFd = 0; Supervisor.nota('fix', 'El fader del Plato ' + PN[sd] + ' estaba abajo: lo subí para que entre la música') }
  if (q.p) { if (!inn.sy) inn.sy = { out, p: q.p, h: [], t0: performance.now(), hold: performance.now() + 250 }; inn.sy.oye = true; if (Math.abs(q.p.r / dk[sd].tp - 1) > .004) toast('🎯 Empate: ' + it.bpm + ' → ' + Math.round(it.g.bpm * q.p.r) + ' BPM') }
  $('bPlay').textContent = on ? '❚❚' : '▶'; if (!q.same) head(idx); free(); if (vis) vis();
}
// Mantiene los golpes pegados durante la mezcla con empujoncitos de velocidad (nunca saltos)
function pega(l) {
  const s = l.sy, n = performance.now(); if (!s) return; const o = s.out;
  if (!o || o.el.paused || (l === curL && !o.env)) { suelta(l); return } if (l.el.paused) return;
  if (s.until) { if (n < s.until) return; s.until = 0; s.err = null; s.hold = n + 200; s.h = []; l.el.playbackRate = s.p.r; return }
  if (n < s.hold) return;
  const e = mod(golpe(o.it, o.el.currentTime) / s.p.f - golpe(l.it, l.el.currentTime) + .5, 1) - .5; s.h.push(e * l.it.g.per / s.p.r); if (s.h.length < 5) return;
  const m = [...s.h].sort((a, b) => a - b)[2]; s.h.shift(); s.err = m; // + = la nueva va atrasada
  if (!s.med) { s.med = true; if (Math.abs(m) < .15) lat = Math.max(0, Math.min(.25, lat + m * .5)) }
  if (Math.abs(m) < .012) return;
  const tope = !s.oye ? .25 : Math.abs(m) > .06 ? .06 : .02, adj = Math.max(-tope, Math.min(tope, m / .6)); l.el.playbackRate = s.p.r * (1 + adj); s.until = n + Math.min(4000, Math.abs(m / adj) * 1000 / s.p.r);
}
function suelta(l) { const s = l.sy; if (!s) return; l.sy = null; l.el.playbackRate = s.p.r; if (Math.abs(s.p.r - dk[l.sd || 0].tp) > .001) l.gl = { a: s.p.r, t: performance.now() } } // regresa suave a su velocidad
function motorTick() {
  if (!ac && fading) vL().forEach(l => { if (l.env) setVol(l, vol) });
  vL().forEach(l => {
    if (l.env && envK(l) >= 1) { const to = l.env.to; if (to) { setX(l, to); show(l, 1); if (l === curL) { fading = false; suelta(l); PN.forEach((n, k) => { if (k !== side) plat(k).classList.remove('spin') }) } } else stopL(l); free() }
    if (l.gl && l === curL) { const k = Math.min(1, (performance.now() - l.gl.t) / 8000); l.el.playbackRate = l.gl.a + (dk[l.sd || 0].tp - l.gl.a) * k; if (k >= 1) l.gl = null }
  });
  if (curL && curL.sy) pega(curL); if (nx && nx.st === 'roll' && nx.l.sy) pega(nx.l);
  if (document.hidden || !fading) paintV();
  bombea();
}
Motor.cada(50, motorTick);
// play(i, true) = mezcla larga · play(i, false) = arranque directo
function play(i, fade, dur) { audioInit(); if (i < 0 || i >= list.length) return; list[i].bad = false; want = true; pedir({ it: list[i], dur: dur || mixDur(), cut: !fade, now: true }) }
// Salto dentro de la pista sin corte: la misma pista entra ya en el punto nuevo y se mezcla
const posNow = () => nx && nx.same ? nx.at : timeL(curL)[0];
function seekMix(t) {
  if (!curL) return; const [c, d] = timeL(curL); t = Math.max(0, Math.min(d > 40 ? d - mixDur() - 5 : d ? d - .5 : t, t)); // siempre deja música para mezclar
  if (!curL.it || curL.el.paused || Math.abs(t - c) < 1.5) { cancelNx(); seekL(curL, t); return }
  pedir({ it: curL.it, same: true, at: t, dur: 1.4, now: true });
}
function head(i, quiet) {
  $('title').textContent = list[i].name;
  $('nowbar').textContent = (list[i].folder ? list[i].folder + ' — ' : '') + list[i].name;
  if (!quiet) { stage.classList.add('show'); setTimeout(() => stage.classList.remove('show'), 3000) }
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: list[i].name, artist: 'PARTY DJ' }) } catch (e) {}
  render();
}
// ---------- Detección de ritmo (BPM): en otro hilo y guardada para no repetirla ----------
const bq = []; let bBusy = false;
async function bpmRun() {
  if (bBusy) return; bBusy = true;
  while (bq.length) {
    while (fading || (nx && nx.st !== 'ready' && nx.st !== 'wait')) await new Promise(r => luego(300, r)); // durante una mezcla no trabaja
    const cs = list[idx] ? list[idx].slot : 1; let k = bq.findIndex(it => it === list[idx]); if (k < 0) k = bq.findIndex(it => it.slot === cs); if (k < 0) k = 0;
    const it = bq.splice(k, 1)[0];
    if (!list.includes(it) || it.bpm != null) continue;
    try { const g = await Motor.analizar(it.file); it.g = g; it.bpm = Math.round(g.bpm) || 0; it.lu = g.lu; it.sp = g.sp; it.ie = g.ie || 0; it.oe = g.oe || 0 } catch (e) { it.bpm = 0 }
    renderT(); if (curL && curL.it === it) ptx(side).textContent = it.name + (it.bpm ? ' · ' + it.bpm + ' BPM' : '');
    if (nx && nx.auto && rit && !nx.go && curL && curL.it && it !== nx.it && !played.has(it) && it.slot === curL.it.slot && bpmDist(curL.it.bpm, it.bpm) < bpmDist(curL.it.bpm, nx.it.bpm) - .01 && resta() > 15) cancelNx(); // apareció una que combina mejor
    if (nx && nx.auto && !nx.go && rit && curL && curL.it === it && resta() > 15) cancelNx();
    if (nx && nx.auto && !nx.go && nx.it === it) cancelNx(); // ya se sabe dónde empieza y su ritmo: se vuelve a preparar
    await new Promise(r => luego(40, r));
  }
  bBusy = false;
}
let rT = 0; function renderT() { if (rT) return; rT = 1; luego(700, () => { rT = 0; render() }) }
// distancia de ritmo, contando medio tiempo y doble tiempo como compatibles
function bpmDist(a, b) { if (!a || !b) return Infinity; return Math.min(...[1, 2, .5].map(f => Math.abs(b * f - a) / a)) }
// Primero termina la carpeta que suena; luego sigue la siguiente carpeta, en el orden que programaste
const gKey = it => it.slot + ':' + (it.gid || 0);
function folderPool() {
  const cur = list[idx] || list[0], ks = [...new Set(list.filter((it, n) => !skipI(n) || n === idx).map(gKey))], k0 = Math.max(0, ks.indexOf(gKey(cur)));
  const de = (k, todas) => list.map((it, n) => n).filter(n => gKey(list[n]) === k && !skipI(n) && n !== idx && (todas || !played.has(list[n])));
  for (let i = 0; i < ks.length; i++) { const k = k0 + i; if (k >= ks.length && !loop) break; const p = de(ks[k % ks.length]); if (p.length) return p }
  if (!loop) return [];
  for (let i = 1; i <= ks.length; i++) { const p = de(ks[(k0 + i) % ks.length], true); if (p.length) return p } // ya sonaron todas: vuelve a empezar
  return idx >= 0 && !skipI(idx) ? [idx] : [];
}
function pick() {
  if (!list.length) return -1;
  const pool = folderPool(); if (!pool.length) return -1;
  const cb = list[idx] && list[idx].bpm, N = list.length, sig = p => shuffle ? p[Math.floor(Math.random() * p.length)] : p.sort((a, b) => (a - idx + N) % N - (b - idx + N) % N)[0];
  if (rit && cb) {
    const sc = pool.map(n => [n, bpmDist(cb, list[n].bpm)]), ok = sc.filter(([, d]) => d <= .04).map(([n]) => n); if (ok.length) return sig(ok);
    const kn = sc.filter(([, d]) => isFinite(d)).sort((a, b) => a[1] - b[1]); if (kn.length) return kn[0][0]; // el más parecido
  }
  return sig(pool);
}
function next(fade, dur) { if (nx && nx.auto) { const q = nx; q.dur = dur || mixDur(); q.cut = !fade; q.now = true; q.auto = false; entraYa(q); return } const n = pick(); if (n < 0) { stop(); return } play(n, fade, dur) }
function cueDeck(d) { if (curL && side === d) seekMix(entrada(curL.it, d, timeL(curL)[1])); else toast('El Plato ' + PN[d] + ' está en espera: presiona ▶ para que entre con mezcla') }
function loadDeck(d) { if (!nav.poner()) deckNext(d) }
function deckNext(d) { // siguiente canción de ese plato
  const its = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old); if (!its.length) { toast('Primero carga una carpeta en el Plato ' + PN[d]); return }
  const cur = list[idx] && list[idx].slot === d + 1 ? idx : -1;
  if (nx && nx.auto && nx.it.slot === d + 1) { next(true, mixDur()); return }
  play((cur >= 0 ? its.find(([, i]) => i > cur) || its[0] : its.find(([, i]) => !played.has(list[i])) || its[0])[1], true, mixDur());
}
function prev() { if (timeL(curL)[0] > 3) { seekMix(0); return } play(idx > 0 ? idx - 1 : list.length - 1, true, mixDur()) }
function stop() {
  want = false; cancelNx(); vL().forEach(stopL); curL = null; fading = false; PN.forEach((n, k) => plat(k).classList.remove('spin')); document.body.classList.remove('on');
  if (!list.length) { idx = -1; empty.style.display = ''; $('title').textContent = 'Sin video'; $('time').textContent = '0:00 / 0:00' }
  $('bPlay').textContent = '▶'; if (vis) vis();
}

// Reloj: tiempo, barra y preparación de la siguiente
function finDe() { const l = curL, d = l.el.duration || 0; return d ? salida(l.it, l.sd || 0, d) : 0 }
const resta = () => { if (!curL || !curL.it) return 1e9; const e = finDe(); return e ? (e - curL.el.currentTime) / (curL.el.playbackRate || 1) : 1e9 };
function tick() {
  if (!curL || !curL.it) return;
  const [c, d] = timeL(curL);
  if (!seeking) { $('time').textContent = fmt(c) + ' / ' + fmt(d); if (d) $('seek').value = c / d * 1000 }
  if (!d || fading || !want || curL.el.paused || (nx && !nx.auto)) return;
  const it = curL.it, r = curL.el.playbackRate || 1, end = finDe(), ini = Math.min(entrada(it, curL.sd || 0, d), end), rem = (end - c) / r;
  let mx = mixDur(), bar = 0; if (it.g && it.g.per) { bar = 4 * it.g.per / r; mx = Math.max(1, Math.round(mx / bar)) * bar } // compases completos
  mx = Math.max(4, Math.min(mx, (d - ini) / r * .35));
  if (!nx && (c > 2 || rem < 40)) { const n = pick(); if (n >= 0) pedir({ it: list[n], auto: true, dur: mx }) }
  if (nx && nx.auto && !nx.go && rem <= mx + bar + 3.6) { nx.go = true; nx.dur = mx; bombea() }
}
Motor.cada(200, tick);
L.forEach(l => {
  l.el.addEventListener('ended', () => { if (l === curL && want) { if (nx) { nx.now = true; nx.go = true; nx.cut = true; bombea() } else next(false) } });
  l.el.addEventListener('error', () => { if (!l.el.getAttribute('src')) return; if (nx && nx.l === l) falla(nx); else if (l === curL) { if (l.it) l.it.bad = true; errN++; toast('No se puede reproducir: ' + (l.it ? l.it.name : 'video')); if (nx) { nx.now = true; bombea() } else if (errN <= Math.min(12, list.length)) luego(500, () => { if (l === curL && !nx) next(false) }); else { errN = 0; stop() } } });
});
// ---------- Scratch: guarda los últimos segundos de sonido para poder tocarlos despacio, rápido o de reversa ----------
const SCRSRC = `registerProcessor('pdj-scr', class extends AudioWorkletProcessor {
  constructor() { super(); this.N = Math.round(sampleRate * 14); this.b = [new Float32Array(this.N), new Float32Array(this.N)]; this.w = 0; this.r = 0; this.on = false; this.g = 0; this.p = 0; this.t = 0; this.v = 0; this.a = 1 - Math.exp(-1 / (sampleRate * .018));
    this.port.onmessage = e => { const m = e.data; if (m.k === 'on') { if (!this.on) { this.on = true; if (this.g < .01) { this.p = this.t = this.w - 256; this.v = 0 } } } else if (m.k === 'mv') { this.t = Math.max(this.w - this.r + 4096, Math.min(this.w - 256, this.t + m.d)) } else if (m.k === 'off') this.on = false; else if (m.k === 'nuevo') { this.r = 0; this.on = false } } }
  process(i, o) { const x = i[0], y = o[0], n = y[0].length, N = this.N, A = x[0], B = x[1] || A;
    for (let s = 0; s < n; s++) { const k = this.w % N; this.b[0][k] = A ? A[s] : 0; this.b[1][k] = B ? B[s] : 0; this.w++; if (this.r < N - 256) this.r++;
      this.g += ((this.on ? 1 : 0) - this.g) * .004; if (this.g < .0005) { y[0][s] = 0; if (y[1]) y[1][s] = 0; continue }
      const lo = this.w - this.r + 512; if (this.t < lo) this.t = lo; const q = this.p; this.p += (this.t - this.p) * this.a; if (this.p < lo) this.p = lo; if (this.p > this.w - 2) this.p = this.w - 2; this.v += (Math.abs(this.p - q) - this.v) * .01;
      const f = Math.floor(this.p), u = this.p - f, z = this.g * Math.min(1, this.v * 5); for (let c = 0; c < y.length; c++) { const h = this.b[c] || this.b[0], j = ((f % N) + N) % N; y[c][s] = (h[j] * (1 - u) + h[(j + 1) % N] * u) * z } }
    return true } })`;
let scrOk = false;
function scrInit() {
  if (!ac.audioWorklet) return; const u = URL.createObjectURL(new Blob([SCRSRC], { type: 'application/javascript' }));
  ac.audioWorklet.addModule(u).then(() => { vL().forEach(l => { l.sc = new AudioWorkletNode(ac, 'pdj-scr', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); l.scIn.connect(l.sc); l.sc.connect(l.ag) }); scrOk = true }).catch(() => {});
}
let scr = null; // {l, held, t}
function scrOn(l) { if (scr && scr.l === l) return; if (scr) scrOff(); scr = { l, held: false, t: performance.now(), t0: performance.now() }; jogOn = true; l.sc.port.postMessage({ k: 'on' }); l.dg.gain.cancelScheduledValues(ac.currentTime); l.dg.gain.setTargetAtTime(0, ac.currentTime, .005) }
function scrOff() { const s = scr; if (!s) return; scr = null; jogOn = false; s.l.sc.port.postMessage({ k: 'off' }); s.l.dg.gain.cancelScheduledValues(ac.currentTime); s.l.dg.gain.setTargetAtTime(1, ac.currentTime, .006) } // al soltar, la canción sigue donde iría: nunca pierde el ritmo
Motor.cada(50, () => { const n = performance.now(); if (scr && (scr.l !== curL || !want || (!scr.held && n - scr.t > 170) || n - scr.t > 8000)) scrOff(); if (jogBase != null && n - jogT > 170) { if (jogEl && !jogEl.paused) jogEl.playbackRate = jogBase; jogBase = null; jogOn = !!scr } });
// Girón rápido: hacia adelante = siguiente pista · hacia atrás = pista anterior
let jogRev = 512, jogBase = null, jogEl = null, jogT = 0, gz = [], gzFin = 0; try { jogRev = +localStorage.getItem('vdj_jogrev') || 512 } catch (e) {}
function jogMove(v) {
  const n = performance.now(); if (!v) return;
  if (gzFin) { if (n - gzFin < 350) { gzFin = n; return } gzFin = 0 } // el plato sigue girando solo por la inercia: se ignora
  if (!curL || !curL.it || curL.el.paused || !want) return;
  if (gz.length && (Math.sign(gz[gz.length - 1][1]) !== Math.sign(v) || n - gz[gz.length - 1][0] > 90)) gz = []; gz.push([n, v]); while (gz.length && n - gz[0][0] > 330) gz.shift();
  const vu = gz.reduce((a, x) => a + x[1], 0) / jogRev;
  if (Math.abs(vu) >= .42) { gz = []; gzFin = n; if (scr) scrOff(); if (vu > 0) { toast('⏭ Siguiente pista'); manualNext() } else { toast('⏮ Pista anterior'); anterior() } return }
  if (fading || (nx && nx.st === 'roll')) return; // durante una mezcla el plato no estorba
  if (!scrOk) { empuja(vu); return }
  if (!scr && v > 0 && Math.abs(vu) < .12) { empuja(vu); return } // adelante y despacito: acelera
  if (!scr && Math.abs(vu) < .004) return;
  if (jogBase != null) { jogEl.playbackRate = jogBase; jogBase = null }
  scrOn(curL); scr.t = n; curL.sc.port.postMessage({ k: 'mv', d: v / jogRev * 1.8 * ac.sampleRate }); // una vuelta = 1.8 s, como un disco de 33
}
function empuja(vu) { const el = curL.el; if (curL.sy) return; if (curL.gl) { curL.gl = null; el.playbackRate = dk[side].tp } if (jogBase == null || jogEl !== el) { jogBase = el.playbackRate || 1; jogEl = el } jogT = performance.now(); jogOn = true; el.playbackRate = jogBase * (1 + Math.max(-.12, Math.min(.12, vu * 1.3))) }
function jogToca(d, si) { if (!curL || side !== d || !scrOk) return; if (si) { if (fading || !want || curL.el.paused || (nx && nx.st === 'roll')) return; scrOn(curL); scr.held = true; scr.t = performance.now() } else if (scr) { scr.held = false; scr.t = performance.now() } }
// Regresa a la canción que de verdad sonó antes
const hist = [];
function anterior() { while (hist.length) { const it = hist.pop(), i = list.indexOf(it); if (i >= 0 && !it.old && !it.bad && i !== idx) { atras = true; play(i, true, mixDur()); return } } if (list.length > 1) { atras = true; play(idx > 0 ? idx - 1 : list.length - 1, true, mixDur()) } else seekMix(0) }
let atras = false;

// ---------- Supervisor (supervisor.js): recibe los controles que necesita para vigilar y corregir ----------
Supervisor.start({
  cada: (ms, f) => Motor.cada(ms, f), env: envV, salidaDb, aviso: t => toast(t), falla, tempo: tempoApply, quita: l => { if (l !== curL) stopL(l) },
  estado: () => ({ want, nx, curL, L, ac, dk, fading, vol, auto: autoM.on, jog: jogOn, manoFd: performance.now() - manoFd < 60000 && manoFd > 0, nxMano: !!(nx && !nx.auto), nombre: curL && curL.it ? curL.it.name : '' }),
  siguiente: f => { if (nx) { if (nx.auto) next(f, mixDur()); else if (!f) { nx.now = nx.cut = true; if (nx.st === 'roll') entra(nx, true); else bombea() } return } next(f, mixDur()) },
  nivel: l => setX(l, 1), fader: (d, v) => { kSet(d, 'fd', v); manoFd = 0 }, apura: () => { if (curL && curL.env) fadeL(curL, 1, 1.5) }, pinta: () => supPaint()
});
function supPaint() { const r = Supervisor.resumen(), b = $('bSup'); b.textContent = '🛡️ Supervisor'; b.classList.toggle('on', true); if (!$('sup').hidden) { $('supR').textContent = `${r.songs} canciones · ${r.okMix} mezclas buenas · ${r.fixes} correcciones`; $('supL').innerHTML = Supervisor.log().map(e => `<li class="${e.k}"><i>${{ ok: '✔', fix: '🔧', ojo: '⚠️' }[e.k]}</i><span>${esc(e.x)}</span><em>${e.t}</em></li>`).join('') } }
$('bSup').onclick = () => { $('sup').hidden = false; supPaint() }; $('supClose').onclick = () => { $('sup').hidden = true }; $('sup').onclick = e => { if (e.target.id === 'sup') $('sup').hidden = true };
const copia = t => navigator.clipboard.writeText(t).then(() => toast('📋 Copiado. Pégalo en el chat'), () => { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); toast('📋 Copiado') });
$('supCopy').onclick = () => copia(Supervisor.reporte()); supPaint();
try { const ms = navigator.mediaSession, h = (a, f) => { try { ms.setActionHandler(a, f) } catch (e) {} }; h('play', () => { if (!want) toggle() }); h('pause', () => { if (want) toggle() }); h('nexttrack', () => list.length && manualNext()); h('previoustrack', () => list.length && prev()); h('stop', () => { if (want) toggle() }) } catch (e) {}
// ---------- Controles ----------
$('seek').addEventListener('input', () => { seeking = true; const d = timeL(curL)[1]; if (d) $('time').textContent = fmt($('seek').value / 1000 * d) + ' / ' + fmt(d) });
$('seek').addEventListener('change', () => { const d = timeL(curL)[1]; if (d) seekMix($('seek').value / 1000 * d); seeking = false });
function toggle() {
  if (!curL) { if (list.length) play(idx < 0 ? 0 : idx, false); return }
  if (curL.el.paused || !want) { want = true; audioInit(); curL.el.play().catch(() => {}); $('bPlay').textContent = '❚❚' }
  else { want = false; if (nx && (!nx.auto || nx.st !== 'ready')) cancelNx(); vL().forEach(l => { if (l !== curL && l.env) stopL(l) }); if (curL.sy) suelta(curL); if (curL.ml && ac) { curL.ml.gain.cancelScheduledValues(ac.currentTime); curL.ml.gain.setTargetAtTime(0, ac.currentTime, .1) } if (curL.env) { setX(curL, 1); show(curL, 1); fading = false } curL.el.pause(); $('bPlay').textContent = '▶' }
}
$('bPlay').onclick = toggle;
$('bNext').onclick = () => list.length && manualNext();
function manualNext() { if (nx && !nx.auto && !nx.same) return; if (!(nx && nx.auto) && pick() < 0) return; next(true, mixDur()) }
function mixDur() { return Math.max(6, xfade) } // toda mezcla es larga y suave
$('bPrev').onclick = () => list.length && prev();
$('bShuf').onclick = () => { shuffle = !shuffle; soltarAuto(); played.clear(); if (idx >= 0) played.add(list[idx]); sync(); save() };
$('bLoop').onclick = () => { loop = !loop; soltarAuto(); sync(); save() };
$('xf').oninput = e => { xfade = +e.target.value; $('xfo').textContent = xfade + 's'; save() };
$('vol').oninput = e => kSet(0, 'ms', +e.target.value);

// ---------- Pantalla completa y salida HDMI ----------
// Sin TV: el video llena esta computadora (Esc para regresar). La música no se toca.
const full = () => { try { document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen({ navigationUI: 'hide' }).catch(() => toast('Pantalla completa no disponible aquí')) } catch (e) { toast('Pantalla completa no disponible aquí') } };
document.querySelectorAll('.pfs').forEach(b => b.onclick = () => { if (!curL) { toast('Primero pon un video'); return } full() });
let out = null;
// La TV es solo un espejo: la música vive en esta ventana, así que conectar o quitar la TV no la toca
let mir = [];
function espejo() {
  if (!out || out.closed) return;
  vL().forEach((l, i) => { const m = mir[i], s = l.el.getAttribute('src'); if (!m) return;
    if ((m._s || null) !== (s || null)) { m._s = s; m._t = 0; if (s) { m.src = s; m.load() } else { m.pause(); m.removeAttribute('src'); m.load() } }
    fxPone(l, m); if (!s || m.readyState < 1) return;
    const e = l.el.currentTime - m.currentTime, r = l.el.playbackRate || 1, n = performance.now();
    if (l.el.paused) { if (!m.paused) m.pause(); if (Math.abs(e) > .08 && !m.seeking) m.currentTime = l.el.currentTime; return }
    if (m.paused) { m.play().catch(() => {}) }
    if (Math.abs(e) > .4) { if (!m.seeking && n - (m._t || 0) > 1500) { m._t = n; m.currentTime = l.el.currentTime + .12 } }
    else { const w = Math.abs(e) < .03 ? r : r * (1 + Math.max(-.12, Math.min(.12, e))); if (Math.abs(m.playbackRate - w) > .004) m.playbackRate = w }
  });
}
vis = espejo; Motor.cada(100, espejo);
const tvOn = () => !!(out && !out.closed);
// ¿la TV está de verdad en pantalla completa?
const tvFull = () => { try { return tvOn() && !out.document.hidden && !!(out.document.fullscreenElement || (out.innerHeight >= out.screen.height - 2 && out.innerWidth >= out.screen.width - 2)) } catch (e) { return false } };
// Presta el clic de PARTY DJ a la ventana de la TV para que se ponga completa sola
function tvFs() { if (!tvOn() || tvFull()) return; try { if (out.document.hidden) out.focus() } catch (e) {} try { out.postMessage('pdj-fs', { targetOrigin: location.origin === 'null' || location.protocol === 'file:' ? '/' : location.origin, delegate: 'fullscreen' }) } catch (e) { try { out.pdjFs() } catch (x) {} } }
let tvPor = null; const porque = x => { tvPor = { t: performance.now(), x } };
let tvT = 0; function tvVuelve() { if (tvOn() && !tvFull()) { try { out.pdjFs() } catch (e) {} } tvPaint() }
function tvPaint() { const f = tvFull(); $('bTvFs').hidden = f; $('bTvFs').classList.toggle('ojo', tvOn() && !f); document.body.classList.toggle('tv', tvOn()) }
Motor.cada(700, () => { if (tvOn() && !tvFull() && performance.now() - tvT > 3000) { tvT = performance.now(); tvVuelve() } else tvPaint() });
const tvNo = 'input[type=file],label.slot,select,option,a,#bInst,#bTvFs,#bAutoH,#bLogo,#bPromo,#cta';
document.addEventListener('click', e => { if (e.isTrusted && tvOn() && !tvFull() && !e.target.closest(tvNo)) tvFs() });
document.addEventListener('keyup', e => { if (e.isTrusted && e.key !== 'Escape' && tvOn() && !tvFull()) tvFs() });
$('bTvFs').onclick = async () => { if (tvOn()) { tvFs(); return } if (!(window.screen && screen.isExtended)) { ayudaTv(1); return } await openOut() };
async function openOut() {
  if (tvOn()) return;
  let feat = 'width=960,height=540';
  let pide = false; try { pide = (await navigator.permissions.query({ name: 'window-management' })).state === 'prompt' } catch (e) {} if (pide) ayudaTv(2);
  try { if ('getScreenDetails' in window) { const sd = await getScreenDetails(); const o = sd.screens.find(x => x !== sd.currentScreen); if (o) feat = `left=${o.availLeft},top=${o.availTop},width=${o.availWidth},height=${o.availHeight}` } } catch (e) {}
  if (pide) $('ayTv').hidden = true;
  out = window.open('', 'vdj_salida', feat + ',popup=yes' + (feat.startsWith('left') ? ',fullscreen' : ''));
  if (!out) { ayudaTv(3); return }
  const w = out, d = out.document; d.title = 'PARTY DJ · TV'; d.head.textContent = ''; d.body.textContent = ''; d.body.style.cssText = 'margin:0;background:#000;overflow:hidden;cursor:none';
  const st = d.createElement('style'); st.textContent = capCss + 'video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}'; d.head.append(st);
  mir.forEach(m => { try { m.pause(); m.removeAttribute('src') } catch (e) {} }); mir = vL().map(() => { const m = d.createElement('video'); m.muted = true; m.defaultMuted = true; m.playsInline = true; m.style.opacity = 0; d.body.append(m); return m }); espejo();
  w.pdjFs = new w.Function("var d=document;if(!d.fullscreenElement){try{var p=d.documentElement.requestFullscreen({navigationUI:'hide'});p&&p.catch&&p.catch(function(){})}catch(e){}}");
  w.addEventListener('message', new w.Function('e', "if(e.data==='pdj-fs')window.pdjFs()"));
  d.addEventListener('click', () => w.pdjFs()); let era = false;
  d.addEventListener('fullscreenchange', () => { const f = !!d.fullscreenElement; if (era && !f) { Supervisor.nota('ojo', 'La TV se salió de pantalla completa' + (tvPor && performance.now() - tvPor.t < 3000 ? ': ' + tvPor.x : '')); luego(200, tvVuelve) } else if (f && !era) { Supervisor.nota('ok', 'TV en pantalla completa'); try { window.focus() } catch (e) {} } era = f; tvPaint() });
  d.addEventListener('keydown', e => { if (e.key === 'F5' || (e.ctrlKey && /^r$/i.test(e.key))) { e.preventDefault(); return } if (e.key === 'Escape') { porque('se presionó Esc en la ventana de la TV'); return } if (/^f/i.test(e.key)) return; document.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code })) });
  w.addEventListener('pagehide', back); const cuadro = () => { if (out !== w) return; if (fading) { paintV(); vL().forEach((l, i) => mir[i] && fxPone(l, mir[i])) } w.requestAnimationFrame(cuadro) }; w.requestAnimationFrame(cuadro);
  tvPaint(); tvFs(); capAbre();
  toast(feat.startsWith('left') ? '📺 Video en la TV' : 'Lleva la ventana negra a tu TV y da un clic en ella');
}
function back() { capCierra(); mir = []; const o = out; out = null; if (o && !o.closed) o.close(); tvPaint() }
// ---------- Ayuda para conectar la TV ----------
function ayudaTv(k) {
  $('ayT').textContent = k === 1 ? '📺 Conecta tu TV' : k === 2 ? '👆 Dale “Permitir”' : '👆 Permite las ventanas';
  $('ayL').innerHTML = k === 1 ? '<li>Conecta el cable <b>HDMI</b> de tu computadora a la TV.</li><li>Oprime <b>Windows + P</b> y elige <b>Extender</b> (no Duplicar).</li><li>Regresa aquí y toca <b>⛶ Pantalla completa TV</b>.</li>'
    : k === 2 ? '<li>Arriba a la izquierda Chrome pregunta si PARTY DJ puede <b>administrar ventanas en todas tus pantallas</b>.</li><li>Toca <b>Permitir</b>. Solo lo pide la primera vez.</li>'
    : '<li>Arriba a la derecha, en la barra de la dirección, toca el ícono de <b>ventana bloqueada</b>.</li><li>Elige <b>Permitir siempre</b> las ventanas emergentes y presiona Listo.</li><li>Toca otra vez <b>⛶ Pantalla completa TV</b>.</li>';
  $('ayTv').hidden = false;
}
$('ayX').onclick = () => $('ayTv').hidden = true; $('ayTv').onclick = e => { if (e.target.id === 'ayTv') $('ayTv').hidden = true };

// ---------- ✨ Mi logo y 🎬 Video promo: se ven encima del video; la música nunca se toca ----------
const capCss = '#pdjP{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:8;opacity:0;transition:opacity .5s}#pdjL{position:absolute;z-index:9;left:0;top:0;opacity:0;pointer-events:none;filter:drop-shadow(0 0 1.2vh #7fd4ff)}';
document.head.append(Object.assign(document.createElement('style'), { textContent: capCss.replace(/#pdj/g, '#stage #pdj') }));
const cap = { logo: null, promo: null, logoOn: false, promoOn: false, eL: null, eP: null, esq: 0 };
const ESQ = ['abajo a la derecha', 'arriba a la derecha', 'arriba a la izquierda', 'abajo a la izquierda']; try { cap.esq = (+localStorage.getItem('vdj_esq') || 0) % 4 } catch (e) {}
const capDb = new Promise(ok => { try { const q = indexedDB.open('pdj_tv', 1); q.onupgradeneeded = () => q.result.createObjectStore('f'); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => ok(null) } catch (e) { ok(null) } });
const capGuarda = async (k, f) => { const d = await capDb; if (d) try { d.transaction('f', 'readwrite').objectStore('f').put(f, k) } catch (e) {} };
const capLee = async k => { const d = await capDb; if (!d) return null; return new Promise(ok => { const q = d.transaction('f').objectStore('f').get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null) }) };
const capDonde = () => tvOn() ? out.document.body : document.fullscreenElement === stage ? stage : null;
function capPaint() {
  [['Logo', 'logo', '✨', 'Mi logo'], ['Promo', 'promo', '🎬', 'Video promo']].forEach(([id, k, ic, nom]) => { const c = cap[k], on = cap[k + 'On'], p = $('b' + id + 'P');
    $('b' + id).innerHTML = ic + ' <em>' + esc(c ? c.name.replace(/\.[^.]+$/, '') : nom) + '</em>'; $('g' + id).classList.toggle('on', !!c); p.disabled = !c; p.textContent = on ? '■' : '▶'; p.classList.toggle('va', on);
    p.title = !c ? 'Primero carga tu archivo tocando la cápsula' : on ? 'Quitar de la TV' : 'Mandar a la TV' });
}
function capPon(k, f, guarda) { const v = cap[k]; if (v) URL.revokeObjectURL(v.url); cap[k] = { name: f.name || (k === 'logo' ? 'Mi logo' : 'Video promo'), url: URL.createObjectURL(f) }; if (guarda) capGuarda(k, f); capPaint() }
async function capCarga(k) {
  const img = k === 'logo', inp = $(img ? 'inLogo' : 'inPromo'); porque('se abrió el buscador de archivos');
  if (tvOn() && window.showOpenFilePicker) { // con la TV puesta: al escoger, la TV regresa sola a pantalla completa
    try { const [h] = await showOpenFilePicker({ types: [img ? { description: 'Logotipo', accept: { 'image/*': ['.png', '.apng', '.gif', '.webp', '.jpg', '.jpeg', '.svg'] } } : { description: 'Video', accept: { 'video/*': ['.mp4', '.webm', '.mov', '.m4v'] } }] }); tvFs(); capElige(k, await h.getFile()) } catch (e) { if (e.name !== 'AbortError') inp.click(); else tvVuelve() } return }
  inp.click();
}
function capElige(k, f) {
  if (!f) return; const img = k === 'logo'; if (!(img ? /^image\//.test(f.type) || /\.(png|apng|gif|webp|jpe?g|svg)$/i.test(f.name) : /^video\//.test(f.type) || EXT.test(f.name))) { toast(img ? 'Ese archivo no es una imagen. Usa PNG, GIF o WebP' : 'Ese archivo no es un video'); return }
  if (cap[k + 'On']) img ? logoQuita() : promoQuita(); capPon(k, f, true); toast((img ? '✨ Logo listo' : '🎬 Video promo listo') + '. Toca ▶ para mandarlo a la TV');
}
const sinTv = () => { toast('Se ve en la TV: conéctala con ⛶ Pantalla completa TV') };
// el logo entra grande, recorre toda la pantalla y se acomoda en su esquina
function logoPone(corre) {
  const b = capDonde(); if (!b || !cap.logo) return; if (cap.eL) cap.eL.remove();
  const w = b.ownerDocument.defaultView, e = cap.eL = b.ownerDocument.createElement('img'); e.id = 'pdjL'; e.alt = ''; b.append(e);
  e.onload = () => { if (cap.eL !== e) return; const W = w.innerWidth, H = w.innerHeight, nw = e.naturalWidth || 400, nh = e.naturalHeight || 400, g = Math.min(W * .46 / nw, H * .56 / nh), aw = nw * g, ah = nh * g, c = Math.min(W * .17 / aw, H * .17 / ah);
    e.style.width = aw + 'px'; e.style.height = ah + 'px'; const m = H * .035, der = cap.esq < 2, aba = cap.esq === 0 || cap.esq === 3, fx = der ? W - m - aw * c / 2 : m + aw * c / 2, fy = aba ? H - m - ah * c / 2 : m + ah * c / 2;
    const t = (x, y, s, o = 1) => ({ transform: `translate(${x - aw / 2}px,${y - ah / 2}px) scale(${s})`, opacity: o }), fin = t(fx, fy, c); Object.assign(e.style, { transform: fin.transform, opacity: 1 });
    const brilla = () => { if (cap.eL === e && e.isConnected) e.animate([{ transform: fin.transform }, { transform: t(fx, fy, c * 1.09).transform, filter: 'drop-shadow(0 0 2.4vh #fff) brightness(1.35)' }, { transform: fin.transform }], { duration: 1600, easing: 'ease-in-out' }) };
    if (corre) e.animate([{ ...t(-aw * .6, H * .5, .9), offset: 0 }, { ...t(W * .78, H * .34, .95), offset: .3 }, { ...t(W * .22, H * .66, .95), offset: .58 }, { ...t(W * .5, H * .5, 1.12), offset: .76 }, { ...t(W * .5, H * .5, 1.12), offset: .84 }, { ...fin, offset: 1 }], { duration: 6500, easing: 'ease-in-out' }).onfinish = brilla;
    clearInterval(cap.br); cap.br = setInterval(brilla, 12000) };
  e.onerror = () => { if (cap.eL !== e) return; logoQuita(); toast('No se pudo abrir ese logo. Prueba con un PNG') }; e.src = cap.logo.url;
}
function logoQuita() { cap.logoOn = false; clearInterval(cap.br); const e = cap.eL; cap.eL = null; if (e) { try { e.animate([{ opacity: 1 }, { opacity: 0 }], 400).onfinish = () => e.remove() } catch (x) { e.remove() } } capPaint() }
function promoQuita() { cap.promoOn = false; const e = cap.eP; cap.eP = null; if (e) { e.style.opacity = 0; setTimeout(() => { try { e.pause(); e.removeAttribute('src'); e.load(); e.remove() } catch (x) {} }, 550) } capPaint() }
function promoPone() {
  const b = capDonde(); if (!b) { sinTv(); return } const e = cap.eP = b.ownerDocument.createElement('video'); e.id = 'pdjP'; e.muted = e.defaultMuted = true; e.playsInline = true; b.append(e); cap.promoOn = true; capPaint();
  const mia = f => () => { if (cap.eP === e) f() }; e.onplaying = mia(() => e.style.opacity = 1); e.onended = mia(() => { promoQuita(); toast('🎬 Terminó el video promo') }); e.onerror = mia(() => { promoQuita(); toast('No se pudo abrir ese video. Prueba con un MP4') });
  e.src = cap.promo.url; e.play().catch(mia(() => { promoQuita(); toast('No se pudo reproducir el video promo') }));
}
function capAbre() { if (cap.logoOn) logoPone(true) } // se conectó la TV: el logo hace su entrada
function capCierra() { cap.eL = null; clearInterval(cap.br); if (cap.promoOn) { cap.promoOn = false; cap.eP = null; capPaint() } }
$('bLogo').onclick = () => capCarga('logo'); $('bPromo').onclick = () => capCarga('promo');
$('inLogo').onchange = e => { capElige('logo', e.target.files[0]); e.target.value = ''; tvFs() }; $('inPromo').onchange = e => { capElige('promo', e.target.files[0]); e.target.value = ''; tvFs() };
$('bLogoP').onclick = () => { if (cap.logoOn) { logoQuita(); return } if (!capDonde()) { sinTv(); return } cap.logoOn = true; capPaint(); logoPone(true) };
$('bPromoP').onclick = () => cap.promoOn ? promoQuita() : promoPone();
$('gLogo').oncontextmenu = e => { e.preventDefault(); cap.esq = (cap.esq + 1) % 4; try { localStorage.setItem('vdj_esq', cap.esq) } catch (x) {} toast('✨ El logo va ' + ESQ[cap.esq]); if (cap.logoOn) logoPone(false) };
document.addEventListener('fullscreenchange', () => { if (tvOn()) return; if (document.fullscreenElement === stage) capAbre(); else { if (cap.eL) cap.eL.remove(); if (cap.eP) promoQuita(); capCierra() } });
capPaint(); ['logo', 'promo'].forEach(k => capLee(k).then(f => { if (f && !cap[k]) capPon(k, f) }));

// Detección automática de pantalla externa (HDMI)
let autoTried = false;
function autoHPaint() { $('bAutoH').textContent = '📺 Auto HDMI: ' + (autoH ? 'ON' : 'OFF'); $('bAutoH').classList.toggle('on', autoH) }
$('bAutoH').onclick = () => { autoH = !autoH; autoTried = false; save(); autoHPaint(); toast(autoH ? 'Al conectar una TV o proyector, el video se pasa solo' : 'Auto HDMI apagado'); if (autoH) hdmiCheck(true); else if (tvOn()) back() };
autoHPaint();
async function hdmiCheck(fromUser) {
  const ext = !!(window.screen && screen.isExtended);
  if (ext && autoH && !(out && !out.closed) && (fromUser || !autoTried) && list.length) {
    autoTried = true; await openOut();
  }
  if (!ext && out && !out.closed && autoH) { await new Promise(k => luego(2500, k)); if (screen.isExtended || !tvOn()) { tvPaint(); return } /* fue un parpadeo del HDMI: la TV sigue */ back(); toast('Pantalla externa desconectada: el video regresó aquí') }
}
try { screen.addEventListener('change', () => { porque('Windows cambió algo de las pantallas'); autoTried = false; hdmiCheck(false) }) } catch (e) {}
document.addEventListener('pointerdown', () => { if (autoH && !autoTried && window.screen && screen.isExtended && list.length && !(out && !out.closed)) hdmiCheck(false) }, true);
addEventListener('pagehide', () => { if (out && !out.closed) out.close() });
stage.addEventListener('dblclick', full);

document.addEventListener('keydown', e => {
  if (!$('cta').hidden || !$('dos').hidden || (e.target.matches && e.target.matches('input[type=search],input[type=url]'))) return;
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  else if (e.key === 'n' || e.key === 'N') list.length && manualNext();
  else if (e.key === 'p' || e.key === 'P') list.length && prev();
  else if (e.key === 'f' || e.key === 'F') tvOn() ? tvFs() : full();
  else if (e.key === 'ArrowRight') seekMix(posNow() + 10);
  else if (e.key === 'ArrowLeft') seekMix(posNow() - 10);
});


// ---------- HOT CUE: 8 puntos guardados por canción ----------
const nav = { poner: () => false, gira() {}, pulsa() {}, atras() {} };
const itDe = d => curL && curL.it && side === d ? curL.it : nx && nx.it && !nx.same && nx.it.slot === d + 1 ? nx.it : null;
const padsDe = d => { const it = itDe(d), m = it && trk[trkKey(it)]; return m && m.hc || [] };
function pad(d, i, borra) {
  const viva = curL && curL.it && side === d, it = itDe(d); if (!it) { toast('Pon una canción en el Plato ' + PN[d] + ' para usar los pads'); return }
  const k = trkKey(it), m = trk[k] = trk[k] || {}, h = m.hc = m.hc || [];
  if (borra) { if (h[i] != null) { h[i] = null; toast('Pad ' + (i + 1) + ' borrado') } }
  else if (!viva) { toast('El Plato ' + PN[d] + ' está en espera: presiona ▶ primero'); return }
  else if (h[i] == null) { h[i] = Math.round(curL.el.currentTime * 100) / 100; toast('Pad ' + (i + 1) + ' guardado en ' + fmt(h[i])) }
  else seekMix(h[i]);
  trkStore(); uiDecks();
}
PN.forEach((n, d) => { const p = $('pads' + n); p.onclick = e => { const b = e.target.closest('button'); if (b) pad(d, +b.dataset.i, e.shiftKey) }; p.oncontextmenu = e => { e.preventDefault(); const b = e.target.closest('button'); if (b) pad(d, +b.dataset.i, true) } });
// ---------- Lo que muestra cada plato: video, BPM, tiempo, medidores ----------
function cruza(d) { if (curL && side === d && !pausedL(curL)) return; if (list.some((x, n) => x.slot === d + 1 && !skipI(n))) $('dkp' + PN[d]).click(); else toast('El Plato ' + PN[d] + ' no tiene canciones') }
let crossD = false; $('cross').addEventListener('pointerdown', () => crossD = true);
$('cross').addEventListener('change', e => { crossD = false; const v = +e.target.value; if (v <= .2) cruza(0); else if (v >= .8) cruza(1) });
{ const dl = document.querySelector('[data-k=nav] .dial'), ro = dl.querySelector('i'); let a = 0, y = null, mv = false; const g = n => { a += n * 24; ro.style.transform = `rotate(${a}deg)`; nav.gira(n) };
  dl.addEventListener('wheel', e => { e.preventDefault(); g(e.deltaY > 0 ? 1 : -1) }, { passive: false });
  dl.addEventListener('pointerdown', e => { if (e.button) return; dl.setPointerCapture(e.pointerId); y = e.clientY - e.clientX; mv = false });
  dl.addEventListener('pointermove', e => { if (y == null) return; const q = e.clientY - e.clientX, n = Math.trunc((y - q) / 16); if (n) { mv = true; y = q; g(Math.sign(n)) } });
  dl.addEventListener('pointerup', () => { if (y != null && !mv) nav.pulsa(); y = null }); dl.addEventListener('contextmenu', e => { e.preventDefault(); nav.atras() });
  dl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nav.pulsa() } else if (/^Arrow/.test(e.key)) { e.preventDefault(); e.stopPropagation(); g(/Down|Right/.test(e.key) ? 1 : -1) } }); }
const txt = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t };
function uiDecks() {
  PN.forEach((n, d) => {
    const viva = curL && curL.it && side === d, pv = !viva && nx && nx.it && !nx.same ? nx : null, sale = !viva && L.find(l => l.it && l.sd === d && l.env && !l.env.to), it = viva ? curL.it : sale ? sale.it : pv ? pv.it : null;
    txt('pt' + n, viva ? it.name : sale ? 'Saliendo: ' + it.name : pv ? (['ready', 'arm2', 'armed', 'start', 'roll'].includes(pv.st) ? 'Sigue, ya lista: ' : 'Sigue: ') + it.name : list.some(x => x.slot === d + 1) ? 'En espera' : 'Carga una carpeta para empezar');
    const l = viva ? curL : sale || (pv && pv.l), r = l ? l.el.playbackRate || 1 : 1;
    txt('bpm' + n, it ? (it.bpm ? String(Math.round((it.g && it.g.bpm || it.bpm) * r)) : it.bpm === 0 ? '–' : '···') : '–');
    const du = l && l.el.duration || 0; txt('fal' + n, viva || sale ? 'FALTAN' : 'DURA'); txt('rem' + n, viva ? (du ? fmt(Math.max(0, resta())) : '–') : sale ? fmt((1 - envK(sale)) * sale.env.d) : du ? (() => { const [a, z] = trims(it, du); return fmt(z - a) })() : '–');
    $('dk' + n).classList.toggle('act', !!viva && want); $('slot' + (d + 1)).classList.toggle('gr', !!viva && want); $('sy' + n).classList.toggle('on', rit);
    const h = padsDe(d); [...$('pads' + n).children].forEach((b, i) => { b.className = h[i] != null ? i % 2 ? 'p1' : 'p0' : '' });
    document.querySelector(`#p${n} .pfs`).hidden = !viva || tvOn();
  });
  if (!crossD) { const t = vL().filter(l => l.it && l.op > 0), w = t.reduce((a, l) => a + l.op, 0); if (w) $('cross').value = t.reduce((a, l) => a + l.op * (l.sd || 0), 0) / w }
}
Motor.cada(250, uiDecks);
Motor.cada(100, () => { if (document.hidden) return; PN.forEach((n, d) => { let e = 0; L.forEach(l => { if (l.it && l.sd === d && !l.el.paused && l.db != null && l.fv) e += Math.pow(10, l.db / 10) * Math.pow(l.ag.gain.value * l.fv.gain.value * l.xg.gain.value, 2) }); const v = Math.round((10 * Math.log10(e + 1e-9) + 40) / 36 * 12); if ($('vu' + n)._v !== v) { $('vu' + n)._v = v; [...$('vu' + n).children].forEach((b, i) => b.classList.toggle('off', 12 - i > v)) } }) });
{ // el video se dibuja dentro del plato (derecho: solo gira el aro)
  const cv = PN.map(n => $('scr' + n)), cx = cv.map(c => c.getContext('2d', { alpha: false })); let t0 = 0;
  const pinta = (g, S, v, a) => { const w = v.videoWidth, h = v.videoHeight; if (!w || v.readyState < 2) return false; const m = Math.min(w, h); g.globalAlpha = a; try { g.drawImage(v, (w - m) / 2, (h - m) / 2, m, m, 0, 0, S, S) } catch (e) { return false } return true };
  const dib = t => { requestAnimationFrame(dib); if (t - t0 < 38) return; t0 = t; if (document.fullscreenElement === stage) return;
    PN.forEach((n, d) => { const c = cv[d], g = cx[d], S = Math.round(c.clientWidth * Math.min(1.5, devicePixelRatio || 1)); if (!S) return; if (c.width !== S) c.width = c.height = S;
      g.globalAlpha = 1; g.fillStyle = '#08090e'; g.fillRect(0, 0, S, S); let hay = false;
      L.filter(l => l.it && l.sd === d && l.op > .01).sort((a, b) => (a === curL) - (b === curL)).forEach(l => { hay = pinta(g, S, l.el, !hay ? 1 : l.op) || hay });
      if (!hay && nx && !nx.same && nx.l && (nx.l.sd === d || side !== d)) { hay = pinta(g, S, nx.l.el, .55) }
      if (!hay) { g.globalAlpha = 1; g.fillStyle = '#38b6ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${S * .3}px Montserrat,sans-serif`; g.fillText(n, S / 2, S * .46); g.fillStyle = '#fff'; g.font = `600 ${S * .055}px Montserrat,sans-serif`; g.fillText(list.some(x => x.slot === d + 1) ? 'En espera' : 'Carga una carpeta 📁', S / 2, S * .7) } }) };
  requestAnimationFrame(dib); }
// ---------- Controlador DJ (MIDI) con modo Aprender ----------
{
  const ACT = [
    ['g', 'play', '⏯ Play / Pausa', 'btn'], ['g', 'next', '⏭ Siguiente (mezcla)', 'btn'], ['g', 'prev', '⏮ Anterior', 'btn'],
    ['g', 'jog', '🌀 Plato: despacio = scratch · girón = cambiar pista', 'rel'], ['g', 'shuf', '🔀 Aleatorio', 'btn'], ['g', 'rit', '🥁 Ritmo', 'btn'], ['g', 'auto', '🎚️ Auto volumen', 'btn'],
    ['g', 'vol', '🔊 Volumen general', 'abs'], ['g', 'xf', '⏱ Duración de la mezcla', 'abs'], ['g', 'cross', '↔️ Crossfader: hacia A = Plato A · hacia B = Plato B', 'abs'], ['g', 'brw', '🔎 Perilla navegar: buscar canción', 'rel'], ['g', 'brwp', '🔎 Presionar navegar: abrir plato / poner la canción', 'btn'], ['g', 'brwb', '🔎 Regresar a elegir plato (Shift + presionar)', 'btn']
  ];
  ACT.push(['c', 'cfd', 'Volumen del plato (fader de canal)', 'abs'], ['c', 'cflt', 'Filtro: izquierda quita agudos · derecha quita graves', 'abs'], ['c', 'ctp', 'Velocidad', 'abs'], ['c', 'ceqL', 'Graves', 'abs'], ['c', 'ceqM', 'Medios', 'abs'], ['c', 'ceqH', 'Agudos', 'abs']);
  PN.forEach((n, d) => ACT.push(
    ['p' + d, 'pp' + d, '⏯ Play / Pausa', 'btn'], ['p' + d, 'cu' + d, '⏮ Cue: regresar al inicio', 'btn'], ['p' + d, 'nx' + d, '⏭ Load: siguiente canción del plato', 'btn'], ['p' + d, 'jg' + d, '🌀 Plato: despacio = scratch · girón = cambiar pista', 'rel'], ['p' + d, 'flt' + d, 'Filtro: izq. quita agudos · der. quita graves', 'abs'],
    ['p' + d, 'fd' + d, 'Fader de volumen', 'abs'], ['p' + d, 'tr' + d, 'TRIM: nivel de la canción', 'abs'], ['p' + d, 'tp' + d, 'Velocidad (TEMPO)', 'abs'],
    ['p' + d, 'eqL' + d, 'Graves', 'abs'], ['p' + d, 'eqM' + d, 'Medios', 'abs'], ['p' + d, 'eqH' + d, 'Agudos', 'abs'], ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => ['p' + d, 'hc' + d + i, 'HOT CUE ' + i, 'btn'])));
  const GRP = { g: 'General', c: 'Plato que está sonando', p0: 'Plato A (lado izquierdo)', p1: 'Plato B (lado derecho)' };
  // Controladores configurados de fábrica (nombre del dispositivo → señal → función)
  const PRESETS = [
    { name: 'Roland DJ-202', re: /DJ-?202/i, map: (() => { const m = {}; [0, 1].forEach(o => {
        // lado izquierdo (canal 1) → Plato A · lado derecho (canal 2) → Plato B
        m['n:' + o + ':0'] = 'pp' + o; m['n:' + o + ':1'] = 'cu' + o; m['n:' + o + ':2'] = 'rit'; m['n:' + o + ':3'] = 'rit'; m['c:' + o + ':22'] = 'tr' + o;
        [4, 6].forEach(c => { for (let n = 1; n <= 64; n++) { const q = (n - 1) % 16; m['n:' + (c + o) + ':' + n] = (q < 8 ? 'hc' : 'hx') + o + (q % 8 + 1) } }); // los 8 pads, sin importar el modo encendido
        m['c:' + o + ':9'] = 'tp' + o; m['c:' + o + ':31'] = 'eqL' + o; m['c:' + o + ':30'] = 'eqM' + o; m['c:' + o + ':29'] = 'eqH' + o;
        m['c:' + o + ':25'] = 'eqL' + o; m['c:' + o + ':24'] = 'eqM' + o; m['c:' + o + ':23'] = 'eqH' + o; // los números que manda la perilla física
        m['c:' + o + ':26'] = 'flt' + o; m['c:' + o + ':28'] = 'fd' + o; m['c:' + o + ':6'] = 'jg' + o; m['c:' + o + ':33'] = 'jg' + o; m['c:' + o + ':34'] = 'jg' + o });
      m['n:15:2'] = 'nx0'; m['n:15:3'] = 'nx1'; m['c:15:8'] = 'cross'; m['c:15:0'] = 'brw'; m['c:15:1'] = 'brw'; m['n:15:6'] = 'brwp'; m['n:15:65'] = 'brwp'; m['n:15:7'] = 'brwb'; m['n:15:66'] = 'brwb'; return m })() },
    { name: 'Pioneer DDJ', re: /DDJ|Pioneer|AlphaTheta/i, map: (() => { const m = {}; [0, 1].forEach(o => {
        m['n:' + o + ':11'] = 'pp' + o; m['n:' + o + ':12'] = 'cu' + o; m['n:' + o + ':88'] = 'rit';
        m['c:' + o + ':0'] = 'tp' + o; m['c:' + o + ':7'] = 'eqH' + o; m['c:' + o + ':11'] = 'eqM' + o; m['c:' + o + ':15'] = 'eqL' + o;
        m['c:' + o + ':19'] = 'fd' + o; m['c:' + o + ':4'] = 'tr' + o; m['c:' + o + ':33'] = 'jg' + o; m['c:' + o + ':34'] = 'jg' + o });
      m['c:6:23'] = 'flt0'; m['c:6:24'] = 'flt1'; m['n:6:70'] = 'nx0'; m['n:6:71'] = 'nx1'; m['c:6:31'] = 'cross'; return m })() }
  ];
  let preset = null;
  let map = {}; try { map = JSON.parse(localStorage.getItem('vdj_midi') || '{}'); if (localStorage.getItem('vdj_midi_v') !== '24') { map = {}; localStorage.removeItem('vdj_midi'); localStorage.setItem('vdj_midi_v', '24') } } catch (e) {} // las asignaciones de versiones anteriores estorbaban a las nuevas
  const saveMap = () => { try { localStorage.setItem('vdj_midi', JSON.stringify(map)) } catch (e) {} };
  let access = null, learn = null, lastVal = {}, relMode = {}, lastKey = null, wiz = null;
  let on = false; try { on = localStorage.getItem('vdj_midi_on') === '1' } catch (e) {}
  const WIZ = [['eqH0', 'Gira HI (agudos) del lado IZQUIERDO'], ['eqM0', 'Gira MID (medios) del lado IZQUIERDO'], ['eqL0', 'Gira LOW (graves) del lado IZQUIERDO'], ['flt0', 'Gira FILTER del lado IZQUIERDO'], ['hc01', 'Presiona el PAD 1 del lado IZQUIERDO'], ['eqH1', 'Gira HI (agudos) del lado DERECHO'], ['eqM1', 'Gira MID (medios) del lado DERECHO'], ['eqL1', 'Gira LOW (graves) del lado DERECHO'], ['flt1', 'Gira FILTER del lado DERECHO'], ['hc11', 'Presiona el PAD 1 del lado DERECHO'], ['vuelta', 'Dale UNA vuelta completa y despacio al PLATO izquierdo, y suéltalo']];
  function wizStep() {
    if (!wiz) return;
    if (wiz.i >= WIZ.length) { wiz = null; learn = null; $('midiWiz').hidden = true; toast('¡Listo! Tu controlador quedó configurado'); paint(); return }
    learn = WIZ[wiz.i][0]; $('midiWiz').hidden = false;
    $('midiWizT').textContent = `Paso ${wiz.i + 1} de ${WIZ.length}: ${WIZ[wiz.i][1]}`;
  }
  function onBtn() { const b = $('bMidi'); b.classList.toggle('on', on); b.textContent = on ? '🎛️ Controlador: ON' : '🎛️ Controlador: OFF' }
  const keyName = k => { const [t, c, n] = k.split(':'); return (t === 'n' ? 'Botón ' : 'Control ') + n + ' · canal ' + (+c + 1) };
  const setRange = (id, f) => { const el = $(id); el.value = +el.min + f * (+el.max - +el.min); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) };
  let xSide = null;
  // Perilla navegar: A 📋 → A 📂 → B 📋 → B 📂. Presionar abre; dentro, girar elige y presionar pone la canción con mezcla
  let brLvl = 0, brP = 0, brSel = -1, brT = -1e9, brIni = null; // brIni: donde abrió la lista; “Salir” queda a un solo paso hacia atrás
  const brOrd = () => { const a = brLvl === 1 ? deckItems(brD()) : grp[brD() + 1].map(g => g.id), k = Math.max(0, a.indexOf(brIni)); return [...a.slice(0, k), 'X', ...a.slice(k)] };
  // // nivel 0: elegir botón · 1: canciones · 2: carpetas
  const brD = () => brP >> 1, brC = () => brP & 1, brBt = p => $((p & 1 ? 'dkfo' : 'dkt') + PN[p >> 1]);
  const brPaint = () => { [0, 1, 2, 3].forEach(p => brBt(p).classList.toggle('brs', brLvl === 0 && p === brP && performance.now() - brT < 15000)); document.querySelectorAll('.dkl li.brs,.dkg li.brs').forEach(li => li.classList.remove('brs'));
    if (brLvl && (brSel === 'X' || brSel >= 0)) { const li = brSel === 'X' ? $((brLvl === 1 ? 'dkl' : 'dkg') + PN[brD()]).querySelector('.sal') : brLvl === 1 ? $('dkl' + PN[brD()]).querySelector(`li[data-i="${brSel}"]`) : $('dkg' + PN[brD()]).querySelector(`li[data-g="${brSel}"]`); if (li) { li.classList.add('brs'); if (brSel !== 'X') li.scrollIntoView({ block: 'center' }) } } };
  const deckItems = d => list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old && (dkGid[d] == null || it.gid === dkGid[d])).map(([, i]) => i);
  function browse(n) {
    const viejo = performance.now() - brT > 15000; brT = performance.now(); const dir = n > 0 ? 1 : -1;
    if (brLvl === 0) { if (!viejo) brP = (brP + dir + 4) % 4; closeLists(); brPaint(); return }
    const its = brOrd(); if (its.length < 2) { brBack(); return }
    const p = its.indexOf(brSel); brSel = its[Math.max(0, Math.min(its.length - 1, (p < 0 ? 0 : p) + dir))]; brPaint();
  }
  function brAbre() { // lista de canciones con la SIGUIENTE ya elegida
    const d = brD(), its = deckItems(d); $('dkl' + PN[d]).hidden = false; dkRender(); listPos(); brLvl = 1;
    const k = its.indexOf(idx), pn = nx && nx.it ? its.indexOf(list.indexOf(nx.it)) : -1; brSel = pn >= 0 ? its[pn] : k >= 0 && its.length > 1 ? its[(k + 1) % its.length] : its[0]; brIni = brSel; brPaint();
  }
  function brPush() {
    brT = performance.now(); const d = brD();
    if (brLvl === 0) {
      if (!list.some(it => it.slot === d + 1 && !it.old)) { toast('Plato ' + PN[d] + ' sin canciones: carga una carpeta'); return }
      closeLists(); if (!brC()) { brAbre(); return }
      dkgOpen[d] = true; grpRender(); dkTxt(); listPos(); brLvl = 2; const c = list[idx], g = grp[d + 1]; brSel = c && g.some(x => x.id === c.gid) ? c.gid : g[0].id; brIni = brSel; brPaint(); return
    }
    if (brSel === 'X') { brLvl = 0; brSel = -1; closeLists(); brPaint(); return }
    if (brLvl === 2) { closeLists(); dkGid[d] = brSel; brAbre(); return }
    brPlay();
  }
  function brPlay() { if (brLvl !== 1 || brSel === 'X' || brSel < 0 || performance.now() - brT > 30000) return false; const i = brSel, d = brD(); brLvl = 0; brSel = -1; closeLists(); brPaint(); if (curL && i === idx) { if (!want) toggle(); return true } play(i, !!curL, mixDur()); return true }
  function brBack() { // un paso atrás; nunca toca la música
    brT = performance.now(); const d = brD(), f = brLvl === 1 && dkGid[d] != null ? dkGid[d] : null; closeLists(); brSel = -1; brLvl = 0;
    if (f != null) { dkgOpen[d] = true; grpRender(); dkTxt(); listPos(); brLvl = 2; brSel = f } brPaint() }
  nav.poner = brPlay; nav.gira = browse; nav.pulsa = brPush; nav.atras = brBack;
  setInterval(() => { if (brLvl && $('dkl' + PN[brD()]).hidden && !dkgOpen[brD()]) { brLvl = 0; brSel = -1 } if (performance.now() - brT > 20000 && brLvl) { brLvl = 0; brSel = -1; closeLists() } brPaint() }, 1500);
  const flt = (d, v) => kSet(d, 'fl', v * 2 - 1);
  function run(a, v) { // v: 0..1 (abs), +/-n (rel), 1 (btn)
    const hp = /^h([cx])(\d)(\d)$/.exec(a); if (hp) { pad(+hp[2], +hp[3] - 1, hp[1] === 'x'); return }
    const pm = /^(pp|cu|nx|jg|flt)(\d)$/.exec(a);
    if (pm) { const d = +pm[2], k = pm[1];
      if (k === 'pp') $('dkp' + PN[d]).click();
      else if (k === 'nx') loadDeck(d);
      else if (k === 'cu') cueDeck(d);
      else if (k === 'flt') flt(d, v);
      else if (k === 'jg') { if (!curL || side !== d) return; jogMove(v) }
      return;
    }
    if (a === 'cross') { const tgt = v <= .12 ? 0 : v >= .88 ? 1 : null; if (tgt == null) { if (v > .3 && v < .7) xSide = null; return } if (tgt === xSide) return; xSide = tgt; cruza(tgt); return }
    if (a[0] === 'c' && a !== 'cflt' && ACT.some(x => x[1] === a && x[0] === 'c')) a = a.slice(1) + side;
    else if (a === 'cflt') { flt(side, v); return }
    if (a === 'brw') { browse(v); return } if (a === 'brwp') { brPush(); return } if (a === 'brwb') { brBack(); return }
    if (a === 'play') $('bPlay').click(); else if (a === 'next') $('bNext').click(); else if (a === 'prev') $('bPrev').click();
    else if (a === 'shuf') $('bShuf').click(); else if (a === 'rit') $('bRit').click(); else if (a === 'auto') $('bAuto').click();
    else if (a === 'vol') kSet(0, 'ms', v); else if (a === 'xf') setRange('xf', v);
    else if (a === 'jog') jogMove(v);
    else { const d = +a.slice(-1), k = a.slice(0, -1);
      const c = v > .46 && v < .54 ? .5 : v;
      if (k === 'fd') kSet(d, 'fd', v); else if (k === 'tr') kSet(d, 'tr', c * 2); else if (k === 'tp') kSet(d, 'tp', v >= .49 && v <= .51 ? 1 : 1 + (v - .5) * (preset && /DJ-202/.test(preset.name) ? -.16 : .16)); // ±8% · en la Roland arriba es −
      else kSet(d, { eqL: 'l', eqM: 'm', eqH: 'h' }[k], c * 2 - 1) }
  }
  const mon = [], todas = new Map(); // todas: cada señal distinta que ha mandado el controlador
  function onMsg(e) {
    const [st, n, val = 0] = e.data, t = st & 0xF0, ch = st & 0x0F;
    if (t !== 0x90 && t !== 0x80 && t !== 0xB0) return;
    const key = (t === 0xB0 ? 'c' : 'n') + ':' + ch + ':' + n;
    // monitor de señales
    const b = $('bMidi'); b.classList.add('sig'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('sig'), 120);
    const act = Object.keys(map).find(x => map[x] === key) || (preset && preset.map[key]);
    mon.unshift(keyName(key) + ' = ' + val + (act ? '  →  ' + ((ACT.find(x => x[1] === act) || [])[2] || act) + (/\d$/.test(act) ? ' (Plato ' + PN[+act.slice(-1)] + ')' : '') : '  →  sin asignar')); mon.length = Math.min(mon.length, 8);
    const y = todas.get(key) || { n: 0, a: 999, b: -1 }; y.n++; y.a = Math.min(y.a, val); y.b = Math.max(y.b, val); y.act = act || ''; todas.set(key, y);
    if (!$('midi').hidden) $('midiMon').textContent = mon.join('\n');
    if (learn === 'vuelta') { if (t !== 0xB0 || !/^jg/.test(act || '') && val >= 20 && val <= 108 && val !== 64 && !act) { if (t !== 0xB0) return } wiz.acc = (wiz.acc || 0) + Math.abs(val >= 40 && val <= 88 || preset ? val - 64 : val < 64 ? val : val - 128); clearTimeout(wiz.to); wiz.to = setTimeout(() => { if (!wiz || learn !== 'vuelta') return; if (wiz.acc > 40) { jogRev = wiz.acc; try { localStorage.setItem('vdj_jogrev', jogRev) } catch (e) {} } learn = null; wiz.i++; wizStep(); paint() }, 900); return }
    if (learn) {
      if (t === 0x80 || (t === 0x90 && val === 0)) return;
      const lk = (ACT.find(x => x[1] === learn) || [])[3];
      if (lk !== 'btn' && t !== 0xB0) return; if (lk === 'btn' && t !== 0x90) return; // perillas y jog: solo controles giratorios
      if (lastKey && lastKey.k === key && performance.now() - lastKey.t < 700) return; // mismo control que el paso anterior
      if (wiz && wiz.used.has(key)) return; // en la configuración rápida, cada control se usa una sola vez
      lastKey = { k: key, t: performance.now() };
      Object.keys(map).forEach(a => { if (map[a] === key) delete map[a] });
      map[learn] = key; { const h = /^hc(\d)1$/.exec(learn); if (h && t === 0x90) for (let i = 2; i <= 8; i++) map['hc' + h[1] + i] = 'n:' + ch + ':' + (n + i - 1) } saveMap(); // con el pad 1 se acomodan los otros 7
      toast('Asignado: ' + keyName(key)); learn = null; if (wiz) wiz.used.add(key);
      if (wiz) { wiz.i++; wizStep() } paint(); return;
    }
    if (!on) return;
    if (n === 6 && ch < 4 && t !== 0xB0 && preset && /DJ-202/.test(preset.name) && !Object.values(map).includes(key)) { jogToca(ch % 2, t === 0x90 && val > 0); return } // mano puesta en el plato
    const a = Object.keys(map).find(x => map[x] === key) || (preset && preset.map[key]); if (!a) return;
    const kind = /^h[cx]\d\d$/.test(a) ? 'btn' : (ACT.find(x => x[1] === a) || [])[3];
    if (kind === 'btn') { const prev = lastVal[key] || 0; lastVal[key] = t === 0x80 ? 0 : val; if ((t === 0x90 && val > 0) || (t === 0xB0 && val >= 64 && prev < 64)) run(a, 1) }
    else if (kind === 'rel') { if (t === 0xB0) { if (preset && /^jg/.test(a)) relMode[key] = 'c'; if (!(key in relMode)) relMode[key] = val >= 40 && val <= 88 ? 'c' : 't'; run(a, relMode[key] === 'c' ? val - 64 : val < 64 ? val : val - 128) } }
    else if (t === 0xB0) run(a, val / 127);
  }
  // Luces de la Roland: PLAY, CUE, SYNC y pads guardados
  let outs = []; const luz = {};
  Motor.cada(300, () => { if (!on || !preset || !/DJ-202/.test(preset.name) || !outs.length) return; const T = Date.now() % 1000 < 500, sd = curL && want ? side : -1;
    const pon = (st, n, v) => { const k = st + ':' + n; if (luz[k] === v) return; luz[k] = v; outs.forEach(o => { try { o.send([st, n, v ? 127 : 0]) } catch (e) {} }) };
    PN.forEach((n, d) => { pon(0x90 + d, 0, sd === d || (sd >= 0 && nx && nx.it.slot === d + 1 && T)); pon(0x90 + d, 1, sd === d); pon(0x90 + d, 2, rit); const h = padsDe(d); for (let i = 0; i < 8; i++) pon(0x94 + d, i + 1, h[i] != null) }) });
  function hook() {
    if (!access) return; preset = null;
    const names = [];
    access.inputs.forEach(i => { i.onmidimessage = onMsg; names.push(i.name); const p = PRESETS.find(p => p.re.test(i.name || '')); if (p) preset = p });
    outs = preset ? [...access.outputs.values()].filter(o => preset.re.test(o.name || '')) : []; Object.keys(luz).forEach(k => delete luz[k]);
    if (access.sysexEnabled && preset && /DJ-202/.test(preset.name)) outs.forEach(o => { if (o._ini) return; o._ini = true; try { o.send([0xF0, 0, 0x20, 0x7F, 1, 0xF7]) } catch (e) {} }); // le avisa a la Roland que un programa va a usar los pads
    paint();
    const sig = names.join('|');
    if (on && names.length && sig !== hook.sig) toast(preset ? '🎛️ ' + names[0] + ' conectado y listo' : '🎛️ ' + names[0] + ' conectado. Toca ⚙️ → Configuración rápida (1 minuto)');
    hook.sig = sig;
  }
  async function connect(ask) {
    if (access) return true;
    if (!navigator.requestMIDIAccess) { if (ask) toast('Tu navegador no acepta controladores. Usa Chrome o Edge en PC.'); return false }
    try { access = await (ask ? navigator.requestMIDIAccess({ sysex: true }).catch(() => navigator.requestMIDIAccess()) : navigator.permissions.query({ name: 'midi', sysex: true }).then(s => navigator.requestMIDIAccess({ sysex: s.state === 'granted' })).catch(() => navigator.requestMIDIAccess())); access.onstatechange = hook; hook(); return true }
    catch (e) { if (ask) toast('No se pudo conectar el controlador. Revisa que diste permiso.'); return false }
  }
  function paint() {
    const devs = access ? [...access.inputs.values()].map(i => i.name) : [];
    $('midiDev').textContent = !access ? 'Conecta tu controlador por USB y presiona Conectar.' : devs.length ? '✅ Conectado: ' + devs.join(', ') + (preset ? ' · Ya viene configurado: lado izquierdo = Plato A, lado derecho = Plato B (Play, Cue, Load, Sync, Tempo, Trim, HI/MID/LOW, Filter, fader, jog y 8 pads HOT CUE) y el crossfader cambia entre A y B. Puedes cambiar cualquier control con Aprender.' : ' · Asigna tus controles con Aprender.') : '⚠️ No veo ningún controlador. Conéctalo por USB.';
    $('midiConn').hidden = !!access;
    $('midiQuick').hidden = !access || !devs.length;
    $('midiMon').textContent = mon.length ? mon.join('\n') : 'Mueve cualquier perilla o botón de tu controlador: aquí debe aparecer su señal.';
    let g = '';
    $('midiList').innerHTML = ACT.map(([gr, a, name]) => (gr !== g ? (g = gr, `<li class="mg">${GRP[gr]}</li>`) : '') +
      `<li class="${learn === a ? 'lrn' : ''}"><span>${name}</span><em>${learn === a ? 'Mueve o presiona un control…' : map[a] ? keyName(map[a]) : preset && Object.values(preset.map).includes(a) ? '✓ ' + preset.name : 'Sin asignar'}</em><button class="ctl" data-l="${a}">${learn === a ? 'Cancelar' : 'Aprender'}</button>${map[a] ? `<button class="ctl x" data-r="${a}" title="Quitar">×</button>` : ''}</li>`).join('');
  }
  $('bMidi').onclick = async () => { on = !on; try { localStorage.setItem('vdj_midi_on', on ? '1' : '0') } catch (e) {} onBtn(); if (on) { const ok = await connect(true); if (ok) { hook.sig = null; hook() } } else toast('Controlador apagado') };
  $('bMidiCfg').onclick = () => { $('midi').hidden = false; paint(); connect(true) };
  $('midiQuick').onclick = () => { if (!on) { on = true; try { localStorage.setItem('vdj_midi_on', '1') } catch (e) {} onBtn() } wiz = { i: 0, used: new Set() }; lastKey = null; wizStep(); paint() };
  $('midiSkip').onclick = () => { if (!wiz) return; wiz.i++; wizStep(); paint() };
  $('midiStop').onclick = () => { wiz = null; learn = null; $('midiWiz').hidden = true; paint() };
  onBtn();
  $('midiClose').onclick = () => { $('midi').hidden = true; learn = null; wiz = null; $('midiWiz').hidden = true };
  $('midiConn').onclick = () => connect(true);
  $('midiCopy').onclick = () => copia('Controlador: ' + (access ? [...access.inputs.values()].map(i => i.name).join(', ') : 'no conectado') + '\n' + ([...todas].map(([k, y]) => keyName(k) + ' · valores ' + y.a + ' a ' + y.b + ' · ' + y.n + ' veces · ' + (y.act || 'SIN ASIGNAR')).join('\n') || 'Sin señales todavía'));
  $('midiClear').onclick = () => { map = {}; saveMap(); paint() };
  $('midiList').onclick = e => {
    const l = e.target.dataset.l, r = e.target.dataset.r;
    if (l) { learn = learn === l ? null : l; connect(true); paint() }
    if (r) { delete map[r]; saveMap(); paint() }
  };
  // si ya diste permiso antes, se conecta solo al abrir
  try { navigator.permissions.query({ name: 'midi' }).then(s => { if (on && s.state === 'granted') connect(false) }).catch(() => {}) } catch (e) {}
}

// ---------- Auto EQ: botón por plato ----------
PN.forEach((n, d) => { const b = $('aeq' + n); if (!b) return; const paint = () => { b.classList.toggle('on', !!aeq[d]); b.textContent = '🪄 Auto EQ' }; paint();
  b.onclick = () => { aeq[d] = !aeq[d]; try { localStorage.setItem('vdj_aeq', JSON.stringify(aeq)) } catch (e) {} paint(); aeqRefresh(); toast(aeq[d] ? '🪄 Auto EQ activo en Plato ' + n + ': balancea graves y agudos de cada canción' : 'Auto EQ apagado en Plato ' + n) } });

// ---------- Mi cuenta, foquito de suscripción y bloqueo ----------
(() => {
  if (!window.PDJ) return;
  const led = $('led'), acc = $('bAcc');
  function paint() {
    const s = PDJ.current();
    led.className = 'led ' + s.c; acc.title = s.label + (s.sim ? ' (simulación)' : '');
    const lock = s.c === 'x' && (PDJ.enforce() || s.sim);
    if (lock && $('lock').hidden) { $('lockTxt').textContent = s.noAcc ? 'Crea tu cuenta gratis para empezar tus ' + PDJ.C.trialDays + ' días de prueba. Solo te pedimos tu correo.' : s.label + '. Activa tu suscripción para seguir mezclando; tus carpetas, ecualizaciones y marcas siguen guardadas.'; $('lockPay').textContent = s.noAcc ? '👤 Crear mi cuenta gratis' : '💳 Activar mi suscripción'; try { stop() } catch (e) {} }
    $('lock').hidden = !lock;
  }
  // Mi cuenta se abre encima: la música sigue y nunca se duplica PARTY DJ
  const openAcc = () => { const f = $('ctaF'); $('cta').hidden = false; f.src = 'cuenta.html?dentro=1'; $('ctaX').focus() };
  const cierra = () => { $('cta').hidden = true; $('ctaF').src = 'about:blank'; if (PDJ.ready && navigator.onLine) PDJ.refresh().then(paint).catch(() => {}); paint() };
  $('ctaX').onclick = cierra; addEventListener('message', e => { if (e.origin === location.origin && e.data === 'pdj-regresa') cierra() });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('cta').hidden) cierra() });
  acc.onclick = openAcc; $('lockPay').onclick = openAcc;
  paint(); setInterval(paint, 30000);
  window.addEventListener('storage', e => { if (e.key === 'pdj_sub' || e.key === 'pdj_sim') paint() });
  window.addEventListener('focus', paint);
  // Un solo PARTY DJ a la vez: si ya hay uno abierto, el segundo avisa y no toca nada
  if (navigator.locks && !window.__varios) {
    const mio = { mode: 'exclusive' }; let ok = false; const tengo = () => { ok = true; $('dos').hidden = true; return new Promise(() => {}) }, perdi = () => { ok = false; try { stop(); if (tvOn()) back() } catch (e) {} $('dosT').textContent = 'PARTY DJ se está usando en otra ventana'; $('dos').hidden = false };
    const pide = o => navigator.locks.request('pdj-uno', Object.assign({}, mio, o), tengo).catch(e => { if (e && e.name === 'AbortError') perdi() }); pide();
    setTimeout(() => { if (!ok) $('dos').hidden = false }, 900); $('dosAqui').onclick = () => pide({ steal: true }); $('dosCierra').onclick = () => { window.close(); toast('Cierra esta pestaña con la ✕ de arriba') };
  }
  if (PDJ.ready && navigator.onLine) setTimeout(() => PDJ.refresh().then(paint).catch(() => {}), 2500);
})();

// ---------- Instalar en mi PC ----------
(() => {
  let ev = null; const b = $('bInst');
  $('instU').textContent = location.host || 'la página de PARTY DJ';
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const paint = () => { if (installed()) { b.textContent = '✔ Instalada'; b.disabled = true } else if (/Android|iPhone|iPad/i.test(navigator.userAgent)) b.textContent = '📱 Instalar app' };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e });
  window.addEventListener('appinstalled', () => { toast('✔ PARTY DJ quedó instalada en tu PC'); b.textContent = '✔ Instalada'; b.disabled = true });
  b.onclick = async () => { if (ev) { ev.prompt(); const r = await ev.userChoice.catch(() => null); ev = null; if (r && r.outcome === 'accepted') paint() } else $('inst').hidden = false };
  $('instClose').onclick = () => { $('inst').hidden = true }; $('inst').onclick = e => { if (e.target.id === 'inst') $('inst').hidden = true };
  paint();
})();
window.__pdj = () => ({ list, curL, idx, L, fading, side, nx, want, ac, envV, golpe, lat, play, seekMix, out, mir, dk, trk, autoM, resta, cap, outs: 1 });
}
