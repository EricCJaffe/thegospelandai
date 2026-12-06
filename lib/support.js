// Support Center: checks a ticket before it reaches the support_tickets board.
// Pure so it can be tested without a database. The rules match the BusinessOS
// SubmitTicketPage: a subject is required, the description needs at least 10
// characters, and priority is optional (normal by default).

export const CATEGORIES = ['companion', 'resources', 'book', 'email', 'other'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
export const LIMITS = { subject: 200, description: 5000, email: 254, pageUrl: 500 };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (v) => (typeof v === 'string' ? v.trim() : '');
// Count characters the way Postgres char_length does (code points), not UTF-16 units.
const chars = (s) => [...s].length;

// Returns { ok: true, ticket } with the row to insert, or { ok: false, error }.
// `website` is a honeypot: the form hides it, so only a bot fills it in.
export function validateTicket(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (clean(b.website)) return { ok: false, error: 'spam', silent: true };

  const subject = clean(b.subject);
  const description = clean(b.description);
  if (!subject) return { ok: false, error: 'Please add a subject.' };
  if (chars(subject) > LIMITS.subject) return { ok: false, error: `Keep the subject under ${LIMITS.subject} characters.` };
  if (chars(description) < 10) return { ok: false, error: 'Please describe the problem in at least 10 characters.' };
  if (chars(description) > LIMITS.description) return { ok: false, error: `Keep the description under ${LIMITS.description} characters.` };

  const priority = clean(b.priority) || 'normal';
  if (!PRIORITIES.includes(priority)) return { ok: false, error: 'Unknown priority.' };
  const category = clean(b.category) || 'other';
  if (!CATEGORIES.includes(category)) return { ok: false, error: 'Unknown category.' };

  const email = clean(b.email).toLowerCase();
  if (email && (chars(email) > LIMITS.email || !EMAIL.test(email))) {
    return { ok: false, error: 'That email address does not look right.' };
  }

  // Only a path on this site is kept, never a full URL with someone's query string.
  let pageUrl = null;
  const rawPage = clean(b.pageUrl);
  if (rawPage) {
    try {
      const u = new URL(rawPage, 'https://thegospelandai.com');
      pageUrl = u.pathname.slice(0, LIMITS.pageUrl);
    } catch {
      pageUrl = null;
    }
  }

  return {
    ok: true,
    ticket: {
      subject,
      description,
      priority,
      category,
      created_by_email: email || null,
      page_url: pageUrl,
      source: 'support_page',
    },
  };
}
