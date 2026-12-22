{
const $ = id => document.getElementById(id);
const stage = $('stage'), empty = $('empty');
const EXT = /\.(mp4|m4v|webm|mov|mkv|ogv|ogg|3gp)$/i;

// ---------- Estado ----------
let rit = true, autoH = true, list = [], idx = -1, shuffle = false, loop = true, xfade = 4, vol = .9;
let fading = false, queued = false, seeking = false, played = new Set();
try { const s = JSON.parse(localStorage.getItem('vdj') || '{}'); if (s.xfade != null) xfade = s.xfade; if (s.vol != null) vol = s.vol; shuffle = !!s.shuffle; if (s.loop != null) loop = s.loop; rit = s.rit != null && s.v15 ? !!s.rit : true; if (s.autoH != null) autoH = !!s.autoH } catch (e) {}
const save = () => { try { localStorage.setItem('vdj', JSON.stringify({ xfade, vol, shuffle, loop, auto, eqs, dk, rit, autoH, v15: 1 })) } catch (e) {} };

// ---------- Capas: 2 bandejas de video local + 2 bandejas de YouTube ----------
const L = [
  { type: 'v', el: $('vA') }, { type: 'v', el: $('vB') }, { type: 'v', el: $('vC') }, { type: 'v', el: $('vX'), base: true },
  { type: 'y', host: $('yA'), p: null, doc: null, v: 0 }, { type: 'y', host: $('yB'), p: null, doc: null, v: 0 }
];
const NP = 3, PN = ['A', 'B', 'C'];
let curL = null, side = NP - 1;
const plat = k => $('p' + PN[k]);
const ptx = k => $('pt' + PN[k]);
// ---------- Base (un plato de fondo en loop, sincronizado al ritmo) ----------
let baseD = null, baseIt = null, baseVol = .7;
const isBase = it => baseD != null && it.slot === baseD + 1;
const skipI = n => list[n].old || isBase(list[n]);
function baseRate() {
  const m = list[idx], b = baseIt; if (!m || !b || !m.bpm || !b.bpm || !curL || curL.type !== 'v') return 1;
  const target = m.bpm * (curL.el.playbackRate || 1);
  let best = 1, bd = 9; [1, 2, .5].forEach(f => { const r = target / (b.bpm * f); if (Math.abs(r - 1) < bd) { bd = Math.abs(r - 1); best = r } });
  return bd > .15 ? 1 : best; // ritmos demasiado distintos: no forzar
}
function baseTick() {
  const bl = L.find(l => l.base); if (!bl || baseD == null || !bl.el.getAttribute('src')) return;
  const mainOn = !!curL && !pausedL(curL);
  if (mainOn && bl.el.paused) bl.el.play().catch(() => {});
  if (!mainOn && !bl.el.paused) bl.el.pause();
  if (!bl.nudge) { const r = baseRate() * dk[baseD].tp; if (Math.abs(bl.el.playbackRate - r) > .002) bl.el.playbackRate = r }
  setVol(bl, vol * baseVol);
  const bs = $('bsy' + PN[baseD]); if (bs) { const m = list[idx]; bs.textContent = !(baseIt && baseIt.bpm && m && m.bpm) ? '🔗 Sync: esperando BPM…' : baseRate() === 1 && bpmDist(m.bpm * (curL && curL.el.playbackRate || 1), baseIt.bpm) > .15 ? `⚠️ Ritmos muy distintos (${baseIt.bpm} vs ${m.bpm}). Elige otra base en 📋` : `🔗 Sync: ${baseIt.bpm} → ${Math.round(baseIt.bpm * bl.el.playbackRate)} BPM` }
}
function baseLoad(it) {
  const bl = L.find(l => l.base); audioInit();
  baseIt = it; bl.sd = baseD; trkLoad(bl, it, baseD); eqApply(bl); vocApply(bl, true);
  bl.el.loop = true; bl.el.src = urlOf(it); bl.el.currentTime = 0; try { bl.el.preservesPitch = true } catch (e) {}
  setVol(bl, vol * baseVol); bl.el.play().catch(() => {});
  ptx(baseD).textContent = '🥁 Base: ' + it.name + (it.bpm ? ' · ' + it.bpm + ' BPM' : '');
  render();
}
function baseSet(d) {
  const bl = L.find(l => l.base);
  if (d == null || baseD === d) { baseD = null; baseIt = null; stopL(bl); paintBase(); render(); toast('Base apagada'); return }
  const its = list.filter(it => it.slot === d + 1 && !it.old);
  if (!its.length) { toast('Primero carga la Carpeta ' + PN[d]); return }
  baseD = d; paintBase();
  const m = list[idx], cand = its.filter(it => it !== m);
  const pickB = m && m.bpm ? (cand.filter(it => it.bpm).sort((a, b) => bpmDist(m.bpm, a.bpm) - bpmDist(m.bpm, b.bpm))[0] || cand[0]) : cand[0];
  baseLoad(pickB || its[0]);
  if (list[idx] && list[idx].slot === d + 1 && list.some((it, n) => !skipI(n))) toast('Base lista. La canción actual termina y sigue otro plato');
  else toast('🥁 Plato ' + PN[d] + ' como base. Toca ▶ en otro plato para poner la canción encima');
}
function paintBase() {
  PN.forEach((n, d) => { const on = baseD === d; $('dkb' + n).classList.toggle('on', on); $('dkb' + n).textContent = on ? '🥁 Base ON' : '🥁 Base'; $('bas' + n).hidden = !on; $('dk' + n).classList.toggle('isbase', on) });
}
function lights() { const on = !!curL && !pausedL(curL); document.body.classList.toggle('on', on); plat(side).classList.toggle('spin', on); if (baseD != null && baseD !== side) plat(baseD).classList.toggle('spin', on); PN.forEach((n, d) => { const b = $('dkp' + n); if (!b) return; const p = on && side === d; b.textContent = p ? '⏸' : '▶'; b.classList.toggle('on', p) }) }
setInterval(lights, 400); setInterval(baseTick, 250);
const box = l => l.type === 'v' ? l.el : l.host;
const show = (l, o) => box(l).style.opacity = o;
// ---------- Auto volumen (solo videos propios) ----------
let ac = null, comp = null, auto = true;
const EQB = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQP = { Plano: [0,0,0,0,0,0,0,0,0,0], Bajos: [8,7,5,2,0,0,0,0,0,0], Fiesta: [6,5,3,0,-2,-1,1,3,5,6], Voz: [-3,-2,0,2,4,5,4,2,0,-1], Rock: [5,4,2,-1,-2,-1,2,4,5,5], Brillo: [0,0,0,0,0,1,3,5,6,7] };
let eqs = [0, 1, 2].map(() => EQP.Plano.slice()); // A, B, C
let dk = [0, 1, 2].map(() => ({ vr: 0, vo: 0, tp: 1, io: false, gv: 1 })); // quitar voz, solo voz, velocidad, sin intro/outro
try { const s = JSON.parse(localStorage.getItem('vdj') || '{}'); if (Array.isArray(s.eqs)) s.eqs.forEach((e, i) => { if (i < 3 && Array.isArray(e) && e.length === 10) eqs[i] = e }); if (Array.isArray(s.dk)) s.dk.forEach((d, i) => { if (i < 3 && d) dk[i] = { vr: +d.vr || 0, vo: +d.vo || 0, tp: +d.tp || 1, io: !!d.io, gv: d.gv != null ? +d.gv : 1 } }) } catch (e) {}
// Voz: separa centro (donde suele ir la voz) y lados del estéreo
function vocApply(l, now) {
  if (!l || !l.vx) return;
  const d = dk[l.sd || 0], v = d.vr, s = d.vo, T = now ? 0 : .06, t = ac.currentTime, set = (p, x) => p.setTargetAtTime(x, t, T);
  const on = v > .001 || s > .001;
  set(l.vx.dry.gain, on ? 0 : 1); set(l.vx.wet.gain, on ? 1 : 0);
  set(l.vx.band.gain, 1 - v); set(l.vx.low.gain, 1 - s); set(l.vx.high.gain, (1 - .5 * v) * (1 - .85 * s)); set(l.vx.side.gain, (1 - s) * (1 + .3 * v));
}
function tempoApply(l) { if (!l || l.type !== 'v') return; const r = dk[l.sd || 0].tp; l.el.defaultPlaybackRate = r; l.el.playbackRate = r; try { l.el.preservesPitch = true } catch (e) {} }
// ---------- Memoria por canción: ecualizador y volumen ----------
let defEq = null, defGv = null; // ajuste del plato para canciones sin memoria
let trk = {}; try { trk = JSON.parse(localStorage.getItem('vdj_trk') || '{}') } catch (e) {}
const trkKey = it => it && !it.yt ? it.name + '|' + (it.file ? it.file.size : '') : null;
const trkHas = it => { const k = trkKey(it); return !!(k && trk[k] && trk[k].eq) };
const trkMk = it => { const k = trkKey(it); return k && trk[k] && (trk[k].ci != null || trk[k].co != null || trk[k].cut) };
let trkT; function trkStore() { clearTimeout(trkT); trkT = setTimeout(() => { try { localStorage.setItem('vdj_trk', JSON.stringify(trk)) } catch (e) {} }, 400) }
function deckLayer(d) { return curL && curL.type === 'v' && curL.sd === d && list[idx] ? [curL, list[idx]] : (baseD === d && baseIt ? [L.find(l => l.base), baseIt] : null) }
function trkSave(d) { if (!defEq) { defEq = eqs.map(e => e.slice()); defGv = dk.map(x => x.gv) } defEq[d] = eqs[d].slice(); defGv[d] = dk[d].gv; const x = deckLayer(d); if (!x) return; const k = trkKey(x[1]); if (!k) return; trk[k] = Object.assign(trk[k] || {}, { eq: eqs[d].slice(), gv: dk[d].gv }); trkStore(); x[0].eqv = eqs[d].slice(); x[0].gvv = dk[d].gv; if (typeof dkRender === 'function') dkRender() }
function trkLoad(l, it, d) { // al entrar una canción a su plato
  if (!defEq) { defEq = eqs.map(e => e.slice()); defGv = dk.map(x => x.gv) }
  const s0 = trk[trkKey(it)], s = s0 && s0.eq ? s0 : null;
  if (s) { eqs[d] = s.eq.slice(); dk[d].gv = s.gv != null ? s.gv : 1 } else { eqs[d] = defEq[d].slice(); dk[d].gv = defGv[d] }
  l.eqv = eqs[d].slice(); l.gvv = dk[d].gv;
  if (window.eqPaint && eqPaint[d]) eqPaint[d]();
  document.querySelectorAll(`.kn[data-d="${d}"]`).forEach(el => typeof kPaint === 'function' && kPaint(el));
  return !!s;
}
function eqApply(l) { if (!l || !l.eqF) return; const e = l.eqv || eqs[l.sd || 0], x = l.ax; l.eqF.forEach((b, i) => b.gain.setTargetAtTime(e[i] + (x ? x[i] : 0), ac.currentTime, .03)) }
// Auto EQ: lleva cada canción hacia el balance promedio de tu música (máx ±6 dB); tu ecualizador manual va encima
let aeq = [true, true, true]; try { const s = JSON.parse(localStorage.getItem('vdj_aeq') || 'null'); if (s) aeq = s } catch (e) {}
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
    comp.connect(lim); lim.connect(ac.destination);
    L.forEach(l => {
      if (l.type !== 'v') return;
      const src = ac.createMediaElementSource(l.el);
      l.an = ac.createAnalyser(); l.an.fftSize = 2048; l.buf = new Float32Array(2048);
      l.ag = ac.createGain(); l.fv = ac.createGain();
      src.connect(l.an);
      // red de voz
      const G = v => { const g = ac.createGain(); g.gain.value = v; return g }, F = (type, f) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .707; return b };
      const pre = G(1); pre.channelCount = 2; pre.channelCountMode = 'explicit'; pre.channelInterpretation = 'speakers';
      const sp = ac.createChannelSplitter(2), mid = G(1), sideIn = G(1), mrg = ac.createChannelMerger(2), oL = G(1), oR = G(1), inv = G(-1);
      const vx = { dry: G(1), wet: G(0), low: G(1), band: G(1), high: G(1), side: G(1) };
      src.connect(pre); pre.connect(sp);
      const a = G(.5), b = G(.5), c = G(.5), dd = G(-.5);
      sp.connect(a, 0); sp.connect(b, 1); a.connect(mid); b.connect(mid);
      sp.connect(c, 0); sp.connect(dd, 1); c.connect(sideIn); dd.connect(sideIn);
      const ch = (n, ...fs) => { let x = n; fs.forEach(f => { x.connect(f); x = f }); return x };
      ch(mid, F('lowpass', 170), F('lowpass', 170)).connect(vx.low);
      ch(mid, F('highpass', 170), F('highpass', 170), F('lowpass', 6500), F('lowpass', 6500)).connect(vx.band);
      ch(mid, F('highpass', 6500), F('highpass', 6500)).connect(vx.high);
      sideIn.connect(vx.side);
      [vx.low, vx.band, vx.high].forEach(g => { g.connect(oL); g.connect(oR) });
      vx.side.connect(oL); vx.side.connect(inv); inv.connect(oR);
      oL.connect(mrg, 0, 0); oR.connect(mrg, 0, 1); mrg.connect(vx.wet);
      pre.connect(vx.dry);
      vx.dry.connect(l.ag); vx.wet.connect(l.ag); l.vx = vx;
      l.ml = F('lowshelf', 220); l.ml.gain.value = 0; // corte de bajos durante la mezcla
      l.ag.connect(l.fv); l.fv.connect(l.ml);
      let node = l.ml;
      l.eqF = EQB.map((f, i) => { const b = ac.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === 9 ? 'highshelf' : 'peaking'; b.frequency.value = f; b.Q.value = 1.1; b.gain.value = eqs[l.sd || 0][i]; node.connect(b); node = b; return b });
      node.connect(comp);
      l.fv.gain.value = l.el.volume; l.el.volume = 1; l.lv = null;
    });
    autoMode(); L.forEach(l => vocApply(l, true));
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  } catch (e) { ac = null }
}
function autoMode() {
  if (!comp) return;
  comp.threshold.value = auto ? -18 : 0; comp.ratio.value = auto ? 3 : 1; comp.knee.value = 8; comp.attack.value = .01; comp.release.value = .25;
  L.forEach(l => { if (l.ag) l.ag.gain.setTargetAtTime(auto && l.lv != null ? gainFor(l.lv) : 1, ac.currentTime, .3) });
}
const gainFor = lv => Math.max(.25, Math.min(4, Math.pow(10, (TARGET - lv) / 20)));
function autoTick() {
  if (!ac) return;
  L.forEach(l => {
    if (!l.an || l.el.paused) return;
    l.an.getFloatTimeDomainData(l.buf);
    let s = 0; for (let i = 0; i < l.buf.length; i++) s += l.buf[i] * l.buf[i];
    const db = 10 * Math.log10(s / l.buf.length + 1e-12);
    if (db < -55) return; // silencio: no mover
    const lu = l.it && l.it.lu, fast = lu == null && l.el.currentTime < 3;
    if (lu != null) { l.lv = l.lv == null ? lu : l.lv + (db - l.lv) * .004; l.lv = Math.max(lu - 3, Math.min(lu + 3, l.lv)) } // ya medida: solo corrección muy suave
    else l.lv = l.lv == null ? db : l.lv + (db - l.lv) * (fast ? .25 : .03);
    if (auto) l.ag.gain.setTargetAtTime(gainFor(l.lv), ac.currentTime, fast ? .2 : 2);
  });
}
setInterval(autoTick, 100);
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, audioInit, { capture: true }));

