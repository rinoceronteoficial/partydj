// Crea el pago seguro de Stripe: tarjeta con cobro automático (México en pesos, otros países en dólares) o SPEI (pago único del mes en pesos)
const { stripe, userFromReq, customerFor, readBody } = require('./_lib');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  try {
    const user = await userFromReq(req), { method, pais } = await readBody(req);
    const customer = await customerFor(user.uid, user.email), site = process.env.SITE_URL;
    const common = { customer, client_reference_id: user.uid, success_url: site + '/cuenta.html?ok=1', cancel_url: site + '/cuenta.html', locale: 'es' };
    let s;
    if (method === 'card') {
      // si ya tiene tarjeta activa, no se le cobra dos veces: se abre su portal
      const subs = await stripe.subscriptions.list({ customer, status: 'all', limit: 20 });
      if (subs.data.some(x => ['active', 'past_due', 'trialing', 'unpaid'].includes(x.status))) { const p = await stripe.billingPortal.sessions.create({ customer, return_url: site + '/cuenta.html' }); return res.json({ url: p.url }) }
      const mes = (currency, unit_amount) => ({ quantity: 1, price_data: { currency, unit_amount, recurring: { interval: 'month' }, product_data: { name: 'PARTY DJ · mensual' } } });
      const item = pais === 'mx' ? mes('mxn', Math.round(+(process.env.PRICE_MXN || 39) * 100)) : process.env.STRIPE_PRICE_USD ? { price: process.env.STRIPE_PRICE_USD, quantity: 1 } : mes('usd', 200);
      s = await stripe.checkout.sessions.create({ ...common, mode: 'subscription', line_items: [item], payment_method_types: ['card'], subscription_data: { metadata: { uid: user.uid } } });
    } else if (method === 'spei') {
      s = await stripe.checkout.sessions.create({ ...common, mode: 'payment', currency: 'mxn',
        line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: Math.round(+(process.env.PRICE_MXN || 39) * 100), product_data: { name: 'PARTY DJ · 30 días' } } }],
        payment_method_types: ['customer_balance'],
        payment_method_options: { customer_balance: { funding_type: 'bank_transfer', bank_transfer: { type: 'mx_bank_transfer' } } },
        payment_intent_data: { metadata: { uid: user.uid, kind: 'spei' } } });
    } else return res.status(400).json({ error: 'Forma de pago no válida' });
    res.json({ url: s.url });
  } catch (e) { res.status(e.code === 401 ? 401 : 500).json({ error: e.message }) }
};
