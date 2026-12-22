import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('every copy of the API reports the same "leads today"', async () => {
  const a = await startTestServer();
  const b = await startTestServer({ db: a.db });
  await a.request('/api/leads', { method: 'POST', body: { name: 'A', email: 'a@mail.example', message: 'Hi' } });

  assert.equal((await b.request('/api/stats')).body.leadsToday, 1);
  await a.close();
  await b.close();
});

test('"leads today" starts at midnight IST', async () => {
  const t = await startTestServer({ clock: () => new Date('2026-03-10T01:00:00+05:30') });
  const insert = t.db.prepare('INSERT INTO leads (name, email, message, created_at) VALUES (?, ?, ?, ?)');
  for (const time of ['2026-03-09T23:59:00+05:30', '2026-03-10T00:30:00+05:30']) {
    insert.run('A', 'a@mail.example', 'Hi', new Date(time).toISOString());
  }

  assert.equal((await t.request('/api/stats')).body.leadsToday, 1);
  await t.close();
});
