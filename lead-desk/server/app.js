import express from 'express';
import { createMailer } from './lib/mailer.js';
import { leadScope } from './lib/access.js';
import { runDigest } from './lib/digest.js';
import { startOfIstDay } from './lib/time.js';

const TEAMS = ['sales', 'accounts'];

export function createApp({ db, mailer = createMailer(db), clock = () => new Date() } = {}) {
  const app = express();
  app.use(express.json());

  function currentUser(req) {
    const id = Number(req.get('x-user-id'));
    if (!id) return null;
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null;
  }

  function requireUser(req, res, next) {
    const user = currentUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in' });
    req.user = user;
    next();
  }

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.get('/api/users', (req, res) => {
    res.json(db.prepare('SELECT id, name, role, team FROM users ORDER BY id').all());
  });

  // Public enquiry form.
  app.post('/api/leads', async (req, res) => {
    const { name, email, phone, message, team, submission_id } = req.body ?? {};
    if (!name?.trim() || !email?.includes('@') || !message?.trim()) {
      return res.status(400).json({ error: 'Name, a valid email and a message are required' });
    }
    const leadTeam = TEAMS.includes(team) ? team : 'sales';

    // Save first: the unique index lets only one request per submission through,
    // even when two copies of the API receive it at the same moment.
    const submissionId = submission_id || null;
    const result = db
      .prepare(
        `INSERT INTO leads (name, email, phone, message, team, submission_id) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (submission_id) DO NOTHING`,
      )
      .run(name.trim(), email.trim(), phone ?? null, message.trim(), leadTeam, submissionId);

    if (result.changes === 0) {
      const { id } = db.prepare('SELECT id FROM leads WHERE submission_id = ?').get(submissionId);
      return res.status(200).json({ id });
    }

    try {
      await mailer.send({
        to: email.trim(),
        subject: 'Thanks for your enquiry',
        body: `Hi ${name.trim()}, thanks for getting in touch. Our ${leadTeam} team will reply shortly.`,
      });
    } catch (err) {
      // The lead is saved, so don't tell the visitor the enquiry failed.
      console.error(`Thank-you email failed for lead ${result.lastInsertRowid}:`, err);
    }

    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  // Counted from the database: Lambda copies don't share memory.
  app.get('/api/stats', (req, res) => {
    const { leadsToday } = db
      .prepare('SELECT COUNT(*) AS leadsToday FROM leads WHERE created_at >= ?')
      .get(startOfIstDay(clock()).toISOString());
    res.json({ leadsToday });
  });

  // Returns the lead only if this user is allowed to see it.
  function findLead(user, id) {
    const scope = leadScope(user);
    return db.prepare(`SELECT * FROM leads WHERE id = ? AND ${scope.where}`).get(Number(id), ...scope.params);
  }

  app.get('/api/leads', requireUser, (req, res) => {
    const scope = leadScope(req.user);
    // One query in total: each extra query costs a ~10 ms network round trip.
    const rows = db
      .prepare(
        `SELECT leads.*, users.name AS owner_name,
                (SELECT COUNT(*) FROM notes WHERE notes.lead_id = leads.id) AS notes_count
         FROM leads LEFT JOIN users ON users.id = leads.owner_id
         WHERE ${scope.where}
         ORDER BY leads.created_at DESC`,
      )
      .all(...scope.params);

    res.json(rows);
  });

  app.get('/api/leads/:id', requireUser, (req, res) => {
    const lead = findLead(req.user, req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    const notes = db
      .prepare(
        `SELECT notes.id, notes.content AS text, notes.created_at, users.name AS author
         FROM notes JOIN users ON users.id = notes.author_id
         WHERE notes.lead_id = ? ORDER BY notes.created_at`,
      )
      .all(lead.id);

    res.json({ ...lead, notes });
  });

  app.post('/api/leads/:id/notes', requireUser, (req, res) => {
    const text = req.body?.text?.trim();
    if (!text) return res.status(400).json({ error: 'Note text is required' });
    const lead = findLead(req.user, req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found' });

    const result = db
      .prepare('INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, ?, ?, ?)')
      .run(lead.id, req.user.id, text, text);
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  });

  // Called by the scheduler every morning at 9:00 AM IST.
  app.post('/api/internal/digest', async (req, res) => {
    res.json(await runDigest(db, mailer, clock()));
  });

  return app;
}
