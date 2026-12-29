"use client";

// "This emails 214 people" (1.29.11): the question before an announcement or
// a newsletter is mailed, with the number the server counted a moment ago.
// The send says that number back. When it isn't the number any more the
// server sends nothing and answers with the new one, and the question is
// asked again, so the number somebody said yes to is the number that goes.

import { confirmDialog } from "@/components/Dialog";
import { peopleWord } from "@/lib/announcements-shared";

export type SendAnswer = { ok: true; data: any } | { ok: false; error: string; canceled?: boolean; data?: any };

/**
 * `count` is the number to ask about first; `send` posts it and answers with
 * the server's Response. `about` is the sentence under the question.
 */
export async function askThenSend(opts: { count: number; about: string; confirmLabel: string; send: (people: number) => Promise<Response> }): Promise<SendAnswer> {
  let people = opts.count;
  let moved = false;
  for (;;) {
    if (people === 0) return { ok: false, error: "Nobody would get this by email: there is no active account with an address whose notification settings allow it." };
    const yes = await confirmDialog({
      title: moved ? `This emails ${peopleWord(people)} now` : `This emails ${peopleWord(people)}`,
      body: `${moved ? "The number changed since you were asked, and nothing was sent yet. " : ""}${opts.about}`,
      confirmLabel: opts.confirmLabel,
    });
    if (!yes) return { ok: false, error: "", canceled: true };
    const res = await opts.send(people).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (res?.ok) return { ok: true, data };
    if (res?.status === 409 && typeof data?.people === "number" && data.people !== people) {
      people = data.people;
      moved = true;
      continue;
    }
    return { ok: false, error: data?.error || "No answer came from the server. Reload the page to see whether it went out.", data };
  }
}
