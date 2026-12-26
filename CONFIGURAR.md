# PARTY DJ · Cómo conectar pagos y cuentas

Mientras `config.js` tenga `firebase: null`, todo corre en **modo prueba**: la app no bloquea a nadie, y Mi cuenta y el Administrador muestran ejemplos.

## 1. Firebase (cuentas)
1. Entra a console.firebase.google.com → **Agregar proyecto** → nombre `partydj`.
2. **Authentication** → Comenzar → activa **Google** y **Correo electrónico (vínculo sin contraseña)**.
   En Configuración → Dominios autorizados, agrega `partydj-lac.vercel.app`.
3. **Firestore Database** → Crear base de datos (modo producción) → pestaña **Reglas** → pega el contenido de `firestore.rules` (cambia TU_CORREO@gmail.com por tu correo) → Publicar.
4. ⚙️ Configuración del proyecto → **Tus apps** → ícono web `</>` → copia el objeto `firebaseConfig` y pégalo en `config.js` en lugar de `null`.
5. En `config.js` pon tu correo en `admins`, tu WhatsApp y tu correo de contacto.
6. ⚙️ → **Cuentas de servicio** → Generar nueva clave privada → se descarga un JSON (guárdalo, NO lo subas a GitHub).

## 2. Stripe (pagos)
1. En dashboard.stripe.com: **Catálogo de productos** → Producto "PARTY DJ" → precio **$2 USD mensual recurrente** → copia el ID del precio (`price_...`). El de México ($39 pesos) no hace falta crearlo: sale de `PRICE_MXN`.
2. **Configuración → Métodos de pago** → activa **Transferencias bancarias (México / SPEI)**.
3. **Configuración → Portal de clientes** → Activar (para que cambien o cancelen su tarjeta).
4. **Desarrolladores → Webhooks** → Agregar endpoint: `https://partydj-lac.vercel.app/api/webhook`
   Eventos: `payment_intent.succeeded`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted` → copia el **Signing secret** (`whsec_...`).

## 3. Vercel (variables de entorno)
Proyecto → Settings → Environment Variables:
| Nombre | Valor |
|---|---|
| STRIPE_SECRET_KEY | sk_live_... (Desarrolladores → Claves de API) |
| STRIPE_WEBHOOK_SECRET | whsec_... |
| STRIPE_PRICE_USD | price_... |
| PRICE_MXN | 39 (México: tarjeta y SPEI, pesos al mes) |
| SITE_URL | https://partydj-lac.vercel.app |
| FIREBASE_SERVICE_ACCOUNT | todo el contenido del JSON del paso 1.6 |

Después: **Deployments → Redeploy**.

## Páginas
- `/` → la app · `/cuenta.html` → Mi cuenta · `/admin.html` → tu panel (solo entra el correo de `admins`).
