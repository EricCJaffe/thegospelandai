// Unsubscribe links. A token is "<base64url email>.<signature>", so a link can
// remove only the address it was made for and nobody can unsubscribe someone
// else by typing their email. The key is derived from SHARE_SECRET (or the
// service-role key), with its own label so a share token never works here.
import { createHmac, timingSafeEqual } from 'node:crypto';

const SITE_URL = 'https://www.thegospelandai.com';

function key() {
  const secret = process.env.SHARE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHmac('sha256', secret).update('gospelandai unsubscribe link v1').digest() : null;
}

const norm = (email) => String(email || '').trim().toLowerCase();
const sign = (email, k) => createHmac('sha256', k).update(email).digest('base64url').slice(0, 32);

// Returns a token for an email address, or null if there is no key or address.
export function unsubscribeToken(email) {
  const k = key();
  const e = norm(email);
  if (!k || !e.includes('@')) return null;
  return `${Buffer.from(e).toString('base64url')}.${sign(e, k)}`;
}

// Returns the email a token names, or null if it is forged or malformed.
export function verifyUnsubscribeToken(token) {
  const k = key();
  const m = /^([A-Za-z0-9_-]{4,400})\.([A-Za-z0-9_-]{32})$/.exec(String(token || ''));
  if (!k || !m) return null;
  const email = Buffer.from(m[1], 'base64url').toString('utf8');
  if (norm(email) !== email || !email.includes('@')) return null;
  const want = Buffer.from(sign(email, k));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? email : null;
}

// The link that goes in an email footer for this subscriber.
export function unsubscribeUrl(email) {
  const t = unsubscribeToken(email);
  return t ? `${SITE_URL}/unsubscribe?t=${t}` : `${SITE_URL}/unsubscribe`;
}
