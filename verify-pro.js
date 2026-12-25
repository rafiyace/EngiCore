const admin = require('firebase-admin');

const ADMIN_EMAILS = Object.freeze([
  'engr.rayhanurrahman@gmail.com',
  'rcepabna@gmail.com'
]);

function initAdmin() {
  if (admin.apps.length > 0) return admin;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  let cred;
  try {
    cred = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    throw new Error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON');
  }
  admin.initializeApp({
    credential: admin.credential.cert(cred)
  });
  return admin;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let fbAdmin;
  try {
    fbAdmin = initAdmin();
  } catch (err) {
    return res.status(500).json({ ok: false, configured: false, error: 'Server config error' });
  }

  if (!fbAdmin) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON is not configured'
    });
  }

  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res.status(401).json({ ok: false, verified: false, pro: false, error: 'Missing token' });
  }

  const serverTime = Date.now();
  try {
    // checkRevoked=true rejects revoked or disabled Firebase accounts
    const decoded = await fbAdmin.auth().verifyIdToken(match[1].trim(), true);
    const email = String(decoded.email || '').trim().toLowerCase();
    const isAdmin = Boolean(decoded.email_verified && ADMIN_EMAILS.includes(email));

    const snap = await fbAdmin.firestore().collection('users').doc(decoded.uid).get();
    const data = snap.exists ? (snap.data() || {}) : {};

    const blocked = Boolean(data.blocked) && !isAdmin;
    const plan = isAdmin ? 'pro' : String(data.plan || 'demo');
    const active = isAdmin ? true : (data.active !== undefined ? Boolean(data.active) : plan === 'pro');
    const expiresAt = isAdmin ? null : (data.expiresAt === undefined ? null : data.expiresAt);
    const durationLabel = isAdmin ? 'Lifetime' : String(data.durationLabel || (plan === 'pro' ? 'Pro' : 'Demo'));

    let isExpired = false;
    if (!isAdmin && expiresAt !== null && expiresAt !== undefined && expiresAt !== 'lifetime') {
      const expMs = Number(expiresAt);
      isExpired = !expMs || Number.isNaN(expMs) || expMs <= serverTime;
    }

    const pro = Boolean(isAdmin || (!blocked && active && plan === 'pro' && !isExpired));

    return res.status(200).json({
      ok: true,
      configured: true,
      verified: true,
      uid: decoded.uid,
      email,
      isAdmin,
      blocked,
      active,
      plan,
      durationLabel,
      expiresAt,
      pro,
      serverTime
    });
  } catch (err) {
    return res.status(401).json({ ok: false, verified: false, pro: false, error: 'Invalid or expired token' });
  }
};
