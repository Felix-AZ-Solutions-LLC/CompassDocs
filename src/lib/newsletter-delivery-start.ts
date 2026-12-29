// Starting a newsletter's send, from the Send button and from the scheduler
// (1.20.31; 1.29.11: by every method, so there is one way a newsletter goes
// out). The mail is rendered once, the people counted, the number checked
// against the one the sender said yes to and the size against what the
// service takes, before anything is queued. Then lib/newsletter-delivery has
// it: paced through Microsoft 365 and Azure Communication Services, all to
// the outbox at once by SMTP. Server-only.

import "server-only";
import { addNewsletterComment, listGroups, listNewsletterFiles, type Newsletter } from "./db";
import { mailConfigured, getM365SendConfig, getMailMethod } from "./mail-config";
import { buildMime } from "./mail-m365";
import { MAIL_ACS_MAX_BYTES, acsConfig } from "./mail-acs-config";
import { MAIL_M365_MAX_MIME, m365FromFor, mailTooLarge, pacedMethod } from "./mail-m365-shared";
import { newsletterMail, type NewsletterSendInput } from "./newsletter";
import { emailCountMoved, newsEmails, type NewsAudience } from "./news-recipients";
import { NEWSLETTER_PER_TICK, NewsletterSendError, newsletterDelivery, runUnpacedSend, startNewsletterSend, type NewsletterDeliveryView } from "./newsletter-delivery";
import { getAppSettings } from "./settings-store";
import { runJob } from "./shutdown";
import { mailAttachment } from "./uploads";

/** How long the page waits for an SMTP send to be handed over; the rest goes on behind it. */
const WAIT_MS = 10_000;

export const newsletterAudience = (n: Pick<Newsletter, "mode" | "group_ids">): NewsAudience => (n.mode === "groups" ? (n.group_ids || "").split(",").map(Number).filter(Boolean) : "all");

/** How many people Send would email now. */
export async function newsletterReach(n: Pick<Newsletter, "mode" | "group_ids">): Promise<number> {
  return (await newsEmails(newsletterAudience(n), "newsletter")).length;
}

/** What a newsletter's mail is made from, for a test and for the real send. */
export async function newsletterInput(n: Newsletter, origin: string): Promise<Omit<NewsletterSendInput, "to">> {
  const settings = await getAppSettings();
  return {
    subject: n.subject,
    markdown: n.body,
    orgName: settings.company_name || "CompassDocs",
    logoUrl: settings.logo_url || "",
    accent: settings.accent_color || "#2e75bd",
    origin,
    authorName: n.author_name,
    from: n.from_address || undefined,
    // 1.21.2: by path in the uploads folder as before, or by stored name from the blob store (lib/uploads).
    attachments: (await listNewsletterFiles(n.id)).map((f) => mailAttachment(f.filename, f.stored_name)),
  };
}

export interface SendRefused {
  error: string;
  status: number;
  /** The number of people it would email now, when that is why (ask again). */
  people?: number;
}

export async function queueNewsletterSend(
  n: Newsletter,
  origin: string,
  actor: { id?: number | null; name?: string } | null,
  opts: {
    scheduled?: boolean;
    /** The number the sender said yes to; a scheduled send counts when it goes. */
    saidYesTo?: unknown;
    baseUpdatedAt?: string | null;
  } = {}
): Promise<{ delivery: NewsletterDeliveryView; audience: string } | SendRefused> {
  if (!n.subject.trim() || !n.body.trim()) return { error: "The newsletter needs a subject and content.", status: 400 };
  if (!(await mailConfigured())) return { error: "Email isn't set up (Settings → Notifications → Email).", status: 422 };
  const to = newsletterAudience(n);
  if (to !== "all" && to.length === 0) return { error: "Pick at least one group, or send to everyone.", status: 400 };
  let audience = "Everyone";
  if (to !== "all") {
    const names = (await listGroups()).filter((g) => to.includes(g.id)).map((g) => g.name);
    audience = `Groups: ${names.join(", ") || to.join(", ")}`;
  }
  const recipients = await newsEmails(to, "newsletter");
  if (!opts.scheduled && opts.saidYesTo !== recipients.length) return { error: emailCountMoved(recipients.length), status: 409, people: recipients.length };
  if (!recipients.length) return { error: "No recipients matched.", status: 422 };

  const input = await newsletterInput(n, origin);
  const mail = await newsletterMail({ ...input, to });
  const paced = pacedMethod(await getMailMethod());
  // 1.21.5: through Azure Communication Services, From the platform's sender and its 10 MB limit.
  const acs = acsConfig();
  if (paced) {
    let who: { from: string; replyTo?: string };
    if (acs) who = { from: input.from || acs.sender };
    else {
      const cfg = await getM365SendConfig();
      who = m365FromFor(cfg.mailbox, cfg.fromName, input.from);
    }
    const mime = await buildMime({ from: who.from, replyTo: who.replyTo, to: recipients[0], subject: mail.subject, text: mail.text, html: mail.html, attachments: input.attachments });
    if (acs && mime.length > MAIL_ACS_MAX_BYTES) return { error: (await import("./mail-acs")).acsTooLargeSentence(mime.length), status: 422 };
    if (!acs && mime.length > MAIL_M365_MAX_MIME) return { error: mailTooLarge(mime.length), status: 422 };
  }
  try {
    let delivery = await startNewsletterSend(n.id, { ...mail, from: input.from || "", attachments: input.attachments ?? [] }, recipients, {
      audience,
      actor,
      scheduled: opts.scheduled,
      paced,
      baseUpdatedAt: opts.baseUpdatedAt,
    });
    if (paced) {
      const minutes = Math.max(1, Math.ceil(delivery.total / NEWSLETTER_PER_TICK));
      await addNewsletterComment({
        newsletter_id: n.id,
        user_id: opts.scheduled ? null : (actor?.id ?? null),
        author_name: opts.scheduled ? "Scheduler" : actor?.name || "Email",
        body: `Sending to ${delivery.total} ${delivery.total === 1 ? "recipient" : "recipients"} through ${acs ? "Azure Communication Services" : "Microsoft 365"}, about ${NEWSLETTER_PER_TICK} a minute (${minutes === 1 ? "about a minute" : `about ${minutes} minutes`}).`,
        kind: "comment",
      }).catch(() => {});
    } else {
      const work = runJob("newsletter-delivery", () => runUnpacedSend(n.id));
      await Promise.race([work, new Promise((r) => setTimeout(r, WAIT_MS).unref?.())]);
      delivery = (await newsletterDelivery(n.id)) ?? delivery;
    }
    return { delivery, audience };
  } catch (e) {
    if (e instanceof NewsletterSendError) return { error: e.message, status: e.status };
    throw e;
  }
}
