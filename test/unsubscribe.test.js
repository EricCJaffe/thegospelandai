import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

process.env.SHARE_SECRET = 'test-secret';
const { unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } = await import('../lib/unsubscribe.js');
const { shareToken } = await import('../lib/share.js');
const { removeSubscriber } = await import('../api/unsubscribe.js');

// A fake Supabase delete that records what it was asked to remove.
function fakeDb(rows) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        delete() {
          return {
            eq(col, val) {
              calls.push({ table, col, val });
              return {
                select: async () => {
                  const hit = rows.filter((r) => r[col] === val);
                  for (const r of hit) rows.splice(rows.indexOf(r), 1);
                  return { data: hit.map((r) => ({ id: r.id })), error: null };
                },
              };
            },
          };
        },
      };
    },
  };
}

test('a token opens only the address it was made for', () => {
  const t = unsubscribeToken(' Jordan.Hale@Example.com ');
  assert.equal(verifyUnsubscribeToken(t), 'jordan.hale@example.com');
  const [, sig] = t.split('.');
  const other = `${Buffer.from('avery.cole@example.com').toString('base64url')}.${sig}`;
  assert.equal(verifyUnsubscribeToken(other), null);
  assert.equal(verifyUnsubscribeToken(''), null);
  assert.equal(verifyUnsubscribeToken('garbage'), null);
  assert.equal(verifyUnsubscribeToken(shareToken(42)), null);
  assert.match(unsubscribeUrl('jordan.hale@example.com'), /^https:\/\/www\.thegospelandai\.com\/unsubscribe\?t=/);
});

test('unsubscribe removes the row with a valid token and refuses without one', async () => {
  const rows = [{ id: 1, email: 'jordan.hale@example.com' }, { id: 2, email: 'avery.cole@example.com' }];
  const db = fakeDb(rows);
  assert.equal((await removeSubscriber(db, 'forged.token')).status, 400);
  assert.equal((await removeSubscriber(db, undefined)).status, 400);
  assert.equal(db.calls.length, 0);
  const ok = await removeSubscriber(db, unsubscribeToken('jordan.hale@example.com'));
  assert.deepEqual(ok, { status: 200, body: { ok: true, removed: true } });
  assert.deepEqual(rows.map((r) => r.email), ['avery.cole@example.com']);
  const again = await removeSubscriber(db, unsubscribeToken('jordan.hale@example.com'));
  assert.deepEqual(again.body, { ok: true, removed: false });
});

test('privacy, terms and unsubscribe pages exist, are routed, and are linked', () => {
  for (const f of ['privacy.html', 'terms.html', 'unsubscribe.html']) assert.ok(existsSync(f), f);
  const rewrites = JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites.map((r) => `${r.source}>${r.destination}`);
  for (const p of ['privacy', 'terms', 'unsubscribe']) assert.ok(rewrites.includes(`/${p}>/${p}.html`), p);
  for (const f of ['index.html', 'resources.html', 'embed.html']) {
    const html = readFileSync(f, 'utf8');
    assert.ok(html.includes('href="/privacy"') && html.includes('href="/terms"'), f);
  }
  const privacy = readFileSync('privacy.html', 'utf8');
  assert.ok(privacy.includes('Draft.'));
  assert.doesNotMatch(privacy, /GDPR|CCPA/);
});

test('the unsubscribe page only removes on a button press (POST), never on load', () => {
  const html = readFileSync('unsubscribe.html', 'utf8');
  assert.match(html, /addEventListener\('click'/);
  assert.match(html, /method: 'POST'/);
});

test('an email rendered for a recipient carries that recipient\'s working unsubscribe link', async () => {
  const { renderEmail } = await import('../lib/email-render.js');
  const { WEEKLY_EMAILS } = await import('../content/weekly-emails.js');
  const out = renderEmail(WEEKLY_EMAILS[0], { to: 'jordan.hale@example.com' });
  const link = /Unsubscribe: (\S+)/.exec(out.text)[1];
  assert.equal(verifyUnsubscribeToken(new URL(link).searchParams.get('t')), 'jordan.hale@example.com');
  assert.ok(out.html.includes(new URL(link).searchParams.get('t')));
});
