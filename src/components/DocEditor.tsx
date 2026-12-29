"use client";

import { useEffect, useRef, useState } from "react";
import { UnsavedHint } from "@/components/SaveRow";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { chipClass } from "@/components/Chip";
import { buttonClass } from "@/components/Button";
import { SectionEmpty } from "@/components/form";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, ClipboardCheck, House, ListChecks, ShieldCheck, Sparkles, SquareSplitVertical, Table as TableIcon, X } from "lucide-react";
import { EmptyState, Field, Select, Textarea, TextInput } from "./form";
import { StatusBadge } from "./Badges";
import { confirmDialog } from "./Dialog";
import { ReconfirmHost, assessChange, reconfirmDialog, sameText, NOTE_MIN, NOTE_MAX, NOTE_TOO_SHORT } from "./ReconfirmModal";
import type { ReconfirmResult, ReconfirmText } from "./ReconfirmModal";
import { toast } from "./Toasts";
import { toastUndo } from "./toast-undo";
import { undoDocuments } from "./undo-documents";
import { useDraft } from "./drafts/use-draft";
import { versionMark } from "@/lib/drafts";
import { DraftKept, DraftNotice, keptLeavePrompt } from "./drafts/DraftNotice";
import { Popover } from "./Popover";
import { EntityPicker } from "./EntityPicker";
import { MarkdownView } from "./MarkdownView";
import { PageWidth, usePageWidth } from "./PageWidth";
import { RichTextEditor, RICH_BLOCK_BUTTONS } from "./RichTextEditor";
import { blockModKey } from "@/lib/hotkeys";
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
  /** A new document an image upload already saved as a draft: a restored text goes on in it, not in a second one. */
  saved_as?: { id: number; updated_at: string | null };
}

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
  mode,
  canPublish,
  nestedEnabled = false,
  docLinks = false,
  trainingDeck = false,
}: {
  spaces: Pick<Space, "id" | "name" | "icon">[];
  /** Categories across the offered spaces; filtered by the selected space. */
  categories?: Category[];
  initial: Initial;
  mode: "create" | "edit";
  canPublish: boolean;
  /** Nested pages toggle (admin-gated): shows the parent-page selector. */
  nestedEnabled?: boolean;
  /** Backlinks toggle (admin-gated): [[ link autocomplete in the editor. */
  docLinks?: boolean;
  /** This document is a training deck — preview `---` as slide-break markers. */
  trainingDeck?: boolean;
}) {
  const router = useRouter();
  // 1.22.0: a CompassDocs Cloud workspace's monthly AI cap reached (lib/plan-usage): the AI items wait, nothing else does.
  const aiPlan = useAiPlan();
  const aiPaused = !!aiPlan?.pausedUntil;
  const homeSpace = initial.space_id ?? spaces[0]?.id;
  const [spaceId, setSpaceId] = useState(homeSpace);
  const [categoryId, setCategoryId] = useState<number | null>(initial.category_id ?? null);
  const [title, setTitle] = useState(initial.title);
  const [type, setType] = useState<DocType>(initial.type);
  // The SAVED status (1.9.0): what the document is right now, shown as a chip
  // beside the title. Null until a first save creates the row. Nobody picks
  // a status from a select any more — Publish, Unpublish and Submit for
  // review are the actions, and each save names the status it is for.
  const [savedStatus, setSavedStatus] = useState<DocStatus | null>(initial.id ? initial.status : null);
  // Scheduled publish / auto-unpublish (datetime-local strings, "" = off).
  const toLocal = (iso?: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [publishAt, setPublishAt] = useState<string>(toLocal(initial.publish_at));
  const [archiveAt, setArchiveAt] = useState<string>(toLocal(initial.archive_at));
  const [summary, setSummary] = useState(initial.summary);
  const [tags, setTags] = useState(initial.tags.join(", "));
  // Handbooks 1.18.0 (H6): the policy page's facts, saved with the document.
  const [points, setPoints] = useState<string[]>(initial.summary_points ?? []);
  const [appliesTo, setAppliesTo] = useState(initial.applies_to ?? "");
  const [content, setContent] = useState(initial.content);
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
  // True while the question (or the fetch before it) is up, so a second
  // Ctrl+S cannot start a second save in the gap before the modal mounts.
  const askingRef = useRef(false);
  const [tab, setTab] = useState<EditorTab>("rich");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [submittedDocId, setSubmittedDocId] = useState<number | null>(null);
  // The doc we attach uploads to. In edit mode it's the doc being edited; in
  // create mode it starts empty and is filled by the silent draft-save that a
  // first image upload triggers (images need a document row to belong to).
  const [docId, setDocId] = useState<number | undefined>(initial.id);
  const [autoDrafted, setAutoDrafted] = useState(false);
  /** The version this editor saves over: the loaded one, or the draft an image upload created. */
  const [savedVersion, setSavedVersion] = useState<string | null>(initial.updated_at ?? null);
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
    if (!initial.id) return;
    const id = initial.id;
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
  }, [initial.id]);
  // Nested pages: optional parent within the selected space. It is cleared by
  // choosing another space (the Space field), never by the list below: that
  // holds 50 pages, and a parent that is not among them is still the parent.
  const [parentId, setParentId] = useState<number | null>(initial.parent_id ?? null);
  const [parentOptions, setParentOptions] = useState<{ id: number; title: string }[]>([]);
  useEffect(() => {
    if (!nestedEnabled || !spaceId) return;
    let cancelled = false;
    const current = parentId !== null ? `&include=${parentId}` : "";
    fetch(`/api/documents/lookup?space=${spaceId}&limit=50${current}`)
      .then((r) => (r.ok ? r.json() : { docs: [] }))
      .then((d) => {
        if (cancelled) return;
        setParentOptions((d.docs as { id: number; title: string }[]).filter((o) => o.id !== initial.id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nestedEnabled, spaceId]);
  const [uploading, setUploading] = useState(false);
  const mdRef = useRef<HTMLTextAreaElement>(null);
  // The Markdown pane grows with the document instead of scrolling inside
  // a fixed box: the page scrolls, as it does for rich text.
  useEffect(() => {
    const ta = mdRef.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = `${ta.scrollHeight}px`;
  }, [content, tab]);

  // ── Unsaved work ─────────────────────────────────────────────────────────
  /** Every field a writer can change, serialised. */
  const snapshot = JSON.stringify([
    spaceId,
    categoryId,
    title,
    type,
    publishAt,
    archiveAt,
    summary,
    tags,
    content,
    parentId,
    changeNote,
    cleanPoints(points),
    appliesTo.trim(),
  ]);
  // Shared with every settings page (lib/use-unsaved): the touched gate, the
  // beforeunload guard and the in-app link guard. The leave prompt is the
  // browser's own on purpose; editor-safety.spec listens for it.
  const rootRef = useRef<HTMLDivElement>(null);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(snapshot);

  // 1.29.0: what is typed is kept in this browser and offered back on return
  // (components/drafts). A new document's draft is not tied to a document
  // yet, so saving one leaves another unfinished one on offer.
  const titleRef = useRef<HTMLInputElement>(null);
  const [loadedMark] = useState(() =>
    versionMark([initial.space_id, initial.category_id, initial.title, initial.type, initial.summary, initial.tags, initial.content, initial.parent_id, initial.publish_at, initial.archive_at, initial.summary_points, initial.applies_to])
  );
  const draft = useDraft<EditorDraft>({
    thing: mode === "edit" && initial.id ? `doc:${initial.id}` : "doc:new",
    value: {
      space_id: spaceId,
      category_id: categoryId,
      title,
      type,
      publish_at: publishAt,
      archive_at: archiveAt,
      summary,
      tags,
      content,
      parent_id: parentId,
      change_note: changeNote,
      points,
      applies_to: appliesTo,
      ...(mode === "create" && docId ? { saved_as: { id: docId, updated_at: savedVersion } } : {}),
    },
    dirty,
    base: mode === "edit" ? loadedMark : null,
    separate: mode === "create",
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
      if (mode === "create" && d.saved_as?.id) {
        setDocId(d.saved_as.id);
        setSavedVersion(d.saved_as.updated_at);
        setSavedStatus("draft");
        setAutoDrafted(true);
      }
    },
  });

  // Handbooks 1.18.0 (H6): In short and Applies to are reader-facing text a
  // change request cannot carry, so on live content (published, or a draft
  // armed to publish) they need publish rights, as the server enforces.
  const factsShown = mode === "edit" && initial.summary_points !== undefined;
  const factsLocked = !canPublish && (savedStatus === "published" || Boolean(initial.publish_at));
  function factsPayload(): { summary_points?: string[]; applies_to?: string } {
    if (factsLocked) return {};
    const out: { summary_points?: string[]; applies_to?: string } = {};
    const next = cleanPoints(points);
    const before = initial.summary_points ?? [];
    if (next.length !== before.length || next.some((p, i) => p !== before[i])) out.summary_points = next;
    if (appliesTo.trim() !== (initial.applies_to ?? "")) out.applies_to = appliesTo.trim();
    return out;
  }
  // Properties sit in a sticky rail beside the editor when the page column
  // is wide enough to share (Wide and Full, at lg and up — the same rule as
  // the document page's rail), and above it otherwise (1.9.1).
  const { width: pageWidth } = usePageWidth();
  const beside = pageWidth !== "normal";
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
    ? canPublish
      ? { label: "Save changes", status: "published" }
      : { label: "Submit for review", status: "published" }
    : canPublish
      ? { label: "Publish", status: "published" }
      : savedStatus === "draft"
        ? { label: "Submit for review", status: "published" }
        : { label: "Save draft", status: "draft" };
  const secondary: { label: string; status: DocStatus; confirm?: boolean } | null = isPublished
    ? canPublish
      ? { label: "Unpublish", status: "draft", confirm: true }
      : null
    : primary.status === "published"
      ? { label: "Save draft", status: "draft" }
      : null;

  /**
   * Upload an image and return its serving URL, creating a draft first when
   * the document doesn't exist yet. Returns null (and sets the error banner)
   * on failure so callers can simply bail.
   */
  async function uploadImage(file: File): Promise<string | null> {
    setError("");
    setUploading(true);
    try {
      let id = docId;
      if (!id) {
        const res = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            space_id: spaceId,
            category_id: categoryId,
            title: title.trim() || "Untitled",
            type,
            status: "draft",
            summary,
            tags,
            content,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Could not save a draft for the image.");
        id = data.doc.id as number;
        setDocId(id);
        setSavedVersion(typeof data.doc.updated_at === "string" ? data.doc.updated_at : null);
        setSavedStatus("draft");
        setAutoDrafted(true);
      }
      const fd = new FormData();
      fd.append("file", file, file.name || "image.png");
      const res = await fetch(`/api/documents/${id}/attachments`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Image upload failed.");
      return data.attachment.url as string;
    } catch (e: any) {
      setError(e.message || "Image upload failed.");
      return null;
    } finally {
      setUploading(false);
    }
  }

  /** Insert image markdown at the cursor of the raw-markdown textarea. */
  async function insertImageIntoMarkdown(file: File) {
    const url = await uploadImage(file);
    if (!url) return;
    const alt = (file.name || "image").replace(/\.[a-z0-9]+$/i, "") || "image";
    const snippet = `![${alt}](${url})`;
    markDirty();
    const ta = mdRef.current;
    if (ta) {
      const start = ta.selectionStart ?? content.length;
      const end = ta.selectionEnd ?? start;
      const before = content.slice(0, start);
      const after = content.slice(end);
      const pad = before && !before.endsWith("\n") ? "\n\n" : before.endsWith("\n\n") || !before ? "" : "\n";
      setContent(before + pad + snippet + "\n" + after);
    } else {
      setContent(content + (content.endsWith("\n") || !content ? "" : "\n") + snippet + "\n");
    }
  }

  // Markdown templates for the rich-block Insert menu.
  const SNIPPETS: Record<string, string> = {
    callout: ':::tip[Pro tip]\nYour advice here.\n:::',
    tabs: '::::tabs\n:::tab[First tab]\nContent for the first tab.\n:::\n:::tab[Second tab]\nContent for the second tab.\n:::\n::::',
    details: ':::details[Click to expand]\nHidden until the reader opens it.\n:::',
    mermaid:
      "```mermaid\nflowchart LR\n  A[Start] --> B{Decision?}\n  B -- Yes --> C[Do the thing]\n  B -- No --> D[Skip it]\n```",
    plantuml: "```plantuml\nAlice -> Bob: Request\nBob --> Alice: Response\n```",
    decision:
      "```decision\nstart: Is the service responding?\n- Yes -> logs\n- No -> Escalate to the on-call engineer.\nlogs: Any errors in the application log?\n- Yes -> Follow the runbook for that error code.\n- No -> Capture details and open a ticket.\n```",
    video: '::video[Optional caption]{src="https://www.youtube.com/watch?v=VIDEO_ID"}',
    embed: '::embed{src="https://example.com/status" height="500"}',
    checklist: "- [ ] First step\n- [ ] Second step\n- [ ] Third step",
  slideBreak: "---",
  compliance:
    ":::compliance\nI confirm that I have completed this training and understood the material.\n:::",
  quiz:
    ":::quiz\nQ: Which statement is correct?\n- [ ] A wrong answer\n- [x] The right answer\n- [ ] Another wrong answer\n:::",
    table: "| Name | Team | Status |\n| --- | --- | --- |\n| Alice | Platform | Active |\n| Bob | Support | Active |",
  };

  function insertSnippet(kind: string) {
    const snippet = SNIPPETS[kind];
    if (!snippet) return;
    markDirty();
    const ta = mdRef.current;
    const start = ta?.selectionStart ?? content.length;
    const end = ta?.selectionEnd ?? start;
    const before = content.slice(0, start);
    const after = content.slice(end);
    const pad = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
    const next = before + pad + snippet + "\n\n" + after;
    setContent(next);
    requestAnimationFrame(() => {
      if (!ta) return;
      const cursor = (before + pad + snippet).length;
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  }

  function imageFromDataTransfer(items: DataTransferItemList | null): File | null {
    if (!items) return null;
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
    }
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
  async function askReconfirm(status: DocStatus): Promise<Asked> {
    if (!ack || !docId || status !== "published") return { kind: "none" };
    // A non-publisher's save becomes a change request; since 1.11.0 the
    // request carries their recommendation (ack_policy / ack_reason, the
    // "submit" mode below) and the approver decides with it in view.
    const next: ReconfirmText = { title: title.trim(), content };
    const loaded: ReconfirmText = { title: initial.title, content: initial.content };
    // Publishing a draft counts at the transition, however many saves the
    // draft took (the marker waited for this moment); otherwise only a save
    // that writes a version can be a change readers see.
    const publishing = savedStatus !== "published";
    if (!publishing && sameText(loaded, next)) return { kind: "none" };
    let fetched: AckFetched | null = null;
    try {
      const res = await fetch(`/api/documents/${docId}/ack?baseline=1`, { cache: "no-store" });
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
      const note = changeNote.trim();
      if (note.length < NOTE_MIN) {
        setNoteError(`${NOTE_TOO_SHORT} This document asks everyone to re-confirm on every change to its text.`);
        noteRef.current?.focus();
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
      mode: canPublish ? "save" : "submit",
      docId,
      docTitle: next.title || initial.title,
      current: counts.current,
      eligible: counts.eligible,
      rev,
      baseline: baseline ?? loaded,
      next,
      hint: assessed.hint,
      suggested: assessed.suggested,
      initialNote: changeNote,
      editDefault,
      keepReasonRequired: fetched?.keep_reason_required ?? true,
    });
    return { kind: "asked", answer };
  }

  /** Save with the given status — the status is the action. */
  async function save(status: DocStatus) {
    if (!title.trim()) {
      setError("A title is required.");
      return;
    }
    // The question comes BEFORE the busy state: Cancel leaves the editor
    // dirty and the button idle, exactly as if nothing had been pressed.
    if (askingRef.current) return;
    let decision: ReconfirmResult | undefined;
    askingRef.current = true;
    try {
      const asked = await askReconfirm(status);
      if (asked.kind === "blocked") return;
      if (asked.kind === "asked") {
        if (asked.answer === null) return;
        decision = asked.answer;
      }
      if (asked.kind === "setting") decision = asked.decision;
    } finally {
      askingRef.current = false;
    }
    // The note travels as the version note and the decision's reason; it
    // lands in the field too, so a failed save keeps what was typed.
    if (decision) setChangeNote(decision.note);
    setSaving(true);
    setError("");
    const payload = {
      space_id: spaceId,
      category_id: categoryId,
      title: title.trim(),
      type,
      status,
      summary,
      tags,
      content,
      ...(nestedEnabled ? { parent_id: parentId } : {}),
      // Handbooks 1.18.0 (H6): only what changed since this editor loaded, so
      // a save never writes back facts someone else changed meanwhile.
      ...(docId && factsShown ? factsPayload() : {}),
      ...(canPublish && docId
        ? {
            // Only the field matching the submitted status applies; the other
            // clears, so a hidden stale value can't ride along on a status flip.
            publish_at:
              status === "draft" && publishAt ? new Date(publishAt).toISOString() : null,
            archive_at:
              status === "published" && archiveAt ? new Date(archiveAt).toISOString() : null,
          }
        : {}),
    };
    try {
      const res = !docId
        ? await fetch("/api/documents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch(`/api/documents/${docId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...payload,
              base_updated_at: savedVersion ?? undefined,
              versionNote:
                decision?.note ||
                changeNote.trim() ||
                (mode === "create" ? "Created" : "Edited via editor"),
              // The answer to the re-confirmation question (A2 contract).
              // Absent, the server resolves the document's default.
              ...(decision ? { ack_policy: decision.policy, ack_reason: decision.note } : {}),
            }),
          });
      const data = await res.json();
      if (res.status === 409 && data?.conflict) {
        setConflict(true);
        throw new Error(data.error);
      }
      if (!res.ok) throw new Error(data?.error || "Save failed.");
      // Persisted — the fields as they were when this save started are now the
      // clean baseline, so nothing warns on the way out.
      markClean(snapshot);
      draft.clear();
      if (data.pending) {
        // Editor's change to live content went to the review queue.
        setSubmittedDocId(data.docId);
        setSaving(false);
        return;
      }
      // What the save did to readers' confirmations, as one line. The toast
      // host lives in the app layout, so it outlives the navigation below.
      const outcome = data?.ack_outcome as AckOutcome | undefined;
      if (outcome?.reset) {
        const n = outcome.confirmations_reset ?? 0;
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
      // Refresh BEFORE navigating: it invalidates the client router cache, so
      // the doc page fetches the just-saved content instead of briefly (or,
      // if the refresh races the navigation, persistently) showing the stale
      // cached copy from before the edit.
      router.refresh();
      router.push(`/doc/${data.doc.id}`);
    } catch (e: any) {
      setError(e.message || "Something went wrong.");
      setSaving(false);
    }
  }

  // ⌘S / Ctrl+S saves. This is the one shortcut in the app that MUST fire
  // while the user is typing — reaching for it mid-sentence is the entire
  // point — so `blockModKey` (which deliberately permits typing) is the only
  // key guard, with no not-typing check. It is still gated on the overlay
  // stack so ⌘S under a modal doesn't save the page behind it.
  // Ctrl+S keeps the document as it is: a draft stays a draft, a published
  // document stays published (for a non-publisher that is a review request,
  // exactly as the button beside Cancel says).
  const saveHotkeyRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveHotkeyRef.current = () => {
      if (saving || askingRef.current) return;
      void save(savedStatus ?? "draft");
    };
  });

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
          <div className="mt-4">
            <Link href={`/doc/${submittedDocId}`} className="link font-medium">
              View document
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  return (
    <PageWidth>
      <div ref={rootRef}>
      {/* The re-confirmation question's host; the modal itself portals to <body>. */}
      <ReconfirmHost />
      {/* Sticky, the same way the formatting toolbar below is sticky: it rides
          along while you scroll a long document, so Save never leaves the
          screen. It pins at the very top and publishes its height so the
          toolbar pins immediately underneath rather than behind it. */}
      <div
        ref={headerRef}
        className="sticky top-0 z-40 -mx-8 mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-surface px-8 py-3"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <h1 className="min-w-0 text-xl font-bold text-slate-900">
            {mode === "create" ? "New document" : "Edit document"}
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
        <div className="flex flex-wrap items-center gap-2">
          <DraftKept draft={draft} className="mr-1 hidden sm:inline" />
          <UnsavedHint dirty={dirty} className="mr-1 hidden sm:inline-flex" />
          <Link
            href={mode === "edit" && initial.id ? `/doc/${initial.id}` : "/"}
            onClick={(e) => {
              if (!hasUnsavedChanges()) return;
              if (!window.confirm(LEAVE_PROMPT)) {
                e.preventDefault();
              }
            }}
            className={buttonClass("secondary")}
          >
            Cancel
          </Link>
          {secondary && (
            <button
              type="button"
              onClick={() => (secondary.confirm ? void unpublish() : void save(secondary.status))}
              disabled={saving}
              className={buttonClass("secondary")}
            >
              {secondary.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => void save(primary.status)}
            disabled={saving}
            className={buttonClass("primary")}
          >
            {saving ? "Saving…" : primary.label}
          </button>
        </div>
      </div>

      {otherEditors.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>{otherEditors.join(", ")}</strong>
          {otherEditors.length === 1 ? " is" : " are"} also editing this document right now —
          coordinate to avoid overwriting each other.
        </div>
      )}

      {error && (
        <div className="notice-error mb-4 rounded-lg border px-4 py-2 text-sm">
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

      <DraftNotice draft={draft} latest={mode === "edit" && initial.id ? `/doc/${initial.id}` : undefined} focusRef={titleRef} className="mb-4" />

      {/* Title across the top; then the editor with the properties beside
          it (sticky, under the Cancel/Save row) or above it. One DOM for
          both: the grid places the pieces, so no field is rendered twice. */}
      <div
        className={
          beside ? "lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-x-8" : ""
        }
        style={{ "--rte-sticky-top": `${headerH}px` } as React.CSSProperties}
      >
        <div className={beside ? "lg:col-span-2" : ""}>
          <TextInput
            ref={titleRef}
            value={title}
            onChange={(e) => {
              markDirty();
              setTitle(e.target.value);
            }}
            placeholder="Document title"
            aria-label="Document title"
            className="px-4 py-3 text-lg font-semibold text-slate-900"
          />
        </div>

        <div
          className={`mt-4 ${
            beside ? "lg:sticky lg:col-start-2 lg:row-start-2 lg:self-start lg:overflow-y-auto" : ""
          }`}
          style={beside ? { top: headerH + 16, maxHeight: `calc(100vh - ${headerH + 32}px)` } : undefined}
        >
        <div
          className={
            beside
              ? "space-y-3 lg:rounded-lg lg:border lg:border-slate-200 lg:bg-surface lg:p-4"
              : "grid grid-cols-1 gap-4 sm:grid-cols-3"
          }
        >
          <Field label="Space">
            <Select
              value={spaceId}
              onChange={(e) => {
                const next = Number(e.target.value);
                markDirty();
                setSpaceId(next);
                // A parent belongs to its space; back in the first one, the page's own parent is still right.
                setParentId(next === homeSpace ? (initial.parent_id ?? null) : null);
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
          {/* Scheduling follows the SAVED status: a draft can be published
              at a time, a published document unpublished at one. */}
          {canPublish && docId && savedStatus === "draft" && (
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
          )}
          {canPublish && docId && savedStatus === "published" && (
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
          <Field label="Tags (comma separated)">
            <TextInput
              value={tags}
              onChange={(e) => {
                markDirty();
                setTags(e.target.value);
              }}
              placeholder="deploy, ci-cd, release"
            />
          </Field>
          {factsShown && (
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
              className={beside ? "" : "sm:col-span-3"}
            />
          )}
          {mode === "edit" && (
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
              className={beside ? "" : "sm:col-span-3"}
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
          )}
        </div>

        {!canPublish && (
          <p className="notice-warn mt-3 rounded-lg border px-3 py-2 text-xs">
            You can save drafts freely. <strong>Submit for review</strong> sends your change to
            the review queue for an approver to publish.
          </p>
        )}
        </div>

        <div className={`mt-4 min-w-0 space-y-4 ${beside ? "lg:col-start-1 lg:row-start-2" : ""}`}>
        {/* Editor / preview */}
        <div className="rounded-lg border border-slate-200 bg-surface">
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-2 py-1.5">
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
              <span className="ml-2 flex items-center gap-0.5 border-l border-slate-200 pl-2">
                {RICH_BLOCK_BUTTONS.map(({ kind, label, Icon }) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => insertSnippet(kind)}
                    data-tt={label}
                    aria-label={`Insert ${label}`}
                    className="rounded-sm p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => insertSnippet("table")}
                  data-tt="Table"
                  aria-label="Insert table"
                  className="rounded-sm p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  <TableIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet("slideBreak")}
                  data-tt="Training page break — starts a new slide (invisible on the published page)"
                  aria-label="Insert training page break"
                  className="rounded-sm p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  <SquareSplitVertical className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet("compliance")}
                  data-tt="Compliance confirmation (training decks)"
                  aria-label="Insert compliance block"
                  className="rounded-sm p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertSnippet("quiz")}
                  data-tt="Quiz questions (training decks) — graded in the player, answers stay server-side"
                  aria-label="Insert quiz block"
                  className="rounded-sm p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  <ListChecks className="h-4 w-4" />
                </button>
              </span>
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
                  data-tt="Draft, rewrite, or summarize with AI" aria-label="Draft, rewrite, or summarize with AI"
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
                data-tt={aiPaused ? `AI is paused until ${aiPlan?.pausedUntil}` : "Check grammar, spelling, and clarity with AI"} aria-label="Check grammar, spelling, and clarity with AI"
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

          {tab === "rich" ? (
            <RichTextEditor
              value={content}
              onChange={(md) => {
                markDirty();
                setContent(md);
              }}
              onUploadImage={uploadImage}
              docLinks={docLinks}
              measure
            />
          ) : tab === "markdown" ? (
            <textarea
              ref={mdRef}
              value={content}
              onChange={(e) => {
                markDirty();
                setContent(e.target.value);
              }}
              onPaste={(e) => {
                const file = imageFromDataTransfer(e.clipboardData?.items ?? null);
                if (file) {
                  e.preventDefault();
                  void insertImageIntoMarkdown(file);
                }
              }}
              onDrop={(e) => {
                const file = imageFromDataTransfer(e.dataTransfer?.items ?? null);
                if (file) {
                  e.preventDefault();
                  void insertImageIntoMarkdown(file);
                }
              }}
              placeholder="# Start writing…  (paste or drop a screenshot to insert it)"
              className="min-h-[26.25rem] w-full resize-none overflow-hidden rounded-b-lg px-4 py-3 font-mono text-sm text-slate-700 outline-hidden"
            />
          ) : (
            <div className="doc-edit min-h-[26.25rem] px-5 py-4">
              {content.trim() ? (
                // Training docs (an existing deck, or a doc being authored with a
                // compliance block) preview --- as labeled slide-break markers.
                <MarkdownView
                  content={content}
                  slideBreaks={
                    trainingDeck || /^:::compliance\s*$/m.test(content) ? "indicator" : undefined
                  }
                />
              ) : (
                <SectionEmpty>Nothing to preview yet.</SectionEmpty>
              )}
            </div>
          )}
        </div>

        {uploading && (
          <p className="text-xs text-slate-500">Uploading image…</p>
        )}
        {autoDrafted && (
          <p className="rounded-lg border border-compass-200 bg-compass-50 px-3 py-2 text-xs text-compass-ink-strong">
            A draft was saved automatically so your image had a document to attach to — keep
            editing and save as usual.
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
      </div>
    </PageWidth>
  );
}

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
