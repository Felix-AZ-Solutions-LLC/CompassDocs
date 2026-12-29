"use client";

// The reply box on a portal request (Get help's recipe: a borderless
// textarea in a card, the paperclip and Send under a hairline). Sends the
// text and files together to /support/api/requests/[n]/messages, then
// reloads the page's data. 1.29.0: the text is kept in this browser until it
// is sent (components/drafts): a session that ended while someone was
// writing sends them to sign in and offers the reply when they are back.
// 1.29.7: it says that the reply went (the portal has no notices of its own,
// so it is a line in the box, gone at the next letter), and that replying to
// a solved request opens it again.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheckBig, Send } from "lucide-react";
import { Button } from "@/components/Button";
import { FormError, Textarea } from "@/components/form";
import { useDraft } from "@/components/drafts/use-draft";
import { DraftNotice } from "@/components/drafts/DraftNotice";
import { AttachFilesButton, DropVeil, FileChips } from "@/components/files/FileChips";
import { useFileIntake } from "@/components/files/use-file-intake";
import { portalSend } from "./client";
import { portalFilesHint, usePortalFiles, type PortalFileLimits } from "./portal-files";

export function PortalReply({ number, limits, solved = false }: { number: number; limits: PortalFileLimits; solved?: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const files = usePortalFiles(limits);
  const intake = useFileIntake({ onFiles: files.add, onFolders: files.addFolders, disabled: busy });
  const draft = useDraft<{ body: string }>({
    thing: `reply:${number}`,
    value: { body },
    dirty: !!body.trim(),
    files: files.done.length,
    parse: (raw) => (typeof (raw as { body?: unknown } | null)?.body === "string" ? (raw as { body: string }) : null),
    onRestore: (d) => setBody(d.body),
  });
  const signIn = `/support?next=/support/requests/${number}`;

  // From "Answer": straight into the box.
  useEffect(() => {
    if (window.location.hash === "#reply") box.current?.focus();
  }, []);

  // Solved since that reply ("This is sorted"): the box says so, not that an answer is on its way.
  useEffect(() => {
    if (solved) setSent("");
  }, [solved]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSent("");
    if (!body.trim() && !files.done.length) {
      setError("Write a reply.");
      return;
    }
    setBusy(true);
    const form = new FormData();
    form.append("body", body);
    const r = await portalSend(`/support/api/requests/${number}/messages`, form, files.done, "Couldn't send your reply. Try again.", files.progress);
    files.progress(null);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      if (r.status === 401) {
        // Signed out meanwhile. The reply waits here for them; where this browser can't keep it, they copy it first.
        if (!body.trim() || draft.flush()) window.location.assign(signIn);
        else setSignedOut(true);
      }
      return;
    }
    draft.clear();
    setBody("");
    files.clear();
    setSent(solved ? "Sent. Your request is open again." : "Sent. We'll email you when there's a reply.");
    router.refresh();
  }

  return (
    <form onSubmit={send} className="relative rounded-xl border border-slate-200 bg-surface shadow-xs" {...intake.zone}>
      <DropVeil over={intake.over} />
      <DraftNotice draft={draft} focusRef={box} className="px-4 pt-2" />
      <label htmlFor="portal-reply" className="sr-only">
        Your reply
      </label>
      <Textarea
        id="portal-reply"
        ref={box}
        rows={4}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          setSent("");
        }}
        aria-describedby={solved ? "portal-reply-solved" : undefined}
        placeholder={solved ? "Not sorted after all? Tell us here…" : "Write a reply…"}
        className="rounded-b-none border-0 bg-transparent px-4 py-3 text-base shadow-none focus:ring-0 sm:text-sm"
      />
      <div className="space-y-2 border-t border-slate-100 px-3 py-2.5">
        <FileChips files={files} label="Files to send" locked={busy} />
        {solved && !sent && (
          <p id="portal-reply-solved" className="text-sm text-slate-500">
            This request is solved. Replying opens it again.
          </p>
        )}
        <p role="status" className={sent ? "flex items-center gap-2 text-sm text-slate-700" : "sr-only"} data-testid="reply-sent">
          {sent && (
            <>
              <CircleCheckBig className="ink-ok h-4 w-4 shrink-0" aria-hidden /> {sent}
            </>
          )}
        </p>
        {error && <FormError>{error}</FormError>}
        {signedOut && (
          <p className="text-sm text-slate-600">
            This browser couldn&apos;t keep your reply. Copy it first, then{" "}
            <a href={signIn} className="link font-medium">
              sign in again
            </a>
            .
          </p>
        )}
        <div className="flex items-center gap-2">
          <AttachFilesButton onFiles={files.add} disabled={files.full || busy} />
          <span className="hidden text-xs text-slate-500 sm:inline">{portalFilesHint(limits)}</span>
          <Button type="submit" busy={busy} icon={<Send />} className="ml-auto">
            Send
          </Button>
        </div>
      </div>
    </form>
  );
}
