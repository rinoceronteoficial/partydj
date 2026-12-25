// ===== MOTOR DE PARTY DJ =====
// 1) Reloj que no se congela al minimizar  2) Lectura ligera: solo el audio del video
// 3) Análisis (BPM, golpes, compás, volumen, inicio/fin) fuera de la pantalla para no trabar  4) Memoria de análisis
(function (root) {
'use strict';

// ---------- Análisis (corre en un hilo aparte) ----------
// x: audio mono · SR: muestras por segundo. Regresa ritmo, golpes, compás, volumen y dónde empieza/termina la música
function analizar(x, SR) {
  const N = 512, H = 110, fps = SR / H, F = Math.max(0, Math.floor((x.length - N) / H)), R = { bpm: 0 };
  // --- volumen, balance e inicio/fin de la música
  (function () {
    const W = Math.floor(SR / 2), nw = Math.floor(x.length / W); if (nw < 6) return;
    const e = new Float32Array(nw), eL = new Float32Array(nw), al = 1 - Math.exp(-2 * Math.PI * 150 / SR), ah = 1 - Math.exp(-2 * Math.PI * 2500 / SR);
    let lp = 0, lh = 0, TA = 0, TL = 0, TH = 0;
    for (let w = 0; w < nw; w++) { let s = 0, sl = 0; for (let i = w * W; i < w * W + W; i++) { const v = x[i]; lp += al * (v - lp); lh += ah * (v - lh); const hp = v - lh; s += v * v; sl += lp * lp; TH += hp * hp } TA += s; TL += sl; e[w] = 10 * Math.log10(s / W + 1e-10); eL[w] = 10 * Math.log10(sl / W + 1e-10) }
    const srt = a => Float32Array.from(a).sort(), pe = srt(e), pl = srt(eL), q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
    { const sm = a => a.map((_, i) => { let s = 0, c = 0; for (let k = i - 1; k <= i + 2; k++) if (k >= 0 && k < nw) { s += a[k]; c++ } return s / c }); e.set(sm(e)); eL.set(sm(eL)) }
    const th = q(pe, .55) - 4.5, thL = q(pl, .55) - 7, run = 4, dur = x.length / SR, ok = w => e[w] >= th && eL[w] >= thL;
    let s0 = 0, e0 = dur;
    for (let w = 0; w + run < nw; w++) { let g = true; for (let k = 0; k < run; k++) if (!ok(w + k)) { g = false; break } if (g) { s0 = w / 2; break } }
    for (let w = nw - 1; w - run >= 0; w--) { let g = true; for (let k = 0; k < run; k++) if (!ok(w - k)) { g = false; break } if (g) { e0 = (w + 1) / 2; break } }
    R.ie = s0 >= 2 && s0 <= 90 ? s0 : 0; R.oe = dur - e0 >= 2 && dur - e0 <= 90 && e0 > R.ie + 20 ? e0 : 0;
    let se = 0, ne = 0; for (let k = Math.floor(nw * .3); k < nw; k++) if (pe[k] > -50) { se += Math.pow(10, pe[k] / 10); ne++ }
    if (ne) R.lu = 10 * Math.log10(se / ne) + 1;
    if (TA > 0) R.sp = { l: 10 * Math.log10((TL + 1e-12) / TA), h: 10 * Math.log10((TH + 1e-12) / TA) };
    // silencio real al inicio y al final
    const top = q(pe, .9); let a = 0, b = nw - 1; while (a < nw && e[a] < top - 40) a++; while (b > a && e[b] < top - 40) b--;
    R.s0 = a / 2; R.s1 = Math.min(dur, (b + 1) / 2);
  })();
  if (F < fps * 12) return R;
  // --- espectro por bandas
  const cs = new Float32Array(N / 2), sn = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N);
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N) }
  for (let i = 0, j = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); rev[i] = j; let b = N >> 1; while (j & b) { j ^= b; b >>= 1 } j |= b }
  const NB = 22, edge = new Uint16Array(NB + 1); { let prev = 1; for (let b = 0; b <= NB; b++) { let v = Math.round(30 * Math.pow(5200 / 30, b / NB) * N / SR); if (b === 0) v = 1; if (v <= prev && b) v = prev + 1; edge[b] = v; prev = v } if (edge[NB] > N / 2) edge[NB] = N / 2 }
  const re = new Float32Array(N), im = new Float32Array(N), S = new Float32Array(F * NB);
  for (let f = 0; f < F; f++) {
    const o = f * H; for (let i = 0; i < N; i++) { const r = rev[i]; re[i] = x[o + r] * win[r]; im[i] = 0 }
    for (let sz = 2; sz <= N; sz <<= 1) { const h = sz >> 1, st = N / sz; for (let i = 0; i < N; i += sz) for (let j = 0, k = 0; j < h; j++, k += st) { const a = i + j, b = a + h, c = cs[k], s = -sn[k], tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti } }
    for (let b = 0; b < NB; b++) { let s = 0; for (let k = edge[b]; k < edge[b + 1]; k++) s += re[k] * re[k] + im[k] * im[k]; S[f * NB + b] = Math.log(1 + 60 * Math.sqrt(s / Math.max(1, edge[b + 1] - edge[b]))) }
  }
  // --- golpes: cuánto sube cada banda
  const fl = [new Float32Array(F), new Float32Array(F), new Float32Array(F)], env = new Float32Array(F), hz = b => edge[b] * SR / N;
  for (let b = 0; b < NB; b++) { const g = hz(b) < 170 ? 0 : hz(b) < 1500 ? 1 : 2; let m = 1e-6; const t = new Float32Array(F); for (let f = 2; f < F; f++) { const d = S[f * NB + b] - Math.max(S[(f - 1) * NB + b], S[(f - 2) * NB + b]); if (d > 0) { t[f] = d; m += d } } m /= F; for (let f = 0; f < F; f++) fl[g][f] += Math.min(t[f] / m, 60) }
  const cnt = [0, 0, 0]; for (let b = 0; b < NB; b++) cnt[hz(b) < 170 ? 0 : hz(b) < 1500 ? 1 : 2]++;
  for (let g = 0; g < 3; g++) for (let f = 0; f < F; f++) fl[g][f] /= Math.max(1, cnt[g]);
  const flat = (a) => { const o = new Float32Array(F), w = Math.round(fps * .5); let s = 0; const c = new Float64Array(F + 1); for (let i = 0; i < F; i++) { s += a[i]; c[i + 1] = s } let v = 0; for (let i = 0; i < F; i++) { const p = Math.max(0, i - w), q = Math.min(F, i + w); o[i] = Math.max(0, a[i] - (c[q] - c[p]) / (q - p)); v += o[i] * o[i] } v = Math.sqrt(v / F) || 1; for (let i = 0; i < F; i++) o[i] /= v; return o };
  const E = fl.map(flat); for (let f = 0; f < F; f++) env[f] = 1.1 * E[0][f] + .9 * E[1][f] + .8 * E[2][f];
  const sm = a => { const o = new Float32Array(F); for (let i = 2; i < F - 2; i++) o[i] = .12 * a[i - 2] + .24 * a[i - 1] + .28 * a[i] + .24 * a[i + 1] + .12 * a[i + 2]; return o };
  const en = sm(env), enL = sm(E[0]);
  // --- repetición por ventanas en toda la canción (no solo el centro)
  const ML = Math.ceil(fps * 4.6), WL = Math.round(fps * 11), acf = sig => {
    const tot = new Float64Array(ML + 1); let nW = 0;
    const step = Math.max(Math.round(fps * 5.5), Math.floor((F - WL - ML) / 26));
    for (let s = 0; s + WL + ML < F || s === 0; s += step) {
      const L = Math.min(WL, F - s - 1); let mu = 0; const to = Math.min(F, s + L + ML); for (let i = s; i < to; i++) mu += sig[i]; mu /= (to - s);
      let e0 = 0; for (let i = s; i < s + L; i++) { const v = sig[i] - mu; e0 += v * v } if (e0 < 1e-3) continue; nW++;
      for (let l = 0; l <= ML; l++) { let c = 0; const lim = Math.min(s + L, F - l); for (let i = s; i < lim; i++) c += (sig[i] - mu) * (sig[i + l] - mu); tot[l] += c / e0 }
    }
    for (let l = 0; l <= ML; l++) tot[l] /= Math.max(1, nW); return tot };
  const A = acf(en), AL = acf(enL), at = (a, l) => { const i = Math.floor(l), r = l - i; return i + 1 > ML ? 0 : a[i] * (1 - r) + a[i + 1] * r }, pk = (a, l) => Math.max(at(a, l - 1), at(a, l), at(a, l + 1));
  const cand = []; let bs = -1e9, bT = 0;
  for (let b = 58; b <= 200; b += .25) {
    const T = fps * 60 / b, s = .30 * pk(A, T) + .28 * pk(A, 2 * T) + .30 * pk(A, 4 * T) + .10 * (4 * T * 2 < ML ? pk(A, 8 * T) : pk(A, 4 * T)) + .18 * pk(AL, 2 * T) + .22 * pk(AL, 4 * T) + .12 * pk(AL, T);
    const p = Math.exp(-.5 * Math.pow(Math.log2(b / 113) / .52, 2)); cand.push([b, s, s * (.25 + p)]);
    if (s * (.25 + p) > bs) { bs = s * (.25 + p); bT = b }
  }
  if (!(bs > .02)) return R;
  // --- sigue los golpes uno por uno
  const track = b0 => {
    const T = fps * 60 / b0, D = new Float32Array(F), P = new Int32Array(F).fill(-1), lo = Math.round(T * .6), hi = Math.round(T * 1.6), pen = new Float32Array(hi + 1); for (let d = lo; d <= hi; d++) pen[d] = -320 * Math.pow(Math.log(d / T), 2);
    for (let f = 0; f < F; f++) { let bv = 0, bp = -1; for (let d = lo; d <= hi && f - d >= 0; d++) { const v = D[f - d] + pen[d]; if (v > bv) { bv = v; bp = f - d } } D[f] = en[f] + bv; P[f] = bp }
    let e = F - 1, m = -1; for (let f = Math.max(0, F - hi); f < F; f++) if (D[f] > m) { m = D[f]; e = f }
    const bt = []; while (e >= 0) { bt.push(e); e = P[e] } return bt.reverse() };
  const fine = f => { if (f < 1 || f >= F - 1) return f; const a = en[f - 1], b = en[f], c = en[f + 1], d = a - 2 * b + c; return Math.abs(d) < 1e-6 ? f : f + Math.max(-.5, Math.min(.5, .5 * (a - c) / d)) };
  const OFF = (N * .5 + H * .4) / SR; // centro de la ventana
  let bt = track(bT).map(f => fine(f)); if (bt.length < 16) return R;
  // periodo exacto: recta sobre los golpes, quitando los que no cuadran
  const n = bt.length, dif = []; for (let i = 8; i < n; i++) dif.push((bt[i] - bt[i - 8]) / 8); dif.sort((a, b) => a - b); let per = dif[dif.length >> 1], a0 = 0, good = 0;
  const rate = (p, a) => { let s = 0, c = 0; for (let t = a; t < F - 1; t += p) if (t >= 1) { s += at2(en, t); c++ } return s / Math.max(1, c) }, at2 = (g, t) => { const i = Math.floor(t), r = t - i; return g[i] * (1 - r) + g[i + 1] * r };
  { // rejilla fija: busca el periodo que mejor cae en los golpes de TODA la canción
    let best = [-1, per, 0]; const seg = (pr, wid, ste, phs) => { for (let p = pr - wid; p <= pr + wid + 1e-9; p += ste) for (let q = 0; q < p; q += phs) { const s = rate(p, q); if (s > best[0]) best = [s, p, q] } };
    const drift = 1 / (F / per); // 1 cuadro de error al final de la canción
    seg(per, Math.max(.12, drift * 6), Math.max(.004, drift * 1.2), 1.5); const p1 = best[1], q1 = best[2];
    for (let p = p1 - drift * 1.5; p <= p1 + drift * 1.5; p += drift * .2) for (let q = q1 - 3; q <= q1 + 3; q += .3) { const s = rate(p, ((q % p) + p) % p); if (s > best[0]) best = [s, p, ((q % p) + p) % p] }
    // ¿la rejilla se sostiene en toda la canción? se revisa por tramos
    const P0 = best[1], Q0 = best[2], NS = 10; let okS = 0, nS = 0; const lim = Math.max(2.2, P0 * .045);
    for (let k = 0; k < NS; k++) { const a = Math.floor(F * k / NS), b = Math.floor(F * (k + 1) / NS); let bv = -1, bo2 = 0, zv = 0; const t0 = Q0 + Math.ceil((a - Q0) / P0) * P0;
      for (let o = -P0 / 5; o <= P0 / 5; o += .5) { let v = 0, c = 0; for (let t = t0 + o; t < b - 1; t += P0) if (t >= 1) { v += at2(en, t); c++ } v /= Math.max(1, c); if (v > bv) { bv = v; bo2 = o } } let mu = 0; for (let f = a; f < b; f++) mu += en[f]; mu /= (b - a); if (bv > mu * 1.5) { nS++; if (Math.abs(bo2) <= lim) okS++ } }
    good = nS ? okS / nS : 0; if (nS >= 4 && good >= .85) { per = P0; a0 = Q0 } else good = Math.min(good, .7);
  }
  const fixed = good >= .85; R.bpm = 60 * fps / per; R.fix = fixed; R.conf = Math.round(100 * good) / 100;
  // golpe real y no contratiempo: ahí caen bombo y tarola (los impactos más fuertes)
  const raw = new Float32Array(F), lin = new Float32Array(F * NB); for (let i = 0; i < lin.length; i++) lin[i] = Math.exp(S[i]) - 1;
  for (const [g, w] of [[0, 2.0], [1, .4], [2, .8]]) { const t = new Float32Array(F); let m = 1e-9; for (let b = 0; b < NB; b++) if ((hz(b) < 170 ? 0 : hz(b) < 1500 ? 1 : 2) === g) for (let f = 2; f < F; f++) { const d = lin[f * NB + b] - Math.max(lin[(f - 1) * NB + b], lin[(f - 2) * NB + b]); if (d > 0) { t[f] += d; m += d } } m /= F; for (let f = 0; f < F; f++) raw[f] += w * Math.min(40, t[f] / m) }
  const imp = (list) => { let s = 0, c = 0; for (const t of list) { const f = Math.round(t); if (f > 1 && f < F - 2) { const v = Math.max(raw[f - 1], raw[f], raw[f + 1]); s += v * v; c++ } } return s / Math.max(1, c) };
  if (fixed) { const g = o => { const l = []; for (let t = o; t < F; t += per) l.push(t); return l }, h = (a0 + per / 2) % per; if (imp(g(h)) > imp(g(a0)) * 1.12) a0 = h }
  else { const h = bt.slice(0, -1).map((t, i) => (t + bt[i + 1]) / 2); if (imp(h) > imp(bt) * 1.12) bt = h }
  let beats; if (fixed) { R.per = per / fps; R.a = a0 / fps + OFF; beats = []; for (let t = a0; t < F; t += per) beats.push(t) } else { R.per = per / fps; beats = bt; R.b = bt.map(t => Math.round((t / fps + OFF) * 1000) / 1000) }
  // --- primer golpe del compás: bombo/bajo y cambios de acorde caen en el 1
  {
    const M = 4096, cs2 = new Float32Array(M / 2), sn2 = new Float32Array(M / 2), r2 = new Uint16Array(M), w2 = new Float32Array(M), a2 = new Float32Array(M), b2 = new Float32Array(M), nb = beats.length;
    for (let i = 0; i < M / 2; i++) { cs2[i] = Math.cos(2 * Math.PI * i / M); sn2[i] = Math.sin(2 * Math.PI * i / M) } for (let i = 0, j = 0; i < M; i++) { w2[i] = .5 - .5 * Math.cos(2 * Math.PI * i / M); r2[i] = j; let b = M >> 1; while (j & b) { j ^= b; b >>= 1 } j |= b }
    const lo = Math.ceil(70 * M / SR), hi = Math.floor(1300 * M / SR), pc = new Uint8Array(hi + 1); for (let k = lo; k <= hi; k++) pc[k] = ((Math.round(12 * Math.log2(k * SR / M / 440)) % 12) + 12) % 12;
    const C = []; for (let i = 0; i < nb; i++) { const o = Math.max(0, Math.min(x.length - M, Math.round((beats[i] * H) + N / 2 + .04 * SR))); for (let q = 0; q < M; q++) { const r = r2[q]; a2[q] = x[o + r] * w2[r]; b2[q] = 0 }
      for (let sz = 2; sz <= M; sz <<= 1) { const h = sz >> 1, st = M / sz; for (let q = 0; q < M; q += sz) for (let j = 0, k = 0; j < h; j++, k += st) { const a = q + j, b = a + h, c = cs2[k], s = -sn2[k], tr = a2[b] * c - b2[b] * s, ti = a2[b] * s + b2[b] * c; a2[b] = a2[a] - tr; b2[b] = b2[a] - ti; a2[a] += tr; b2[a] += ti } }
      const v = new Float32Array(12); for (let k = lo; k <= hi; k++) { const p = a2[k] * a2[k] + b2[k] * b2[k]; if (p > a2[k - 1] * a2[k - 1] + b2[k - 1] * b2[k - 1] && p >= a2[k + 1] * a2[k + 1] + b2[k + 1] * b2[k + 1]) v[pc[k]] += Math.sqrt(p) } let n2 = 0; for (const q of v) n2 += q * q; n2 = Math.sqrt(n2) || 1; for (let q = 0; q < 12; q++) v[q] /= n2; C.push(v) }
    const nov = [0, 0, 0, 0], low = [0, 0, 0, 0], hig = [0, 0, 0, 0], c = [0, 0, 0, 0];
    for (let i = 2; i < nb - 2; i++) { const g = i % 4, f = Math.round(beats[i]); let d = 0, p = 0, q = 0; for (let k = 0; k < 12; k++) { const a = C[i - 1][k] + C[i - 2][k], b = C[i][k] + C[i + 1][k]; d += a * b; p += a * a; q += b * b } nov[g] += 1 - d / Math.sqrt(p * q + 1e-9); c[g]++; if (f > 1 && f < F - 2) { low[g] += Math.min(8, Math.max(fl[0][f - 1], fl[0][f], fl[0][f + 1])); hig[g] += Math.min(8, Math.max(fl[2][f - 1], fl[2][f], fl[2][f + 1])) } }
    const rel = a => { const m = a.map((v, i) => v / Math.max(1, c[i])), mu = (m[0] + m[1] + m[2] + m[3]) / 4 + 1e-6; return m.map(v => v / mu - 1) }, zn = rel(nov), zl = rel(low), zh = rel(hig);
    let bd = 0, bv = -1e9; for (let g = 0; g < 4; g++) { const v = 1.6 * zn[g] + .5 * (zl[g] + .5 * zl[(g + 2) % 4]) + .35 * (zh[(g + 1) % 4] + zh[(g + 3) % 4] - zh[g] - zh[(g + 2) % 4]) / 2; if (v > bv) { bv = v; bd = g } } R.d = bd; R.dc = Math.round(bv * 100) / 100;
  }
  return R;
}

