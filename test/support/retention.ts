// node:test runs test files in parallel processes against one database.
// runRetention takes RETENTION_LOCK with pg_try_advisory_xact_lock, so while
// another file's run holds it (one batch's transaction) it stops and answers
// `busy: true` with nothing done. Its `only` keeps each file to its own
// tickets, so running again once the lock is free is safe.
//
// This module imports nothing at runtime (the type import is erased), so a
// file that sets its environment and stubs before requiring the app's
// modules can import it at the top.

import type { RetentionRunResult } from "../../src/lib/helpdesk/retention";

/**
 * Calls `run` (a runRetention call) again, after a short wait, while another
 * file's run holds the lock. The ids closed, anonymised, deleted and failed
 * are added up over the tries: a run can close tickets and then find the lock
 * taken before its anonymise or delete phase. A run that failed a ticket
 * tries it again, so `failed` keeps each id once. The waits are short (the
 * lock is held for one batch); throws if it is still busy after `withinMs`.
 */
export async function runRetentionSettled(run: () => Promise<RetentionRunResult>, withinMs = 15_000): Promise<RetentionRunResult> {
  const total: RetentionRunResult = { closed: [], anonymised: [], deleted: [], failed: [], busy: false };
  const until = Date.now() + withinMs;
  for (let tries = 1; ; tries++) {
    const r = await run();
    total.closed.push(...r.closed);
    total.anonymised.push(...r.anonymised);
    total.deleted.push(...r.deleted);
    for (const id of r.failed) if (!total.failed.includes(id)) total.failed.push(id);
    if (!r.busy) return total;
    if (Date.now() >= until) throw new Error(`runRetention stayed busy (another file's run held RETENTION_LOCK) through ${tries} tries in ${withinMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 25 + Math.random() * 100));
  }
}
