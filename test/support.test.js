import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTicket } from '../lib/support.js';

const good = { subject: 'Companion cut off', description: 'The answer stopped mid-sentence.' };

test('a subject and a 10-character description make a ticket', () => {
  const v = validateTicket(good);
  assert.equal(v.ok, true);
  assert.deepEqual(v.ticket, {
    subject: 'Companion cut off',
    description: 'The answer stopped mid-sentence.',
    priority: 'normal',
    category: 'other',
    created_by_email: null,
    page_url: null,
    source: 'support_page',
  });
});

test('subject is required and description needs 10 characters', () => {
  assert.equal(validateTicket({ ...good, subject: '   ' }).ok, false);
  assert.equal(validateTicket({ ...good, description: 'too short' }).ok, false);
  assert.equal(validateTicket(null).ok, false);
  assert.equal(validateTicket({ ...good, subject: 'x'.repeat(201) }).ok, false);
  assert.equal(validateTicket({ ...good, description: 'x'.repeat(5001) }).ok, false);
});

test('priority and category must be known words', () => {
  assert.equal(validateTicket({ ...good, priority: 'urgent' }).ticket.priority, 'urgent');
  assert.equal(validateTicket({ ...good, priority: 'critical' }).ok, false);
  assert.equal(validateTicket({ ...good, category: 'companion' }).ticket.category, 'companion');
  assert.equal(validateTicket({ ...good, category: 'billing' }).ok, false);
});

test('email is optional, checked and lower-cased', () => {
  assert.equal(validateTicket({ ...good, email: 'Pat@Example.com ' }).ticket.created_by_email, 'pat@example.com');
  assert.equal(validateTicket({ ...good, email: 'not-an-email' }).ok, false);
});

test('only the path of the page is kept', () => {
  const v = validateTicket({ ...good, pageUrl: 'https://thegospelandai.com/resources.html?q=secret#x' });
  assert.equal(v.ticket.page_url, '/resources.html');
  assert.equal(validateTicket({ ...good, pageUrl: '/support.html' }).ticket.page_url, '/support.html');
});

test('a filled honeypot is refused silently', () => {
  const v = validateTicket({ ...good, website: 'http://spam.example' });
  assert.equal(v.ok, false);
  assert.equal(v.silent, true);
});
