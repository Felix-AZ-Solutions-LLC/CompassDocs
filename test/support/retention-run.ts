// runRetention for the tests, without depending on winning RETENTION_LOCK.
//
// runRetention takes pg_try_advisory_xact_lock(RETENTION_LOCK) per batch and,
// when another run holds it, stops and returns busy: true with whatever it
// had done so far. The integration suite runs test files concurrently and
// several of them call runRetention, so a test's run can lose the lock to
// another file's. untilNotBusy calls `run` again (50 ms apart, up to 20 tries,
// then it fails the test saying so) while the result is busy, and returns the
// results of all the tries merged,
// so a run that closed in one try and anonymised in the next still reports
// both. `run` is a thunk so this file does not import lib/helpdesk/retention
// itself (the test files import it after setting up their database).

import assert from "node:assert/strict";
import type { RetentionRunResult } from "../../src/lib/helpdesk/retention";

export async function untilNotBusy(
  run: () => Promise<RetentionRunResult>,
  opts: { tries?: number; waitMs?: number } = {}
): Promise<RetentionRunResult> {
  const tries = opts.tries ?? 20;
  const waitMs = opts.waitMs ?? 50;
  const out: RetentionRunResult = { closed: [], anonymised: [], deleted: [], failed: [], busy: true };
  for (let i = 0; i < tries; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, waitMs));
    const r = await run();
    out.closed.push(...r.closed);
    out.anonymised.push(...r.anonymised);
    out.deleted.push(...r.deleted);
    out.failed.push(...r.failed.filter((id) => !out.failed.includes(id)));
    if (!r.busy) {
      out.busy = false;
      return out;
    }
  }
  assert.fail(`runRetention was still busy (RETENTION_LOCK held elsewhere) after ${tries} tries`);
}