function setVol(l, v) { if (l.type === 'v') { v = Math.max(0, Math.min(1, v)); l.vb = v; const g = v * (l.gvv != null ? l.gvv : l.sd != null && dk[l.sd] ? dk[l.sd].gv : 1); if (l.fv) { const p = l.fv.gain, t = ac.currentTime; if (l.el.paused || Math.abs(p.value - g) > .3) { p.cancelScheduledValues(t); p.setValueAtTime(g, t) } else p.setTargetAtTime(g, t, .015) } else l.el.volume = Math.min(1, g) } else { l.v = v; try { l.p && l.p.setVolume(Math.round(v * 100)) } catch (e) {} } }
function stopL(l) {
  show(l, 0);
  if (l.type === 'v') { l.el.pause(); l.el.removeAttribute('src'); l.el.load(); l.lv = null; if (l.ag) l.ag.gain.value = 1; if (l.ml) l.ml.gain.value = 0 }
  else { try { l.p && l.p.stopVideo() } catch (e) {} }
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
let tt; function toast(m) { let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1a1d26;border:1px solid var(--gold2);padding:10px 16px;border-radius:12px;z-index:9;font-size:15px;max-width:90vw;text-align:center'; document.body.append(t) } t.textContent = m; t.style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => t.style.display = 'none', 2800) }

// ---------- Ajustes en pantalla ----------
$('xf').value = xfade; $('xfo').textContent = xfade + 's'; $('vol').value = vol;
const sync = () => { $('bShuf').classList.toggle('on', shuffle); $('bLoop').classList.toggle('on', loop); $('bAuto').classList.toggle('on', auto); $('bRit').classList.toggle('on', rit) }; sync();
$('bRit').onclick = () => { rit = !rit; pending = null; sync(); save(); toast(rit ? 'Mismo ritmo: la siguiente pista será la de BPM más parecido' : 'Mismo ritmo apagado') };
// ---------- Platos A, B, C: perillas + ecualizador ----------
const lbl = f => f >= 1000 ? (f / 1000) + 'k' : f;
$('decks').innerHTML = PN.map((n, d) => `
  <div class="dk" id="dk${n}">
    <div class="plat" id="p${n}"><div class="ring"><div class="disc"><div class="lab">${n}</div></div></div></div>
    <div class="dkh"><b class="gold">Plato ${n}</b>${d === 2 ? '<small class="vtag">Virtual · sin controlador</small>' : `<small class="htag">🎛️ Controlador ${d ? 'derecho' : 'izquierdo'}</small>`}<p class="pt" id="pt${n}">Vacío</p></div>
    <div class="dkf" id="dkf${n}"></div>
    <ol class="dkg" id="dkg${n}" hidden></ol>
    <button class="dkx" id="dkx${n}" data-d="${d}" hidden title="Cerrar lista">✕</button>
    <div class="dkc" id="dkc${n}"><button class="ctl dkp" id="dkp${n}" data-d="${d}" title="Play / pausa del Plato ${n}">▶</button><button class="ctl dkt" id="dkt${n}" data-d="${d}" title="Ver canciones">📋 Tracks</button><button class="ctl dkfo" id="dkfo${n}" data-d="${d}" title="Carpetas cargadas y su orden">📂 0</button><button class="ctl dkb" id="dkb${n}" data-d="${d}" title="Usar este plato como base de fondo">🥁 Base</button></div>
    <div class="bas" id="bas${n}" hidden>
      <span id="bsy${n}">🔗 Sync</span>
      <div class="bnud"><button class="ctl" data-n="-1" title="Retrasar un poco la base">⏪</button><button class="ctl" data-n="1" title="Adelantar un poco la base">⏩</button></div>
      <label>Vol. base <input type="range" min="0" max="1" step=".01" class="bvol"></label>
    </div>
    <div class="dio" data-d="${d}" role="group" aria-label="Intro y outro del Plato ${n}"><button data-io="0">Con intro/outro</button><button data-io="1">Sin intro/outro</button></div>
    <ol class="dkl" id="dkl${n}" hidden></ol>
    <div class="kns">
      <div class="kn" data-d="${d}" data-k="vr" title="Quita la voz (mejor en canciones estéreo)"><div class="dial"><i></i></div><span>Quitar voz</span><output></output></div>
      <div class="kn" data-d="${d}" data-k="vo" title="Deja solo la voz"><div class="dial"><i></i></div><span>Solo voz</span><output></output></div>
      <div class="kn" data-d="${d}" data-k="tp" title="Velocidad (doble clic: normal)"><div class="dial"><i></i></div><span>Velocidad</span><output></output></div>
      <div class="kn" data-d="${d}" data-k="gv" title="Volumen del plato (doble clic: 100%)"><div class="dial"><i></i></div><span>Volumen</span><output></output></div>
    </div>
    <div class="eqh"><small>🎛️ Ecualizador</small><button class="aeq" id="aeq${n}" data-d="${d}" title="Auto EQ: balancea graves y agudos de cada canción">🪄 Auto EQ</button><select id="eqp${n}" aria-label="Ajuste rápido plato ${n}"><option value="">Ajuste…</option>${Object.keys(EQP).map(k => `<option>${k}</option>`).join('')}</select></div>
    <div class="eqb" id="eqb${n}">${EQB.map(f => `<label class="band"><output>0</output><input type="range" min="-12" max="12" step="1" aria-label="Plato ${n} ${lbl(f)} Hz"><span>${lbl(f)}</span></label>`).join('')}</div>
  </div>`).join('');
PN.forEach((n, d) => $('dkf' + n).append($('slot' + (d + 1))));
// Play / pausa y lista de tracks de cada plato
PN.forEach((n, d) => {
  $('dkp' + n).onclick = () => {
    if (baseD === d) { toast('Este plato es la base: suena junto con la canción del otro plato'); return }
    if (curL && side === d && list[idx] && list[idx].slot === d + 1) { toggle(); return }
    const its = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old);
    if (!its.length) { toast('Primero carga la Carpeta ' + n); return }
    const nx = its.find(([, i]) => !played.has(i)) || its[0];
    play(nx[1], true, mixDur());
  };
  $('dkt' + n).onclick = () => { const l = $('dkl' + n), was = l.hidden; closeLists(); l.hidden = !was; dkTxt(); listPos(); if (!l.hidden) { const c = l.querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' }) } };
  $('dkl' + n).onclick = e => { const li = e.target.closest('li[data-i]'); if (!li) return; if (baseD === d) { baseLoad(list[+li.dataset.i]); return } play(+li.dataset.i, true, mixDur()); closeLists() };
});
document.querySelectorAll('.dio').forEach(g => {
  const d = +g.dataset.d, paint = () => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.io === '1') === dk[d].io));
  g.onclick = e => { const b = e.target.closest('button'); if (!b) return; dk[d].io = b.dataset.io === '1'; paint(); save();
    // efecto inmediato en la canción que está sonando en ese plato
    const it = list[idx], on = curL && curL.type === 'v' && curL.sd === d && it;
    if (dk[d].io && on) {
      if (it.bpm == null) toast('Analizando esta canción… se aplica en unos segundos');
      else if (!it.ie && !it.oe) toast('Esta canción no tiene intro ni outro largos: ya empieza con música');
      else { const c = timeL(curL)[0]; if (it.ie && c < it.ie) seekMix(it.ie); toast('Plato ' + PN[d] + ': sin intro/outro' + (it.ie ? ' · intro ' + fmt(it.ie) : '') + (it.oe ? ' · outro desde ' + fmt(it.oe) : '')) }
    } else toast('Plato ' + PN[d] + (dk[d].io ? ': sin intro ni outro (entra directo a la música)' : ': canciones completas'));
  };
  paint();
});
PN.forEach((n, d) => {
  $('dkb' + n).onclick = () => baseSet(d);
  const box = $('bas' + n), bl = () => L.find(l => l.base);
  box.querySelector('.bvol').value = baseVol;
  box.querySelector('.bvol').oninput = e => { baseVol = +e.target.value; document.querySelectorAll('.bvol').forEach(x => x.value = baseVol) };
  box.querySelectorAll('.bnud button').forEach(b => {
    const go = on => { const l = bl(); if (!l || baseD == null) return; if (on) { l.nudge = true; l.el.playbackRate = baseRate() * dk[baseD].tp * (1 + .06 * +b.dataset.n) } else { l.nudge = false } };
    b.addEventListener('pointerdown', () => go(true)); ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, () => go(false)));
  });
});
PN.forEach((n, d) => {
  $('dkfo' + n).onclick = () => { const was = dkgOpen[d]; closeLists(); dkgOpen[d] = !was; grpRender(); dkTxt(); listPos() };
  $('dkx' + n).onclick = () => closeLists();
});
// Barra única de marcas: listas desplegables (saltar inicio / quitar final) por canción
let cueD = 0, cuePick = 0;
const CUEOPT = [0, 1, ...Array.from({ length: 18 }, (_, i) => (i + 1) * 10)];
const cfmt = v => v < 60 ? v + ' s' : Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0');
function cueOpts(sel, val, mk) { // mk: texto de una marca exacta (no está en la lista)
  sel.innerHTML = (mk ? `<option value="mk" selected>📍 ${mk}</option>` : '') + CUEOPT.map(v => `<option value="${v}"${!mk && v === val ? ' selected' : ''}>${cfmt(v)}</option>`).join('');
}
function cueCtx() { const x = deckLayer(cueD); if (!x || x[0].base) return null; const k = trkKey(x[1]); return k ? { x, k, m: trk[k] = trk[k] || {} } : null }
$('cueG').onclick = e => {
  const p = e.target.closest('button[data-p]'); if (p) { cueD = +p.dataset.p; cuePick = performance.now(); cueRender(); return }
  const b = e.target.closest('button[data-c]'); if (!b) return; const n = PN[cueD], c = cueCtx();
  if (!c) { toast('Pon a sonar una canción en el Plato ' + n + ' para marcarla'); return }
  const t = c.x[0].el.currentTime, dur = c.x[0].el.duration || 0;
  if (b.dataset.c === 'in') { c.m.ci = t; toast('▶| Inicio marcado en ' + fmt(t) + ' · Plato ' + n) }
  else if (b.dataset.c === 'out') { if (c.m.ci != null && t <= c.m.ci + 5) { toast('El final debe ir después del inicio'); return } c.m.co = t; delete c.m.cut; toast('|■ Final marcado en ' + fmt(t) + ' · ahí empieza la mezcla') }
  else if (b.dataset.c === 'clr') { delete c.m.ci; delete c.m.co; delete c.m.cut; toast('Marcas borradas · Plato ' + n) }
  trkStore(); cueRender(); dkRender();
};
['cueIn', 'cueOut'].forEach(id => $(id).onchange = () => {
  const c = cueCtx(), v = $(id).value; if (!c || v === 'mk') { cueRender(); return }
  if (id === 'cueIn') { if (+v) c.m.ci = +v; else delete c.m.ci; toast('Saltar inicio: ' + cfmt(+v) + ' · Plato ' + PN[cueD]) }
  else { delete c.m.co; if (+v) c.m.cut = +v; else delete c.m.cut; toast('Quitar final: ' + cfmt(+v) + ' · Plato ' + PN[cueD]) }
  trkStore(); cueRender(); dkRender();
});
function cueRender() {
  if (performance.now() - cuePick > 30000 && curL && !curL.base) cueD = side;
  document.querySelectorAll('#cueG .cd button').forEach(b => b.classList.toggle('on', +b.dataset.p === cueD));
  if (document.activeElement && document.activeElement.closest && document.activeElement.closest('#cueG select')) return; // no redibujar mientras eliges
  const c = cueCtx(), m = c ? c.m : {}, dur = c ? c.x[0].el.duration || 0 : 0;
  const ci = m.ci || 0, cut = m.co != null && dur ? Math.max(0, dur - m.co) : m.cut || 0;
  cueOpts($('cueIn'), Math.round(ci), m.ci != null && !CUEOPT.includes(m.ci) ? fmt(m.ci) : '');
  cueOpts($('cueOut'), Math.round(cut), m.co != null ? 'en ' + fmt(m.co) : (m.cut && !CUEOPT.includes(m.cut) ? cfmt(m.cut) : ''));
  $('cueG').classList.toggle('has', !!(m.ci || m.co != null || m.cut));
}
setInterval(cueRender, 700);
// ruedita del mouse en ecualizador y deslizadores
function wheelRange(el) { el.addEventListener('wheel', e => { e.preventDefault(); const st = +el.step || 1; el.value = +el.value + (e.deltaY < 0 ? st : -st); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) }, { passive: false }) }
document.querySelectorAll('.eqb input, #vol, #xf, .bvol').forEach(wheelRange);
// cerrar listas: clic en el encabezado del plato, clic fuera o Esc
document.addEventListener('click', e => {
  if (e.target.closest('.dkl,.dkg,.dkc,.dkx,#midi,#help,#inst,#lock')) return;
  if (PN.some((n, d) => !$('dkl' + n).hidden || dkgOpen[d])) closeLists();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLists() });
