"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { UnsavedHint } from "@/components/SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { chipClass } from "@/components/Chip";
import { buttonClass, iconButtonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, ClipboardCheck, House, ShieldCheck, Sparkles, X } from "lucide-react";
import { EmptyState, Field, Select, Textarea, TextInput, Toggle } from "./form";
import { StatusBadge } from "./Badges";
import { confirmDialog } from "./Dialog";
import { ReconfirmHost, assessChange, reconfirmDialog, sameText, NOTE_MIN, NOTE_MAX, NOTE_TOO_SHORT } from "./ReconfirmModal";
import type { ReconfirmResult, ReconfirmText } from "./ReconfirmModal";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";
import { undoDocuments } from "./undo-documents";
import { useDraft } from "./drafts/use-draft";
import { versionMark } from "@/lib/drafts";
import { sheetRem } from "@/lib/reading-prefs";
import { FileChips } from "./files/FileChips";
import { DraftKept, DraftNotice, keptLeavePrompt } from "./drafts/DraftNotice";
import { Popover } from "./Popover";
import { EntityPicker } from "./EntityPicker";
import { MarkdownView } from "./MarkdownView";
import { useReading } from "./PageWidth";
import { DocFacts, hasFacts } from "./doc/DocFacts";
import { ReadingOptions } from "./doc/ReadingOptions";
import { Sheet } from "./doc/Sheet";
import { asEditorWrites, RichTextEditor } from "./RichTextEditor";
import { clashOf, resolveClash, type Clash, type ClashFields, type ClashNames } from "./editor/clash";
import { ClashPanel } from "./editor/ClashPanel";
import { FoldLine } from "./editor/FoldLine";
import { InsertMenu } from "./editor/InsertMenu";
import { markdownInsertItems } from "./editor/insert-items";
import { MarkdownPane, type MarkdownPaneHandle } from "./editor/MarkdownPane";
import { fileMarkdown } from "./editor/place-file";
import { SheetTitle } from "./editor/SheetTitle";
import { useTextFiles, type SendFile } from "./editor/use-text-files";
import { TagInput } from "./TagInput";
import { useFormatDate } from "./SettingsProvider";
import { postForm } from "@/lib/post-form";
import type { Side } from "@/lib/merge-text";
import { blockModKey, modLabel } from "@/lib/hotkeys";
import { overlayOpen } from "@/lib/overlay-stack";
import { DOC_TYPES } from "@/lib/types";
import type { DocType, DocStatus, Space } from "@/lib/types";
import type { EditDefault } from "@/lib/compliance-settings";
import { changeSummary, suggestReconfirm } from "@/lib/diff";
import { people } from "@/components/compliance/copy";
import { PolicyFactsFields, cleanPoints } from "./handbooks/PolicyFactsFields";
import { AiPlanLine, aiPausedText, useAiPlan } from "./plan/AiPlan";

type EditorTab = "rich" | "markdown" | "preview";

interface ProofChange {
  type: string;
  before: string;
  after: string;
  note: string;
}
interface ProofResult {
  mode: "ai" | "unavailable";
  revised?: string;
  changes?: ProofChange[];
  truncated?: boolean;
  message?: string;
}

// Mirror of the writing-assist types in @/lib/ai (kept local so this client
// component doesn't pull in the server-only AI module).
type WriteAction = "draft" | "improve" | "expand" | "shorten" | "summarize" | "tone";
type WriteTone = "professional" | "friendly" | "concise" | "confident";
interface WriteResult {
  mode: "ai" | "unavailable";
  text?: string;
  truncated?: boolean;
  message?: string;
}

interface Category {
  id: number;
  space_id: number;
  name: string;
}

/**
 * Read confirmation as the editor needs it (A3, 1.10.0): whether the document
 * asks readers to confirm, the per-document edit default (A5, 1.10.1: 'ask'
 * opens the question on every text save, 'material' only when the change
 * looks material, 'reset' never asks and always re-asks everyone) and the
 * counts from `ackSummary` for the header chip. The confirmed baseline text
 * is fetched when a save needs it.
 */
export interface EditorAck {
  required: boolean;
  editDefault: EditDefault;
  summary: {
    eligible: number;
    current: number;
    pending: number;
    version_id: number | null;
    rev: number | null;
    latest_version_id: number | null;
    latest_rev: number | null;
  };
}

/** A change this person sent for review that was sent back (1.44.6): their text, and what the reviewer said. */
export interface SentBack {
  title: string;
  content: string;
  summary: string;
  tags: string[];
  type: DocType;
  /** Where it was to move, if anywhere. */
  space_id: number | null;
  /** "" when the account is gone. */
  by: string;
  at: string;
  note: string;
  /** Somebody saved the document after this was sent. */
  changedSince: boolean;
}

interface Initial {
  id?: number;
  space_id?: number;
  category_id?: number | null;
  title: string;
  type: DocType;
  status: DocStatus;
  summary: string;
  tags: string[];
  content: string;
  author: string;
  parent_id?: number | null;
  publish_at?: string | null;
  archive_at?: string | null;
  /** Concurrency token: the updated_at this editor session loaded. */
  updated_at?: string;
  ack?: EditorAck;
  /** Handbooks 1.18.0: the policy page's "In short" points and "Applies to" line (edit mode). */
  summary_points?: string[];
  applies_to?: string;
  /** 1.38.0. Undefined on a working copy: a merge carries the text, not this. */
  cover?: boolean;
  /** What a policy's or a procedure's facts box says besides the fields here (components/doc/DocFacts). */
  facts?: { owner: string; lastReviewed: string | null };
}

/** What GET /api/documents/[id]/ack?baseline=1 answers (the parts the editor reads). */
interface AckFetched {
  eligible: number;
  current: number;
  rev: number | null;
  /** The document's edit default as it stands now (it may have changed since the editor loaded). */
  edit_default?: EditDefault;
  /** The workspace's "Require a reason for editorial fixes too" (E4). */
  keep_reason_required?: boolean;
  baseline?: { version_id: number | null; rev: number | null; title: string; content: string } | null;
}

/** How a save that changes the text of a confirmed document was decided (A3/A5). */
type Asked =
  /** Nothing to decide, or the document's 'material' setting keeps a change that looks editorial (the server records it). */
  | { kind: "none" }
  /** The question was put; null is Cancel. */
  | { kind: "asked"; answer: ReconfirmResult | null }
  /** The document's 'reset' setting decided: no question, the change note is the reason. */
  | { kind: "setting"; decision: ReconfirmResult }
  /** 'reset' without a usable change note: the field says so and the save stops. */
  | { kind: "blocked" };

/** The help line under the change note, by the document's edit default (A5). */
const EDIT_DEFAULT_HELP: Record<EditDefault, string> = {
  ask: "Saving will ask whether readers must re-confirm.",
  material:
    "Saving asks whether readers must re-confirm only when the change looks material; a smaller edit is saved as an editorial fix and recorded.",
  reset: "Every change to the text asks everyone to re-confirm, so a change note is required.",
};

/** What PUT echoes once the save has been classified (A2). */
interface AckOutcome {
  changed?: boolean;
  substantive?: boolean;
  reset?: boolean;
  confirmations_reset?: number;
  policy?: string;
  source?: string;
}

/** What the draft keeper keeps of the editor (1.29.0): every field a writer can change. */
interface EditorDraft {
  space_id: number | undefined;
  category_id: number | null;
  title: string;
  type: DocType;
  publish_at: string;
  archive_at: string;
  summary: string;
  tags: string;
  content: string;
  parent_id: number | null;
  change_note: string;
  points: string[];
  applies_to: string;
  cover?: boolean;
  /** A new document an image upload already saved as a draft: a restored text goes on in it, not in a second one. */
  saved_as?: { id: number; updated_at: string | null };
}

/** What is saved now: what the page loaded, then what each save answered (1.29.4: the editor stays open after one). */
interface SavedDoc {
  id: number;
  space_id: number;
  category_id: number | null;
  parent_id: number | null;
  title: string;
  type: DocType;
  status: DocStatus;
  summary: string;
  tags: string[];
  content: string;
  publish_at: string | null;
  archive_at: string | null;
  updated_at: string | null;
  summary_points: string[];
  applies_to: string;
  cover: boolean;
}

/** GET, POST and PUT /api/documents all answer a document in this shape. */
function savedDoc(d: Record<string, unknown> & Partial<Initial>): SavedDoc {
  return {
    id: d.id as number,
    space_id: d.space_id as number,
    category_id: d.category_id ?? null,
    parent_id: d.parent_id ?? null,
    title: d.title ?? "",
    type: d.type as DocType,
    status: d.status as DocStatus,
    summary: d.summary ?? "",
    tags: d.tags ?? [],
    content: d.content ?? "",
    publish_at: d.publish_at ?? null,
    archive_at: d.archive_at ?? null,
    updated_at: typeof d.updated_at === "string" ? d.updated_at : null,
    summary_points: d.summary_points ?? [],
    applies_to: d.applies_to ?? "",
    cover: d.cover === true,
  };
}

/** The mark of what is saved, for the draft keeper: the same after a save here as after loading the page again. */
const markOf = (d: SavedDoc): string =>
  versionMark([d.space_id, d.category_id, d.title, d.type, d.summary, d.tags, d.content, d.parent_id, d.publish_at, d.archive_at, d.summary_points, d.applies_to, ...(d.cover ? ["cover"] : [])]);

