// Lambda runs in UTC, so reproduce that whatever the machine's timezone is.
process.env.TZ = 'UTC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { runDigest } from '../server/lib/digest.js';

test('digest covers the whole IST day on a UTC server', async () => {
  const db = openDb();
  migrate(db);
  const insert = db.prepare('INSERT INTO leads (name, email, message, created_at) VALUES (?, ?, ?, ?)');
  const add = (name, istTime) => insert.run(name, 'a@mail.example', 'Hi', new Date(`${istTime}+05:30`).toISOString());
  add('before', '2026-03-09T23:59:59.999');
  add('first', '2026-03-10T00:00:00.000');
  add('early', '2026-03-10T02:00:00.000');
  add('last', '2026-03-10T23:59:59.999');
  add('after', '2026-03-11T00:00:00.000');

  const mailer = { send: async () => {} };
  const result = await runDigest(db, mailer, new Date('2026-03-11T09:00:00+05:30'));

  assert.deepEqual(result.leads.map((l) => l.name), ['first', 'early', 'last']);
});
