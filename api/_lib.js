// Funciones compartidas del servidor (Vercel). Variables de entorno necesarias en Vercel:
// STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_USD (precio mensual de $2 USD),
// PRICE_MXN (ej. 39), FIREBASE_SERVICE_ACCOUNT (JSON de la cuenta de servicio), SITE_URL (ej. https://partydj.vercel.app)
const Stripe = require('stripe');
const admin = require('firebase-admin');
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')) });
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
const db = admin.firestore();
const DAY = 864e5;
async function userFromReq(req) {
  const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!tok) throw Object.assign(new Error('Inicia sesión primero'), { code: 401 });
  return admin.auth().verifyIdToken(tok);
}
async function customerFor(uid, email) {
  const ref = db.collection('users').doc(uid), u = (await ref.get()).data() || {};
  if (u.customerId) return u.customerId;
  const c = await stripe.customers.create({ email, metadata: { uid } });
  await ref.set({ customerId: c.id }, { merge: true });
  return c.id;
}
async function readBody(req) { if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body; const ch = []; for await (const c of req) ch.push(c); try { return JSON.parse(Buffer.concat(ch).toString() || '{}') } catch (e) { return {} } }
module.exports = { stripe, admin, db, DAY, userFromReq, customerFor, readBody };
