// Sends scheduled newsletters when their time arrives. Driven by the
// instrumentation tick (once a minute); claimDueNewsletters() holds each due
// one for a few minutes, and the send itself is one job per newsletter
// (lib/newsletter-delivery) made in the transaction that takes the schedule
// off, so several instances, or one that restarts in between, never send it
// twice and never lose it (1.29.11). Server-only.

import "server-only";
import { addNewsletterComment, claimDueNewsletters, dropDueSchedule } from "./db";
import { queueNewsletterSend } from "./newsletter-delivery-start";

export async function sendDueNewsletters(): Promise<void> {
  for (const n of await claimDueNewsletters()) {
    let why: string;
    try {
      const r = await queueNewsletterSend(n, n.scheduled_origin || "", null, { scheduled: true });
      if (!("error" in r)) continue;
      why = `Scheduled send failed: ${r.error}`;
    } catch (e) {
      console.error(`[newsletter] scheduled send of #${n.id} crashed:`, e);
      why = "Scheduled send hit an unexpected error — check the server logs and send manually.";
    }
    // Sending isn't possible right now (email off, no recipients). The piece stays approved with the schedule off, and
    // the thread says why, so an approver can fix the cause and send it by hand. When the schedule is off already (it
    // was sent by hand, moved or canceled at this very moment), there is nothing to say.
    if (!(await dropDueSchedule(n.id).catch(() => false))) continue;
    console.error(`[newsletter] scheduled send of #${n.id}: ${why}`);
    await addNewsletterComment({ newsletter_id: n.id, user_id: null, author_name: "Scheduler", body: why, kind: "comment" }).catch(() => {});
  }
}