/** An instant as a datetime-local field holds it, "" for none. */
function toLocal(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const fieldsOf = (d: SavedDoc): ClashFields => ({
  title: d.title,
  content: d.content,
  summary: d.summary,
  tags: d.tags.join(", "),
  type: d.type,
  space_id: d.space_id,
  category_id: d.category_id,
  parent_id: d.parent_id,
  publish_at: toLocal(d.publish_at),
  archive_at: toLocal(d.archive_at),
  points: d.summary_points,
  applies_to: d.applies_to,
  cover: d.cover,
});

/** Every field a writer can change, serialised, for "is there anything unsaved". */
const snapshotOf = (f: ClashFields & { change_note: string }): string =>
  JSON.stringify([
    f.space_id,
    f.category_id,
    f.title,
    f.type,
    f.publish_at,
    f.archive_at,
    f.summary,
    f.tags,
    f.content,
    f.parent_id,
    f.change_note,
    cleanPoints(f.points),
    f.applies_to.trim(),
    f.cover,
  ]);

/** Saves this close together are one editing run, and one version in the history (the server checks: lib/db lastOfRun). */
const RUN_MS = 10 * 60_000;

/** What the details take beside the sheet, in rem: their width, the gap and the margins of both. */
const DETAILS_REM = 16 + 1.5 + 3;

/** Shown in the text; everything else becomes a link (lib/uploads serves only these inline). */
const SHOWN_IN_TEXT: ReadonlySet<string> = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

function parseEditorDraft(raw: unknown): EditorDraft | null {
  const d = raw as EditorDraft | null;
  return d && typeof d === "object" && typeof d.title === "string" && typeof d.content === "string" ? d : null;
}

/**
 * The server's own test, character for character (updateDocument, A2): the
 * two sides must agree on what "the text changed" means, or a save the
 * editor calls unchanged would reach the server as an unasked change and
 * reset everyone with no dialog. The title is trimmed on both sides already
 * (the editor sends title.trim(), the route trims again).
 */
export function DocEditor({
  spaces,
  categories = [],
  initial,
  sentBack = null,
  mode,
  canPublish,
  nestedEnabled = false,
  docLinks = false,
  trainingDeck = false,
  maxMb = 25,
}: {
  spaces: Pick<Space, "id" | "name" | "icon">[];
  /** Categories across the offered spaces; filtered by the selected space. */
  categories?: Category[];
  initial: Initial;
  /** Opens with this in the fields, not saved yet; `initial` is still what is saved. */
  sentBack?: SentBack | null;
  mode: "create" | "edit";
  canPublish: boolean;
  /** Nested pages toggle (admin-gated): shows the parent-page selector. */
  nestedEnabled?: boolean;
  /** Backlinks toggle (admin-gated): [[ link autocomplete in the editor. */
  docLinks?: boolean;
  /** This document is a training deck — preview `---` as slide-break markers. */
  trainingDeck?: boolean;
  /** The workspace's limit for one file, in MB. */
  maxMb?: number;
}) {
  const router = useRouter();
  // 1.22.0: a CompassDocs Cloud workspace's monthly AI cap reached (lib/plan-usage): the AI items wait, nothing else does.
  const aiPlan = useAiPlan();
  const aiPaused = !!aiPlan?.pausedUntil;
  const homeSpace = initial.space_id ?? spaces[0]?.id;
  // What is saved now. The ref is for code that runs between two renders.
  const [saved, setSaved] = useState<SavedDoc | null>(() => (initial.id ? savedDoc({ ...initial }) : null));
  const savedRef = useRef(saved);
  /** A new document that was saved while its editor stayed open: it has an address of its own now. */
  const [address, setAddress] = useState<number | null>(null);
  /** Rights where the document is now: a save can move it to another space. */
  const [mayPublish, setMayPublish] = useState(canPublish);
  /** Something was saved since this editor opened, so "Cancel" would not be true. */
  const [savedHere, setSavedHere] = useState(false);
  const ownId = mode === "edit" ? initial.id : (address ?? undefined);
  const start = sentBack ?? initial;
  const moves = sentBack !== null && sentBack.space_id !== null && sentBack.space_id !== homeSpace && spaces.some((s) => s.id === sentBack.space_id);
  const [spaceId, setSpaceId] = useState(moves ? sentBack.space_id! : homeSpace);
  const [categoryId, setCategoryId] = useState<number | null>(moves ? null : (initial.category_id ?? null));
  const [title, setTitle] = useState(start.title);
  const [type, setType] = useState<DocType>(start.type);
  // The SAVED status (1.9.0): what the document is right now, shown as a chip
  // beside the title. Null until a first save creates the row. Nobody picks
  // a status from a select any more — Publish, Unpublish and Submit for
  // review are the actions, and each save names the status it is for.
  const [savedStatus, setSavedStatus] = useState<DocStatus | null>(initial.id ? initial.status : null);
  // Scheduled publish / auto-unpublish (datetime-local strings, "" = off).
  const [publishAt, setPublishAt] = useState<string>(toLocal(initial.publish_at));
  const [archiveAt, setArchiveAt] = useState<string>(toLocal(initial.archive_at));
  const [summary, setSummary] = useState(start.summary);
  const [tags, setTags] = useState(start.tags.join(", "));
  // Handbooks 1.18.0 (H6): the policy page's facts, saved with the document.
  const [points, setPoints] = useState<string[]>(initial.summary_points ?? []);
  const [appliesTo, setAppliesTo] = useState(initial.applies_to ?? "");
  const [cover, setCover] = useState(initial.cover === true);
  const [content, setContent] = useState(start.content);
  const [changeNote, setChangeNote] = useState("");
  // Field-level validation for the change note: under the 'reset' edit
  // default a text save needs one, and the field says so inline.
  const [noteError, setNoteError] = useState<string | undefined>();
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Read confirmation (A3): a document readers have confirmed asks, before a
  // save that changes its text, how they should see the change. The counts
  // seed the header chip and refresh from the server when the question opens.
  const ack = mode === "edit" && initial.ack?.required ? initial.ack : null;
  const [ackCounts, setAckCounts] = useState({
    current: initial.ack?.summary.current ?? 0,
    eligible: initial.ack?.summary.eligible ?? 0,
  });
  /** The folded lines someone opened or closed themselves; the rest follow their own rule. */
  const [fold, setFold] = useState<{ details?: boolean; schedule?: boolean; facts?: boolean; note?: boolean }>({});
  // A document that asks everyone again on every change needs a note for every change.
  const noteOpen = fold.note ?? ack?.editDefault === "reset";
  const [tab, setTab] = useState<EditorTab>("rich");
  /** "stay" is Ctrl S: the buttons wait, and say nothing. */
  const [saving, setSaving] = useState<"" | "stay" | "close">("");
  const [error, setError] = useState("");
  const [submittedDocId, setSubmittedDocId] = useState<number | null>(null);
  /** What the request just sent doesn't carry ("the category"), as the server answered it. */
  const [notSubmitted, setNotSubmitted] = useState<string[]>([]);
  // The doc we attach uploads to. In edit mode it's the doc being edited; in
  // create mode it starts empty and is filled by the silent draft-save that a
  // first image upload triggers (images need a document row to belong to).
  const [docId, setDocId] = useState<number | undefined>(initial.id);
  const [autoDrafted, setAutoDrafted] = useState(false);
  /** Someone saved since: what differs, and who. The editor waits behind it. */
  const [clash, setClash] = useState<{ clash: Clash; who: string; doc: SavedDoc } | null>(null);
  /** A clash that couldn't be shown (the other version couldn't be read): the old advice. */
  const [conflict, setConflict] = useState(false);
  const [otherEditors, setOtherEditors] = useState<string[]>([]);

  // The schedule hint (H2, 1.11.0). Arming "Publish automatically at" on a
  // draft that requires read confirmation, whose title or text differs from
  // the version people confirmed, says now what the scheduler will do when
  // it fires, because nobody is there to be asked then: under the document's
  // 'material' setting an editorial-looking drift is kept (the same measure
  // the scheduler takes), otherwise everyone is asked again. The confirmed
  // text is fetched once per editor session and compared locally as the
  // fields change, so typing never refetches.
  const baselineRef = useRef<Promise<AckFetched | null> | null>(null);
  const [scheduleHint, setScheduleHint] = useState<string | undefined>();
  useEffect(() => {
    if (!ack || !docId || savedStatus !== "draft" || !publishAt) {
      setScheduleHint(undefined);
      return;
    }
    let cancelled = false;
    baselineRef.current ??= fetch(`/api/documents/${docId}/ack?baseline=1`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AckFetched>) : null))
      .catch(() => null);
    void baselineRef.current.then((fetched) => {
      if (cancelled) return;
      const baseline: ReconfirmText | null = fetched?.baseline
        ? { title: fetched.baseline.title, content: fetched.baseline.content }
        : null;
      const next: ReconfirmText = { title: title.trim(), content };
      if (!baseline || sameText(baseline, next)) {
        setScheduleHint(undefined);
        return;
      }
      const rev = fetched?.baseline?.rev ?? fetched?.rev ?? ack.summary.rev;
      const since = rev !== null ? `version ${rev}` : "the confirmed version";
      const editDefault = fetched?.edit_default ?? ack.editDefault;
      const suggestion = suggestReconfirm(
        changeSummary(baseline.content, next.content, { oldTitle: baseline.title, newTitle: next.title })
      );
      const kept = editDefault === "material" && suggestion.policy === "keep" && suggestion.confidence === "high";
      const current = fetched?.current ?? ackCounts.current;
      setScheduleHint(
        kept
          ? `Publishing on schedule will keep confirmations: the change since ${since} looks editorial (document setting).`
          : `Publishing on schedule will ask ${current > 0 ? people(current) : "readers"} to re-confirm: the text changed since ${since}.`
      );
    });
    return () => {
      cancelled = true;
    };
  }, [ack, docId, savedStatus, publishAt, title, content, ackCounts.current]);

  // Editing presence: heartbeat every 30s while an existing doc is open, so
  // anyone else opening the same editor sees a "also editing" banner. Best
  // effort — a closed tab stops heartbeating and ages out server-side.
  useEffect(() => {
    if (!ownId) return;
    const id = ownId;
    let alive = true;
    const beat = async () => {
      try {
        const res = await fetch(`/api/documents/${id}/editing`, { method: "POST" });
        if (!res.ok || !alive) return;
        const data = await res.json();
        setOtherEditors((data.others || []).map((o: { user_name: string }) => o.user_name));
      } catch {
        // Offline blip — next beat catches up.
      }
    };
    void beat();
    const t = setInterval(beat, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
      // keepalive lets the goodbye survive tab close/navigation.
      void fetch(`/api/documents/${id}/editing`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leaving: true }),
        keepalive: true,
      }).catch(() => {});
    };
  }, [ownId]);
  // Nested pages: optional parent within the selected space. It is cleared by
  // choosing another space (the Space field), never by the list below: that
  // holds 50 pages, and a parent that is not among them is still the parent.
  const [parentId, setParentId] = useState<number | null>(moves ? null : (initial.parent_id ?? null));
  const [parentOptions, setParentOptions] = useState<{ id: number; title: string }[]>([]);
  useEffect(() => {
    if (!nestedEnabled || !spaceId) return;
    let cancelled = false;
    const current = parentId !== null ? `&include=${parentId}` : "";
    fetch(`/api/documents/lookup?space=${spaceId}&limit=50${current}`)
      .then((r) => (r.ok ? r.json() : { docs: [] }))
      .then((d) => {
        if (cancelled) return;
        setParentOptions((d.docs as { id: number; title: string }[]).filter((o) => o.id !== savedRef.current?.id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nestedEnabled, spaceId]);
  const paneRef = useRef<MarkdownPaneHandle>(null);
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => setMod(modLabel()), []);
  const fmt = useFormatDate();

  // ── Unsaved work ─────────────────────────────────────────────────────────
  const fields: ClashFields & { change_note: string } = {
    title,
    content,
    summary,
    tags,
    type,
    space_id: spaceId,
    category_id: categoryId,
    parent_id: parentId,
    publish_at: publishAt,
    archive_at: archiveAt,
    points,
    applies_to: appliesTo,
    cover,
    change_note: changeNote,
  };
  /** The fields as they are now, for whatever finishes between two renders (a save, a file). */
  const live = useRef(fields);
  live.current = fields;
  /** The rich editor has written this text, in its own style. */
  const richWrote = useRef(false);
  const snapshot = snapshotOf(fields);
  // Shared with every settings page (lib/use-unsaved): the touched gate, the
  // beforeunload guard and the in-app link guard. The leave prompt is the
  // browser's own on purpose; editor-safety.spec listens for it.
  const rootRef = useRef<HTMLDivElement>(null);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(snapshot);

  // Text that was sent back is there but not saved: it can be sent again as it is, and leaving asks first.
  useEffect(() => {
    if (!sentBack || !savedRef.current) return;
    markClean(snapshotOf({ ...fieldsOf(savedRef.current), change_note: "" }));
    markDirty();
    // Once, as it opens: the page gives a change an editor of its own (its key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 1.29.0: what is typed is kept in this browser and offered back on return
  // (components/drafts). A new document's draft is not tied to a document
  // yet, so saving one leaves another unfinished one on offer.
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const coverShown = mode === "create" || initial.cover !== undefined;
  /** The document this editor stands on, for a save that began before it had one. */
  const own = useRef(ownId);
  own.current = ownId;
  const draftOf = (f: typeof fields): EditorDraft => ({
    space_id: f.space_id,
    category_id: f.category_id,
    title: f.title,
    type: f.type as DocType,
    publish_at: f.publish_at,
    archive_at: f.archive_at,
    summary: f.summary,
    tags: f.tags,
    content: f.content,
    parent_id: f.parent_id,
    change_note: f.change_note,
    points: f.points,
    applies_to: f.applies_to,
    cover: f.cover,
    ...(!own.current && saved ? { saved_as: { id: saved.id, updated_at: saved.updated_at } } : {}),
  });
  const draft = useDraft<EditorDraft>({
    // A new document gets its own drafts with its own address.
    thing: ownId ? `doc:${ownId}` : "doc:new",
    value: draftOf(fields),
    dirty,
    base: ownId && saved ? markOf(saved) : null,
    separate: !ownId,
    parse: parseEditorDraft,
    onRestore: (d) => {
      markDirty();
      const space = d.space_id !== undefined && spaces.some((s) => s.id === d.space_id) ? d.space_id : spaceId;
      setSpaceId(space);
      setCategoryId(categories.some((c) => c.id === d.category_id && c.space_id === space) ? d.category_id : null);
      setParentId(space === d.space_id ? d.parent_id : null);
      setTitle(d.title);
      if (DOC_TYPES.some((t) => t.value === d.type)) setType(d.type);
      setPublishAt(d.publish_at ?? "");
      setArchiveAt(d.archive_at ?? "");
      setSummary(d.summary ?? "");
      setTags(d.tags ?? "");
      setContent(d.content);
      setChangeNote(d.change_note ?? "");
      if (Array.isArray(d.points)) setPoints(d.points);
      setAppliesTo(d.applies_to ?? "");
      if (coverShown && typeof d.cover === "boolean") setCover(d.cover);
      // A new document that already has a row (kept by a release before 1.29.4): go on in it.
      if (!savedRef.current && d.saved_as?.id && space !== undefined) {
        const row = savedDoc({ ...d, cover: undefined, id: d.saved_as.id, space_id: space, tags: [], status: "draft", publish_at: null, archive_at: null, updated_at: d.saved_as.updated_at ?? undefined });
        savedRef.current = row;
        setSaved(row);
        setDocId(row.id);
        setSavedStatus("draft");
      }
    },
  });

  const keeper = useRef(draft);
  keeper.current = draft;

  // Handbooks 1.18.0 (H6): In short and Applies to are reader-facing text a
  // change request cannot carry, so on live content (published, or a draft
  // armed to publish) they need publish rights, as the server enforces.
  const factsShown = mode === "edit" ? initial.summary_points !== undefined : address !== null;
  const factsLocked = !mayPublish && (savedStatus === "published" || Boolean(saved?.publish_at));
  function factsPayload(f: ClashFields, from: SavedDoc): { summary_points?: string[]; applies_to?: string } {
    if (factsLocked) return {};
    const out: { summary_points?: string[]; applies_to?: string } = {};
    const next = cleanPoints(f.points);
    const before = from.summary_points;
    if (next.length !== before.length || next.some((p, i) => p !== before[i])) out.summary_points = next;
    if (f.applies_to.trim() !== from.applies_to) out.applies_to = f.applies_to.trim();
    return out;
  }
  // The details are beside the sheet where there is room for both, the sheet
  // as wide as it is when read; else they are one line above it, which opens
  // (1.38.0). By the room there is, not by a setting.
  const reading = useReading();
  const areaRef = useRef<HTMLDivElement>(null);
  const [beside, setBeside] = useState(false);
  const [phone, setPhone] = useState(false);
  const sheetWide = sheetRem(reading);
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const look = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setBeside(el.clientWidth / rem >= sheetWide + DETAILS_REM);
      setPhone(el.clientWidth / rem < 40);
    };
    look();
    const ro = new ResizeObserver(look);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetWide]);
  // A new document starts with them open: where it goes is asked for; on a phone the line says where, and the title is in
  // sight. So does one whose next save needs something in there.
  const detailsOpen = fold.details ?? ((mode === "create" && !phone) || noteOpen || scheduleHint !== undefined);
  const LEAVE_PROMPT = keptLeavePrompt(draft);
  useLeaveGuard(dirty, hasUnsavedChanges, { message: LEAVE_PROMPT, ignoreWithin: rootRef });

  // The Cancel/Save row is sticky, and so is the formatting toolbar inside the
  // editor card. Publish the row's measured height so the toolbar can pin
  // directly *below* it instead of underneath it (RichTextEditor reads
  // --rte-sticky-top, defaulting to 0 for its other hosts).
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerH, setHeaderH] = useState(0);
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => setHeaderH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // AI proofreading state.
  const [proofing, setProofing] = useState(false);
  const [proof, setProof] = useState<ProofResult | null>(null);
  const [proofError, setProofError] = useState("");

  async function runProofread() {
    setProofing(true);
    setProof(null);
    setProofError("");
    try {
      const res = await fetch("/api/proofread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) setProofError(data?.error || "Proofreading failed.");
      else setProof(data as ProofResult);
    } catch {
      setProofError("Proofreading failed. Please try again.");
    }
    setProofing(false);
  }

  function applyProof() {
    if (proof?.revised != null) {
      markDirty();
      setContent(proof.revised);
    }
    setProof(null);
  }

  // AI writing-assist state.
  const [assistMenu, setAssistMenu] = useState(false);
  const assistBtnRef = useRef<HTMLButtonElement>(null);
  const [assisting, setAssisting] = useState<string>("");
  const [assist, setAssist] = useState<{ action: WriteAction; text: string; truncated?: boolean } | null>(null);
  const [assistError, setAssistError] = useState("");

  async function runAssist(action: WriteAction, tone?: WriteTone) {
    setAssistMenu(false);
    setAssist(null);
    setAssistError("");
    setAssisting(action + (tone ? `:${tone}` : ""));
    try {
      const res = await fetch("/api/ai/write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, tone, title, docType: type, content }),
      });
      const data = (await res.json()) as WriteResult;
      if (!res.ok) setAssistError((data as any)?.error || "Writing assist failed.");
      else if (data.mode === "unavailable" || !data.text) setAssistError(data.message || "Writing assist is unavailable.");
      else setAssist({ action, text: data.text, truncated: data.truncated });
    } catch {
      setAssistError("Writing assist failed. Please try again.");
    }
    setAssisting("");
  }

  function applyAssist() {
    if (!assist) return;
    markDirty();
    if (assist.action === "summarize") setSummary(assist.text.slice(0, 280));
    else setContent(assist.text);
    setAssist(null);
  }

  // The actions this person has, from the saved state and their rights
  // (decision D-7). Publishing is an explicit button, never a select:
  //   not saved yet   Save draft · Publish          (or Save draft alone)
  //   saved draft     Save draft · Publish          (or · Submit for review)
  //   published       Unpublish · Save changes      (or Submit for review)
  // A non-publisher's "publish" is a change request, which the API decides —
  // the button says what will happen. On a brand-new document the API would
  // quietly downgrade a publish to a draft, so there is no Submit until the
  // draft exists.
  const isPublished = savedStatus === "published";
  const primary: { label: string; status: DocStatus } = isPublished
    ? mayPublish
      ? { label: "Save changes", status: "published" }
      : { label: "Submit for review", status: "published" }
    : mayPublish
      ? { label: "Publish", status: "published" }
      : savedStatus === "draft"
        ? { label: "Submit for review", status: "published" }
        : { label: "Save draft", status: "draft" };
  const secondary: { label: string; status: DocStatus; confirm?: boolean } | null = isPublished
    ? mayPublish
      ? { label: "Unpublish", status: "draft", confirm: true }
      : null
    : primary.status === "published"
      ? { label: "Save draft", status: "draft" }
      : null;

  /** Put a new text in, for whatever comes next too: the next render is a moment away. */
  function writeContent(next: string) {
    markDirty();
    live.current = { ...live.current, content: next };
    setContent(next);
  }

  /**
   * The document is saved and this editor stays open on it: what is saved
   * now, what still isn't (typed while it was being saved), and which draft
   * may go. `sent` is what the save carried.
   */
  function becomeSaved(raw: Record<string, unknown>, sent: typeof fields, may: unknown) {
    const doc = savedDoc(raw);
    const isNew = !own.current;
    savedRef.current = doc;
    setSaved(doc);
    setSavedStatus(doc.status);
    setDocId(doc.id);
    if (typeof may === "boolean") setMayPublish(may);
    setSavedHere(true);
    stale.current = true;
    // The note went with this save: the next one has its own.
    const noteSent = live.current.change_note === sent.change_note;
    if (noteSent) {
      setChangeNote("");
      live.current = { ...live.current, change_note: "" };
    }
    const kept = noteSent ? { ...sent, change_note: "" } : sent;
    markClean(snapshotOf(kept));
    if (snapshotOf(live.current) !== snapshotOf(kept)) markDirty();
    keeper.current.clear(draftOf(kept), { others: true });
    baselineRef.current = null;
    if (isNew) {
      setAddress(doc.id);
      // Its own address, without loading a page: a reload, a bookmark and the browser's history find this document.
      window.history.replaceState(null, "", `/doc/${doc.id}/edit`);
    }
  }

  /** One request makes the document, however many files and Ctrl S ask for it at once. */
  const creating = useRef<Promise<SavedDoc> | null>(null);
  function createDraft(): Promise<SavedDoc> {
    creating.current ??= (async () => {
      const sent = { ...live.current };
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadOf(sent, "draft", null)),
      }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (!res?.ok || !data?.doc) throw new Error(data?.error || "Couldn't save this document as a draft.");
      runStart.current = Date.now();
      // A document without a title is not finished: the field stays to be filled in.
      becomeSaved(data.doc, { ...sent, title: sent.title.trim() ? sent.title : data.doc.title }, data.can_publish);
      if (data.parentWarning) toast("error", data.parentWarning);
      return savedRef.current!;
    })().finally(() => {
      creating.current = null;
    });
    return creating.current;
  }

  /**
   * A file for the text. It belongs to the document, so a new one is saved
   * as a draft first (as a picture always did).
   */
  const sendFile: SendFile = async (file, onPercent, signal) => {
    let id = savedRef.current?.id;
    if (!id) {
      try {
        id = (await createDraft()).id;
        setAutoDrafted(true);
      } catch (e) {
        return { ok: false, error: (e as Error).message, again: true };
      }
    }
    const body = new FormData();
    body.append("file", file, file.name || "file");
    const r = await postForm(`/api/documents/${id}/attachments`, body, { signal, onProgress: (sent, all) => onPercent(Math.floor((sent / all) * 100)) });
    const att = r.data.attachment as { url: string; filename: string } | undefined;
    if (r.ok && att) return { ok: true, value: { url: att.url, name: att.filename, picture: SHOWN_IN_TEXT.has(file.type) } };
    return { ok: false, error: typeof r.data.error === "string" ? r.data.error : `Couldn't add “${file.name}”.`, again: r.status === 0 || r.status === 429 || r.status >= 500 };
  };
  // Held here, not in the rich editor: a file keeps going up while someone looks at the Markdown or the preview.
  const textFiles = useTextFiles({
    // Videos have a limit of their own, which the server knows.
    check: (f) =>
      f.size > maxMb * 1024 * 1024 && !f.type.startsWith("video/")
        ? `“${f.name}” is too big. Files can be up to ${maxMb} MB.`
        : f.size === 0
          ? `“${f.name}” is empty.`
          : null,
    send: sendFile,
    onNowhere: (f) => {
      const now = live.current.content.trimEnd();
      writeContent(`${now}${now ? "\n\n" : ""}${fileMarkdown(f)}\n`);
    },
  });
  async function uploadVideo(file: File): Promise<string | null> {
    setError("");
    const r = await sendFile(file, () => {}, new AbortController().signal);
    if (r.ok) return r.value.url;
    setError(r.error);
    return null;
  }

  /**
   * The re-confirmation question (A3). Opens exactly when the server would
   * take a decision (updateDocument rule 2): the document asks readers to
   * confirm, the resulting status is published, THIS save changes the text
   * or title against the loaded document (or publishes a draft), AND the
   * result differs from the confirmed baseline (fetched with ?baseline=1 so
   * the drift since the last re-confirmation is what the dialog measures).
   * So a metadata-only save never asks, not even after a kept edit left the
   * live text ahead of the baseline, and a save that reverts to the
   * confirmed text never asks either.
   *
   * The document's edit default (A5) decides whether the question opens at
   * all: under 'ask' always; under 'material' only when the measurement says
   * reset or borderline (a change that looks editorial with high confidence
   * is saved unasked and the server records it as kept, source 'default');
   * under 'reset' never, the change note becomes the reason and the save
   * stops with an inline error when it is too short.
   */
  async function askReconfirm(status: DocStatus, f: typeof fields): Promise<Asked> {
    const was = savedRef.current;
    if (!ack || !was || status !== "published") return { kind: "none" };
    // A non-publisher's save becomes a change request; since 1.11.0 the
    // request carries their recommendation (ack_policy / ack_reason, the
    // "submit" mode below) and the approver decides with it in view.
    const next: ReconfirmText = { title: f.title.trim(), content: f.content };
    const loaded: ReconfirmText = { title: was.title, content: was.content };
    // Publishing a draft counts at the transition, however many saves the
    // draft took (the marker waited for this moment); otherwise only a save
    // that writes a version can be a change readers see.
    const publishing = was.status !== "published";
    if (!publishing && sameText(loaded, next)) return { kind: "none" };
    let fetched: AckFetched | null = null;
    try {
      const res = await fetch(`/api/documents/${was.id}/ack?baseline=1`, { cache: "no-store" });
      if (res.ok) fetched = (await res.json()) as AckFetched;
    } catch {
      // Measured against the loaded text below; the server still decides.
    }
    const baseline: ReconfirmText | null = fetched?.baseline
      ? { title: fetched.baseline.title, content: fetched.baseline.content }
      : null;
    if (sameText(baseline ?? loaded, next)) return { kind: "none" };
    const counts = {
      current: fetched?.current ?? ackCounts.current,
      eligible: fetched?.eligible ?? ackCounts.eligible,
    };
    setAckCounts(counts);
    const rev = fetched?.baseline?.rev ?? fetched?.rev ?? ack.summary.rev;
    const assessed = assessChange({
      baseline,
      loaded,
      next,
      baselineLabel: rev !== null ? `v${rev}` : undefined,
    });
    // The document's setting as it stands now (the popover may have changed
    // it since this editor loaded).
    const editDefault = fetched?.edit_default ?? ack.editDefault;
    if (editDefault === "reset") {
      const note = f.change_note.trim();
      if (note.length < NOTE_MIN) {
        setNoteError(`${NOTE_TOO_SHORT} This document asks everyone to re-confirm on every change to its text.`);
        setFold((x) => ({ ...x, details: true, note: true }));
        // The line opens with the next render.
        requestAnimationFrame(() => noteRef.current?.focus());
        return { kind: "blocked" };
      }
      return { kind: "setting", decision: { policy: "reset", note: note.slice(0, NOTE_MAX) } };
    }
    if (
      editDefault === "material" &&
      assessed.suggestion.policy === "keep" &&
      assessed.suggestion.confidence === "high"
    ) {
      // Looks editorial: the save goes through unasked and the server's own
      // measurement keeps it under the document's setting (A2 rule 4).
      return { kind: "none" };
    }
    const answer = await reconfirmDialog({
      mode: mayPublish ? "save" : "submit",
      docId: was.id,
      docTitle: next.title || was.title,
      current: counts.current,
      eligible: counts.eligible,
      rev,
      baseline: baseline ?? loaded,
      next,
      hint: assessed.hint,
      suggested: assessed.suggested,
      initialNote: f.change_note,
      editDefault,
      keepReasonRequired: fetched?.keep_reason_required ?? true,
    });
    return { kind: "asked", answer };
  }

  /** What a save sends, whoever starts it. */
  function payloadOf(f: typeof fields, status: DocStatus, over: SavedDoc | null) {
    return {
      space_id: f.space_id,
      category_id: f.category_id,
      title: f.title.trim() || "Untitled",
      type: f.type,
      status,
      summary: f.summary,
      tags: f.tags,
      content: f.content,
      ...(coverShown ? { cover: f.cover } : {}),
      ...(nestedEnabled ? { parent_id: f.parent_id } : {}),
      // Handbooks 1.18.0 (H6): only what changed since what is saved, so a
      // save never writes back facts someone else changed meanwhile.
      ...(over && factsShown ? factsPayload(f, over) : {}),
      ...(mayPublish && over
        ? {
            // Only the field matching the submitted status applies; the other
            // clears, so a hidden stale value can't ride along on a status flip.
            publish_at: status === "draft" && f.publish_at ? new Date(f.publish_at).toISOString() : null,
            archive_at: status === "published" && f.archive_at ? new Date(f.archive_at).toISOString() : null,
          }
        : {}),
    };
  }

  /** When this run of saves began: saves within ten minutes of it are one version. */
  const runStart = useRef(0);
  /** A save is on its way (or its question is up): a second one waits its turn. */
  const busy = useRef(false);
  /** Ctrl S was pressed meanwhile. */
  const again = useRef(false);
  /** Pages behind this one still show what was saved before. */
  const stale = useRef(false);

  function leaveTo(href: string) {
    stale.current = false;
    // Refresh BEFORE navigating: it invalidates the client router cache, so
    // the doc page fetches the just-saved content instead of briefly (or,
    // if the refresh races the navigation, persistently) showing the stale
    // cached copy from before the edit.
    router.refresh();
    // A new document's own address took the place of "New document" in the history; Back goes past both.
    if (address !== null) router.replace(href);
    else router.push(href);
  }
  useEffect(
    () => () => {
      // Left by a link in the sidebar after a Ctrl S.
      if (stale.current) router.refresh();
    },
    [router]
  );
  // Back in the browser to a new document that has its own address by now: open that one, not an empty form.
  useEffect(() => {
    if (mode === "create" && /^\/doc\/\d+\/edit$/.test(window.location.pathname)) window.location.reload();
  }, [mode]);

  /** This person's save goes to the reviewers, not into the document. */
  const toReview = !mayPublish && saved !== null && (saved.status === "published" || (saved.status === "draft" && !!saved.publish_at));

  /** Ctrl S where saving means asking for a review: the text is kept here, and nothing is sent. */
  function keepForReview() {
    if (draft.flush()) toast("ok", "Kept on this device. Submit for review sends it to the reviewers.");
    else toast("error", "This browser can't keep your text. Submit for review sends it to the reviewers.");
  }

  /** Save with the given status — the status is the action. `stay` is Ctrl S: the editor stays as it is. */
  async function save(status: DocStatus, { stay = false }: { stay?: boolean } = {}) {
    if (clash) return;
    // The question comes BEFORE the busy state: Cancel leaves the editor
    // dirty and the button idle, exactly as if nothing had been pressed.
    if (busy.current) {
      if (stay) again.current = true;
      return;
    }
    if (!live.current.title.trim()) {
      setError("A title is required.");
      if (stay) toast("error", "Give the document a title, then save.");
      return;
    }
    busy.current = true;
    try {
      await saveNow(status, stay);
    } finally {
      busy.current = false;
    }
  }

  async function saveNow(status: DocStatus, stay: boolean) {
    // A file may be making the document at this moment.
    await creating.current?.catch(() => {});
    const fail = (text: string) => {
      setError(text);
      // The line at the top may be far away: Ctrl S is pressed deep in the text.
      if (stay) toast("error", text);
      setSaving("");
    };
    if (!savedRef.current && stay) {
      setSaving("stay");
      setError("");
      try {
        await createDraft();
        setSaving("");
      } catch (e) {
        fail((e as Error).message);
      }
      return;
    }
    let sent = { ...live.current };
    const over = savedRef.current;
    const asked = await askReconfirm(status, sent);
    if (asked.kind === "blocked" || (asked.kind === "asked" && asked.answer === null)) return;
    const decision = asked.kind === "asked" ? asked.answer : asked.kind === "setting" ? asked.decision : null;
    // The note travels as the version note and the decision's reason; it
    // lands in the field too, so a failed save keeps what was typed.
    if (decision) {
      sent = { ...sent, change_note: decision.note };
      live.current = { ...live.current, change_note: decision.note };
      setChangeNote(decision.note);
    }
    setSaving(stay ? "stay" : "close");
    setError("");
    setConflict(false);
    const payload = payloadOf(sent, status, over);
    try {
      const now = Date.now();
      const inRun = now - runStart.current < RUN_MS;
      const res = await fetch(over ? `/api/documents/${over.id}` : "/api/documents", {
        method: over ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          over
            ? {
                ...payload,
                base_updated_at: over.updated_at ?? undefined,
                versionNote: sent.change_note.trim() || "Edited via editor",
                ...(inRun ? { continue_edit: true } : {}),
                ...(stay ? { stay: true } : {}),
                // The answer to the re-confirmation question (A2 contract).
                // Absent, the server resolves the document's default.
                ...(decision ? { ack_policy: decision.policy, ack_reason: decision.note } : {}),
              }
            : payload
        ),
      });
      const data = await res.json();
      if (res.status === 409 && data?.conflict && over) {
        await compare(over, data, status, stay);
        return;
      }
      if (!res.ok) throw new Error(data?.error || "Save failed.");
      if (data.needs_review) {
        setSaving("");
        setMayPublish(false);
        keepForReview();
        return;
      }
      if (!inRun) runStart.current = now;
      if (data.pending) {
        // Editor's change to live content went to the review queue.
        markClean(snapshotOf(sent));
        draft.clear();
        setNotSubmitted(data.not_changed ?? []);
        setSubmittedDocId(data.docId);
        setSaving("");
        return;
      }
      // What the save did to readers' confirmations, as one line. The toast
      // host lives in the app layout, so it outlives the navigation below.
      const outcome = data?.ack_outcome as AckOutcome | undefined;
      if (outcome?.reset) {
        const n = outcome.confirmations_reset ?? 0;
        setAckCounts((c) => ({ ...c, current: 0 }));
        toast(
          "ok",
          n > 0
            ? `Saved. ${n} ${n === 1 ? "person" : "people"} will be asked to re-confirm.`
            : "Saved. Readers will be asked to re-confirm."
        );
      } else if (outcome?.substantive && outcome.policy === "keep") {
        toast("ok", "Saved as an editorial fix. Confirmations kept.");
      } else if (outcome?.substantive && outcome.policy === "auto" && outcome.source === "default") {
        // The document's 'material' setting kept a change that looks
        // editorial (A5); the ledger row says so.
        toast("ok", "Saved as an editorial fix (document setting). Confirmations kept.");
      }
      if (stay) {
        becomeSaved(data.doc, sent, data.can_publish);
        if (data.parentWarning) toast("error", data.parentWarning);
        setSaving("");
        return;
      }
      // Persisted — the fields as they were when this save started are now the
      // clean baseline, so nothing warns on the way out.
      markClean(snapshotOf(live.current));
      draft.clear(undefined, { others: lostToTheirs.current });
      // An Unpublish that changed nothing else can be taken back exactly (the
      // server sends the token only then); one that also saved edits can't.
      const undoToken: string | undefined = data?.undo;
      if (undoToken) {
        toastUndo("Unpublished. Readers can't open it.", async () => {
          const r = await undoDocuments(undoToken);
          return r.ok ? { ok: true } : r;
        }, {
          done: "Published again. Nobody was notified.",
        });
      }
      leaveTo(`/doc/${data.doc.id}`);
    } catch (e) {
      fail((e as Error).message || "Something went wrong.");
    }
  }

  // ── Two people, one page (1.29.4) ────────────────────────────────────────
  /** Text of mine gave way to theirs in this editor: it is kept as a draft, also after saving. */
  const lostToTheirs = useRef(false);
  const names: ClashNames = {
    type: (v) => DOC_TYPES.find((t) => t.value === v)?.label ?? v,
    space: (id) => spaces.find((x) => x.id === id)?.name ?? "Another space",
    category: (id) => (id === null ? "" : (categories.find((c) => c.id === id)?.name ?? "")),
    when: (local) => (Number.isNaN(Date.parse(local)) ? local : fmt.dateTime(new Date(local).toISOString())),
  };

  /** Someone saved since: read theirs and put the two side by side. */
  async function compare(over: SavedDoc, answer: { error?: string; current_author?: string }, status: DocStatus, stay: boolean) {
    const res = await fetch(`/api/documents/${over.id}`, { cache: "no-store" }).catch(() => null);
    const raw = res?.ok ? (await res.json().catch(() => null))?.doc : null;
    setSaving("");
    if (!raw) {
      setConflict(true);
      setError(answer.error || "This document was changed while you were editing.");
      return;
    }
    const doc = savedDoc(raw);
    // Fields this person can't change here are never mine to defend.
    const mine: ClashFields = { ...live.current };
    const theirs = fieldsOf(doc);
    const base = fieldsOf(over);
    if (!factsShown || factsLocked) Object.assign(mine, { points: theirs.points, applies_to: theirs.applies_to });
    if (!coverShown) mine.cover = theirs.cover;
    if (!mayPublish) Object.assign(mine, { publish_at: theirs.publish_at, archive_at: theirs.archive_at });
    // The rich editor writes lists and spacing its own way: only two texts written the same way can be compared.
    const found = clashOf(base, mine, theirs, names, richWrote.current ? asEditorWrites : undefined);
    const untouched = found.parts.every((p) => p.kind === "mine");
    if (untouched) {
      // Nothing they saved is in the way (or both wrote the same): go on from their version.
      startFrom(doc, mine);
      if (doc.status === over.status) {
        again.current = false;
        // A third save in between ends up here again, with a new version to compare.
        await saveNow(status, stay);
      } else {
        setError(`${doc.status === "published" ? "This document was published" : "This document was unpublished"} by ${answer.current_author ?? "someone else"} while you were writing. Nothing was saved: check the buttons above and save again.`);
      }
      return;
    }
    setClash({ clash: found, who: answer.current_author || "Someone else", doc });
  }

  /** Go on from their version with these fields: the next save replaces it, knowingly. */
  function startFrom(doc: SavedDoc, next: ClashFields) {
    savedRef.current = doc;
    setSaved(doc);
    setSavedStatus(doc.status);
    baselineRef.current = null;
    const now = { ...live.current, ...next };
    live.current = now;
    markClean(snapshotOf({ ...fieldsOf(doc), change_note: "" }));
    setTitle(now.title);
    setContent(now.content);
    setSummary(now.summary);
    setTags(now.tags);
    setType(now.type as DocType);
    if (now.space_id !== undefined) setSpaceId(now.space_id);
    setCategoryId(now.category_id);
    setParentId(now.parent_id);
    setPublishAt(now.publish_at);
    setArchiveAt(now.archive_at);
    setPoints(now.points);
    setAppliesTo(now.applies_to);
    setCover(now.cover);
    if (snapshotOf(now) !== snapshotOf({ ...fieldsOf(doc), change_note: "" })) markDirty();
  }

  async function applyChoices(choice: Record<string, Side | undefined>) {
    if (!clash) return;
    // A file finished meanwhile and went into my text: compare again, so it isn't lost.
    if (live.current.content !== clash.clash.mine.content) {
      const mine = { ...clash.clash.mine, content: live.current.content };
      setClash({ ...clash, clash: clashOf(fieldsOf(savedRef.current ?? clash.doc), mine, clash.clash.theirs, names, richWrote.current ? asEditorWrites : undefined) });
      toast("error", "A file was added to your text meanwhile. Look at the parts once more.");
      return;
    }
    const { fields: next, mineLoses } = resolveClash(clash.clash, choice);
    if (mineLoses) {
      if (draft.setAside()) lostToTheirs.current = true;
      else {
        const go = await confirmDialog({
          title: "Leave out what you wrote?",
          body: "This browser can't keep your text for later, so the parts you leave out would be gone. Copy your text first if you may need it.",
          confirmLabel: "Leave it out",
          danger: true,
        });
        if (go !== true) return;
      }
    }
    startFrom(clash.doc, next);
    setClash(null);
    setError("");
    toast("ok", hasTheirsOnly(next, clash.doc) ? "This is their version now." : "Put together. Read it over, then save.");
    requestAnimationFrame(() => titleRef.current?.focus());
  }
  const hasTheirsOnly = (next: ClashFields, doc: SavedDoc) =>
    snapshotOf({ ...next, change_note: "" }) === snapshotOf({ ...fieldsOf(doc), change_note: "" });

  // ⌘S / Ctrl+S saves. This is the one shortcut in the app that MUST fire
  // while the user is typing — reaching for it mid-sentence is the entire
  // point — so `blockModKey` (which deliberately permits typing) is the only
  // key guard, with no not-typing check. It is still gated on the overlay
  // stack so ⌘S under a modal doesn't save the page behind it.
  // 1.29.4: it saves and stays, and it keeps the document as it is: a draft
  // stays a draft, a published document stays published. It never publishes
  // and never submits for review; the buttons do.
  const saveHotkeyRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveHotkeyRef.current = () => {
      if (clash) return;
      if (saved && !hasUnsavedChanges()) {
        // Nothing to save: say that it is.
        setSavedHere(true);
        return;
      }
      if (toReview) keepForReview();
      else void save(savedStatus ?? "draft", { stay: true });
    };
  });
  // Ctrl S during a save: what was typed since goes next.
  useEffect(() => {
    if (saving || !again.current) return;
    again.current = false;
    if (hasUnsavedChanges()) saveHotkeyRef.current();
  }, [saving, hasUnsavedChanges]);

  async function unpublish() {
    // A document that requires read confirmation says what happens to the
    // programme (G2, 1.11.0): nothing is reset and nobody is asked while it
    // is down; the portal lists it as paused until it is published again.
    const ok = await confirmDialog({
      title: "Unpublish this document?",
      body:
        "Readers lose access until it is published again. Your edits are kept with it as a draft." +
        (ack ? " Read confirmation is paused while the document is unpublished. Confirmations are kept." : ""),
      confirmLabel: "Unpublish",
      danger: true,
    });
    if (ok === true) void save("draft");
  }
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (blockModKey(e)) return;
      // Match on the character produced, both cases (Caps Lock yields "S").
      if (e.key !== "s" && e.key !== "S") return;
      if (overlayOpen()) return;
      // Swallow it unconditionally: the browser's Save-page dialog must never
      // appear over the editor, even when we decline to save.
      e.preventDefault();
      saveHotkeyRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (submittedDocId !== null) {
    return (
      <div className="mx-auto max-w-lg px-8 py-16">
        {/* The shared empty-state tiers (icon, headline, sentence, action):
            this screen used to be a typed clipboard glyph over a hand-built box. The
            headline is a status, so it stays below the page's h1 ladder. */}
        <EmptyState
          icon={<ClipboardCheck />}
          title="Submitted for review"
          body="Your change was sent to the review queue. An approver or admin will publish it."
          action={{ href: "/", label: "Back to dashboard", icon: <House /> }}
        >
          {notSubmitted.length > 0 && (
            <p className="notice-warn mt-4 rounded-lg border px-3 py-2 text-left text-sm">
              Not changed, because a review doesn&apos;t carry it: {new Intl.ListFormat("en").format(notSubmitted)}. Ask someone who can publish here to
              change {notSubmitted.length === 1 ? "it" : "them"}.
            </p>
          )}
          <div className="mt-4">
            <Link href={`/doc/${submittedDocId}`} className="link font-medium">
              View document
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  // The details of the document, all but its title, which is on the sheet.
  const detailFields = (
    <>
      <Field label="Space">
        <Select
          value={spaceId}
          onChange={(e) => {
            const next = Number(e.target.value);
            markDirty();
            setSpaceId(next);
            // A parent belongs to its space; back in the first one, the page's own parent is still right.
            setParentId(saved ? (next === saved.space_id ? saved.parent_id : null) : next === homeSpace ? (initial.parent_id ?? null) : null);
            if (categoryId && !categories.some((c) => c.id === categoryId && c.space_id === next)) {
              setCategoryId(null);
            }
          }}
        >
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.icon} {s.name}
            </option>
          ))}
        </Select>
      </Field>
      {nestedEnabled && (parentOptions.length > 0 || parentId !== null) && (
        <Field label="Parent page">
          {parentId !== null && parentId !== undefined ? (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-compass-200 bg-compass-50 px-3 py-2 text-sm font-medium text-compass-ink-strong">
              <span className="truncate">
                {parentOptions.find((o) => o.id === parentId)?.title ?? "Its current parent page"}
              </span>
              <button
                type="button"
                onClick={() => {
                  markDirty();
                  setParentId(null);
                }}
                aria-label="Clear parent page (top level)"
                className="shrink-0 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : (
            <EntityPicker
              options={parentOptions.map((o) => ({ id: o.id, label: o.title }))}
              onPick={(id) => {
                markDirty();
                setParentId(id);
              }}
              placeholder="None — search to nest under a page…"
              emptyText="No pages match."
              maxVisible={10}
            />
          )}
        </Field>
      )}
      {categories.some((c) => c.space_id === spaceId) && (
        <Field label="Category">
          <Select
            value={categoryId ?? ""}
            onChange={(e) => {
              markDirty();
              setCategoryId(e.target.value ? Number(e.target.value) : null);
            }}
          >
            <option value="">General</option>
            {categories
              .filter((c) => c.space_id === spaceId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
      )}
      <Field label="Type">
        <Select
          value={type}
          onChange={(e) => {
            markDirty();
            setType(e.target.value as DocType);
          }}
        >
          {DOC_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>
      {/* On a cover it is written there, where readers see it. */}
      {!(cover && coverShown) && (
        <Field label="Summary" className={beside ? "" : "sm:col-span-2"}>
          <TextInput
            value={summary}
            onChange={(e) => {
              markDirty();
              setSummary(e.target.value);
            }}
            placeholder="One-line description for cards & search"
          />
        </Field>
      )}
      <Field label="Tags (comma separated)">
        <TagInput
          value={tags}
          onChange={(next) => {
            markDirty();
            setTags(next);
          }}
        />
      </Field>
      {coverShown && (
        <Toggle
          label="Cover"
          help={`A colored top with the title, the summary and the key facts.${toReview ? " It isn't sent with a review." : ""}`}
          checked={cover}
          onChange={(next) => {
            markDirty();
            setCover(next);
          }}
          className={beside ? "" : "sm:self-end sm:pb-2"}
        />
      )}
      {/* 1.29.4: what most saves leave alone is one line each, showing
          what it is set to; what has to be filled in opens by itself. */}
      {docId !== undefined && (
      <div className={`divide-y divide-slate-100 border-t border-slate-100 pt-1 ${beside ? "" : "sm:col-span-3"}`}>
        {/* Scheduling follows the SAVED status: a draft can be published
            at a time, a published document unpublished at one. */}
        {mayPublish && docId && savedStatus !== null && (
          <FoldLine
            label="Schedule"
            value={
              savedStatus === "published"
                ? archiveAt
                  ? `Unpublishes ${names.when(archiveAt)}`
                  : "Not scheduled"
                : publishAt
                  ? `Publishes ${names.when(publishAt)}`
                  : "Not scheduled"
            }
            open={fold.schedule ?? scheduleHint !== undefined}
            onToggle={() => setFold((x) => ({ ...x, schedule: !(x.schedule ?? scheduleHint !== undefined) }))}
          >
            {savedStatus === "draft" ? (
              <Field label="Publish automatically at (optional)" help={scheduleHint}>
                <TextInput
                  type="datetime-local"
                  value={publishAt}
                  onChange={(e) => {
                    markDirty();
                    setPublishAt(e.target.value);
                  }}
                />
              </Field>
            ) : (
              <Field label="Unpublish automatically at (optional)">
                <TextInput
                  type="datetime-local"
                  value={archiveAt}
                  onChange={(e) => {
                    markDirty();
                    setArchiveAt(e.target.value);
                  }}
                />
              </Field>
            )}
          </FoldLine>
        )}
        {factsShown && (
          <FoldLine
            label="In short and Applies to"
            value={
              [cleanPoints(points).length && pointsLine(cleanPoints(points).length), appliesTo.trim() && `for ${appliesTo.trim()}`].filter(Boolean).join(", ") || "None"
            }
            open={!!fold.facts}
            onToggle={() => setFold((x) => ({ ...x, facts: !x.facts }))}
          >
            <PolicyFactsFields
              points={points}
              appliesTo={appliesTo}
              onPointsChange={(next) => {
                markDirty();
                setPoints(next);
              }}
              onAppliesToChange={(next) => {
                markDirty();
                setAppliesTo(next);
              }}
              disabledReason={
                factsLocked
                  ? savedStatus === "published"
                    ? "Changing these on a published document needs publish rights."
                    : "Changing these on a document scheduled to publish needs publish rights."
                  : undefined
              }
            />
          </FoldLine>
        )}
        {ownId && (
          <FoldLine label="Change note" value={changeNote.trim() || "None"} open={noteOpen} onToggle={() => setFold((x) => ({ ...x, note: !noteOpen }))}>
            <Field
              label="Change note"
              help={
                <>
                  Kept in version history and on the compliance record.
                  {/* The per-document edit default (A5) says what a save will do. */}
                  {ack && ` ${EDIT_DEFAULT_HELP[ack.editDefault]}`}
                </>
              }
              error={noteError}
            >
              <Textarea
                ref={noteRef}
                value={changeNote}
                onChange={(e) => {
                  markDirty();
                  setChangeNote(e.target.value);
                  if (noteError) setNoteError(undefined);
                }}
                placeholder="What changed and why? e.g. Expense cap raised to £75; receipts required over £20"
                rows={2}
                maxLength={NOTE_MAX}
              />
            </Field>
          </FoldLine>
        )}
      </div>
      )}
    </>
  );
  /** What the details are set to, for the one line they are folded into. */
  const parent = parentId === null ? undefined : parentOptions.find((o) => o.id === parentId)?.title;
  const scheduled = savedStatus === "published" ? archiveAt && `unpublishes ${names.when(archiveAt)}` : publishAt && `publishes ${names.when(publishAt)}`;
  const inWords = [names.space(spaceId), parent && `under ${parent}`, names.type(type), cover && coverShown && "cover", scheduled, tags.trim()];
  const details = (
    <div
      className={beside ? "sticky w-64 shrink-0 self-start overflow-y-auto rounded-lg border border-slate-200 bg-surface p-4" : "doc-write-column mb-3 rounded-lg border border-slate-200 bg-surface px-4 py-1"}
      style={beside ? { top: headerH + 14, maxHeight: `calc(var(--pane-h,100vh) - ${headerH + 28}px)` } : undefined}
    >
      {beside ? (
        <div className="space-y-3">{detailFields}</div>
      ) : (
        <FoldLine
          label="Details"
          value={inWords.filter(Boolean).join(" · ")}
          open={detailsOpen}
          onToggle={() => setFold((x) => ({ ...x, details: !detailsOpen }))}
        >
          <div className="grid grid-cols-1 gap-4 pb-2 sm:grid-cols-3">{detailFields}</div>
        </FoldLine>
      )}
    </div>
  );

  // ── The sheet (1.38.0) ───────────────────────────────────────────────────
  // The one readers see (components/doc/Sheet), in every tab: the title is
  // written where they read it, and the text in their width and size.
  const factsBox = hasFacts(type) && factsShown;
  const facts = factsBox ? (
    <DocFacts
      appliesTo={appliesTo}
      owner={initial.facts?.owner ? { name: initial.facts.owner, href: null } : null}
      lastReviewed={initial.facts?.lastReviewed ?? null}
      points={cleanPoints(points)}
    />
  ) : null;
  const coverOn = cover && coverShown;
  const titleField = (
    <SheetTitle
      ref={titleRef}
      title={title}
      onTitle={(next) => {
        markDirty();
        setTitle(next);
      }}
      onLeave={() => rootRef.current?.querySelector<HTMLElement>(".tiptap, [data-markdown-text]")?.focus()}
      cover={
        coverOn
          ? {
              summary,
              onSummary: (next) => {
                markDirty();
                setSummary(next);
              },
            }
          : undefined
      }
    />
  );
  const onSheet = (text: React.ReactNode) => (
    <Sheet above={coverOn ? titleField : undefined} title={coverOn ? undefined : titleField} between={facts}>
      {text}
    </Sheet>
  );
  /** Over the sheet: the tabs, and under them the formatting row where there is one. */
  const tabsRow = (
    <div className={`flex flex-wrap items-center gap-1 rounded-t-lg border border-slate-200 bg-surface px-2 py-1.5 ${tab === "rich" ? "border-b-slate-100" : "mb-3 rounded-b-lg"}`}>
      <TabButton active={tab === "rich"} onClick={() => setTab("rich")}>
        Rich text
      </TabButton>
      <TabButton active={tab === "markdown"} onClick={() => setTab("markdown")}>
        Markdown
      </TabButton>
      <TabButton active={tab === "preview"} onClick={() => setTab("preview")}>
        Preview
      </TabButton>
      {tab === "markdown" && (
        <InsertMenu
          items={markdownInsertItems}
          onPick={(i) => (i.snippet ? paneRef.current?.insert(i.snippet) : paneRef.current?.pickFiles())}
        />
      )}
      <span className="relative z-30 ml-auto flex items-center gap-1">
        <div className="relative">
          <button
            ref={assistBtnRef}
            type="button"
            onClick={() => setAssistMenu((o) => !o)}
            disabled={!!assisting}
            aria-haspopup="menu"
            aria-expanded={assistMenu}
            data-tt="Draft, rewrite, or summarize with AI" aria-label="Write: draft, rewrite, or summarize with AI"
            className="flex items-center gap-1 rounded-md px-2.5 py-1 text-sm font-medium text-compass-700 hover:bg-compass-50 disabled:opacity-50"
          >
            {assisting ? (
              "Writing…"
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden /> Write <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              </>
            )}
          </button>
          <Popover
            open={assistMenu}
            onClose={() => setAssistMenu(false)}
            triggerRef={assistBtnRef}
            role="menu"
            label="Write with AI"
            align="end"
            width="w-52"
            padding="py-1"
            className="text-sm"
          >
            <AssistItem onClick={() => runAssist("draft")} disabled={!title.trim() || aiPaused}>
              Draft from title
            </AssistItem>
            <AssistItem onClick={() => runAssist("improve")} disabled={!content.trim() || aiPaused}>
              Improve writing
            </AssistItem>
            <AssistItem onClick={() => runAssist("expand")} disabled={!content.trim() || aiPaused}>
              Expand
            </AssistItem>
            <AssistItem onClick={() => runAssist("shorten")} disabled={!content.trim() || aiPaused}>
              Make shorter
            </AssistItem>
            <AssistItem onClick={() => runAssist("summarize")} disabled={!content.trim() || aiPaused}>
              Summarize → summary field
            </AssistItem>
            <div className="my-1 border-t border-slate-100" />
            <div className="px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Change tone
            </div>
            {(["professional", "friendly", "concise", "confident"] as WriteTone[]).map((t) => (
              <AssistItem key={t} onClick={() => runAssist("tone", t)} disabled={!content.trim() || aiPaused}>
                <span className="capitalize">{t}</span>
              </AssistItem>
            ))}
            {/* 1.22.0: the CompassDocs Cloud plan's AI allowance (admins) or its pause (everyone), beside the items it holds. */}
            {aiPlan && (aiPlan.pausedUntil || (aiPlan.admin && aiPlan.beyond)) && (
              <>
                <div className="my-1 border-t border-slate-100" />
                <AiPlanLine className="px-3 py-1" />
              </>
            )}
          </Popover>
        </div>
        {/* 1.22.0 (design D3): paused at the plan's AI cap, Proofread stays where it is, aria-disabled with its reason. */}
        {aiPaused && (
          <span id="proofread-paused" className="sr-only">
            {aiPausedText(aiPlan?.pausedUntil ?? "", !!aiPlan?.admin)}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (!aiPaused) void runProofread();
          }}
          disabled={proofing || !content.trim()}
          aria-disabled={aiPaused || undefined}
          aria-describedby={aiPaused ? "proofread-paused" : undefined}
          data-tt={aiPaused ? `AI is paused until ${aiPlan?.pausedUntil}` : "Check grammar, spelling, and clarity with AI"} aria-label="Proofread: check grammar, spelling, and clarity with AI"
          className="mr-1 flex items-center gap-1 rounded-md px-2.5 py-1 text-sm font-medium text-compass-700 hover:bg-compass-50 disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
        >
          {proofing ? (
            "Proofreading…"
          ) : (
            <>
              <Sparkles className="h-4 w-4" aria-hidden /> Proofread
            </>
          )}
        </button>
      </span>
    </div>
  );

  return (
    <div ref={rootRef} className="doc-desk doc-write" data-read-width={reading.width} data-read-size={reading.size}>
      {/* The re-confirmation question's host; the modal itself portals to <body>. */}
      <ReconfirmHost />
      {/* Sticky, the same way the formatting toolbar below is sticky: it rides
          along while you scroll a long document, so Save never leaves the
          screen. It pins at the very top and publishes its height so the
          toolbar pins immediately underneath rather than behind it. */}
      <div
        ref={headerRef}
        className="sticky top-0 z-40 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-surface px-4 py-3 sm:px-6"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="min-w-0 text-xl font-bold text-slate-900">
            {ownId ? "Edit document" : "New document"}
          </h1>
          {/* The saved state, where the person deciding what to do next can
              see it. A new document has none until its first save. */}
          {savedStatus ? (
            <StatusBadge status={savedStatus} />
          ) : (
            <span className={chipClass("neutral")}>Not saved yet</span>
          )}
          {/* Readers have confirmed this document: the person about to save
              sees how many before the question asks them (A3). */}
          {ack && (
            <span className={chipClass("accent")}>
              <ShieldCheck className="h-3 w-3" aria-hidden /> Read confirmation · {ackCounts.current} of{" "}
              {ackCounts.eligible}
            </span>
          )}
        </div>
        {/* On a phone the buttons share the width, so none is left crooked. */}
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>a]:grow max-sm:[&>button]:grow">
          {/* One over the other (1.39.2): side by side they pushed the buttons
              onto a second row, and the page down, at the first letter typed. */}
          <span className="mr-1 hidden flex-col items-end justify-center leading-tight sm:inline-flex">
            <UnsavedHint dirty={dirty} saved={savedHere} className="-my-0.5" />
            <DraftKept draft={draft} />
          </span>
          {/* On a phone the sheet is the screen's width, and the row is the three buttons'. */}
          <span className="max-sm:hidden">
            <ReadingOptions className={iconButtonClass("bordered", "md")} />
          </span>
          <Link
            href={ownId ? `/doc/${ownId}` : "/"}
            onClick={(e) => {
              if (hasUnsavedChanges() && !window.confirm(LEAVE_PROMPT)) {
                e.preventDefault();
                return;
              }
              // The pages behind this one were read before it saved.
              if (savedHere && ownId && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
                e.preventDefault();
                leaveTo(`/doc/${ownId}`);
              }
            }}
            className={buttonClass("secondary")}
          >
            {savedHere ? "Close" : "Cancel"}
          </Link>
          {secondary && (
            <button
              type="button"
              onClick={() => (secondary.confirm ? void unpublish() : void save(secondary.status))}
              disabled={!!saving || !!clash}
              className={buttonClass("secondary")}
            >
              {secondary.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => void save(primary.status)}
            disabled={!!saving || !!clash}
            data-tt={toReview ? undefined : `Saves and closes. ${mod} S saves and stays here.`}
            data-tt-pos="bottom"
            className={buttonClass("primary")}
          >
            {saving === "close" ? "Saving…" : primary.label}
          </button>
        </div>
      </div>

      <div ref={areaRef} className="doc-write-area">
        <div className="doc-write-notices">
          {otherEditors.length > 0 && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
              <strong>{otherEditors.join(", ")}</strong>
              {otherEditors.length === 1 ? " is" : " are"} also editing this document right now —
              coordinate to avoid overwriting each other.
            </div>
          )}

          {error && (
            <div role="alert" className="notice-error mb-4 rounded-lg border px-4 py-2 text-sm">
              {error}
              {conflict && docId && (
                <span className="mt-1 block">
                  <a
                    href={`/doc/${docId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium underline"
                  >
                    Open the latest version in a new tab
                  </a>{" "}
                  to review what changed, copy your edits over, then reload this editor. Your text
                  here is untouched.
                </span>
              )}
            </div>
          )}

          {sentBack && (
            <div role="status" data-testid="sent-back" className="notice-warn mb-4 rounded-lg border px-3 py-2 text-sm print:hidden">
              <p className="whitespace-pre-wrap break-words">
                This is the text you sent for review. {sentBack.by ? `${sentBack.by} sent it back` : "It was sent back"} on {fmt.date(sentBack.at)}
                {sentBack.note ? `: “${sentBack.note}”` : "."}
              </p>
              <p className="mt-1">
                {sentBack.changedSince ? "The document has changed since you sent it, and your text doesn't have that. " : "The document itself is as it was. "}
                <a href={`/doc/${ownId}`} target="_blank" rel="noreferrer" className="link font-medium">
                  See the document<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            </div>
          )}
          <DraftNotice draft={draft} latest={ownId ? `/doc/${ownId}` : undefined} focusRef={titleRef} className="mb-4" />

          {clash && (
            <ClashPanel
              clash={clash.clash}
              who={clash.who}
              onUse={(choice) => void applyChoices(choice)}
              onLater={() => {
                setClash(null);
                setError(`${clash.who} saved this document while you were writing. Save again to compare the two.`);
                requestAnimationFrame(() => titleRef.current?.focus());
              }}
            />
          )}
          {/* While two versions are being compared nothing else can change. */}
          {!mayPublish && !clash && (
            <p className="notice-warn mb-3 rounded-lg border px-3 py-2 text-xs">
              You can save drafts freely. <strong>Submit for review</strong> sends your change to
              the review queue for an approver to publish.
            </p>
          )}
        </div>

        <div hidden={!!clash} className={beside ? "flex justify-center gap-6" : ""} style={{ "--rte-sticky-top": `${headerH}px` } as React.CSSProperties}>
          {!beside && details}
          <div key="text" className={beside ? "doc-write-column shrink-0" : "doc-write-column"}>
            {tabsRow}
            {tab === "rich" ? (
              <RichTextEditor
                value={content}
                onChange={(md) => {
                  richWrote.current = true;
                  writeContent(md);
                }}
                files={textFiles}
                onUploadVideo={uploadVideo}
                docLinks={docLinks}
                sheet={onSheet}
              />
            ) : tab === "markdown" ? (
              onSheet(<MarkdownPane ref={paneRef} value={content} read={() => live.current.content} onChange={writeContent} files={textFiles} />)
            ) : content.trim() ? (
              <MarkdownView
                content={content}
                dropTitle={title}
                // Training docs (an existing deck, or a doc being authored with a
                // compliance block) preview --- as labeled slide-break markers.
                slideBreaks={trainingDeck || /^:::compliance\s*$/m.test(content) ? "indicator" : undefined}
                sheet={({ index, text }) => (
                  <Sheet above={index === 0 && coverOn ? titleField : undefined} title={index === 0 && !coverOn ? titleField : undefined} between={index === 0 ? facts : undefined}>
                    <article className="doc-read">{text}</article>
                  </Sheet>
                )}
              />
            ) : (
              onSheet(<SectionEmpty>Nothing to preview yet.</SectionEmpty>)
            )}
            <div className="mt-4 space-y-4 empty:hidden">
              {tab === "preview" && <FileChips files={textFiles.files} label="Files going into the text" />}
              {autoDrafted && (
                <p role="status" className="rounded-lg border border-compass-200 bg-compass-50 px-3 py-2 text-xs text-compass-ink-strong">
                  Saved as a draft, so your files have a place to live. Keep writing and save as usual.
                </p>
              )}
              {proofError && (
                <div className="notice-error rounded-lg border px-3 py-2 text-sm">
                  {proofError}
                </div>
              )}

              {proof && <ProofPanel proof={proof} onApply={applyProof} onDismiss={() => setProof(null)} />}

              {assistError && (
                <div className="notice-warn rounded-lg border px-3 py-2 text-sm">
                  {assistError}
                </div>
              )}
              {assist && (
                <AssistPanel
                  action={assist.action}
                  text={assist.text}
                  truncated={assist.truncated}
                  onApply={applyAssist}
                  onDismiss={() => setAssist(null)}
                />
              )}
            </div>
          </div>
          {beside && details}
        </div>
      </div>
    </div>
  );
}

const pointsLine = (n: number): string => (n ? `${n} ${n === 1 ? "point" : "points"}` : "");

function AssistItem({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className="block w-full px-3 py-1.5 text-left text-slate-700 hover:bg-compass-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

const ASSIST_LABEL: Record<WriteAction, string> = {
  draft: "Suggested draft",
  improve: "Improved version",
  expand: "Expanded version",
  shorten: "Shortened version",
  summarize: "Suggested summary",
  tone: "Rewritten",
};

function AssistPanel({
  action,
  text,
  truncated,
  onApply,
  onDismiss,
}: {
  action: WriteAction;
  text: string;
  truncated?: boolean;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const applyLabel =
    action === "summarize" ? "Use as summary" : action === "draft" ? "Use this draft" : "Replace document";
  return (
    <div className="rounded-lg border border-compass-200 bg-compass-50/60">
      <div className="flex items-center gap-2 border-b border-compass-100 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-compass-ink-strong">
          <Sparkles className="h-4 w-4" aria-hidden /> {ASSIST_LABEL[action]}
        </span>
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={onApply}
            className={buttonClass("primary")}
          >
            {applyLabel}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-md px-3 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Dismiss
          </button>
        </span>
      </div>
      {truncated && (
        <p className="px-4 pt-2 text-xs ink-warn">
          This document is long — only the beginning was rewritten; the rest is kept unchanged.
        </p>
      )}
      <pre className="max-h-80 overflow-auto whitespace-pre-wrap px-4 py-3 font-sans text-sm text-slate-700">
        {text}
      </pre>
      <p className="px-4 pb-3 text-xs text-slate-500">
        AI can make mistakes and won’t know facts you haven’t written down — review before applying.
      </p>
    </div>
  );
}

function ProofPanel({
  proof,
  onApply,
  onDismiss,
}: {
  proof: ProofResult;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const hasChanges = (proof.changes?.length ?? 0) > 0;

  if (proof.mode === "unavailable") {
    return (
      <div className="notice-warn rounded-lg border px-4 py-3 text-sm">
        {proof.message || "AI proofreading is unavailable."}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-compass-200 bg-compass-50/50 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-1.5 font-semibold text-slate-900">
          <Sparkles className="h-4 w-4" aria-hidden /> Proofreading {hasChanges ? `— ${proof.changes!.length} suggestion${proof.changes!.length === 1 ? "" : "s"}` : ""}
        </h3>
        <div className="flex items-center gap-2">
          {hasChanges && (
            <button
              onClick={onApply}
              className={buttonClass("primary")}
            >
              Apply polished version
            </button>
          )}
          <button
            onClick={onDismiss}
            className={buttonClass("secondary")}
          >
            Dismiss
          </button>
        </div>
      </div>

      {proof.truncated && (
        <p className="mb-3 text-xs ink-warn">
          This document is long — only the beginning was proofread. The rest is kept unchanged.
        </p>
      )}

      {!hasChanges ? (
        <p className="text-sm text-slate-600">{proof.message || "No changes suggested."}</p>
      ) : (
        <ul className="space-y-2">
          {proof.changes!.map((c, i) => (
            <li key={i} className="rounded-lg border border-slate-200 bg-surface p-2.5 text-sm">
              <div className="mb-1 flex items-center gap-2">
                <span className={chipClass("neutral", "sm")}>
                  {c.type}
                </span>
                {c.note && <span className="text-xs text-slate-500">{c.note}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="rounded-sm bg-red-50 px-1.5 py-0.5 text-red-700 line-through decoration-red-300 dark:bg-red-950/40 dark:text-red-300">
                  {c.before}
                </span>
                <span className="text-slate-500">→</span>
                <span className="rounded-sm bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{c.after}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ${
        active ? "bg-compass-50 text-compass-700" : "text-slate-500 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}