// ---------- Saca solo el audio de un mp4 (no carga el video completo en memoria) ----------
async function audioDeMp4(file) {
  const rd = async (o, n) => new DataView(await file.slice(o, o + n).arrayBuffer()), tag = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
  let o = 0, mv = null, first = true;
  while (o + 8 <= file.size) { const h = await rd(o, 16); if (h.byteLength < 8) break; let sz = h.getUint32(0); const t = tag(h, 4); if (first && t !== 'ftyp') return null; first = false; if (sz === 1) sz = Number(h.getBigUint64(8)); else if (sz === 0) sz = file.size - o; if (sz < 8) return null; if (t === 'moof') return null; if (t === 'moov') { if (sz > 60e6) return null; mv = await rd(o, sz); break } o += sz }
  if (!mv) return null;
  const kids = (s, e) => { const r = []; let p = s; while (p + 8 <= e) { let z = mv.getUint32(p), hd = 8; if (z === 1) { z = Number(mv.getBigUint64(p + 8)); hd = 16 } if (z === 0) z = e - p; if (z < 8 || p + z > e) break; r.push([tag(mv, p + 4), p + hd, p + z]); p += z } return r }, get = (b, ...path) => { let c = b; for (const n of path) { if (!c) return null; c = kids(c[1], c[2]).find(k => k[0] === n) } return c };
  const root0 = kids(0, mv.byteLength)[0]; if (kids(root0[1], root0[2]).some(k => k[0] === 'mvex')) return null;
  const mvhd = get(root0, 'mvhd'), mts = mv.getUint32(mvhd[1] + (mv.getUint8(mvhd[1]) ? 20 : 12));
  for (const tk of kids(root0[1], root0[2]).filter(k => k[0] === 'trak')) {
    const hd = get(tk, 'mdia', 'hdlr'); if (!hd || tag(mv, hd[1] + 8) !== 'soun') continue;
    const md = get(tk, 'mdia', 'mdhd'), ts = mv.getUint32(md[1] + (mv.getUint8(md[1]) ? 20 : 12)), sb = get(tk, 'mdia', 'minf', 'stbl'), sd = get(sb, 'stsd');
    const en = kids(sd[1] + 8, sd[2])[0]; if (!en || en[0] !== 'mp4a') return null; const ver = mv.getUint16(en[1] + 8); const es = kids(en[1] + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0), en[2]).find(k => k[0] === 'esds'); if (!es) return null;
    let p = es[1] + 4, asc = null; const len = () => { let l = 0, b; do { b = mv.getUint8(p++); l = (l << 7) | (b & 127) } while (b & 128); return l };
    while (p < es[2]) { const t = mv.getUint8(p++), l = len(); if (t === 3) { const f = mv.getUint8(p + 2); p += 3; if (f & 128) p += 2; if (f & 64) p += 1 + mv.getUint8(p); if (f & 32) p += 2 } else if (t === 4) { if (mv.getUint8(p) !== 0x40) return null; p += 13 } else if (t === 5) { asc = [mv.getUint8(p), l > 1 ? mv.getUint8(p + 1) : 0]; break } else p += l }
    if (!asc) return null; let aot = asc[0] >> 3; const fi = ((asc[0] & 7) << 1) | (asc[1] >> 7), cc = (asc[1] >> 3) & 15; if (aot === 5 || aot === 29) aot = 2; if (aot < 1 || aot > 4 || fi > 12 || !cc) return null;
    const sz = get(sb, 'stsz'), u = sz[1], fx = mv.getUint32(u + 4), ns = mv.getUint32(u + 8), size = i => fx || mv.getUint32(u + 12 + i * 4), co = get(sb, 'stco') || get(sb, 'co64'), c64 = co[0] === 'co64', nc = mv.getUint32(co[1] + 4), off = i => c64 ? Number(mv.getBigUint64(co[1] + 8 + i * 8)) : mv.getUint32(co[1] + 8 + i * 4), sc = get(sb, 'stsc'), ne = mv.getUint32(sc[1] + 4);
    // tramos continuos (se leen por grupos)
    let tot = 0; for (let i = 0; i < ns; i++) tot += size(i) + 7; if (!ns || tot > 150e6) return null;
    const out = new Uint8Array(tot); let w = 0, s = 0, e = 0; let buf = null, bo = 0, bl = 0; const GR = 2 << 20;
    for (let c = 0; c < nc && s < ns; c++) {
      while (e + 1 < ne && mv.getUint32(sc[1] + 8 + (e + 1) * 12) <= c + 1) e++;
      const per = mv.getUint32(sc[1] + 8 + e * 12 + 4); let pos = off(c), csz = 0; for (let k = 0; k < per && s + k < ns; k++) csz += size(s + k);
      if (!buf || pos < bo || pos + csz > bo + bl) { bo = pos; bl = Math.max(csz, Math.min(GR, tot / ns * per * 12)); buf = new Uint8Array(await file.slice(bo, bo + bl).arrayBuffer()); if (buf.length < csz) return null }
      for (let k = 0; k < per && s < ns; k++, s++) { const z = size(s), L = z + 7; out[w] = 0xff; out[w + 1] = 0xf1; out[w + 2] = ((aot - 1) << 6) | (fi << 2) | (cc >> 2); out[w + 3] = ((cc & 3) << 6) | (L >> 11); out[w + 4] = (L >> 3) & 255; out[w + 5] = ((L & 7) << 5) | 31; out[w + 6] = 0xfc; out.set(buf.subarray(pos - bo, pos - bo + z), w + 7); w += L; pos += z }
    }
    // ajuste de arranque (lo que el reproductor recorta al inicio)
    let skip = 0; const el = get(tk, 'edts', 'elst'); if (el) { const v = mv.getUint8(el[1]), cn = mv.getUint32(el[1] + 4); let q = el[1] + 8; for (let i = 0; i < cn; i++) { const du = v ? Number(mv.getBigUint64(q)) : mv.getUint32(q), mt = v ? Number(mv.getBigInt64(q + 8)) : mv.getInt32(q + 4); if (mt < 0) skip -= du / mts; else { skip += mt / ts; break } q += v ? 20 : 12 } }
    return { data: out.subarray(0, w), skip };
  }
  return null;
}

