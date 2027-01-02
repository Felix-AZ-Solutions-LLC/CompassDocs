"use client";

// Comments under a document: flat thread + composer with @mention
// autocomplete. Type "@" and a few letters to get a picker of active users;
// selecting one inserts their name and queues them for notification (email +
// dashboard notice) when the comment posts. Admins can remove any comment;
// authors their own, and theirs alone they can edit in place (1.29.3): the
// comment then says "edited", and only people newly mentioned hear of it.
// Deleted comments keep their slot ("removed") so the thread stays coherent.

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { confirmDialog } from "@/components/Dialog";
import { controlClass, SectionEmpty } from "@/components/form";
import { MessageSquare, Pencil, Trash2 } from "lucide-react";
import { RelativeTime } from "@/components/RelativeTime";
import { useAction } from "@/lib/use-action";

interface Mention {
  id: number;
  name: string;
}

interface CommentRow {
  id: number;
  user_id: number | null;
  author_name: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  deleted_by: string;
  mentions: Mention[];
}

interface MentionableUser {
  id: number;
  name: string;
  username: string;
}

/** Render a comment body with the @mentions highlighted. */
function BodyWithMentions({ body, mentions }: { body: string; mentions: Mention[] }) {
  if (mentions.length === 0) return <>{body}</>;
  // Split on any "@Name" occurrence (longest names first so "Sam Hill" wins
  // over "Sam").
  const names = [...mentions].sort((a, b) => b.name.length - a.name.length).map((m) => m.name);
  const pattern = new RegExp(
    `@(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "g"
  );
  const parts = body.split(pattern);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span
            key={i}
            className="rounded-sm bg-compass-50 px-1 font-medium text-compass-700 dark:bg-compass-100 dark:text-compass-300"
          >
            @{part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

/** The most characters of a comment (lib/comments COMMENT_MAX_LEN). */
const MAX = 4000;

/** The names a text still says, out of the people picked for it (they may have been typed over since). */
const stillNamed = (body: string, people: Mention[]) => people.filter((m) => body.includes(`@${m.name}`));

/**
 * Where a comment is written: a new one, or one being edited. The @mention
 * picker, Escape and the "Will notify" line are the same for both. `submit`
 * answers with what went wrong, or null.
 */
function CommentBox({
  label,
  placeholder,
  initial = "",
  mentioned = [],
  told = [],
  currentUserId,
  loadUsers,
  action,
  busyAction,
  submit,
  onCancel,
  autoFocus = false,
}: {
  label: string;
  placeholder?: string;
  initial?: string;
  /** People already mentioned in it. */
  mentioned?: Mention[];
  /** Of those, the ones an edit doesn't tell again. */
  told?: Mention[];
  currentUserId: number;
  loadUsers: () => Promise<MentionableUser[]>;
  action: string;
  busyAction: string;
  submit: (body: string, mentionIds: number[]) => Promise<string | null>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [body, setBody] = useState(initial);
  const [mentions, setMentions] = useState<Mention[]>(mentioned);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const errorId = useId();

  // @mention picker state
  const [users, setUsers] = useState<MentionableUser[] | null>(null);
  const [picker, setPicker] = useState<{ query: string; at: number } | null>(null);
  const [pickerIndex, setPickerIndex] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!autoFocus || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [autoFocus]);

  function onBodyChange(next: string, caret: number) {
    setBody(next);
    // Look backwards from the caret for an "@query" being typed.
    const upToCaret = next.slice(0, caret);
    const m = upToCaret.match(/(^|\s)@([\p{L}\p{N} ._-]{0,30})$/u);
    if (m) {
      if (!users) void loadUsers().then(setUsers);
      setPicker({ query: m[2], at: caret - m[2].length - 1 });
      setPickerIndex(0);
    } else {
      setPicker(null);
    }
  }

  const suggestions =
    picker && users
      ? users
          .filter(
            (u) =>
              u.id !== currentUserId &&
              (u.name.toLowerCase().includes(picker.query.toLowerCase()) ||
                u.username.toLowerCase().includes(picker.query.toLowerCase()))
          )
          .slice(0, 6)
      : [];

  // It opens below the box, which may be the end of the screen.
  const offered = suggestions.length;
  useEffect(() => {
    if (offered > 0) list.current?.scrollIntoView?.({ block: "nearest" });
  }, [offered]);

  function pick(u: MentionableUser) {
    if (!picker) return;
    const display = u.name || u.username;
    const before = body.slice(0, picker.at);
    const after = body.slice(picker.at + 1 + picker.query.length);
    setBody(`${before}@${display} ${after}`);
    setMentions((prev) => (prev.some((m) => m.id === u.id) ? prev : [...prev, { id: u.id, name: display }]));
    setPicker(null);
    box.current?.focus();
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || saving) return;
    setSaving(true);
    setError("");
    const problem = await submit(body, stillNamed(body, mentions).map((m) => m.id)).catch(() => "Couldn't reach the server. Try again.");
    setSaving(false);
    if (problem) {
      setError(problem);
      return;
    }
    setBody("");
    setMentions([]);
  }

  const willTell = stillNamed(body, mentions).filter((m) => !told.some((t) => t.id === m.id));
  return (
    <form onSubmit={send} className="relative">
      {error && (
        <div id={errorId} role="alert" className="mb-2 text-sm text-red-600">
          {error}
        </div>
      )}
      <textarea
        ref={box}
        value={body}
        onChange={(e) => onBodyChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
        onKeyDown={(e) => {
          if (picker && suggestions.length > 0) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setPickerIndex((i) => (i + 1) % suggestions.length);
              return;
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setPickerIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
              return;
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              pick(suggestions[pickerIndex]);
              return;
            } else if (e.key === "Escape") {
              setPicker(null);
              return;
            }
          }
          // Leaves the comment as it was; words already changed are not thrown away by a key.
          if (e.key === "Escape" && onCancel && body === initial) onCancel();
        }}
        rows={3}
        maxLength={MAX}
        aria-label={label}
        aria-describedby={error ? errorId : undefined}
        placeholder={placeholder}
        className={controlClass(false, "rounded-xl")}
      />
      {/* Under the box and in the page, not over it: the box is the last thing on the page, so a floating list covered the comment being answered. */}
      {suggestions.length > 0 && (
        <div ref={list} role="listbox" aria-label="People to mention" className="mt-1 w-72 max-w-full scroll-mb-4 rounded-lg border border-slate-200 bg-surface p-1">
          {suggestions.map((u, i) => (
            <button
              key={u.id}
              type="button"
              role="option"
              aria-selected={i === pickerIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(u);
              }}
              className={`block w-full rounded-sm px-2 py-1.5 text-left text-sm ${
                // 700, not 800: only .text-compass-600/700 get a dark-mode
                // lightening in globals.css, so 800 is unreadable in dark.
                i === pickerIndex ? "bg-compass-50 text-compass-700" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              {u.name || u.username}
              {u.name && <span className="ml-2 text-xs text-slate-500">{u.username}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500">
          {willTell.length > 0 && `Will notify: ${willTell.map((m) => m.name).join(", ")}`}
        </span>
        <span className="ml-auto flex items-center gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} disabled={saving} className={buttonClass("ghost")}>
              Cancel
            </button>
          )}
          <button type="submit" disabled={saving || !body.trim()} className={buttonClass("primary")}>
            {saving ? busyAction : action}
          </button>
        </span>
      </div>
    </form>
  );
}

