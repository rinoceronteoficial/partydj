// ===== Configuración de PARTY DJ =====
// Mientras "firebase" esté en null, la app corre en MODO PRUEBA: no bloquea a nadie
// y Mi cuenta / Administrador muestran datos de ejemplo.
window.PDJ_CFG = {
  firebase: null, // ← aquí se pega la configuración de tu proyecto de Firebase
  admins: ['TU_CORREO@gmail.com'], // ← tu correo de Google: solo esta cuenta entra al panel de administrador
  priceUSD: 2,      // tarjeta (cobro automático mensual, todo el mundo)
  priceMXN: 39,     // SPEI (pago mensual manual, solo México)
  trialDays: 7,     // prueba gratis
  warnDays: 5,      // foquito amarillo parpadeando antes de vencer
  graceDays: 3,     // foquito rojo: días para pagar antes del bloqueo
  whatsapp: '52XXXXXXXXXX',           // ← tu WhatsApp de soporte (con 52)
  email: 'contacto@tucorreo.com',     // ← correo de contacto (aviso de privacidad)
  responsable: 'TECNO AVANZ COMMUNICATIONS',
  avisos: [ // novedades que verán tus suscriptores en Mi cuenta
    { fecha: '2026-12-21', texto: 'Nueva versión: Auto EQ, mezcla a tiempo de compás y barra de marcas.' }
  ]
};
