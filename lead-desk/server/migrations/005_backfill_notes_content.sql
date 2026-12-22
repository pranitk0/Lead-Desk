-- 003 filtered on `content IS NOT NULL`, which matched no rows. The text is still in `body`.
UPDATE notes SET content = body WHERE content IS NULL;
