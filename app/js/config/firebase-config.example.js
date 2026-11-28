/**
 * Tefsen Web Firebase configuration.
 *
 * Replace ONLY the placeholder values below with the Web App config from:
 * Firebase Console → Project settings → General → Your apps → Web app.
 *
 * Do not paste service-account JSON or private keys here.
 */
window.TEFSEN_FIREBASE_CONFIG = {
  apiKey: "PASTE_FIREBASE_WEB_API_KEY",
  authDomain: "PASTE_PROJECT.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_STORAGE_BUCKET",
  messagingSenderId: "PASTE_MESSAGING_SENDER_ID",
  appId: "PASTE_WEB_APP_ID"
};

// Public site key for the existing Firebase Web App Check registration.
// Set the Enterprise key for a score-based reCAPTCHA Enterprise registration.
// ReCaptchaV3Provider remains available for existing reCAPTCHA v3 registrations.
window.TEFSEN_APPCHECK_ENTERPRISE_SITE_KEY = "";
window.TEFSEN_APPCHECK_SITE_KEY = "";

// Demo mode lets you preview the complete interface before Firebase is connected.
// It automatically turns off once the config above no longer contains placeholders.
window.TEFSEN_FORCE_DEMO_MODE = false;
