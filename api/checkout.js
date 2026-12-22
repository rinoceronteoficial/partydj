// Crea el pago seguro de Stripe: tarjeta (suscripción automática USD) o SPEI (pago único del mes en MXN)
const { stripe, userFromReq, customerFor, readBody } = require('./_lib');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  try {
    const user = await userFromReq(req), { method } = await readBody(req);
    const customer = await customerFor(user.uid, user.email), site = process.env.SITE_URL;
    const common = { customer, client_reference_id: user.uid, success_url: site + '/cuenta.html?ok=1', cancel_url: site + '/cuenta.html', locale: 'es' };
    let s;
    if (method === 'card') {
      s = await stripe.checkout.sessions.create({ ...common, mode: 'subscription', line_items: [{ price: process.env.STRIPE_PRICE_USD, quantity: 1 }], subscription_data: { metadata: { uid: user.uid } } });
    } else if (method === 'spei') {
      s = await stripe.checkout.sessions.create({ ...common, mode: 'payment', currency: 'mxn',
        line_items: [{ quantity: 1, price_data: { currency: 'mxn', unit_amount: Math.round(+process.env.PRICE_MXN * 100), product_data: { name: 'PARTY DJ · 30 días' } } }],
        payment_method_types: ['customer_balance'],
        payment_method_options: { customer_balance: { funding_type: 'bank_transfer', bank_transfer: { type: 'mx_bank_transfer' } } },
        payment_intent_data: { metadata: { uid: user.uid, kind: 'spei' } } });
    } else return res.status(400).json({ error: 'Forma de pago no válida' });
    res.json({ url: s.url });
  } catch (e) { res.status(e.code === 401 ? 401 : 500).json({ error: e.message }) }
};