root.MotorPuro = { analizar, audioDeMp4 };
if (typeof document === 'undefined') return;

// ---------- Reloj en hilo aparte: sigue exacto aunque la ventana esté minimizada ----------
const mk = src => { const u = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); const w = new Worker(u); return w };
let clk = null, cid = 0; const wait = new Map(), subs = [];
try { clk = mk('setInterval(()=>postMessage(0),50);onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'); clk.onmessage = e => { if (!e.data) subs.forEach(s => { const n = performance.now(); if (n - s.t >= s.ms - 4) { s.t = n; try { s.f() } catch (x) { console.error(x) } } }); else { const f = wait.get(e.data); wait.delete(e.data); f && f() } }; clk.onerror = () => {} } catch (e) { clk = null }
if (!clk) setInterval(() => subs.forEach(s => { const n = performance.now(); if (n - s.t >= s.ms - 4) { s.t = n; s.f() } }), 50);
const cada = (ms, f) => { subs.push({ ms, f, t: 0 }) };
const luego = (ms, f) => { if (!clk) { setTimeout(f, ms); return } const id = ++cid; wait.set(id, f); clk.postMessage([id, Math.max(0, ms)]) };

// ---------- Memoria: cada canción se analiza una sola vez ----------
const VER = 4; let dbP = null;
const db = () => dbP || (dbP = new Promise(ok => { try { const r = indexedDB.open('pdj_motor', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null) } catch (e) { ok(null) } }));
const leer = async k => { const d = await db(); if (!d) return null; return new Promise(ok => { const r = d.transaction('a').objectStore('a').get(k); r.onsuccess = () => ok(r.result && r.result.v === VER ? r.result : null); r.onerror = () => ok(null) }) };
const guardar = async (k, v) => { const d = await db(); if (d) try { d.transaction('a', 'readwrite').objectStore('a').put(v, k) } catch (e) {} };