addEventListener('resize', listPos);
function dkTxt() { PN.forEach((n, d) => { const c = list.filter(it => it.slot === d + 1 && !it.old).length; $('dkt' + n).textContent = '📋 ' + c; $('dkt' + n).classList.toggle('on', !$('dkl' + n).hidden); $('dkfo' + n).textContent = '📂 ' + grp[d + 1].length; $('dkfo' + n).classList.toggle('on', !!dkgOpen[d]) }) }
const dkgOpen = [false, false, false];
function closeLists(except) { PN.forEach((n, d) => { if (except === d) return; $('dkl' + n).hidden = true; dkgOpen[d] = false }); grpRender(); dkTxt(); listPos() }
function listPos() { PN.forEach((n, d) => { const c = $('dkc' + n); if (!c) return; const cb = c.getBoundingClientRect().bottom + 4;
  [$('dkl' + n), $('dkg' + n), $('dkx' + n)].forEach(el => { if (!el) return; const op = el.offsetParent || el.parentElement; const pt = op.getBoundingClientRect().top; el.style.top = (cb - pt + (el.id.startsWith('dkx') ? 4 : 0)) + 'px' });
  const x = $('dkx' + n); if (x) x.hidden = !(!$('dkl' + n).hidden || dkgOpen[d]) }) }
function grpRender() {
  PN.forEach((n, d) => {
    const s = d + 1, g = grp[s], box = $('dkg' + n), cur = list[idx];
    box.hidden = !g.length || !dkgOpen[d];
    box.innerHTML = g.length ? `<li class="gh">📂 Carpetas cargadas: ${g.length}</li>` + g.map((x, k) => {
      const c = list.filter(it => it.gid === x.id && !it.old).length, on = cur && cur.gid === x.id;
      return `<li class="${on ? 'on' : ''}"><span class="n">${on ? '▶' : k + 1}</span><b title="${esc(x.name)}">${esc(x.name)}</b><em>${c}</em><button data-a="up" data-g="${x.id}" title="Subir" ${k ? '' : 'disabled'}>▲</button><button data-a="dn" data-g="${x.id}" title="Bajar" ${k < g.length - 1 ? '' : 'disabled'}>▼</button><button data-a="go" data-g="${x.id}" title="Tocar esta carpeta ya">▶</button><button data-a="rm" data-g="${x.id}" title="Quitar carpeta">×</button></li>`
    }).join('') : '';
  });
}
PN.forEach((n, d) => $('dkg' + n).onclick = e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const s = d + 1, id = +b.dataset.g, g = grp[s], k = g.findIndex(x => x.id === id); if (k < 0) return;
  if (b.dataset.a === 'up' && k > 0) { [g[k - 1], g[k]] = [g[k], g[k - 1]]; arrange(); render(); toast('Orden actualizado') }
  else if (b.dataset.a === 'dn' && k < g.length - 1) { [g[k + 1], g[k]] = [g[k], g[k + 1]]; arrange(); render(); toast('Orden actualizado') }
  else if (b.dataset.a === 'go') { const f = list.findIndex(it => it.gid === id && !it.old); if (f >= 0) { if (baseD === d) baseLoad(list[f]); else play(f, true, mixDur()) } }
  else if (b.dataset.a === 'rm') {
    const cur = list[idx];
    list = list.filter(it => { if (it.gid !== id) return true; if (it === cur) { it.old = true; return true } if (it.url && it !== baseIt) URL.revokeObjectURL(it.url); return false });
    g.splice(k, 1); arrange(); render(); toast('Carpeta quitada');
  }
});
function dkRender() {
  grpRender();
  PN.forEach((n, d) => {
    const rows = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old);
    let lg = null;
    $('dkl' + n).innerHTML = rows.length ? rows.map(([it, i], k) => (grp[d + 1].length > 1 && it.gid !== lg ? (lg = it.gid, `<li class="gsep">📂 ${esc((grp[d + 1].find(x => x.id === it.gid) || {}).name || '')}</li>`) : '') + `<li data-i="${i}" class="${i === idx ? 'cur' : ''}${it === baseIt ? ' bse' : ''}"><span class="n">${it === baseIt ? '🥁' : i === idx ? '▶' : k + 1}</span><b>${esc(it.name)}</b>${it.bpm ? `<em>🥁 ${it.bpm}</em>` : ''}${trkHas(it) ? '<em title="Tiene su ajuste guardado">💾</em>' : ''}${trkMk(it) ? '<em title="Tiene marcas de inicio/final">📍</em>' : ''}${it.ie || it.oe ? `<em title="Intro ${fmt(it.ie || 0)} · Outro desde ${it.oe ? fmt(it.oe) : 'final'}">✂️</em>` : ''}</li>`).join('') : '<li class="none">Carpeta vacía</li>';
  });
  dkTxt();
}
const KR = { vr: [0, 1], vo: [0, 1], tp: [.5, 1.5], gv: [0, 1.5] };
const kTxt = (k, v) => k === 'gv' ? Math.round(v * 100) + '%' : k === 'tp' ? (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + '%' : Math.round(v * 100) + '%';
function kPaint(el) { const d = +el.dataset.d, k = el.dataset.k, [a, b] = KR[k], v = dk[d][k], p = (v - a) / (b - a); el.querySelector('i').style.transform = `rotate(${-135 + p * 270}deg)`; el.querySelector('.dial').style.setProperty('--p', p * 100 + '%'); el.querySelector('output').textContent = kTxt(k, v); el.classList.toggle('act', k === 'tp' || k === 'gv' ? Math.abs(v - 1) > .005 : v > .005) }
function kSet(d, k, v) {
  const [a, b] = KR[k]; v = Math.max(a, Math.min(b, v)); if ((k === 'tp' || k === 'gv') && Math.abs(v - 1) < .02) v = 1;
  dk[d][k] = Math.round(v * 100) / 100;
  if (k === 'vr' && v > 0 && dk[d].vo > 0) { dk[d].vo = 0 } if (k === 'vo' && v > 0 && dk[d].vr > 0) { dk[d].vr = 0 }
  audioInit(); L.forEach(l => { if (l.type === 'v' && (l.sd || 0) === d) { vocApply(l); if (k === 'tp') tempoApply(l); if (k === 'gv') { if (l === curL || l.base) l.gvv = dk[d].gv; if (l.vb != null) setVol(l, l.vb) } } }); if (k === 'gv') trkSave(d);
  document.querySelectorAll(`.kn[data-d="${d}"]`).forEach(kPaint); save();
}
document.querySelectorAll('.kn').forEach(el => {
  const d = +el.dataset.d, k = el.dataset.k, [a, b] = KR[k], dial = el.querySelector('.dial');
  let y0, v0;
  dial.addEventListener('pointerdown', e => { e.preventDefault(); dial.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = dk[d][k] });
  dial.addEventListener('pointermove', e => { if (y0 == null) return; kSet(d, k, v0 + (y0 - e.clientY) / 160 * (b - a)) });
  dial.addEventListener('pointerup', () => y0 = null); dial.addEventListener('pointercancel', () => y0 = null);
  dial.addEventListener('wheel', e => { e.preventDefault(); kSet(d, k, dk[d][k] + (e.deltaY < 0 ? 1 : -1) * (b - a) / 50) }, { passive: false });
  dial.addEventListener('dblclick', () => kSet(d, k, k === 'tp' || k === 'gv' ? 1 : 0));
  dial.tabIndex = 0; dial.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); kSet(d, k, dk[d][k] + (b - a) / 50) } if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); kSet(d, k, dk[d][k] - (b - a) / 50) } });
  kPaint(el);
});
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

