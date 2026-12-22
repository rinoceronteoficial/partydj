// Stripe avisa aquí cada pago, fallo o cancelación, y se actualiza el foquito del cliente en Firebase
const { stripe, admin, db, DAY } = require('./_lib');
async function raw(req) { const ch = []; for await (const c of req) ch.push(c); return Buffer.concat(ch) }
async function uidOfCustomer(customer) { const q = await db.collection('users').where('customerId', '==', customer).limit(1).get(); return q.empty ? null : q.docs[0].id }
module.exports = async (req, res) => {
  let ev;
  try { ev = stripe.webhooks.constructEvent(await raw(req), req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET) }
  catch (e) { return res.status(400).send('Firma inválida') }
  const o = ev.data.object, T = admin.firestore.Timestamp;
  try {
    if (ev.type === 'payment_intent.succeeded' && o.metadata && o.metadata.kind === 'spei') { // SPEI confirmado: +30 días
      const ref = db.collection('users').doc(o.metadata.uid);
      await db.runTransaction(async t => { const u = (await t.get(ref)).data() || {}; const base = Math.max(Date.now(), u.until ? u.until.toMillis() : 0);
        t.set(ref, { plan: 'spei', until: T.fromMillis(base + 30 * DAY), lastPay: T.now(), payStatus: 'active' }, { merge: true }) });
    } else if (ev.type === 'invoice.paid' && o.subscription) { // tarjeta cobrada
      const uid = await uidOfCustomer(o.customer); const end = (o.lines && o.lines.data[0] && o.lines.data[0].period.end) || (Date.now() / 1000 + 31 * 86400);
      if (uid) await db.collection('users').doc(uid).set({ plan: 'card', payStatus: 'active', until: T.fromMillis(end * 1000), lastPay: T.now(), failedAt: null, subId: o.subscription }, { merge: true });
    } else if (ev.type === 'invoice.payment_failed') { // tarjeta rechazada: rojo con días de gracia
      const uid = await uidOfCustomer(o.customer);
      if (uid) await db.collection('users').doc(uid).set({ payStatus: 'past_due', failedAt: T.now() }, { merge: true });
    } else if (ev.type === 'customer.subscription.deleted') { // canceló la tarjeta: queda como pago manual hasta su fecha
      const uid = await uidOfCustomer(o.customer);
      if (uid) await db.collection('users').doc(uid).set({ plan: 'spei', payStatus: 'canceled', until: T.fromMillis(o.current_period_end * 1000) }, { merge: true });
    }
    res.json({ received: true });
  } catch (e) { res.status(500).send(e.message) }
};
