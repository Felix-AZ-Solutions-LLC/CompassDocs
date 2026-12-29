"use client";

// The handbook editor (1.18.0, mock-ups 1-editor and 7-where-found):
// /handbooks/new and /handbooks/[id]/edit. The page header carries the
// handbook's title, its status chip and the named status actions (Preview,
// Publish handbook / Unpublish; STYLEGUIDE §Status chips: status is shown,
// changing it is an action). Under it (1.29.9, "Library and handbook") the
// details folded into one line, then two columns: your documents on the left,
// the handbook's contents on the right, one dragged into the other. Below lg
// the contents have the page and the library opens over it. One SaveRow for
// the whole page (the editor's explicit-save pattern, Ctrl/⌘+S included, with
// the leave guard) and the danger zone's Delete.
//
// Readers are told only when the editor says so: Publish asks, with how many
// people it reaches (PublishDialog), and a Save on a published handbook has a
// tick for it that starts off every time.
//
// A new handbook has no id for the candidate search to scope by, so
// /handbooks/new shows the Details card alone and "Create handbook" takes
// you to the full editor. Save sends what changed, in order: the details
// (PATCH), the contents wholesale (PUT …/contents), then each "Where people
// find it" that changed (stored on the document, so per item). Every write
// is audited by the routes behind it.
//
// The details and the contents are conditional saves: each sends the
// handbook's updated_at as this page last saw it (loaded, or answered by
// the previous write, publishing included), and takes the new one from the
// answer. When someone else saved in between, the route refuses with 409
// and writes nothing: the page keeps every unsaved edit and says so in a
// FormError with a Reload action, inside the Save row (pinned while the
// page is dirty, so it is on screen wherever Save was pressed), and Reload
// asks before it discards them.
//
// A handbook holding documents from spaces this editor can't add from shows
// them as locked placeholders in Contents (HandbookItem.restricted), and the
// routes refuse to publish it, or to change who reads or owns it, with 403
// (HANDBOOK_FOREIGN_CONTENTS). That refusal is about the Details card's
// fields and the Publish action, so it is a FormError at the foot of the
// Details card (scrolled into view), on a Save and on Publish alike, never a
// toast; the page keeps its edits.

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { BookOpen, Copy, Eye, RefreshCw, Send, Undo2, Users } from "lucide-react";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { confirmDialog } from "@/components/Dialog";
import { DangerAction, DangerZone, FormError } from "@/components/form";
import { MoreMenu } from "@/components/MoreMenu";
import { PageHeader } from "@/components/PageHeader";
import { SaveRow } from "@/components/SaveRow";
import { toast } from "@/components/Toasts";
import { duplicateHandbook } from "@/components/handbooks/duplicate";
import { HandbookPeopleDialog } from "@/components/handbooks/HandbookPeopleDialog";
import type { Handbook, HandbookCandidate, HandbookOptions, HandbookSummary } from "@/lib/handbooks";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { DraftKept, DraftNotice, keptLeavePrompt } from "@/components/drafts/DraftNotice";
import { useDraft } from "@/components/drafts/use-draft";
import { versionMark } from "@/lib/drafts";
import * as api from "./api";
import { ContentsCard } from "./ContentsCard";
import { DetailsCard } from "./DetailsCard";
import { LibraryDialog, LibraryPanel, useLibrary } from "./LibraryPanel";
import { PublishDialog } from "./PublishDialog";
import {
  addSection,
  hasDoc,
  contentsPayload,
  withSectionIds,
  detailsErrors,
  detailsFromHandbook,
  detailsLine,
  detailsPayload,
  findModeChanges,
  itemCount,
  itemFromCandidate,
  moveItem,
  placeItems,
  placeSection,
  removeItem,
  removeSection,
  renameSection,
  sectionsFromHandbook,
  setFindMode,
  type DraftDetails,
  type DraftItem,
  type DraftSection,
  type Place,
  draftTypeCounts,
  itemsNoun,
} from "./model";
import { handbookKind, kindNoun, peopleLabel } from "@/lib/handbook-shared";

/** What Save compares against: the form's values as they would be sent. */
function snapshotOf(details: DraftDetails, sections: DraftSection[]): string {
  return JSON.stringify([
    detailsPayload(details),
    contentsPayload(sections).sections.map((s) => [s.title, s.doc_ids]),
    sections.flatMap((s) => s.items.map((i) => [i.doc_id, i.find_mode])),
  ]);
}

