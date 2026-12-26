// Stripe avisa aquí cada pago, fallo o cancelación, y se actualiza el foquito del cliente en Firebase
const { stripe, admin, db, DAY } = require('./_lib');
async function raw(req) { const ch = []; for await (const c of req) ch.push(c); return Buffer.concat(ch) }
async function uidOfCustomer(customer) { const q = await db.collection('users').where('customerId', '==', customer).limit(1).get(); return q.empty ? null : q.docs[0].id }
// Stripe cambió de lugar estos datos en sus versiones nuevas: se leen de los dos lados
const subDe = o => o.subscription || (o.parent && o.parent.subscription_details && o.parent.subscription_details.subscription) || null;
const finDe = o => o.current_period_end || (o.items && o.items.data[0] && o.items.data[0].current_period_end) || o.ended_at || Date.now() / 1000;
module.exports = async (req, res) => {
  let ev;
  try { ev = stripe.webhooks.constructEvent(await raw(req), req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET) }
  catch (e) { return res.status(400).send('Firma inválida') }
  const o = ev.data.object, T = admin.firestore.Timestamp;
  try {
    if (ev.type === 'payment_intent.succeeded' && o.metadata && o.metadata.kind === 'spei') { // SPEI confirmado: +30 días
      const ref = db.collection('users').doc(o.metadata.uid);
      const pago = db.collection('pagos').doc(o.id); // cada pago se cuenta una sola vez, aunque Stripe repita el aviso
      await db.runTransaction(async t => { const [us, ps] = [await t.get(ref), await t.get(pago)]; if (ps.exists) return; const u = us.data() || {}; const base = Math.max(Date.now(), u.until ? u.until.toMillis() : 0);
        t.set(pago, { uid: o.metadata.uid, monto: o.amount_received || o.amount, moneda: o.currency, fecha: T.now() });
        t.set(ref, { plan: 'spei', until: T.fromMillis(base + 30 * DAY), lastPay: T.now(), payStatus: 'active' }, { merge: true }) });
    } else if (ev.type === 'invoice.paid' && subDe(o)) { // tarjeta cobrada
      const uid = await uidOfCustomer(o.customer); const end = (o.lines && o.lines.data[0] && o.lines.data[0].period.end) || (Date.now() / 1000 + 31 * 86400);
      if (uid) await db.collection('users').doc(uid).set({ plan: 'card', payStatus: 'active', until: T.fromMillis(end * 1000), lastPay: T.now(), failedAt: null, subId: subDe(o) }, { merge: true });
    } else if (ev.type === 'invoice.payment_failed' && subDe(o)) { // tarjeta rechazada: rojo con días de gracia
      const uid = await uidOfCustomer(o.customer);
      if (uid) await db.collection('users').doc(uid).set({ payStatus: 'past_due', failedAt: T.now() }, { merge: true });
    } else if (ev.type === 'customer.subscription.deleted') { // canceló la tarjeta: queda como pago manual hasta su fecha
      const uid = await uidOfCustomer(o.customer);
      if (uid) await db.collection('users').doc(uid).set({ plan: 'spei', payStatus: 'canceled', until: T.fromMillis(finDe(o) * 1000) }, { merge: true });
    }
    res.json({ received: true });
  } catch (e) { res.status(500).send(e.message) }
};
module.exports.config = { api: { bodyParser: false } }; // Stripe necesita el mensaje tal cual llega para revisar la firma
