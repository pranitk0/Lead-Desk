-- Existing duplicates would block the index. Keep every lead, but only the first keeps the id.
UPDATE leads SET submission_id = NULL
WHERE submission_id IS NOT NULL
  AND id NOT IN (SELECT MIN(id) FROM leads WHERE submission_id IS NOT NULL GROUP BY submission_id);

-- NULLs never conflict in SQLite, so leads without an id are unaffected.
CREATE UNIQUE INDEX idx_leads_submission_id ON leads (submission_id);