// ---------- Carpetas 1, 2, 3 (se reproducen completas, una tras otra) ----------
const SLOTS = 3, EXTRA = 4; let seqN = 0;
const slotName = s => s === EXTRA ? 'Extras' : 'Carpeta ' + 'ABC'[s - 1];
// varias carpetas por plato, en el orden que programes
const grp = { 1: [], 2: [], 3: [] }; let gidN = 0;
const gIdx = it => { const g = grp[it.slot]; if (!g) return 0; const k = g.findIndex(x => x.id === it.gid); return k < 0 ? -1 : k };
function arrange() {
  const cur = list[idx];
  list.sort((a, b) => a.slot - b.slot || gIdx(a) - gIdx(b) || a.seq - b.seq);
  idx = cur ? list.indexOf(cur) : -1;
  played = new Set(idx >= 0 ? [idx] : []);
}
function slots() {
  for (let s = 1; s <= SLOTS; s++) {
    const n = list.filter(it => it.slot === s && !it.old).length, b = $('slot' + s), cur = list[idx];
    const gc = grp[s].length, gp = (cur && cur.slot === s && grp[s].find(x => x.id === cur.gid)) || grp[s][0];
    b.querySelector('em').textContent = n ? (gp ? gp.name + (gc > 1 ? ' +' + (gc - 1) : '') + ' · ' : '') + n + ' videos' : 'vacía';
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
  if (idx < 0) play(list.indexOf(items[0]), false);
}
for (let s = 1; s <= SLOTS; s++) $('in' + s).addEventListener('change', e => { add(e.target.files, s); e.target.value = '' });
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
PN.forEach((n, d) => { const card = $('dkf' + n).closest('.dk'); if (!card) return;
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

// ---------- Links de YouTube ----------
function parseYT(u) {
  try {
    const x = new URL(u.trim());
    if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(x.hostname)) return null;
    let v = x.searchParams.get('v'), l = x.searchParams.get('list');
    if (x.hostname.endsWith('youtu.be')) v = x.pathname.slice(1);
    const m = x.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/); if (m) v = m[2];
    if (!v && !l) return null;
    return l ? { list: l } : { vid: v };
  } catch (e) { return null }
}
$('ytf').addEventListener('submit', e => {
  e.preventDefault();
  const r = parseYT($('ytu').value);
  if (!r) { toast('Ese link no parece de YouTube'); return }
  const it = { yt: true, ...r, name: r.list ? 'Playlist de YouTube' : 'Video de YouTube', folder: '', slot: EXTRA, seq: ++seqN }; list.push(it); arrange();
  $('ytu').value = ''; render(); toast('Agregado a la lista');
  if (idx < 0) play(list.indexOf(it), false);
});

// ---------- Lista ----------
function render() {
  const q = $('q').value.trim().toLowerCase();
  $('count').textContent = list.length ? '· ' + list.length : '';
  const rows = list.map((it, i) => [it, i]).filter(([it]) => !q || (it.name + ' ' + it.folder).toLowerCase().includes(q));
  let gs = 0;
  $('list').innerHTML = rows.length ? rows.map(([it, i]) => (it.slot !== gs ? (gs = it.slot, `<li class="grp${list[idx] && list[idx].slot === gs ? ' on' : ''}">📁 ${slotName(gs)}<span>${list.filter(x => x.slot === gs).length}</span></li>`) : '') + `<li data-i="${i}" class="${i === idx ? 'cur' : ''}"><span class="n">${i === idx ? '▶' : i + 1}</span><span class="t"><b>${esc(it.name)}</b>${it.yt ? `<i><span class="yt">YouTube</span>${it.list ? 'Playlist' : 'Video'}</i>` : (it.folder || it.bpm != null) ? `<i>${esc(it.folder)}${it.bpm ? ` <span class="bpm">🥁 ${it.bpm}</span>` : it.bpm === 0 ? '' : ' <span class="bpm">⏳</span>'}</i>` : ''}</span><button class="x" data-x="${i}" title="Quitar">×</button></li>`).join('')
    : `<li class="none">${list.length ? 'Sin resultados.' : 'La lista está vacía. Toca 📁 Carpeta A en el Plato A para empezar.'}</li>`;
  const c = $('list').querySelector('.cur'); if (c) c.scrollIntoView({ block: 'nearest' });
  slots(); if (typeof dkRender === 'function') dkRender();
}
$('q').addEventListener('input', render);
$('list').addEventListener('click', e => {
  const x = e.target.closest('[data-x]');
  if (x) { const i = +x.dataset.x; list.splice(i, 1); if (i < idx) idx--; else if (i === idx) { idx--; if (list.length) next(true); else stop() } render(); return }
  const li = e.target.closest('li[data-i]'); if (li) play(+li.dataset.i, true, mixDur());
});
$('bClear').onclick = () => { list.forEach(it => it.url && URL.revokeObjectURL(it.url)); list = []; idx = -1; [1, 2, 3].forEach(s => grp[s] = []); stop(); render() };
function urlOf(it) { return it.url || (it.url = URL.createObjectURL(it.file)) }
function free(keep) { list.forEach((it, i) => { if (!it.yt && it.url && !keep.includes(i) && it !== baseIt) { URL.revokeObjectURL(it.url); it.url = null } }) }

// ---------- Motor de YouTube ----------
let apiP = null;
function ytApi() {
  return apiP || (apiP = new Promise((res, rej) => {
    if (window.YT && YT.Player) return res();
    window.onYouTubeIframeAPIReady = res;
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api';
    sc.onerror = () => { apiP = null; rej() }; document.head.append(sc);
  }));
}
async function ytEnsure(l) {
  await ytApi();
  const d = stage.ownerDocument;
  if (l.p && l.doc === d) return l.p;
  if (l.p) { try { l.p.destroy() } catch (e) {} l.p = null }
  l.host.replaceChildren(); const el = d.createElement('div'); l.host.append(el); l.doc = d;
  return new Promise(r => {
    const p = new YT.Player(el, {
      width: '100%', height: '100%',
      playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 1 },
      events: { onReady: () => { l.p = p; setVol(l, l.v); r(p) }, onStateChange: e => yState(l, e), onError: () => yErr(l) }
    });
  });
}
async function ytLoad(l, it, start) {
  const p = await ytEnsure(l);
  if (l.want !== it) return;
  setVol(l, l.v);
  if (it.list) p.loadPlaylist({ list: it.list, listType: 'playlist', startSeconds: start || 0 });
  else p.loadVideoById({ videoId: it.vid, startSeconds: start || 0 });
}
function yState(l, e) {
  if (e.data === 1 && l.onPlay) { l.onPlay(); l.onPlay = null }
  if (l !== curL) return;
  const it = list[idx]; if (!it || !it.yt) return;
  if (e.data === 1) {
    $('bPlay').textContent = '⏸';
    let t = ''; try { t = l.p.getVideoData().title } catch (x) {}
    if (t) { const nm = it.list ? 'Playlist · ' + t : t; if (it.name !== nm) { it.name = nm; ptx(side).textContent = nm; head(idx, true) } }
  }
  if (e.data === 2) $('bPlay').textContent = '▶';
  if (e.data === 0 && !queued) { if (it.list && !lastInPlaylist(l)) return; queued = true; next(false) }
}
function yErr(l) {
  if (l.onPlay) { l.onPlay(); l.onPlay = null }
  if (l !== curL && l.want == null) return;
  toast('Este video de YouTube no se puede reproducir fuera de YouTube; paso al siguiente');
  if (l === curL) setTimeout(() => next(false), 1000);
}
function lastInPlaylist(l) { try { const pl = l.p.getPlaylist() || []; return l.p.getPlaylistIndex() >= pl.length - 1 } catch (e) { return true } }

