// POST /api/unsubscribe { token } -> { ok: true, removed: boolean }
// Removes a subscriber's own row (unsubscribe and delete in one step). The
// token is signed (lib/unsubscribe.js), so it reaches only the address it was
// made for. POST only: a link preview or mail scanner that fetches the
// /unsubscribe page with GET never removes anyone.
import { verifyUnsubscribeToken } from '../lib/unsubscribe.js';

export async function removeSubscriber(db, token) {
  const email = verifyUnsubscribeToken(token);
  if (!email) return { status: 400, body: { error: 'This unsubscribe link is not valid.' } };
  const { data, error } = await db.from('subscribers').delete().eq('email', email).select('id');
  if (error) throw error;
  // Already gone counts as done: a second click must not look like a failure.
  return { status: 200, body: { ok: true, removed: Array.isArray(data) && data.length > 0 } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const { supabase } = await import('../lib/supabase.js');
    const out = await removeSubscriber(supabase, req.body?.token);
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('unsubscribe error:', err?.message || err);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
