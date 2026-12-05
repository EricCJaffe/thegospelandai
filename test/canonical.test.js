import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Search engines should index the live domain, not the Vercel preview host.
const SITE = 'https://www.thegospelandai.com';

test('every page canonical and social URL points at the live domain', () => {
  for (const f of readdirSync('.').filter((n) => n.endsWith('.html'))) {
    const html = readFileSync(f, 'utf8');
    const urls = [...html.matchAll(/<link rel="canonical" href="([^"]+)"|<meta (?:property|name)="(?:og:url|og:image|twitter:image)" content="([^"]+)"/g)]
      .map((m) => m[1] || m[2]);
    for (const u of urls) assert.ok(u.startsWith(`${SITE}/`), `${f}: ${u}`);
  }
});

test('sitemap and robots name the live domain', () => {
  const locs = [...readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 0);
  for (const l of locs) assert.ok(l.startsWith(`${SITE}/`), l);
  assert.match(readFileSync('robots.txt', 'utf8'), new RegExp(`Sitemap: ${SITE}/sitemap.xml`));
});