// ---------- Reproducción y mezcla ----------
function readyL(l) {
  return new Promise(res => {
    const done = () => { clearTimeout(to); res() }, to = setTimeout(res, 6000);
    if (l.type === 'v') { if (l.el.readyState >= 3) done(); else l.el.addEventListener('playing', done, { once: true }) }
    else l.onPlay = done;
  });
}
// cada carpeta toca en su plato: Carpeta A → Plato A, B → B, C → C (extras y YouTube: el plato que ya suena)
function sdFor(it) { return it.slot >= 1 && it.slot <= NP ? it.slot - 1 : (curL ? side : 0) }
function freeL(type) {
  const c = L.filter(l => l.type === type && l !== curL && !l.base);
  return c.find(l => l.type === 'v' ? !l.el.getAttribute('src') : pausedL(l)) || c[0];
}
function play(i, fade, dur) {
  audioInit();
  { const bl = L.find(l => l.base); if (baseD != null && baseIt && bl && !bl.el.getAttribute('src')) setTimeout(() => baseLoad(baseIt), 0) }
  if (i < 0 || i >= list.length) return;
  const it = list[i], outIt = list[idx];
  const inn = freeL(it.yt ? 'y' : 'v');
  const out = curL;
  dur = dur || xfade;
  // Mezcla solo entre videos propios; YouTube entra y sale con corte directo y su reproductor intacto
  const f = fade && dur > 0 && out && !pausedL(out) && out.type === 'v' && inn.type === 'v';
  inn.syncPlan = f && outIt && it !== outIt && it.bpm && outIt.bpm && it.bp && outIt.bp ? { outIt, inIt: it } : null; inn.synced = null; inn.sy = null; inn.clash = false;
  { const it0 = list[i]; const o = list.findIndex((x, n) => x.old && n !== i); if (o >= 0) { if (list[o].url) URL.revokeObjectURL(list[o].url); list.splice(o, 1); i = list.indexOf(it0); played = new Set() } }
  idx = i; queued = false; played.add(i);
  L.forEach(l => { if (l !== out && l !== inn && !l.base) stopL(l) });
  setVol(inn, f ? 0 : vol); show(inn, f ? 0 : 1);
  empty.style.display = 'none';
  if (inn.type === 'v') {
    inn.el.src = urlOf(it); inn.el.currentTime = 0; inn.sd = sdFor(it); tempoApply(inn);
    { const m0 = trk[trkKey(it)] || {}, st = m0.ci != null ? m0.ci : dk[inn.sd].io && it.ie ? it.ie : 0; if (st) { const go = () => { try { inn.el.currentTime = st } catch (e) {} }; if (inn.el.readyState >= 1) go(); else inn.el.addEventListener('loadedmetadata', go, { once: true }) } }
    inn.el.play().catch(() => { $('bPlay').textContent = '▶' });
  } else {
    inn.want = it;
    ytLoad(inn, it, 0).catch(() => { toast('YouTube necesita internet'); if (inn === curL && list.length > 1) setTimeout(() => next(false), 1200) });
  }
  const prevSide = side; side = sdFor(it); const sd = side;
  if (inn.type === 'v') { inn.sd = sd; inn.it = it; if (it.lu != null && inn.ag) { inn.lv = it.lu; inn.ag.gain.cancelScheduledValues(ac.currentTime); inn.ag.gain.setValueAtTime(auto ? gainFor(it.lu) : 1, ac.currentTime) } const mem = trkLoad(inn, it, sd); inn.ax = aeq[sd] && !mem ? autoEqFor(it) : null; eqApply(inn); vocApply(inn, true); tempoApply(inn); if (inn.vb != null) setVol(inn, inn.vb); if (mem) toast('💾 ' + it.name + ': ajuste guardado aplicado') }
  ptx(sd).textContent = it.name + (it.bpm ? ' · ' + it.bpm + ' BPM' : ''); plat(sd).classList.add('spin');
  curL = inn;
  if (f) { fading = true; readyL(inn).then(() => mix(out, inn, dur, prevSide)) }
  else { if (out && out !== inn) stopL(out); PN.forEach((n, k) => { if (k !== sd) plat(k).classList.remove('spin') }) }
  free([idx]);
  head(i);
}
// Mezcla de potencia constante + cambio de bajos a la mitad (no se empastan los graves)
// Empate: iguala velocidad y alinea golpes al empezar la mezcla; después regresa suave a su velocidad
function applySync(out, inn) {
  const p = inn.syncPlan; inn.syncPlan = null; if (!p) return;
  const target = p.outIt.bpm * (out.el.playbackRate || 1);
  let best = 1, bd = 9; [1, 2, .5].forEach(f => { const r = target / (p.inIt.bpm * f); if (Math.abs(r - 1) < bd) { bd = Math.abs(r - 1); best = r } });
  if (bd > .08) { inn.clash = true; return }
  // alinear por compás (4 golpes), no solo por golpe: así las frases coinciden
  const ob = (out.el.currentTime - p.outIt.bo) / p.outIt.bp, oPh = ((ob % 4) + 4) % 4;
  const ib0 = (inn.el.currentTime - p.inIt.bo) / p.inIt.bp, iPh = ((ib0 % 4) + 4) % 4;
  let db = oPh - iPh; if (db < 0) db += 4; const lead = .04 * best;
  try { inn.el.currentTime = inn.el.currentTime + db * p.inIt.bp + lead } catch (e) {}
  inn.el.playbackRate = best; inn.synced = { from: best, to: dk[inn.sd || 0].tp }; inn.sy = { p, best, out };
  toast('🎯 Empate: ' + p.inIt.bpm + ' → ' + Math.round(p.inIt.bpm * best) + ' BPM');
}
// a mitad de la mezcla revisa si los golpes se desfasaron y corrige con un empujón de velocidad (sin saltos)
function phaseFix(inn) {
  const s = inn.sy; if (!s || s.out.el.paused) return; const { p, best, out } = s;
  const ob = (out.el.currentTime - p.outIt.bo) / p.outIt.bp, ib = (inn.el.currentTime - p.inIt.bo) / p.inIt.bp;
  let e = (((ob - ib) % 1) + 1.5) % 1 - .5; const sec = e * p.inIt.bp / best; if (Math.abs(sec) < .015) return;
  const adj = Math.max(-.03, Math.min(.03, sec / 1.5)); inn.el.playbackRate = best * (1 + adj);
  setTimeout(() => { if (inn.synced) inn.el.playbackRate = best }, 1500);
}
function glide(l) {
  l.sy = null; l.clash = false;
  const s = l.synced; if (!s) return; l.synced = null;
  const t0 = performance.now(), D = 8000;
  const g = () => { if (curL !== l) return; const k = Math.min(1, (performance.now() - t0) / D); l.el.playbackRate = s.from + (dk[l.sd || 0].tp - s.from) * k; if (k < 1) requestAnimationFrame(g) };
  requestAnimationFrame(g);
}
function mix(out, inn, dur, outSide) {
  if (inn.syncPlan) applySync(out, inn);
  if (inn.clash) dur = Math.min(dur || xfade, 3); // ritmos que no combinan: salida corta y limpia
  const t0 = performance.now(), d = (dur || xfade) * 1000; let swapped = false, fixed = false;
  const bass = d >= 1800 && ac && inn.ml && out.ml;
  if (bass) { // graves: el que entra arranca sin bajo y el intercambio es gradual (no de golpe)
    const t = ac.currentTime, D = d / 1000, a = inn.clash ? .1 : .3, z = inn.clash ? .35 : .7;
    inn.ml.gain.cancelScheduledValues(t); inn.ml.gain.setValueAtTime(-24, t); inn.ml.gain.setValueAtTime(-24, t + D * a); inn.ml.gain.linearRampToValueAtTime(0, t + D * z);
    out.ml.gain.cancelScheduledValues(t); out.ml.gain.setValueAtTime(0, t); out.ml.gain.setValueAtTime(0, t + D * a); out.ml.gain.linearRampToValueAtTime(-24, t + D * z);
  }
  const step = t => {
    if (curL !== inn) { fading = false; if (bass) { inn.ml.gain.cancelScheduledValues(ac.currentTime); inn.ml.gain.setTargetAtTime(0, ac.currentTime, .1) } return }
    const k = Math.min(1, (t - t0) / d), gi = Math.sin(k * Math.PI / 2), go = Math.cos(k * Math.PI / 2);
    show(inn, k); show(out, 1 - k); setVol(inn, vol * gi); setVol(out, vol * go);
    if (!fixed && k >= .45 && inn.sy) { fixed = true; phaseFix(inn) }
    if (k < 1) requestAnimationFrame(step); else { stopL(out); fading = false; glide(inn); if (outSide != null && outSide !== side) plat(outSide).classList.remove('spin') }
  };
  requestAnimationFrame(step);
}
// Salto dentro de la pista sin corte: la misma pista entra en otro plato ya en el punto nuevo y se mezcla
function seekMix(t) {
  if (!curL) return;
  const [c, dd] = timeL(curL);
  t = Math.max(0, Math.min(dd ? dd - .5 : t, t));
  if (curL.type !== 'v' || fading || curL.el.paused || Math.abs(t - c) < 1.5) { seekL(curL, t); return }
  const out = curL, inn = freeL('v'); if (!inn) { seekL(curL, t); return }
  L.forEach(l => { if (l !== out && l !== inn && !l.base) stopL(l) });
  inn.sd = out.sd; inn.it = out.it; inn.lv = out.lv; inn.ax = out.ax; inn.eqv = out.eqv; inn.gvv = out.gvv; if (inn.ag && out.ag) inn.ag.gain.setValueAtTime(out.ag.gain.value, ac.currentTime); eqApply(inn); vocApply(inn, true); tempoApply(inn);
  inn.el.src = out.el.currentSrc || out.el.src; setVol(inn, 0); show(inn, 0);
  const go = () => { inn.el.currentTime = t; inn.el.play().catch(() => {}) };
  if (inn.el.readyState >= 1) go(); else inn.el.addEventListener('loadedmetadata', go, { once: true });
  curL = inn; fading = true;
  readyL(inn).then(() => mix(out, inn, 1.2, null));
}
function head(i, quiet) {
  $('title').textContent = list[i].name;
  $('nowbar').textContent = (list[i].folder ? list[i].folder + ' — ' : '') + list[i].name;
  if (!quiet) { stage.classList.add('show'); setTimeout(() => stage.classList.remove('show'), 3000); $('bPlay').textContent = '⏸' }
  render();
}
// ---------- Detección de ritmo (BPM) ----------
const bq = []; let bBusy = false;
async function bpmRun() {
  if (bBusy) return; bBusy = true;
  while (bq.length) {
    const cs = list[idx] ? list[idx].slot : 1; let k = bq.findIndex(it => it.slot === cs); if (k < 0) k = 0;
    const it = bq.splice(k, 1)[0];
    if (!list.includes(it) || it.bpm != null) continue;
    try { it.bpm = await bpmOf(it.file, it) } catch (e) { it.bpm = 0 }
    render(); if (list[idx] === it) ptx(side).textContent = it.name + (it.bpm ? ' · ' + it.bpm + ' BPM' : '');
    if (pending != null) pending = null;
    await new Promise(r => setTimeout(r, 30));
  }
  bBusy = false;
}
async function bpmOf(file, it) {
  if (!file || file.size > 400e6) return 0;
  const SR = 11025, oc = new OfflineAudioContext(1, 1, SR);
  const ab = await oc.decodeAudioData(await file.arrayBuffer());
  // dónde empieza y termina la parte con música (para saltar intro / outro)
  try {
    const W = Math.floor(SR / 2), nw = Math.floor(ab.length / W), e = new Float32Array(nw), eL = new Float32Array(nw), chs = [...Array(ab.numberOfChannels)].map((_, c) => ab.getChannelData(c));
    const al = 1 - Math.exp(-2 * Math.PI * 150 / SR); let lpv = 0;
    for (let w = 0; w < nw; w++) { let s = 0, sl = 0; for (let i = w * W; i < w * W + W; i++) { let v = 0; for (const d of chs) v += d[i]; v /= chs.length; lpv += al * (v - lpv); s += v * v; sl += lpv * lpv } e[w] = 10 * Math.log10(s / W + 1e-10); eL[w] = 10 * Math.log10(sl / W + 1e-10) }
    const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
    // música = volumen alto Y graves (bombo/bajo) presentes; la plática o escenas no tienen graves constantes
    const th = pct(e, .7) - 9, thL = pct(eL, .7) - 10, run = 4, dur = ab.length / SR, ok = w => e[w] >= th && eL[w] >= thL;
    let s0 = 0; for (let w = 0; w + run < nw; w++) { let g = true; for (let k = 0; k < run; k++) if (!ok(w + k)) { g = false; break } if (g) { s0 = w / 2; break } }
    let e0 = dur; for (let w = nw - 1; w - run >= 0; w--) { let g = true; for (let k = 0; k < run; k++) if (!ok(w - k)) { g = false; break } if (g) { e0 = (w + 1) / 2; break } }
    if (it) { it.ie = s0 >= 2 && s0 <= 60 ? s0 : 0; it.oe = dur - e0 >= 2 && dur - e0 <= 60 && e0 > it.ie + 20 ? e0 : 0 }
  } catch (err) {}
  const n = ab.length, ch = ab.numberOfChannels, len = Math.min(n, SR * 75), st = Math.max(0, Math.floor((n - len) / 2));
  const x = new Float32Array(len);
  for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < len; i++) x[i] += d[st + i] / ch }
  // envolvente de golpes: graves (bombo) + general
  const H = 64, F = Math.floor(len / H), a = 1 - Math.exp(-2 * Math.PI * 150 / SR);
  const eL = new Float32Array(F), eA = new Float32Array(F); let lp = 0, lp2 = 0, TL = 0, TA = 0, TH = 0; const a2 = 1 - Math.exp(-2 * Math.PI * 2500 / SR);
  for (let f = 0; f < F; f++) { let sl = 0, sa = 0; for (let i = f * H; i < f * H + H; i++) { lp += a * (x[i] - lp); lp2 += a2 * (x[i] - lp2); const hp = x[i] - lp2; TH += hp * hp; sl += lp * lp; sa += x[i] * x[i] } TL += sl; TA += sa; eL[f] = Math.log(1e-9 + sl); eA[f] = Math.log(1e-9 + sa) }
  if (it) { // volumen real de la canción (partes con música), para entrar ya nivelada
    const W2 = 2048; let se = 0, ne = 0; const wins = [];
    for (let i = 0; i + W2 <= len; i += W2) { let s = 0; for (let k = i; k < i + W2; k++) s += x[k] * x[k]; wins.push(s / W2) }
    const dbs = wins.map(v => 10 * Math.log10(v + 1e-12)).filter(v => v > -50).sort((a, b) => a - b);
    if (dbs.length > 10) { const top = dbs.slice(Math.floor(dbs.length * .3)); top.forEach(v => { se += Math.pow(10, v / 10); ne++ }); it.lu = 10 * Math.log10(se / ne) + 1 }
  }
  if (it && TA > 0) it.sp = { l: 10 * Math.log10((TL + 1e-12) / TA), h: 10 * Math.log10((TH + 1e-12) / TA) };
  const o = new Float32Array(F); let m = 0;
  for (let f = 1; f < F; f++) { o[f] = Math.max(0, eL[f] - eL[f - 1]) + .5 * Math.max(0, eA[f] - eA[f - 1]); m += o[f] }
  m /= F; for (let f = 0; f < F; f++) o[f] -= m;
  const fps = SR / H, ac = lag => { const l0 = Math.floor(lag), fr = lag - l0; let s = 0; for (let f = 0; f + l0 + 1 < F; f++) s += o[f] * (o[f + l0] * (1 - fr) + o[f + l0 + 1] * fr); return s / (F - l0) };
  let best = 0, bs = -1e9;
  for (let b = 70; b <= 180; b += .25) {
    const lag = fps * 60 / b; let s = 0; for (let k = 1; k <= 4; k++) s += ac(lag * k) / k;
    s *= Math.exp(-.5 * Math.pow(Math.log2(b / 120) / .9, 2));
    if (s > bs) { bs = s; best = b }
  }
  if (it && bs > 0) { // fase del golpe (para empatar golpe con golpe)
    const lag = fps * 60 / best; let bp = 0, bsc = -1e9;
    for (let ph = 0; ph < lag; ph++) { let s = 0; for (let k = ph; k < F; k += lag) s += o[Math.round(k)] || 0; if (s > bsc) { bsc = s; bp = ph } }
    const per = 60 / best; it.bp = per; it.bo = ((st / SR + bp * H / SR) % per + per) % per;
  }
  return bs > 0 ? Math.round(best) : 0;
}
// distancia de ritmo, contando medio tiempo y doble tiempo como compatibles
function bpmDist(a, b) { if (!a || !b) return Infinity; return Math.min(...[1, 2, .5].map(f => Math.abs(b * f - a) / a)) }
function folderPool() {
  const cs = idx >= 0 ? list[idx].slot : list[0].slot;
  let pool = list.map((it, n) => n).filter(n => list[n].slot === cs && !skipI(n) && !played.has(n) && n !== idx);
  if (!pool.length) {
    const order = [...new Set(list.filter(it => !it.old && !isBase(it)).map(it => it.slot))];
    let k = order.indexOf(cs) + 1;
    if (k >= order.length) { if (!loop) return []; k = 0 }
    const ns = order[k]; played.clear(); if (idx >= 0) played.add(idx);
    pool = list.map((it, n) => n).filter(n => list[n].slot === ns && !skipI(n) && n !== idx);
    if (!pool.length) pool = [idx];
  }
  return pool;
}
function pick() {
  if (!list.length) return -1;
  const cb = list[idx] && list[idx].bpm;
  if (rit && cb) {
    const pool = folderPool(); if (!pool.length) return -1;
    const L2 = list.length, ord = n => (n - idx + L2) % L2;
    const scored = pool.map(n => [n, bpmDist(cb, list[n].bpm)]);
    const match = scored.filter(([, d]) => d <= .04).map(([n]) => n);
    if (match.length) return shuffle ? match[Math.floor(Math.random() * match.length)] : match.sort((a, b) => ord(a) - ord(b))[0];
    const known = scored.filter(([, d]) => isFinite(d)).sort((a, b) => a[1] - b[1]);
    if (known.length) return known[0][0]; // el más cercano (o el más lejano si es el único)
    return shuffle ? pool[Math.floor(Math.random() * pool.length)] : pool.sort((a, b) => ord(a) - ord(b))[0];
  }
  if (shuffle) {
    const cs = idx >= 0 ? list[idx].slot : list[0].slot;
    let pool = list.map((it, n) => n).filter(n => list[n].slot === cs && !skipI(n) && !played.has(n) && n !== idx);
    if (!pool.length) { // carpeta terminada: pasa a la siguiente
      const order = [...new Set(list.filter(it => !it.old && !isBase(it)).map(it => it.slot))];
      let k = order.indexOf(cs) + 1;
      if (k >= order.length) { if (!loop) return -1; k = 0 }
      const ns = order[k]; played.clear();
      pool = list.map((it, n) => n).filter(n => list[n].slot === ns && !skipI(n) && n !== idx);
      if (!pool.length) pool = [idx];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }
  for (let n = idx + 1; n < list.length; n++) if (!skipI(n)) return n;
  if (!loop) return -1;
  for (let n = 0; n < list.length; n++) if (!skipI(n) || n === idx) return n;
  return -1;
}
let pending = null;
function next(fade, dur) { const n = pending != null ? pending : pick(); pending = null; if (n < 0) { stop(); return } play(n, fade, dur) }
function prev() { if (timeL(curL)[0] > 3) { seekMix(0); return } play(idx > 0 ? idx - 1 : list.length - 1, true, mixDur()) }
function stop() {
  L.forEach(stopL); curL = null; fading = false; PN.forEach((n, k) => plat(k).classList.remove('spin')); document.body.classList.remove('on');
  if (!list.length) { idx = -1; empty.style.display = ''; $('title').textContent = 'Sin video'; $('time').textContent = '0:00 / 0:00' }
  $('bPlay').textContent = '▶';
}

// Reloj: tiempo, barra y arranque de la mezcla antes del final
function tick() {
  if (!curL || fading) return;
  const [c, d] = timeL(curL);
  $('time').textContent = fmt(c) + ' / ' + fmt(d);
  if (!seeking && d) $('seek').value = c / d * 1000;
  const it = list[idx];
  if (!it || queued || !d || pausedL(curL)) return;
  if (curL.type !== 'v') return;
  const mk = trk[trkKey(it)] || {}, r = curL.el.playbackRate || 1, end = mk.co != null ? Math.min(mk.co, d) : mk.cut ? Math.max(5, d - mk.cut) : dk[curL.sd || 0].io && it.oe ? it.oe : d;
  if (!xfade) { if (end < d && c >= end) { queued = true; next(false) } return }
  // mezcla profesional: dura compases completos y arranca justo al inicio de un compás
  let mx = xfade, bar = 0;
  if (it.bp && it.bpm) { const bp = it.bp; bar = 4 * bp; const bars = Math.max(2, Math.round(xfade * r / bar)); mx = Math.min(16, bars * bar / r) }
  if ((end - c) / r <= mx + bar / r + .3 && end / r > mx * 2) {
    const n = pick();
    if (n >= 0 && list[n].yt) return; // el siguiente es YouTube: esperar a que termine este video
    queued = true; pending = n;
    let wait = 0;
    if (bar) { const pos = (c - it.bo) / bar; const nb = Math.ceil(pos + 1e-3) * bar + it.bo; wait = Math.max(0, (nb - c) / r); if ((end - c) / r - wait < mx * .8) wait = 0 }
    const go = () => { if (queued && pending === n) next(true, mx) };
    if (wait > .05) setTimeout(go, wait * 1000); else go();
  }
}
setInterval(tick, 250);
L.filter(l => l.type === 'v').forEach(l => {
  l.el.addEventListener('ended', () => { if (l === curL && !queued) { queued = true; next(false) } });
  l.el.addEventListener('error', () => { if (l === curL && l.el.getAttribute('src')) { toast('No se puede reproducir: ' + (list[idx]?.name || 'video')); setTimeout(() => next(false), 800) } });
});

// ---------- Controles ----------
$('seek').addEventListener('input', () => { seeking = true; const d = timeL(curL)[1]; if (d) $('time').textContent = fmt($('seek').value / 1000 * d) + ' / ' + fmt(d) });
$('seek').addEventListener('change', () => { const d = timeL(curL)[1]; if (d) seekMix($('seek').value / 1000 * d); seeking = false });
function toggle() {
  if (!curL) { if (list.length) play(idx < 0 ? 0 : idx, false); return }
  if (curL.type === 'v') { if (curL.el.paused) { curL.el.play(); $('bPlay').textContent = '⏸' } else { curL.el.pause(); $('bPlay').textContent = '▶' } }
  else try { if (curL.p.getPlayerState() === 1) { curL.p.pauseVideo(); $('bPlay').textContent = '▶' } else { curL.p.playVideo(); $('bPlay').textContent = '⏸' } } catch (e) {}
}
$('bPlay').onclick = toggle;
$('bNext').onclick = () => list.length && manualNext();
function manualNext() { const n = pending != null ? pending : pick(); pending = null; if (n < 0) return; play(n, true, mixDur()) }
function mixDur() { return Math.max(xfade, 6) } // cambios a mano: mezcla de al menos 6 s
$('bPrev').onclick = () => list.length && prev();
$('bShuf').onclick = () => { shuffle = !shuffle; played.clear(); if (idx >= 0) played.add(idx); sync(); save() };
$('bLoop').onclick = () => { loop = !loop; sync(); save() };
$('xf').oninput = e => { xfade = +e.target.value; $('xfo').textContent = xfade + 's'; save() };
$('vol').oninput = e => { vol = +e.target.value; if (!fading && curL) setVol(curL, vol); save() };

// ---------- Pantalla completa y salida HDMI ----------
const full = () => { const d = stage.ownerDocument, t = d === document ? stage : d.documentElement; try { d.fullscreenElement ? d.exitFullscreen() : t.requestFullscreen().catch(() => toast('Pantalla completa no disponible aquí')) } catch (e) { toast('Pantalla completa no disponible aquí') } };
let out = null;
function moveStage(fn) {
  const it = list[idx], ytCur = curL && curL.type === 'y' ? curL : null;
  const t = ytCur ? timeL(ytCur)[0] : 0, wasV = curL && curL.type === 'v' && !curL.el.paused;
  if (fading) { L.forEach(l => { if (l !== curL) stopL(l) }); show(curL, 1); setVol(curL, vol); fading = false }
  L.filter(l => l.type === 'y').forEach(l => { try { l.p && l.p.destroy() } catch (e) {} l.p = null; l.doc = null; l.host.replaceChildren() });
  fn();
  if (wasV) curL.el.play().catch(() => {});
  if (ytCur && it) { ytCur.want = it; ytLoad(ytCur, it, t).catch(() => {}) }
}
async function openOut() {
  if (out && !out.closed) { out.focus(); return }
  let feat = 'width=960,height=540';
  try { if ('getScreenDetails' in window) { const sd = await getScreenDetails(); const o = sd.screens.find(x => x !== sd.currentScreen); if (o) feat = `left=${o.availLeft},top=${o.availTop},width=${o.availWidth},height=${o.availHeight}` } } catch (e) {}
  out = window.open('', 'vdj_salida', feat + ',popup=yes' + (feat.startsWith('left') ? ',fullscreen' : ''));
  if (!out) { toast('Tu navegador bloqueó la ventana. Permite ventanas emergentes para esta página.'); return }
  const d = out.document;
  d.title = 'PARTY DJ · Salida';
  d.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
  const st = d.createElement('style');
  st.textContent = '#stage{position:fixed!important;inset:0;background:#000}#stage .nowbar,#stage .empty{display:none!important}video,.yh{position:absolute;inset:0;width:100%;height:100%}video{object-fit:contain;background:#000}.yh iframe{width:100%;height:100%;border:0}#fsb{position:fixed;top:24px;right:24px;z-index:9;padding:16px 26px;border-radius:40px;border:1px solid #fff0b8;background:linear-gradient(180deg,#fff7d6,#f2c14e 45%,#c9922a 55%,#fff0b8);color:#2a1a00;font:800 22px Montserrat,Arial,sans-serif;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.6),0 0 20px rgba(242,193,78,.6);transition:opacity .4s}#fsb.hide{opacity:0;pointer-events:none}body.idle{cursor:none}';
  d.head.append(st);
  moveStage(() => d.body.append(stage));
  $('hold').hidden = true; document.body.classList.add('tv'); $('bOut').classList.add('on'); $('bOut').textContent = '📺 Regresar video';
  d.addEventListener('dblclick', () => fb.click());
  const fb = d.createElement('button'); fb.id = 'fsb'; fb.textContent = '⛶ Pantalla completa (mejor: F11)'; const pf = new out.Function("var d=document,b=d.getElementById('fsb');try{if(d.fullscreenElement){d.exitFullscreen();return}var p=d.documentElement.requestFullscreen();p&&p.catch&&p.catch(function(){b.textContent='Presiona F11 para pantalla completa'})}catch(e){b.textContent='Presiona F11 para pantalla completa'}");
  fb.onclick = pf; d.body.append(fb);
  let wantFs = false; d.addEventListener('click', e => { if (e.target !== fb && wantFs && !d.fullscreenElement) pf() });
  let it; const wake = () => { d.body.classList.remove('idle'); if (!d.fullscreenElement) fb.classList.remove('hide'); clearTimeout(it); it = setTimeout(() => { d.body.classList.add('idle'); if (d.fullscreenElement) fb.classList.add('hide') }, 2500) };
  d.addEventListener('mousemove', wake); d.addEventListener('fullscreenchange', () => { if (d.fullscreenElement) wantFs = true; fb.textContent = d.fullscreenElement ? '✕ Salir de pantalla completa' : '⛶ Pantalla completa (mejor: F11)'; d.fullscreenElement ? fb.classList.add('hide') : fb.classList.remove('hide') }); wake();
  d.addEventListener('keydown', e => { if (e.key === 'Escape') wantFs = false; if (e.key === 'f' || e.key === 'F') fb.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code })) });
  out.addEventListener('pagehide', back);
  toast(feat.startsWith('left') ? '📺 Video en la TV · para que no se salga de pantalla completa: clic en la TV y F11' : 'Ventana de salida abierta: llévala a tu TV y presiona F11');
}
function back() {
  if (stage.ownerDocument !== document) moveStage(() => $('hold').after(stage));
  $('hold').hidden = true; document.body.classList.remove('tv'); $('bOut').classList.remove('on'); $('bOut').textContent = '📺 HDMI';
  if (out && !out.closed) { const o = out; out = null; o.close() }
  out = null;
}
$('bOut').onclick = () => out && !out.closed ? back() : openOut();
// Detección automática de pantalla externa (HDMI)
let autoTried = false;
function autoHPaint() { $('bAutoH').textContent = '📺 Auto HDMI: ' + (autoH ? 'ON' : 'OFF'); $('bAutoH').classList.toggle('on', autoH) }
$('bAutoH').onclick = () => { autoH = !autoH; autoTried = false; save(); autoHPaint(); toast(autoH ? 'Al conectar una TV o proyector, el video se pasa solo' : 'Auto HDMI apagado'); if (autoH) hdmiCheck(true) };
autoHPaint();
async function hdmiCheck(fromUser) {
  const ext = !!(window.screen && screen.isExtended);
  if (ext && autoH && !(out && !out.closed) && (fromUser || !autoTried) && list.length) {
    autoTried = true; await openOut();
    if (!out || out.closed) toast('📺 Pantalla externa detectada: toca 📺 HDMI (o permite ventanas emergentes)');
  }
  if (!ext && out && !out.closed && autoH) { back(); toast('Pantalla externa desconectada: el video regresó aquí') }
}
try { screen.addEventListener('change', () => { autoTried = false; hdmiCheck(false) }) } catch (e) {}
document.addEventListener('pointerdown', () => { if (autoH && !autoTried && window.screen && screen.isExtended && list.length && !(out && !out.closed)) hdmiCheck(false) }, true);
$('bHelp').onclick = () => { $('help').hidden = false };
$('helpClose').onclick = () => { $('help').hidden = true };
$('help').onclick = e => { if (e.target.id === 'help') $('help').hidden = true };
$('bBack').onclick = back;
addEventListener('pagehide', () => { if (out && !out.closed) out.close() });
$('bFull').onclick = () => out && !out.closed ? (out.focus(), toast('Haz doble clic en la ventana de salida para pantalla completa')) : full();
stage.addEventListener('dblclick', () => { if (stage.ownerDocument === document) full() });

