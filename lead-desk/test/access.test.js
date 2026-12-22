import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

async function setup() {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'manager', team: 'sales' });
  const insert = t.db.prepare('INSERT INTO leads (id, name, email, message, team) VALUES (?, ?, ?, ?, ?)');
  insert.run(1, 'Sales lead', 'a@mail.example', 'Hi', 'sales');
  insert.run(2, 'Accounts lead', 'b@mail.example', 'Hi', 'accounts');
  return t;
}

test('a manager lists only their own team', async () => {
  const t = await setup();
  const res = await t.request('/api/leads', { userId: 1 });
  assert.deepEqual(res.body.map((l) => l.name), ['Sales lead']);
  await t.close();
});

test("another team's lead cannot be opened or annotated by id", async () => {
  const t = await setup();
  assert.equal((await t.request('/api/leads/2', { userId: 1 })).status, 404);
  const note = await t.request('/api/leads/2/notes', { method: 'POST', userId: 1, body: { text: 'x' } });
  assert.equal(note.status, 404);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM notes').get().n, 0);
  await t.close();
});