let aw = null, aid = 0; const apend = new Map();
function enHilo(x, SR) {
  if (!aw) { try { aw = mk(analizar.toString() + ';onmessage=e=>{let r;try{r=analizar(e.data[1],e.data[2])}catch(x){r={bpm:0,err:String(x)}}postMessage([e.data[0],r])}'); aw.onmessage = e => { const f = apend.get(e.data[0]); apend.delete(e.data[0]); f && f(e.data[1]) }; aw.onerror = () => { apend.forEach(f => f({ bpm: 0 })); apend.clear(); aw = null } } catch (e) { return Promise.resolve(analizar(x, SR)) } }
  return new Promise(ok => { const id = ++aid; apend.set(id, ok); aw.postMessage([id, x, SR], [x.buffer]) });
}
async function deArchivo(file) {
  const key = file.name + '|' + file.size + '|' + (file.lastModified || 0), c = await leer(key); if (c) return c;
  const SR = 11025, dec = buf => new OfflineAudioContext(1, 1, SR).decodeAudioData(buf); let ab = null, skip = 0;
  try { const m = await audioDeMp4(file); if (m) { ab = await dec(m.data.slice().buffer); skip = m.skip } } catch (e) { ab = null }
  if (!ab) { if (file.size > 350e6) return { bpm: 0 }; ab = await dec(await file.arrayBuffer()) }
  const n = ab.length, ch = ab.numberOfChannels, st = Math.max(0, Math.round(skip * SR)), x = new Float32Array(Math.max(0, Math.min(n - st, SR * 900)));
  for (let k = 0; k < ch; k++) { const d = ab.getChannelData(k); for (let i = 0; i < x.length; i++) x[i] += d[st + i] / ch }
  ab = null; const r = await enHilo(x, SR); if (skip < 0) ['a'].forEach(k => { if (r[k] != null) r[k] -= skip });
  r.v = VER; if (!r.err) guardar(key, r); return r;
}
root.Motor = { cada, luego, analizar: deArchivo };
})(typeof window !== 'undefined' ? window : globalThis);
