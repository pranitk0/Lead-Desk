import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, migrate } from '../server/db.js';

// A database that has only the migrations up to `last`, like an older deployment.
function databaseAt(last) {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'));
  cpSync('server/migrations', dir, { recursive: true, filter: (src) => !src.endsWith('.sql') || src.split(/[\\/]/).pop() <= last });
  const db = openDb();
  migrate(db, dir);
  rmSync(dir, { recursive: true });
  return db;
}

test('notes written before the content column keep their text', () => {
  const db = databaseAt('002_notes.sql');
  db.exec(`
    INSERT INTO users VALUES (1, 'U', 'u@test.example', 'admin', 'sales');
    INSERT INTO leads (id, name, email, message) VALUES (1, 'A', 'a@mail.example', 'Hi');
    INSERT INTO notes (lead_id, author_id, body) VALUES (1, 1, 'Called them');
  `);

  migrate(db);

  assert.equal(db.prepare('SELECT content FROM notes').get().content, 'Called them');
});

test('the unique submission_id migration keeps existing duplicate leads', () => {
  const db = databaseAt('005_backfill_notes_content.sql');
  const insert = db.prepare("INSERT INTO leads (name, email, message, submission_id) VALUES ('A', 'a@mail.example', 'Hi', 'abc')");
  insert.run();
  insert.run();

  migrate(db);

  const ids = db.prepare('SELECT submission_id FROM leads ORDER BY id').all().map((r) => r.submission_id);
  assert.deepEqual(ids, ['abc', null]);
});
