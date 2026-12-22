# Incidents

Each fix has its own commit and a test that fails without it. The causes were found by reading the request path for each report against the production notes in the README, then confirmed by running the new test against the code before the fix.

Before starting, `npm test` failed on Node 22 because `node --test test/` does not accept a directory. The script is now `node --test --test-force-exit` (the flag stops a failed test from hanging the run).

## 1. Late-night leads missing from the summary

**How I found it:** `digestWindow` built the end of the day with `+05:30` but the start without it.
**Cause:** The comment assumed Lambda in Mumbai runs on IST. Lambda's clock is UTC in every region, so the window started at 05:30 IST. The README's "server clock is in IST" note is wrong.
**Fix:** Added `+05:30` to the start. The test forces `TZ=UTC`, because the bug is invisible on a laptop set to IST.

## 2. "Leads today" drops to zero

**How I found it:** The counter was a variable inside `createApp`, and the README says Lambda runs several copies and shuts down idle ones.
**Cause:** Each copy counted only its own requests, and a new copy started at zero. The day boundary also followed the server's timezone.
**Fix:** `/api/stats` counts rows in the database since midnight IST (`lib/time.js`).

## 3. Slow lead list

**How I found it:** The route ran queries inside a loop over the leads.
**Cause:** Two extra queries per lead. With 400 leads that is about 800 round trips at 10 ms each, roughly 8 seconds (estimated from the README latency, not measured in production).
**Fix:** One query with a join and a count subquery, plus indexes (`004`). The test checks that the query count does not grow with the number of leads.

## 4. Managers see other teams' leads

**How I found it:** Compared `leadScope` with the rules in its own comment, then checked every route that reads a lead.
**Cause:** Managers got the same unrestricted scope as admins. Separately, opening a lead or adding a note by id applied no scope at all.
**Fix:** Managers are limited to their team, and by-id routes use the same scope. A hidden lead returns 404, so ids don't reveal whether it exists.

## 5. Notes empty after the migration

**How I found it:** Read `003_notes_content.sql`.
**Cause:** `UPDATE ... WHERE content IS NOT NULL` ran on a brand new column that was entirely NULL, so nothing was copied.
**Fix:** `003` has already run in production, so `005` copies `body` into `content` where it is NULL. No text was lost. The seed script also wrote only `body`, so it now writes both.

## 6. Duplicate leads and thank-you emails

**How I found it:** The form sends a `submission_id`, but the server only stored it.
**Cause:** Repeated taps reached the API as separate requests, and each one sent an email and inserted a lead.
**Fix:** A unique index (`006`) and `ON CONFLICT DO NOTHING`. The lead is saved first, and only the request that inserted it sends the email. A check-then-insert would still race between Lambda copies. The Send button is also disabled while sending.

Existing duplicate leads are kept (they may have notes); only their repeated `submission_id` is cleared.

**Trade-off:** If the email fails, the error is logged and the lead is kept, but the email is not retried.

## Deploying

Apply migrations `004` to `006` with `npm run migrate` before releasing the new code, since the duplicate protection needs the index.

## Noticed but not changed (outside the six reports)

- There is no real authentication: anyone can set the `x-user-id` header. This should be fixed before the access rules can be relied on.
- `POST /api/internal/digest` is public and returns lead names and emails. Protecting it needs a matching change in the scheduler.
