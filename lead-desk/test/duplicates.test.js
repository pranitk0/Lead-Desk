import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

const body = { name: 'A', email: 'a@mail.example', message: 'Hi', submission_id: 'abc' };
const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

test('tapping Send twice creates one lead and one email, even across API copies', async () => {
  const a = await startTestServer();
  const b = await startTestServer({ db: a.db });

  const [first, second] = await Promise.all([a, b].map((t) => t.request('/api/leads', { method: 'POST', body })));

  assert.equal(first.body.id, second.body.id);
  assert.equal(count(a.db, 'leads'), 1);
  assert.equal(count(a.db, 'outbox'), 1);
  await a.close();
  await b.close();
});