export function DocComments({
  docId,
  currentUserId,
  isAdmin,
}: {
  docId: number;
  currentUserId: number;
  isAdmin: boolean;
}) {
  const [comments, setComments] = useState<CommentRow[] | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [editing, setEditing] = useState<number | null>(null);
  const { run, isBusy } = useAction();
  const users = useRef<Promise<MentionableUser[]> | null>(null);
  /** The Edit button to put focus back on once its box is gone. */
  const backTo = useRef<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/documents/${docId}/comments`);
    if (!res.ok) return;
    const data = await res.json();
    setEnabled(data.enabled);
    setComments(data.comments ?? []);
  }, [docId]);

  useEffect(() => {
    load();
  }, [load]);

  const loadUsers = useCallback(() => {
    users.current ??= fetch("/api/users/mentionable")
      .then(async (res) => (res.ok ? ((await res.json()).users as MentionableUser[]) : []))
      .catch(() => {
        users.current = null; // asked again at the next @
        return [];
      });
    return users.current;
  }, []);

  function stopEditing(id: number) {
    backTo.current = id;
    setEditing(null);
  }
  useEffect(() => {
    if (editing !== null || backTo.current === null) return;
    document.getElementById(`comment-edit-${backTo.current}`)?.focus();
    backTo.current = null;
  }, [editing]);

  async function send(method: "POST" | "PATCH", url: string, body: string, mention_ids: number[], fallback: string): Promise<{ comment: CommentRow } | { error: string }> {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body, mention_ids }) });
    const data = await res.json().catch(() => ({}));
    return res.ok && data?.comment ? { comment: data.comment } : { error: data?.error || fallback };
  }

  async function add(body: string, ids: number[]) {
    const r = await send("POST", `/api/documents/${docId}/comments`, body, ids, "Failed to post the comment.");
    if ("error" in r) return r.error;
    setComments((prev) => [...(prev ?? []), r.comment]);
    return null;
  }

  async function save(c: CommentRow, body: string, ids: number[]) {
    if (body.trim() !== c.body) {
      const r = await send("PATCH", `/api/comments/${c.id}`, body, ids, "Couldn't save the comment.");
      if ("error" in r) return r.error;
      setComments((prev) => (prev ?? []).map((x) => (x.id === c.id ? r.comment : x)));
    }
    stopEditing(c.id);
    return null;
  }

  async function remove(id: number) {
    if (!(await confirmDialog({ title: "Remove this comment?", confirmLabel: "Remove", danger: true }))) return;
    const ok = await run(id, () => fetch(`/api/comments/${id}`, { method: "DELETE" }), {
      fallback: "Couldn't remove the comment.",
      refresh: false,
    });
    if (ok) await load();
  }

  if (!enabled || comments === null) return null;

  return (
    <section id="comments" className="mt-10 border-t border-slate-100 pt-6 print:hidden">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-slate-900">
        <MessageSquare className="h-5 w-5 text-slate-400" />
        Comments
        {comments.length > 0 && (
          <span className="text-sm font-normal text-slate-500">({comments.filter((c) => !c.deleted_at).length})</span>
        )}
      </h2>

      <ul className="space-y-4">
        {comments.map((c) => {
          const mine = c.user_id === currentUserId;
          return (
            <li key={c.id} className="rounded-xl border border-slate-200 bg-surface px-4 py-3">
              {c.deleted_at ? (
                <p className="text-sm italic text-slate-500">Comment removed by {c.deleted_by || "a moderator"}.</p>
              ) : (
                <>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3">
                    <span className="text-sm font-semibold text-slate-800">{c.author_name}</span>
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <RelativeTime value={c.created_at} />
                      {c.edited_at && (
                        <span className="mr-1">
                          {" · edited "}
                          <RelativeTime value={c.edited_at} />
                        </span>
                      )}
                      {mine && editing !== c.id && (
                        <button
                          id={`comment-edit-${c.id}`}
                          type="button"
                          onClick={() => setEditing(c.id)}
                          data-tt="Edit"
                          aria-label="Edit your comment"
                          className={iconButtonClass()}
                        >
                          <Pencil aria-hidden />
                        </button>
                      )}
                      {(isAdmin || mine) && (
                        <button
                          type="button"
                          onClick={() => remove(c.id)}
                          disabled={isBusy(c.id)}
                          data-tt="Remove"
                          aria-label={mine ? "Remove your comment" : `Remove the comment by ${c.author_name} (moderation)`}
                          className={iconButtonClass("quiet", "sm", "hover-danger")}
                        >
                          <Trash2 aria-hidden />
                        </button>
                      )}
                    </span>
                  </div>
                  {editing === c.id ? (
                    <CommentBox
                      label="Edit your comment"
                      initial={c.body}
                      mentioned={c.mentions}
                      told={c.mentions}
                      currentUserId={currentUserId}
                      loadUsers={loadUsers}
                      action="Save"
                      busyAction="Saving…"
                      submit={(body, ids) => save(c, body, ids)}
                      onCancel={() => stopEditing(c.id)}
                      autoFocus
                    />
                  ) : (
                    <p className="whitespace-pre-line text-sm text-slate-700">
                      <BodyWithMentions body={c.body} mentions={c.mentions} />
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
        {comments.length === 0 && (
          <li>
            <SectionEmpty>No comments yet — start the discussion.</SectionEmpty>
          </li>
        )}
      </ul>

      <div className="mt-4">
        <CommentBox
          label="Add a comment"
          placeholder="Add a comment… type @ to mention someone (they'll be notified)"
          currentUserId={currentUserId}
          loadUsers={loadUsers}
          action="Comment"
          busyAction="Posting…"
          submit={add}
        />
      </div>
    </section>
  );
}
