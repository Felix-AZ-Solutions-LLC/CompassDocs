import "server-only";

// What a reviewer's answer sends (1.29.13): to whoever sent the change, that
// it was approved or sent back and why; to whoever suggested an edit, a reply.
// By bell, chat and email as each of them has chosen (lib/notify-policy,
// events cr_resolved and suggestion_answered).
//
// Once: the caller sends only after the row's own status moved from pending
// or open, which one request wins, so a second press or a second reviewer
// writes to nobody. Never to oneself.

import { getDocument, getUserById } from "./db";
import { canSeeDrafts, scopeAllows, spaceScopeFor } from "./access";
import { emailGate, emailRecipients } from "./notify-policy";
import { logEvent } from "./log";
import { mailConfigured } from "./mail-config";
import { mailOrigin } from "./workspace-origin";
import { crResolvedBody, notify, type NotificationEvent } from "./notifications";
import { renderEmail } from "./email-templates";
import { sendMail } from "./mailer";
import type { SessionUser } from "./types";

interface Notice {
  to: number;
  kind: Extract<NotificationEvent["kind"], "cr_resolved" | "suggestion_answered">;
  title: string;
  body?: string;
  link: string;
  actor: string;
  template: string;
  vars: (origin: string) => Record<string, string>;
}

async function send(n: Notice): Promise<void> {
  const origin = await mailOrigin();
  const item = { title: n.title, body: n.body ?? "", link: n.link };
  await notify([n.to], { kind: n.kind, title: n.title, body: n.body, link: n.link || undefined, actorName: n.actor, origin });
  if (!(await mailConfigured())) return;
  const [person] = await emailRecipients([n.to]);
  if (!person) return;
  const gate = await emailGate([person.id], n.kind);
  if (!gate.allows(person.id)) return;
  const { subject, text, html } = await renderEmail(n.template, { ...n.vars(origin), manage_url: `${origin}/account/notifications` }, origin);
  await gate.route(person.id, item, () => sendMail([person.email], subject, text, html, undefined, undefined, { kind: "review_answer" }));
}

const quietly = (what: string, id: number) => (e: unknown) =>
  logEvent("error", "review.notice_failed", { [what]: id, error: e instanceof Error ? e.message : String(e) });

/** The author hears what became of their change, with the reviewer's words. */
export async function tellAuthor(input: {
  request: { id: number; title: string; document_id: number; created_by: number };
  reviewer: { id: number; name: string };
  decision: "approved" | "sent back";
  note: string;
  /** What an approval did to the confirmations, as a sentence. */
  outcome?: string | null;
}): Promise<void> {
  const { request, reviewer, decision, note, outcome = null } = input;
  if (request.created_by === reviewer.id) return;
  const link = `/doc/${request.document_id}`;
  await send({
    to: request.created_by,
    kind: "cr_resolved",
    title: `${reviewer.name} ${decision === "approved" ? "approved" : "sent back"} "${request.title}"`,
    body: crResolvedBody(note, outcome),
    link,
    actor: reviewer.name,
    template: "change_decided",
    vars: (origin) => ({
      reviewer_name: reviewer.name,
      decision,
      doc_title: request.title,
      note,
      note_quote: note ? "> {{note}}" : "",
      outcome: outcome ?? "",
      doc_url: `${origin}${link}`,
    }),
  }).catch(quietly("change_request_id", request.id));
}

/**
 * Whoever suggested an edit gets an answer. Suggestions come only from
 * signed-in people (suggestions.created_by), so there is nobody else to write
 * to. The document is named and linked only while they can still open it.
 */
export async function tellSuggester(input: {
  suggestion: { id: number; document_id: number | null; proposed_title: string; created_by: number };
  reviewer: { id: number; name: string };
  reply: string;
}): Promise<void> {
  const { suggestion, reviewer, reply } = input;
  if (!reply || suggestion.created_by === reviewer.id) return;
  try {
    const person = await getUserById(suggestion.created_by);
    if (!person || person.status !== "active") return;
    const doc = suggestion.document_id === null ? undefined : await getDocument(suggestion.document_id);
    const reader = person as unknown as SessionUser;
    const opens = !!doc && scopeAllows(await spaceScopeFor(reader), doc.space_id) && (doc.status === "published" || (await canSeeDrafts(reader, doc.space_id)));
    const about = opens ? doc.title : suggestion.document_id === null ? suggestion.proposed_title : "";
    const link = opens ? `/doc/${doc.id}` : "";
    await send({
      to: person.id,
      kind: "suggestion_answered",
      title: about ? `${reviewer.name} answered your suggestion for "${about}"` : `${reviewer.name} answered your suggestion`,
      body: reply,
      link,
      actor: reviewer.name,
      template: "suggestion_answered",
      vars: (origin) => ({
        reviewer_name: reviewer.name,
        about,
        about_line: about ? " for **{{about}}**" : "",
        reply,
        doc_url: link ? `${origin}${link}` : "",
        open_line: link ? `[Open the document](${origin}${link})` : "",
      }),
    });
  } catch (e) {
    quietly("suggestion_id", suggestion.id)(e);
  }
}
