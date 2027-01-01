"use client";

// Undo on a reply and on a solve (1.29.8, lib/helpdesk/undo-send): the
// notice that counts down, wherever the agent goes meanwhile, and what Undo
// does: the text, files and macro are back in the ticket's box, or the
// ticket stays open. The wait is the server's, so closing the page changes
// nothing: it goes out all the same.

import { toast } from "@/components/Toasts";
import { toastWaiting } from "@/components/toast-undo";
import type { HdMacro } from "@/lib/helpdesk/types";
import type { HdPendingSend, HdTakenBack } from "@/lib/helpdesk/undo-send-shared";
import { getJson, sendJson } from "../api";
import { POPOUT_DEAD_MS, aliveAge, openChannel, readDraft, readDraftExtras, writeDraft, writeDraftExtras, writeHandoff } from "../popout/reply-popout";
import { mergeDraft } from "../claude/draft-fill";
import { contactDraft, keepContact } from "./LogContact";
import { refOf } from "@/lib/helpdesk/ref-memory";

/** What the server answers instead of sending at once (202). */
export interface Wait {
  id: number;
  seconds: number;
}

/** Fired on `window` once a wait is over, one way or the other: { number }. */
export const SEND_SETTLED = "compass:hd-send-settled";
/** Fired on `window` with { taken, macro }; the ticket's own composer takes it and calls preventDefault. */
export const SEND_TAKEN_BACK = "compass:hd-send-taken-back";
export interface TakenBackDetail {
  taken: HdTakenBack;
  macro: HdMacro | null;
}

const url = (id: number) => `/api/helpdesk/pending-sends/${id}`;
const settled = (number: number) => window.dispatchEvent(new CustomEvent(SEND_SETTLED, { detail: { number } }));

type What = "reply" | "note" | "contact" | "solve";

/** "Sending", with what else happens as it goes. */
function words(number: number, what: What, solves: boolean): { doing: string; done: string } {
  if (what === "solve") return { doing: `Solving ${refOf(number)}`, done: `${refOf(number)} solved.` };
  const noun = what === "reply" ? "Reply sent" : what === "contact" ? "Contact logged" : "Note added";
  const doing = what === "reply" ? "Sending" : what === "contact" ? "Logging it" : "Adding the note";
  return { doing: `${refOf(number)} · ${solves ? `${doing} and solving` : doing}`, done: `${noun} on ${refOf(number)}${solves ? ", and it's solved" : ""}.` };
}

/** Undo: the server lets go of it, and its words go back where they were written. Throws the server's sentence. */
export async function takeBack(uid: number, id: number, macro: HdMacro | null, go: (href: string) => void): Promise<HdTakenBack> {
  const { taken } = await sendJson<{ taken: HdTakenBack }>(url(id), "DELETE", undefined, "Couldn't take it back.");
  if (taken.kind !== "solve") {
    const event = new CustomEvent<TakenBackDetail>(SEND_TAKEN_BACK, { detail: { taken, macro }, cancelable: true });
    if (window.dispatchEvent(event)) {
      // Its ticket is not on screen: into its draft, and there.
      const n = taken.ticket_number;
      const mode = taken.contact ? "contact" : taken.kind;
      const was = readDraftExtras(uid, n, mode);
      const extras = { files: [...taken.attachments, ...was.files.filter((f) => !taken.attachments.some((x) => x.id === f.id))], macro: macro ?? was.macro };
      writeDraft(uid, n, mode, mergeDraft(taken.body, readDraft(uid, n, mode)).trim());
      writeDraftExtras(uid, n, mode, extras);
      const age = aliveAge(uid, n);
      // Log contact is in the ticket itself, which reads how and when from here (./Composer).
      if (taken.contact) keepContact(uid, n, contactDraft(taken.contact), true);
      else if (age !== null && age < POPOUT_DEAD_MS) {
        // Its reply box is in a window of its own again: hand the words to it.
        const ch = openChannel(() => {});
        ch.post({ type: "fill", n, u: uid, text: taken.body, mode: taken.kind, replace: null });
        ch.close();
      } else writeHandoff(uid, n, { mode: taken.kind, ...extras, send_id: null });
      go(`/desk/tickets/${taken.ticket_number}`);
    }
  }
  // Solved and moved on to the next ticket (./after-solve): back to this one.
  if (taken.kind === "solve" && !new RegExp(`/desk/tickets/${taken.ticket_number}$`).test(window.location.pathname)) go(`/desk/tickets/${taken.ticket_number}`);
  settled(taken.ticket_number);
  return taken;
}

/** The notice for a reply, a note or a solve that waits, then what became of it. */
export function announceWait(w: Wait, o: { uid: number; number: number; what: What; solves?: boolean; macro?: HdMacro | null; go: (href: string) => void }): void {
  const { doing, done } = words(o.number, o.what, o.solves === true);
  let back = false;
  toastWaiting(doing, w.seconds * 1000, async () => {
    // Said when it worked; a refusal ("Too late: it was sent.") is the server's sentence.
    try {
      back = true;
      await takeBack(o.uid, w.id, o.macro ?? null, o.go);
      return { ok: true, text: o.what === "solve" ? `${refOf(o.number)} stays open.` : `${o.what === "contact" ? "Nothing was logged" : "Nothing was sent"}. It's back in the box.` };
    } catch (e) {
      back = false;
      return { ok: false, text: (e as Error).message };
    }
  });
  const ask = (tries: number) => async () => {
    if (back) return;
    const p = await getJson<{ pending: HdPendingSend }>(url(w.id)).then((r) => r.pending, () => null);
    if (!p || p.state === "waiting" || p.state === "sending" || p.state === "posted") {
      // A busy or restarting server sends it within a minute or two; the ticket shows it until then.
      if (tries > 0) setTimeout(ask(tries - 1), 1500);
      return;
    }
    if (p.state === "undone") return;
    if (p.state === "failed") toast("error", `${o.what === "solve" ? `${refOf(o.number)} wasn't solved.` : o.what === "contact" ? `Your contact on ${refOf(o.number)} wasn't logged.` : `Your ${o.what} on ${refOf(o.number)} wasn't sent.`} ${p.error}`);
    else if (p.error) toast("error", `${o.what === "contact" ? "Logged" : "Sent"} on ${refOf(o.number)}, but not all of it was done. ${p.error}`);
    else toast("ok", done);
    settled(o.number);
  };
  setTimeout(ask(8), w.seconds * 1000 + 600);
}
