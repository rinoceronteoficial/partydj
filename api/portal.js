// Abre el portal de Stripe para cambiar o cancelar la tarjeta
const { stripe, userFromReq, customerFor } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const user = await userFromReq(req), customer = await customerFor(user.uid, user.email);
    const s = await stripe.billingPortal.sessions.create({ customer, return_url: process.env.SITE_URL + '/cuenta.html' });
    res.json({ url: s.url });
  } catch (e) { res.status(e.code === 401 ? 401 : 500).json({ error: e.message }) }
};
