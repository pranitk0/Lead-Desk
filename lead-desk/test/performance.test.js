import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('lead list runs the same number of queries however many leads there are', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  const insert = t.db.prepare("INSERT INTO leads (name, email, message, owner_id) VALUES ('A', 'a@mail.example', 'Hi', 1)");

  let queries = 0;
  const prepare = t.db.prepare.bind(t.db);
  t.db.prepare = (sql) => {
    const statement = prepare(sql);
    return {
      get: (...args) => (queries++, statement.get(...args)),
      all: (...args) => (queries++, statement.all(...args)),
    };
  };

  async function countQueries() {
    queries = 0;
    await t.request('/api/leads', { userId: 1 });
    return queries;
  }

  insert.run();
  const withOne = await countQueries();
  for (let i = 0; i < 50; i++) insert.run();

  assert.equal(await countQueries(), withOne);
  await t.close();
});
