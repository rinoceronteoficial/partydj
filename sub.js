// ===== Suscripción PARTY DJ (compartido por la app, Mi cuenta y Administrador) =====
window.PDJ = (() => {
  const C = window.PDJ_CFG || {}, DAY = 864e5;
  const ready = !!(C.firebase && C.firebase.apiKey);
  const ms = v => !v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : +new Date(v);
  // estado del foquito: g verde · y amarillo (parpadea) · r rojo (parpadea, periodo de gracia) · x bloqueado
  function status(u, now = Date.now()) {
    if (!u) return { c: ready ? 'x' : 'g', label: ready ? 'Crea tu cuenta para empezar tu prueba gratis' : 'Modo prueba (sin cuenta conectada)', until: 0, noAcc: ready };
    const plan = u.plan || 'trial';
    if (plan === 'card' && u.payStatus !== 'past_due' && u.payStatus !== 'canceled') return { c: 'g', label: 'Activa · cobro automático con tarjeta', until: ms(u.until), plan };
    if (plan === 'card' && u.payStatus === 'past_due') { const f = ms(u.failedAt) || now; return now < f + C.graceDays * DAY ? { c: 'r', label: 'Pago rechazado: actualiza tu tarjeta', until: f + C.graceDays * DAY, plan } : { c: 'x', label: 'Bloqueada: el cobro de tu tarjeta no pasó', plan } }
    const until = plan === 'trial' ? ms(u.trialStart) + C.trialDays * DAY : ms(u.until);
    const name = plan === 'trial' ? 'Prueba gratis' : plan === 'spei' ? 'Activa (SPEI)' : 'Activa';
    const aviso = plan === 'trial' ? C.warnTrial != null ? C.warnTrial : 2 : C.warnDays, gracia = plan === 'trial' ? 0 : C.graceDays; // la prueba no tiene días extra
    if (now < until - aviso * DAY) return { c: 'g', label: name + ' hasta el ' + fecha(until), until, plan };
    if (now < until) return { c: 'y', label: name + (until - now <= DAY ? ': falta ' : ': faltan ') + Math.ceil((until - now) / DAY) + (until - now <= DAY ? ' día' : ' días') + ' (vence el ' + fecha(until) + ')', until, plan };
    if (now < until + gracia * DAY) return { c: 'r', label: 'Venció el ' + fecha(until) + ' · tienes hasta el ' + fecha(until + gracia * DAY) + ' para pagar', until, plan };
    return { c: 'x', label: (plan === 'trial' ? 'Tu prueba gratis terminó el ' : 'Vencida el ') + fecha(until), until, plan };
  }
  const fecha = t => new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
  const cacheGet = () => { try { return JSON.parse(localStorage.getItem('pdj_sub') || 'null') } catch (e) { return null } };
  const cacheSet = u => { try { localStorage.setItem('pdj_sub', JSON.stringify(u)) } catch (e) {} };
  const simGet = () => { try { return localStorage.getItem('pdj_sim') || '' } catch (e) { return '' } };
  const simSet = v => { try { v ? localStorage.setItem('pdj_sim', v) : localStorage.removeItem('pdj_sim') } catch (e) {} };
  const SIM = { g: { plan: 'spei', until: Date.now() + 20 * DAY }, y: { plan: 'spei', until: Date.now() + 3 * DAY }, r: { plan: 'spei', until: Date.now() - DAY }, x: { plan: 'spei', until: Date.now() - 10 * DAY } };
  function current() { const s = simGet(); if (s && SIM[s]) return Object.assign(status(SIM[s]), { sim: s }); const u = cacheGet(); return status(u ? Object.assign({}, u, { until: u.until, trialStart: u.trialStart, failedAt: u.failedAt }) : null) }
  const enforce = () => ready && C.enforce !== false;
  // ---- Firebase (solo cuando ya está configurado) ----
  let fbP = null;
  function loadFirebase() {
    if (!ready) return Promise.reject(new Error('Firebase sin configurar'));
    if (fbP) return fbP;
    const v = '10.12.2', add = n => new Promise((ok, no) => { const s = document.createElement('script'); s.src = `https://www.gstatic.com/firebasejs/${v}/firebase-${n}-compat.js`; s.onload = ok; s.onerror = no; document.head.append(s) });
    fbP = add('app').then(() => Promise.all([add('auth'), add('firestore')])).then(() => { if (!firebase.apps.length) firebase.initializeApp(C.firebase); return firebase });
    return fbP;
  }
  const plain = d => { const o = Object.assign({}, d); ['until', 'trialStart', 'failedAt', 'lastPay'].forEach(k => { if (o[k]) o[k] = ms(o[k]) }); return o };
  async function refresh() { // lee la cuenta en línea y la guarda para usarla sin internet
    const fb = await loadFirebase();
    const user = await new Promise(ok => { const un = fb.auth().onAuthStateChanged(u => { un(); ok(u) }) });
    if (!user) return null;
    const snap = await fb.firestore().collection('users').doc(user.uid).get();
    const u = snap.exists ? plain(snap.data()) : null; if (u) cacheSet(u); return u;
  }
  async function api(path, body) {
    const fb = await loadFirebase(); const user = fb.auth().currentUser; if (!user) throw new Error('Inicia sesión primero');
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error de servidor'); return j;
  }
  return { C, ready, status, current, enforce, cacheGet, cacheSet, simGet, simSet, loadFirebase, refresh, api, plain, fecha, ms, DAY };
})();
