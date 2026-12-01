// POST /api/support -> { ok: true, ticketNumber }
// The Support Center's only write. Files a ticket on this site's own board
// (public.support_tickets); FSA OS picks it up from there (R-234): ticket-sweep
// mirrors open rows into project_tickets and the service desk works them.
// Nothing is emailed from here.
//
// Public and unauthenticated (the site has no accounts), so it is rate limited
// per IP and has a honeypot field. Same-origin only: no CORS header is set.
import { supabase } from '../lib/supabase.js';
import { validateTicket } from '../lib/support.js';
import { checkSupportLimit, clientIp } from '../lib/ratelimit.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const limit = await checkSupportLimit(clientIp(req));
  if (!limit.success) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  }

  const v = validateTicket(req.body);
  // A bot that filled the honeypot gets the same answer a person would.
  if (!v.ok && v.silent) return res.status(200).json({ ok: true });
  if (!v.ok) return res.status(400).json({ error: v.error });

  try {
    const { data, error } = await supabase
      .from('support_tickets')
      .insert(v.ticket)
      .select('ticket_number')
      .single();
    if (error) throw error;
    return res.status(200).json({ ok: true, ticketNumber: data.ticket_number });
  } catch (err) {
    console.error('support error:', err?.message || err);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
}