document.addEventListener('keydown', e => {
  if (e.target.matches && e.target.matches('input[type=search],input[type=url]')) return;
  if (e.code === 'Space') { e.preventDefault(); toggle() }
  else if (e.key === 'n' || e.key === 'N') list.length && manualNext();
  else if (e.key === 'p' || e.key === 'P') list.length && prev();
  else if (e.key === 'f' || e.key === 'F') full();
  else if (e.key === 'ArrowRight') seekMix(timeL(curL)[0] + 10);
  else if (e.key === 'ArrowLeft') seekMix(timeL(curL)[0] - 10);
});


// ---------- Controlador DJ (MIDI) con modo Aprender ----------
{
  const ACT = [
    ['g', 'play', '⏯ Play / Pausa', 'btn'], ['g', 'next', '⏭ Siguiente (mezcla)', 'btn'], ['g', 'prev', '⏮ Anterior', 'btn'],
    ['g', 'jog', '🌀 Jog: adelantar / regresar', 'rel'], ['g', 'shuf', '🔀 Aleatorio', 'btn'], ['g', 'rit', '🥁 Ritmo', 'btn'], ['g', 'auto', '🎚️ Auto volumen', 'btn'],
    ['g', 'vol', '🔊 Volumen general', 'abs'], ['g', 'xf', '⏱ Duración de la mezcla', 'abs'], ['g', 'cross', '↔️ Crossfader: hacia A = Plato A · hacia B = Plato B', 'abs'], ['g', 'brw', '🔎 Perilla navegar: buscar canción', 'rel'], ['g', 'brwp', '🔎 Presionar navegar: abrir plato / poner la canción', 'btn'], ['g', 'brwb', '🔎 Regresar a elegir plato (Shift + presionar)', 'btn']
  ];
  ACT.push(['c', 'cgv', 'Volumen del plato (fader de canal)', 'abs'], ['c', 'cflt', 'Filtro: izquierda solo voz · derecha quitar voz', 'abs'], ['c', 'ctp', 'Velocidad', 'abs'], ['c', 'ceqL', 'Graves', 'abs'], ['c', 'ceqM', 'Medios', 'abs'], ['c', 'ceqH', 'Agudos', 'abs']);
  PN.forEach((n, d) => ACT.push(
    ['p' + d, 'pp' + d, '⏯ Play / Pausa', 'btn'], ['p' + d, 'cu' + d, '⏮ Cue: regresar al inicio', 'btn'], ['p' + d, 'nx' + d, '⏭ Load: siguiente canción del plato', 'btn'], ['p' + d, 'jg' + d, '🌀 Jog: adelantar / regresar', 'rel'], ['p' + d, 'flt' + d, 'Filtro: izq. solo voz · der. quitar voz', 'abs'],
    ['p' + d, 'gv' + d, 'Volumen', 'abs'], ['p' + d, 'vr' + d, 'Quitar voz', 'abs'], ['p' + d, 'vo' + d, 'Solo voz', 'abs'], ['p' + d, 'tp' + d, 'Velocidad', 'abs'],
    ['p' + d, 'eqL' + d, 'Graves', 'abs'], ['p' + d, 'eqM' + d, 'Medios', 'abs'], ['p' + d, 'eqH' + d, 'Agudos', 'abs']));
  const GRP = { g: 'General', c: 'Plato que está sonando', p0: 'Plato A (lado izquierdo)', p1: 'Plato B (lado derecho)', p2: 'Plato C (virtual)' };
  // Controladores configurados de fábrica (nombre del dispositivo → señal → función)
  const PRESETS = [
    { name: 'Roland DJ-202', re: /DJ-?202/i, map: (() => { const m = {}; [0, 1].forEach(o => {
        // lado izquierdo (canal 1) → Plato A · lado derecho (canal 2) → Plato B
        m['n:' + o + ':0'] = 'pp' + o; m['n:' + o + ':1'] = 'cu' + o; m['n:' + o + ':2'] = 'rit';
        m['c:' + o + ':9'] = 'tp' + o; m['c:' + o + ':31'] = 'eqL' + o; m['c:' + o + ':30'] = 'eqM' + o; m['c:' + o + ':29'] = 'eqH' + o;
        m['c:' + o + ':26'] = 'flt' + o; m['c:' + o + ':28'] = 'gv' + o; m['c:' + o + ':6'] = 'jg' + o; m['c:' + o + ':33'] = 'jg' + o; m['c:' + o + ':34'] = 'jg' + o });
      m['n:15:2'] = 'nx0'; m['n:15:3'] = 'nx1'; m['c:15:8'] = 'cross'; m['c:15:0'] = 'brw'; m['n:15:6'] = 'brwp'; m['n:15:65'] = 'brwp'; m['n:15:7'] = 'brwb'; m['n:15:66'] = 'brwb'; return m })() },
    { name: 'Pioneer DDJ', re: /DDJ|Pioneer|AlphaTheta/i, map: (() => { const m = {}; [0, 1].forEach(o => {
        m['n:' + o + ':11'] = 'pp' + o; m['n:' + o + ':12'] = 'cu' + o; m['n:' + o + ':88'] = 'rit';
        m['c:' + o + ':0'] = 'tp' + o; m['c:' + o + ':7'] = 'eqH' + o; m['c:' + o + ':11'] = 'eqM' + o; m['c:' + o + ':15'] = 'eqL' + o;
        m['c:' + o + ':19'] = 'gv' + o; m['c:' + o + ':33'] = 'jg' + o; m['c:' + o + ':34'] = 'jg' + o });
      m['c:6:23'] = 'flt0'; m['c:6:24'] = 'flt1'; m['n:6:70'] = 'nx0'; m['n:6:71'] = 'nx1'; m['c:6:31'] = 'cross'; return m })() }
  ];
  let preset = null;
  let map = {}; try { map = JSON.parse(localStorage.getItem('vdj_midi') || '{}') } catch (e) {}
  const saveMap = () => { try { localStorage.setItem('vdj_midi', JSON.stringify(map)) } catch (e) {} };
  let access = null, learn = null, lastVal = {}, relMode = {}, jogAcc = 0, jogT, lastKey = null, wiz = null;
  let on = false; try { on = localStorage.getItem('vdj_midi_on') === '1' } catch (e) {}
  const WIZ = [['play', 'Presiona PLAY'], ['next', 'Presiona el botón que quieras para SIGUIENTE (por ejemplo LOAD)'], ['jog', 'Gira la RUEDA (jog)'], ['ctp', 'Mueve el fader de TEMPO'], ['ceqH', 'Gira la perilla de AGUDOS (HI)'], ['ceqM', 'Gira la perilla de MEDIOS (MID)'], ['ceqL', 'Gira la perilla de GRAVES (LOW)'], ['cflt', 'Gira la perilla de FILTRO'], ['cgv', 'Mueve el fader de VOLUMEN del canal']];
  function wizStep() {
    if (!wiz) return;
    if (wiz.i >= WIZ.length) { wiz = null; learn = null; $('midiWiz').hidden = true; toast('¡Listo! Tu controlador quedó configurado'); paint(); return }
    learn = WIZ[wiz.i][0]; $('midiWiz').hidden = false;
    $('midiWizT').textContent = `Paso ${wiz.i + 1} de ${WIZ.length}: ${WIZ[wiz.i][1]}`;
  }
  function onBtn() { const b = $('bMidi'); b.classList.toggle('on', on); b.textContent = on ? '🎛️ Controlador: ON' : '🎛️ Controlador: OFF' }
  const keyName = k => { const [t, c, n] = k.split(':'); return (t === 'n' ? 'Botón ' : 'Control ') + n + ' · canal ' + (+c + 1) };
  const band = (d, from, to, v) => { const box = $('eqb' + PN[d]); [...box.querySelectorAll('input')].slice(from, to).forEach(s => { s.value = v; s.dispatchEvent(new Event('input')) }) };
  const setRange = (id, f) => { const el = $(id); el.value = +el.min + f * (+el.max - +el.min); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')) };
  let fromHw = true;
  let xSide = null;
  function deckNext(d) { // siguiente canción de ese plato
    const its = list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old); if (!its.length) return;
    const cur = list[idx] && list[idx].slot === d + 1 ? idx : -1;
    const nx = cur >= 0 ? (its.find(([, i]) => i > cur) || its[0]) : (its.find(([, i]) => !played.has(i)) || its[0]);
    play(nx[1], true, mixDur());
  }
  // perilla navegar en 2 niveles: 1) elegir plato (A·B·C) · 2) elegir canción de su lista
  let brLvl = 0, brD = 0, brSel = -1, brT = -1e9;
  const brPaint = () => { PN.forEach((n, d) => $('dkt' + n).classList.toggle('brs', brLvl === 0 && d === brD && performance.now() - brT < 15000)); document.querySelectorAll('.dkl li.brs').forEach(li => li.classList.remove('brs'));
    if (brLvl === 1 && brSel >= 0) { const li = $('dkl' + PN[brD]).querySelector(`li[data-i="${brSel}"]`); if (li) { li.classList.add('brs'); li.scrollIntoView({ block: 'nearest' }) } } };
  const deckItems = d => list.map((it, i) => [it, i]).filter(([it]) => it.slot === d + 1 && !it.old).map(([, i]) => i);
  function browse(n) {
    brT = performance.now(); const dir = n > 0 ? 1 : -1;
    if (brLvl === 0) { brD = (brD + dir + 3) % 3; closeLists(); toast('🔎 Plato ' + PN[brD] + ' · presiona la perilla para abrir sus canciones'); brPaint(); return }
    const its = deckItems(brD); if (!its.length) { brLvl = 0; brPaint(); return }
    let p = its.indexOf(brSel); if (p < 0) p = Math.max(0, its.indexOf(idx));
    p += dir; if (p < 0) { brLvl = 0; closeLists(); toast('⬅ Regresaste a elegir plato'); brPaint(); return }
    brSel = its[Math.min(its.length - 1, p)]; brPaint();
  }
  function brPush() {
    brT = performance.now();
    if (brLvl === 0) { if (!deckItems(brD).length) { toast('Plato ' + PN[brD] + ' sin canciones: carga una carpeta'); return }
      closeLists(); $('dkl' + PN[brD]).hidden = false; dkTxt(); listPos(); brLvl = 1; const its = deckItems(brD); brSel = its.includes(idx) ? idx : its[0]; brPaint(); return }
    brPlay();
  }
  function brPlay() { if (brLvl !== 1 || brSel < 0 || performance.now() - brT > 20000) return false; const i = brSel; brLvl = 0; brSel = -1; closeLists(); brPaint(); if (baseD === brD) baseLoad(list[i]); else play(i, !!curL, mixDur()); return true }
  function brBack() { brLvl = 0; brSel = -1; closeLists(); brPaint() }
  setInterval(() => { if (performance.now() - brT > 20000 && (brLvl || brSel >= 0)) { brLvl = 0; brSel = -1; brPaint() } else brPaint() }, 3000);
  // Jog como en Serato: giro corto = empujar/frenar el ritmo un instante · giro largo = adelantar/regresar con mezcla suave
  let jogBase = null, jogBend;
  function jogMove(v) {
    if (!curL || curL.type !== 'v' || curL.el.paused) return;
    jogAcc += v; clearTimeout(jogT);
    const el = curL.el; if (jogBase == null) jogBase = el.playbackRate || 1;
    el.playbackRate = jogBase * (1 + Math.max(-.12, Math.min(.12, jogAcc * .012)));
    jogT = setTimeout(() => {
      const big = Math.abs(jogAcc) >= 24, amt = jogAcc; jogAcc = 0;
      if (curL && curL.el === el) el.playbackRate = jogBase; jogBase = null;
      if (big && curL) seekMix(timeL(curL)[0] + amt * .25);
    }, 180);
  }
  function flt(d, v) { if (v >= .42 && v <= .58) { kSet(d, 'vr', 0); kSet(d, 'vo', 0) } else if (v > .5) kSet(d, 'vr', (v - .58) / .42); else kSet(d, 'vo', (.42 - v) / .42) }
  function run(a, v) { // v: 0..1 (abs), +/-n (rel), 1 (btn)
    const pm = /^(pp|cu|nx|jg|flt)(\d)$/.exec(a);
    if (pm) { const d = +pm[2], k = pm[1];
      if (k === 'pp') $('dkp' + PN[d]).click();
      else if (k === 'nx') { if (!brPlay()) deckNext(d) }
      else if (k === 'cu') { if (curL && side === d) seekMix(dk[d].io && list[idx] && list[idx].ie ? list[idx].ie : 0); else $('dkp' + PN[d]).click() }
      else if (k === 'flt') flt(d, v);
      else if (k === 'jg') { if (!curL || side !== d) return; jogMove(v) }
      return;
    }
    if (a === 'cross') { // crossfader: llevarlo a un lado cambia a ese plato con mezcla
      const tgt = v <= .12 ? 0 : v >= .88 ? 1 : null; if (tgt == null) { if (v > .3 && v < .7) xSide = null; return }
      if (tgt === xSide) return; xSide = tgt;
      if (!(curL && side === tgt && !pausedL(curL))) { const it = list.findIndex(x => x.slot === tgt + 1 && !x.old); if (it >= 0) $('dkp' + PN[tgt]).click() }
      return;
    }
    if (a[0] === 'c' && a !== 'cflt' && ACT.some(x => x[1] === a && x[0] === 'c')) a = a.slice(1) + side;
    else if (a === 'cflt') { const d = side; if (v >= .42 && v <= .58) { kSet(d, 'vr', 0); kSet(d, 'vo', 0) } else if (v > .5) kSet(d, 'vr', (v - .58) / .42); else kSet(d, 'vo', (.42 - v) / .42); return }
    if (a === 'brw') { browse(v); return } if (a === 'brwp') { brPush(); return } if (a === 'brwb') { brBack(); return }
    if (a === 'play') $('bPlay').click(); else if (a === 'next') $('bNext').click(); else if (a === 'prev') $('bPrev').click();
    else if (a === 'shuf') $('bShuf').click(); else if (a === 'rit') $('bRit').click(); else if (a === 'auto') $('bAuto').click();
    else if (a === 'vol') setRange('vol', v); else if (a === 'xf') setRange('xf', v);
    else if (a === 'jog') jogMove(v);
    else { const d = +a.slice(-1), k = a.slice(0, -1);
      if (k === 'vr' || k === 'vo') kSet(d, k, v); else if (k === 'gv') kSet(d, 'gv', v); else if (k === 'tp') kSet(d, 'tp', a.startsWith('tp') && fromHw ? (v >= .45 && v <= .55 ? 1 : 1 + (v - .5) * .16) : .5 + v);
      else { const db = Math.round(-12 + v * 24); if (k === 'eqL') band(d, 0, 4, db); else if (k === 'eqM') band(d, 4, 7, db); else band(d, 7, 10, db) } }
  }
  const mon = [];
  function onMsg(e) {
    const [st, n, val = 0] = e.data, t = st & 0xF0, ch = st & 0x0F;
    if (t !== 0x90 && t !== 0x80 && t !== 0xB0) return;
    const key = (t === 0xB0 ? 'c' : 'n') + ':' + ch + ':' + n;
    // monitor de señales
    const b = $('bMidi'); b.classList.add('sig'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('sig'), 120);
    const act = Object.keys(map).find(x => map[x] === key) || (preset && preset.map[key]);
    mon.unshift(keyName(key) + ' = ' + val + (act ? '  →  ' + ((ACT.find(x => x[1] === act) || [])[2] || act) + (/\d$/.test(act) ? ' (Plato ' + PN[+act.slice(-1)] + ')' : '') : '  →  sin asignar')); mon.length = Math.min(mon.length, 8);
    if (!$('midi').hidden) $('midiMon').textContent = mon.join('\n');
    if (learn) {
      if (t === 0x80 || (t === 0x90 && val === 0)) return;
      const lk = (ACT.find(x => x[1] === learn) || [])[3];
      if (lk !== 'btn' && t !== 0xB0) return; // perillas y jog: solo controles giratorios
      if (lastKey && lastKey.k === key && performance.now() - lastKey.t < 700) return; // mismo control que el paso anterior
      if (wiz && wiz.used.has(key)) return; // en la configuración rápida, cada control se usa una sola vez
      lastKey = { k: key, t: performance.now() };
      Object.keys(map).forEach(a => { if (map[a] === key) delete map[a] });
      map[learn] = key; saveMap(); toast('Asignado: ' + keyName(key)); learn = null; if (wiz) wiz.used.add(key);
      if (wiz) { wiz.i++; wizStep() } paint(); return;
    }
    if (!on) return;
    const a = Object.keys(map).find(x => map[x] === key) || (preset && preset.map[key]); if (!a) return;
    const kind = (ACT.find(x => x[1] === a) || [])[3];
    if (kind === 'btn') { const prev = lastVal[key] || 0; lastVal[key] = t === 0x80 ? 0 : val; if ((t === 0x90 && val > 0) || (t === 0xB0 && val >= 64 && prev < 64)) run(a, 1) }
    else if (kind === 'rel') { if (t === 0xB0) { if (!(key in relMode)) relMode[key] = val >= 40 && val <= 88 ? 'c' : 't'; run(a, relMode[key] === 'c' ? val - 64 : val < 64 ? val : val - 128) } }
    else if (t === 0xB0) run(a, val / 127);
  }
  function hook() {
    if (!access) return; preset = null;
    const names = [];
    access.inputs.forEach(i => { i.onmidimessage = onMsg; names.push(i.name); const p = PRESETS.find(p => p.re.test(i.name || '')); if (p) preset = p });
    paint();
    const sig = names.join('|');
    if (on && names.length && sig !== hook.sig) toast(preset ? '🎛️ ' + names[0] + ' conectado y listo' : '🎛️ ' + names[0] + ' conectado. Toca ⚙️ → Configuración rápida (1 minuto)');
    hook.sig = sig;
  }
  async function connect(ask) {
    if (access) return true;
    if (!navigator.requestMIDIAccess) { if (ask) toast('Tu navegador no acepta controladores. Usa Chrome o Edge en PC.'); return false }
    try { access = await navigator.requestMIDIAccess(); access.onstatechange = hook; hook(); return true }
    catch (e) { if (ask) toast('No se pudo conectar el controlador. Revisa que diste permiso.'); return false }
  }
  function paint() {
    const devs = access ? [...access.inputs.values()].map(i => i.name) : [];
    $('midiDev').textContent = !access ? 'Conecta tu controlador por USB y presiona Conectar.' : devs.length ? '✅ Conectado: ' + devs.join(', ') + (preset ? ' · Ya viene configurado: lado izquierdo = Plato A, lado derecho = Plato B (Play, Cue, Load, Sync, Tempo, EQ, Filtro, fader de canal y jog) y el crossfader cambia entre A y B. El Plato C es virtual. Puedes cambiar cualquier control con Aprender.' : ' · Asigna tus controles con Aprender.') : '⚠️ No veo ningún controlador. Conéctalo por USB.';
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
PN.forEach((n, d) => { const b = $('aeq' + n); if (!b) return; const paint = () => { b.classList.toggle('on', !!aeq[d]); b.textContent = '🪄 Auto EQ' + (aeq[d] ? '' : ': OFF') }; paint();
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
  const openAcc = () => window.open('cuenta.html', '_blank');
  acc.onclick = openAcc; $('lockPay').onclick = openAcc;
  paint(); setInterval(paint, 30000);
  window.addEventListener('storage', e => { if (e.key === 'pdj_sub' || e.key === 'pdj_sim') paint() });
  window.addEventListener('focus', paint);
  if (PDJ.ready && navigator.onLine) setTimeout(() => PDJ.refresh().then(paint).catch(() => {}), 2500);
})();

// ---------- Instalar en mi PC ----------
(() => {
  let ev = null; const b = $('bInst');
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const paint = () => { if (installed()) { b.textContent = '✔ Instalada'; b.disabled = true } };
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ev = e });
  window.addEventListener('appinstalled', () => { toast('✔ PARTY DJ quedó instalada en tu PC'); b.textContent = '✔ Instalada'; b.disabled = true });
  b.onclick = async () => { if (ev) { ev.prompt(); const r = await ev.userChoice.catch(() => null); ev = null; if (r && r.outcome === 'accepted') paint() } else $('inst').hidden = false };
  $('instClose').onclick = () => { $('inst').hidden = true }; $('inst').onclick = e => { if (e.target.id === 'inst') $('inst').hidden = true };
  paint();
})();
window.__pdj = () => ({ list, curL, idx, L, fading, side });
}