/** The contents are not kept, so leaving with those changed is still losing something. */
function contentsChanged(saved: Handbook | null, sections: DraftSection[]): boolean {
  return JSON.stringify(contentsPayload(sectionsFromHandbook(saved))) !== JSON.stringify(contentsPayload(sections));
}

function parseDetails(raw: unknown): DraftDetails | null {
  const d = raw as DraftDetails | null;
  return d && typeof d === "object" && typeof d.title === "string" && typeof d.introduction === "string" && Array.isArray(d.group_ids) ? d : null;
}

const SUBTITLE = "Put your policies and SOPs in order, in sections, for people to read as one.";
const NEW_SUBTITLE = "Name the handbook and choose who owns and reads it. You add its policies and SOPs next.";

/** Tailwind's lg: from here the library stands beside the contents. */
const WIDE = "(min-width: 64rem)";

export function HandbookEditor({
  initial,
  options,
  people = null,
}: {
  /** null on /handbooks/new. */
  initial: Handbook | null;
  options: HandbookOptions;
  /** Whose names this person may open for its confirmations (lib/handbook-people withPeopleAccess). */
  people?: HandbookSummary["people"];
}) {
  const router = useRouter();
  const [saved, setSaved] = useState<Handbook | null>(initial);
  const defaultOwner = options.can_create_workspace || options.spaces.length === 0 ? "" : String(options.spaces[0].id);
  const [details, setDetails] = useState<DraftDetails>(() => detailsFromHandbook(initial, defaultOwner));
  const [sections, setSections] = useState<DraftSection[]>(() => sectionsFromHandbook(initial));
  const [busy, setBusy] = useState<"" | "save" | "publish" | "unpublish" | "delete">("");
  const [tried, setTried] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const introRef = useRef<HTMLTextAreaElement>(null);
  const groupsRef = useRef<HTMLDivElement>(null);
  /** The handbook's updated_at as last loaded or written: the if_updated_at a save sends. */
  const lastSeen = useRef<string | undefined>(initial?.updated_at);
  /** The 409 sentence once someone else saved in between; the page keeps its edits. */
  const [conflict, setConflict] = useState<string | null>(null);
  /** The 403 for foreign contents (a save of who reads or owns it, or Publish): the Details card's FormError. */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const foldRef = useRef<HTMLButtonElement>(null);
  // --- The library ---
  const library = useLibrary(saved?.id ?? null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  /** The section ticked documents go to; "" the last one. */
  const [target, setTarget] = useState("");
  const [incoming, setIncoming] = useState<DraftItem[] | null>(null);
  const [said, setSaid] = useState("");
  // --- Telling readers ---
  const [publishing, setPublishing] = useState<{ id: number; title: string } | null>(null);
  const [showPeople, setShowPeople] = useState(false);
  const [reach, setReach] = useState<number | null>(null);
  const [tell, setTell] = useState(false);

  const snapshot = useMemo(() => snapshotOf(details, sections), [details, sections]);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(snapshot);
  // 1.29.4: the name, the introduction and the rest of the Details card are
  // kept in this browser. The contents are not: they are other people's
  // documents, and which of them may go in is asked afresh each time.
  const draft = useDraft<DraftDetails>({
    thing: saved ? `handbook:${saved.id}` : "handbook:new",
    value: details,
    dirty,
    base: saved ? versionMark(detailsPayload(detailsFromHandbook(saved, defaultOwner))) : null,
    parse: parseDetails,
    onRestore: (d) => {
      markDirty();
      setDetailsOpen(true);
      const mayOwn = d.owner === "" ? options.can_create_workspace : options.spaces.some((s) => String(s.id) === d.owner);
      setDetails((now) => ({
        ...now,
        title: d.title,
        introduction: d.introduction,
        owner: mayOwn ? d.owner : now.owner,
        audience: d.audience === "all" || d.audience === "groups" ? d.audience : now.audience,
        group_ids: d.group_ids.filter((id) => options.groups.some((g) => g.id === id)),
        confirm_whole: d.confirm_whole === true,
        require_signature: d.require_signature === true,
      }));
    },
  });
  useLeaveGuard(dirty, hasUnsavedChanges, { message: contentsChanged(saved, sections) ? undefined : keptLeavePrompt(draft) });

  const errors = detailsErrors(details);
  const shownErrors = tried ? errors : {};
  const isNew = saved === null;
  const published = saved?.status === "published";
  const working = busy !== "";
  const spaceHandbook = details.owner !== "";

  // How many the tick beside Save would tell: asked once there is something to save.
  const publishedId = published ? saved?.id : undefined;
  useEffect(() => {
    if (!dirty || publishedId === undefined || reach !== null) return;
    let gone = false;
    void api.readersToTell(publishedId).then((r) => !gone && r.ok && setReach(r.value.people));
    return () => {
      gone = true;
    };
  }, [dirty, publishedId, reach]);

  function editDetails(patch: Partial<DraftDetails>) {
    markDirty();
    setDetails((d) => ({ ...d, ...patch }));
  }
  function editSections(fn: (s: DraftSection[]) => DraftSection[]) {
    markDirty();
    setSections(fn);
  }

  /** Back to "nothing unsaved", from what the server now holds. */
  function adopt(h: Handbook) {
    lastSeen.current = h.updated_at;
    const nextDetails = detailsFromHandbook(h, defaultOwner);
    const nextSections = sectionsFromHandbook(h);
    markClean(snapshotOf(nextDetails, nextSections));
    setSaved(h);
    setDetails(nextDetails);
    setSections(nextSections);
  }

  function invalid(): boolean {
    setTried(true);
    if (Object.keys(errors).length === 0) return false;
    // The errors are inline and announced (Field's role="alert"); the first
    // one's control, in the card's order, takes focus, which also brings it
    // into view: the title, the introduction, then the groups picker's box.
    // The folded card is opened first, so there is something to focus.
    flushSync(() => setDetailsOpen(true));
    if (errors.title) titleRef.current?.focus();
    else if (errors.introduction) introRef.current?.focus();
    else if (errors.groups) groupsRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    else document.getElementById("handbook-details")?.scrollIntoView({ block: "start" });
    return true;
  }

  async function create() {
    if (invalid()) return;
    setBusy("save");
    const res = await api.createHandbook(detailsPayload(details));
    if (!res.ok) {
      setBusy("");
      toast("error", res.error);
      return;
    }
    markClean();
    draft.clear();
    toast("ok", "Handbook created. Add its policies and SOPs next.");
    router.replace(`/handbooks/${res.value.handbook.id}/edit`);
  }

  /** Every changed part, in order. Resolves to the handbook as saved, or null after a toasted refusal. */
  async function persist(): Promise<Handbook | null> {
    if (!saved) return null;
    setConflict(null);
    setRefusal(null);
    let latest: Handbook = saved;
    const before = detailsPayload(detailsFromHandbook(saved, defaultOwner));
    const now = detailsPayload(details);
    if (JSON.stringify(before) !== JSON.stringify(now)) {
      const r = await api.updateDetails(saved.id, now, lastSeen.current);
      if (!r.ok) return fail(r, latest);
      latest = r.value.handbook;
      lastSeen.current = r.value.updated_at;
    }
    const contentsBefore = JSON.stringify(contentsPayload(sectionsFromHandbook(saved)));
    const contentsNow = contentsPayload(sections);
    if (JSON.stringify(contentsNow) !== contentsBefore) {
      const r = await api.saveContents(saved.id, contentsNow, lastSeen.current);
      if (!r.ok) return fail(r, latest);
      latest = r.value.handbook;
      lastSeen.current = r.value.updated_at;
      // The sections the PUT created now have ids: take them onto the page,
      // so a Save after a later step's refusal compares like with like and
      // does not send the contents again (or make those sections twice).
      setSections((cur) => withSectionIds(cur, latest));
    }
    // Stored on the document, so it leaves the handbook's updated_at (the
    // token) where the last save put it.
    for (const change of findModeChanges(latest, sections)) {
      const r = await api.saveFindMode(saved.id, change.doc_id, change.mode);
      if (!r.ok) return fail(r, latest);
      latest = r.value.handbook;
    }
    return latest;
  }

  /**
   * A refusal part-way through: the parts already accepted become the
   * comparison base for the next Save (so they are not sent twice), and the
   * page stays dirty with everything still on it. A conflict (someone else
   * saved in between) is the FormError in the Save row instead of a toast.
   */
  function fail(r: api.Refusal & { conflict?: true }, latest: Handbook): null {
    // A conflict is the whole form's refusal, and foreign contents the
    // Details card's: each FormError announces itself (an alert), so no
    // toast says it a second time.
    if (r.conflict) setConflict(r.error);
    else if (r.foreign) refuse(r.error);
    else toast("error", r.error);
    setSaved(latest);
    return null;
  }

  /** The Details card's own refusal, on screen: the card opens for it. */
  function refuse(error: string) {
    setDetailsOpen(true);
    setRefusal(error);
  }

  /** Loads the handbook as it is now; asks first when that would discard edits. */
  async function reload() {
    if (hasUnsavedChanges()) {
      const ok = await confirmDialog({
        title: "Reload and discard your changes?",
        body: "The page loads the handbook as it is now, with the other changes. What you changed here and have not saved is lost, so copy anything you want to keep first.",
        confirmLabel: "Reload and discard",
        danger: true,
      });
      if (ok !== true) return;
      markClean();
    }
    window.location.reload();
  }

  async function save() {
    if (!saved || working) return;
    if (invalid()) return;
    setBusy("save");
    const h = await persist();
    setBusy("");
    if (!h) return;
    adopt(h);
    draft.clear();
    const telling = tell && published;
    // Every save asks afresh: a tick left on would tell people about the next typo.
    setTell(false);
    setReach(null);
    toast("ok", "Handbook saved.");
    router.refresh();
    if (telling) await tellReaders(h.id, reach);
  }

  /** The note about what was just saved. Who reads it may have been part of that, so the number is checked. */
  async function tellReaders(id: number, shown: number | null) {
    const now = await api.readersToTell(id);
    if (now.ok && now.value.people !== shown) {
      if (now.value.people === 0) return void toast("ok", "Nobody else can open this handbook, so nobody was told.");
      const ok = await confirmDialog({
        title: `Tell ${peopleLabel(now.value.people)}?`,
        body: "Who reads this handbook changed with your save. They hear that it changed by bell and email, as each person has chosen.",
        confirmLabel: "Tell them",
      });
      if (ok !== true) return;
    }
    const r = await api.tellReaders(id);
    if (!r.ok) toast("error", r.error);
    else if (r.value.people > 0) toast("ok", `Telling ${peopleLabel(r.value.people)}.`);
  }

  /** What is on the page is saved first, so the dialog counts the readers it will have. */
  async function askPublish() {
    if (!saved || working) return;
    if (invalid()) return;
    if (itemCount(sections) === 0) {
      toast("error", "Add at least one document before publishing.");
      return;
    }
    setRefusal(null);
    if (!dirty) return setPublishing({ id: saved.id, title: saved.title });
    setBusy("publish");
    const h = await persist();
    setBusy("");
    if (!h) return;
    adopt(h);
    draft.clear();
    toast("ok", "Handbook saved.");
    setPublishing({ id: h.id, title: h.title });
    router.refresh();
  }

  async function publish(notify: boolean) {
    if (!publishing || working) return;
    setBusy("publish");
    const r = await api.setPublished(publishing.id, true, notify);
    setBusy("");
    setPublishing(null);
    if (!r.ok) {
      if (r.foreign) refuse(r.error);
      else toast("error", r.error);
      return;
    }
    adopt(r.value.handbook); // publishing moves updated_at: the next save's token
    const told = r.value.told;
    if (notify && told === null) toast("error", "Handbook published, but its readers couldn't be told.");
    else toast("ok", told ? `Handbook published. Telling ${peopleLabel(told)}.` : "Handbook published.");
    router.refresh();
  }

  async function unpublish() {
    if (!saved || working) return;
    const ok = await confirmDialog({
      title: "Unpublish this handbook?",
      body: `Readers lose access to it until it is published again, and its Handbook only ${itemsNoun(sections)} are listed in their spaces meanwhile. Confirmations are kept.`,
      confirmLabel: "Unpublish",
      danger: true,
    });
    if (ok !== true) return;
    setBusy("unpublish");
    const r = await api.setPublished(saved.id, false);
    setBusy("");
    if (!r.ok) {
      toast("error", r.error);
      return;
    }
    // Unpublishing changes the status only; unsaved edits stay on the page.
    // It moves updated_at, though, so the next save sends the new one.
    lastSeen.current = r.value.handbook.updated_at;
    setSaved(r.value.handbook);
    toast("ok", "Handbook unpublished.");
    router.refresh();
  }

  async function remove() {
    if (!saved || working) return;
    const ok = await confirmDialog({
      title: `Delete "${saved.title}"?`,
      body: `The handbook and its sections go. The ${itemsNoun(sections)} in it stay in their spaces, with their own confirmations, and are listed there again. This cannot be undone.`,
      confirmLabel: "Delete handbook",
      danger: true,
      typeToConfirm: published ? saved.title : undefined,
    });
    if (ok !== true) return;
    setBusy("delete");
    const r = await api.deleteHandbook(saved.id);
    if (!r.ok) {
      setBusy("");
      toast("error", r.error);
      return;
    }
    markClean();
    draft.clear();
    toast("ok", "Handbook deleted.");
    router.push("/handbooks");
  }

  async function duplicate() {
    if (!saved || working) return;
    if (dirty) {
      toast("error", "Save your changes first: the copy is made from the saved handbook.");
      return;
    }
    const id = await duplicateHandbook(saved);
    if (id !== null) router.push(`/handbooks/${id}/edit`);
  }

  // --- The library into the contents ---

  const waiting = library.picked.filter((c) => !hasDoc(sections, c.id));

  function place(items: DraftItem[], at?: Place) {
    const next = placeItems(sections, items, at);
    if (next === sections) return;
    editSections(() => next);
    const fresh = items.filter((i) => !hasDoc(sections, i.doc_id) && hasDoc(next, i.doc_id));
    // A move is announced by the card, which knows where it went.
    if (!fresh.length) return;
    fresh.forEach((i) => library.tick({ id: i.doc_id } as HandbookCandidate, false));
    const home = next.find((s) => s.items.some((i) => i.doc_id === fresh[0].doc_id));
    setSaid(`Added ${fresh.length === 1 ? fresh[0].title : `${fresh.length} documents`} to ${home?.title ?? "the handbook"}.`);
  }

  function addTicked(key: string) {
    if (!waiting.length) return;
    place(
      waiting.map(itemFromCandidate),
      key ? { key, index: Infinity } : undefined
    );
    library.clear();
  }

  /** Add here: what is ticked goes in; with nothing ticked, the library is opened for that section. */
  function addHere(key: string) {
    if (waiting.length) return addTicked(key);
    setTarget(key);
    if (window.matchMedia?.(WIDE).matches) searchRef.current?.focus();
    else setLibraryOpen(true);
    setSaid(`Tick documents to add to ${sections.find((s) => s.key === key)?.title ?? "the handbook"}.`);
  }

  const panel = {
    library,
    sections,
    spaces: spaceHandbook ? options.spaces : options.visible_spaces,
    spaceHandbook,
    disabled: working,
    target: sections.some((s) => s.key === target) ? target : "",
    onTarget: setTarget,
  };

  const title = isNew ? "New handbook" : saved.title || "Untitled handbook";

  return (
    <>
      <PageHeader
        icon={<BookOpen />}
        back={{ href: "/handbooks", label: "Handbooks" }}
        title={<span className="[overflow-wrap:anywhere]">{title}</span>}
        subtitle={isNew ? NEW_SUBTITLE : SUBTITLE}
        actions={
          isNew ? null : (
            <>
              {/* print:hidden on each, as the header slot asks (§Page skeleton). */}
              <Chip tone={published ? "ok" : "neutral"} className="print:hidden">
                {published ? "Published" : "Draft"}
              </Chip>
              <Button
                variant="secondary"
                icon={<Eye />}
                href={`/handbooks/${saved.id}`}
                target="_blank"
                rel="noopener"
                className="print:hidden"
              >
                Preview
              </Button>
              {published ? (
                <Button
                  variant="secondary"
                  icon={<Undo2 />}
                  busy={busy === "unpublish"}
                  disabled={working}
                  onClick={unpublish}
                  className="print:hidden"
                >
                  Unpublish
                </Button>
              ) : (
                <Button icon={<Send />} busy={busy === "publish"} disabled={working} onClick={() => void askPublish()} className="print:hidden">
                  Publish handbook
                </Button>
              )}
              <MoreMenu
                name={saved.title}
                variant="bordered"
                size="md"
                disabled={working}
                items={[
                  people && published && saved.confirm_whole && { key: "people", label: "Who has to confirm", icon: <Users />, onClick: () => setShowPeople(true) },
                  { key: "duplicate", label: "Duplicate…", icon: <Copy />, onClick: () => void duplicate() },
                ]}
              />
            </>
          )
        }
      />

      <DraftNotice draft={draft} focusRef={isNew || detailsOpen ? titleRef : foldRef} className="mb-4" />

      {isNew ? (
        <div className="space-y-6">
          <DetailsCard details={details} options={options} errors={shownErrors} disabled={working} onChange={editDetails} titleRef={titleRef} introRef={introRef} groupsRef={groupsRef} />
          <div className="flex flex-wrap items-center gap-3">
            <Button busy={busy === "save"} onClick={create}>
              Create handbook
            </Button>
            <Button variant="secondary" href="/handbooks">
              Cancel
            </Button>
            <DraftKept draft={draft} />
          </div>
        </div>
      ) : (
        <>
          <DetailsCard
            details={details}
            options={options}
            errors={shownErrors}
            refusal={refusal}
            disabled={working}
            onChange={editDetails}
            titleRef={titleRef}
            introRef={introRef}
            groupsRef={groupsRef}
            itemNoun={kindNoun(handbookKind(draftTypeCounts(sections)))}
            fold={{ open: detailsOpen, onToggle: () => setDetailsOpen((o) => !o), line: detailsLine(details, options), triggerRef: foldRef }}
          />
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]">
            <LibraryPanel
              {...panel}
              className="hidden lg:flex"
              searchRef={searchRef}
              onDrag={(c) => setIncoming(c && c.map(itemFromCandidate))}
              onAdd={() => {
                addTicked(target);
                // The button it was pressed on has nothing left to add.
                searchRef.current?.focus();
              }}
            />
            <ContentsCard
              sections={sections}
              published={published}
              disabled={working}
              said={said}
              onSay={setSaid}
              incoming={incoming}
              ticked={waiting.length}
              emptyHint="No documents yet. Drag them in from your documents, or tick them and press Add."
              onAddHere={addHere}
              onOpenLibrary={() => setLibraryOpen(true)}
              onPlace={place}
              onPlaceSection={(key, index) => editSections((s) => placeSection(s, key, index))}
              onAddSection={(t) => editSections((s) => addSection(s, t))}
              onRenameSection={(key, t) => editSections((s) => renameSection(s, key, t))}
              onRemoveSection={(key) => editSections((s) => removeSection(s, key))}
              onMove={(doc, dir) => editSections((s) => moveItem(s, doc, dir))}
              onRemove={(doc) => editSections((s) => removeItem(s, doc))}
              onFindMode={(doc, mode) => editSections((s) => setFindMode(s, doc, mode))}
            />
          </div>
          <LibraryDialog
            {...panel}
            open={libraryOpen}
            onClose={() => setLibraryOpen(false)}
            onAdd={() => {
              addTicked(target);
              setLibraryOpen(false);
            }}
          />
          <PublishDialog
            handbook={publishing}
            busy={busy === "publish"}
            onPublish={(notify) => void publish(notify)}
            onClose={() => setPublishing(null)}
          />
          <HandbookPeopleDialog handbook={showPeople ? saved : null} onClose={() => setShowPeople(false)} />

          <SaveRow dirty={dirty} busy={busy === "save"} onSave={save} disabled={working && busy !== "save"} flush className="mt-6">
            {/* order-first basis-full: its own line, above Save, in the pinned row. */}
            <FormError className="order-first flex basis-full flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
              {conflict && (
                <>
                  <p className="min-w-0 flex-1">{conflict} Your changes stay on this page until you do.</p>
                  <Button variant="secondary" size="sm" icon={<RefreshCw />} onClick={() => void reload()}>
                    Reload
                  </Button>
                </>
              )}
            </FormError>
            {dirty && published && reach !== null && reach > 0 && (
              <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" className="h-4 w-4 shrink-0" checked={tell} disabled={working} onChange={(e) => setTell(e.target.checked)} />
                Tell its readers ({peopleLabel(reach)})
              </label>
            )}
          </SaveRow>

          <div className="mt-10">
            <DangerZone>
              <DangerAction label="Delete handbook" description={`The ${itemsNoun(sections)} stay in their spaces. This cannot be undone.`}>
                <Button variant="danger" busy={busy === "delete"} disabled={working} onClick={remove}>
                  Delete handbook
                </Button>
              </DangerAction>
            </DangerZone>
          </div>
        </>
      )}
    </>
  );
}
