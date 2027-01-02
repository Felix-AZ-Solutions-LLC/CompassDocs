"use client";

// Desk settings → Customer portal → Help centre (1.19.4, C3, mock h2): the
// articles people outside the organisation search at /support before they
// raise a request. Five cards: Show a Help Center (with search engine
// indexing), Home page (1.20.37: the greeting over the search and a switch
// per home section, all on by default), What's public (documents in chosen
// spaces and/or documents tagged `public`; each an option card with a
// checkbox, the chosen spaces as chips with a "+ Space" menu), Categories
// (the spaces' folders as rows: a grip that drags, or opens Move up / Move
// down from a click or the keyboard, the article count, and an eye that
// switches a category off) and Last 30 days. One SaveRow for the page.
//
// What is actually public is the server's rule (lib/helpdesk/help-centre
// publicHelpArticles): drafts, private spaces, handbook-only policies,
// policies people must confirm, comments, history and authors never are,
// whatever is chosen here. The categories list is that same rule run on
// the selection on screen (a preview POST), so it is what customers would
// see once saved.
//
// 1.23.0 (the front door, design sheet Direction C): a *Set up your Help
// Center* checklist leads while anything is left (each item links to its
// card and disappears once done); a *Hero* card (the eyebrow, the heading,
// the image: uploads at once, like the portal's logo); *Home page* gains
// the "Start here" articles (chips in order, an Add select of the public
// articles); each category row gains its topic's icon and one-line
// description; *Last 30 days* adds "Found helpful".

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BookOpen, Circle, Eye, EyeOff, GripVertical, ImagePlus, ListChecks, Lock, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { Button, buttonClass, iconButtonClass } from "@/components/Button";
import { Card } from "@/components/Card";
import { chipClass } from "@/components/Chip";
import { Field, SectionEmpty, Select, TextInput, Toggle } from "@/components/form";
import { MenuItem, Popover } from "@/components/Popover";
import { SaveRow } from "@/components/SaveRow";
import { LoadingRow } from "@/components/Spinner";
import { toast } from "@/components/Toasts";
import { useLeaveGuard, useUnsavedChanges } from "@/lib/use-unsaved";
import { HC_DEFAULT_GREETING, HC_LIMITS, articleCount, type HelpCentreSettings, type HelpCentreStats } from "@/lib/helpdesk/help-centre-shared";
import { FRONT_LIMITS, TOPIC_ICON_NAMES, type SetupItem, type TopicMeta } from "@/lib/helpdesk/help-front-shared";
import { topicIcon } from "@/components/helpdesk/portal/help/topic-icon";
import { getJson, sendJson } from "../api";

interface SpaceOption {
  id: number;
  name: string;
  private: boolean;
}

interface AdminCategory {
  key: string;
  name: string;
  count: number;
  hidden: boolean;
}

interface Loaded {
  settings: HelpCentreSettings;
  spaces: SpaceOption[];
  categories: AdminCategory[];
  stats: HelpCentreStats;
  portal_on: boolean;
  /** 1.23.0: the public articles the selection shows (the Start here picker). */
  articles: { id: number; title: string; category: string }[];
  setup: SetupItem[];
  feedback: { yes: number; no: number };
}

const API = "/api/helpdesk/admin/portal/help-centre";

export function PortalHelpCentre() {
  const [data, setData] = useState<Loaded | null>(null);
  const [s, setS] = useState<HelpCentreSettings | null>(null);
  const [cats, setCats] = useState<AdminCategory[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [heroBusy, setHeroBusy] = useState(false);
  const heroFile = useRef<HTMLInputElement>(null);
  const { dirty, markDirty, markClean, hasUnsavedChanges } = useUnsavedChanges(JSON.stringify(s && { ...s, hero_image: "" }));
  useLeaveGuard(dirty, hasUnsavedChanges);
  const selection = s ? JSON.stringify([s.from_spaces, s.spaces, s.tagged]) : "";
  const loadedSelection = useRef("");

  function take(d: Loaded) {
    setData(d);
    setS(d.settings);
    setCats(d.categories);
    loadedSelection.current = JSON.stringify([d.settings.from_spaces, d.settings.spaces, d.settings.tagged]);
  }

  useEffect(() => {
    getJson<Loaded>(API, "Couldn't load the Help Center settings.")
      .then(take)
      .catch((e: Error) => setError(e.message));
  }, []);

  // A changed selection previews its categories, its public articles (the Start here picker) and the checklist (the same rule as the portal).
  useEffect(() => {
    if (!s || !selection || selection === loadedSelection.current) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(API, {
          method: "POST",
          signal: ctl.signal,
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ preview: s }),
        });
        const body = (await res.json().catch(() => ({}))) as { categories?: AdminCategory[]; articles?: Loaded["articles"]; setup?: SetupItem[] };
        if (!ctl.signal.aborted && res.ok && body.categories) {
          loadedSelection.current = selection;
          setCats(body.categories);
          // The Start here picker and the checklist follow the spaces on screen, not the saved ones.
          const articles = body.articles;
          const setup = body.setup;
          if (articles || setup) setData((cur) => (cur ? { ...cur, ...(articles ? { articles } : {}), ...(setup ? { setup } : {}) } : cur));
        }
      } catch {
        /* the list keeps what it had; Save checks again */
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  if (error && !s) return <p className="notice-error rounded-lg border px-3 py-2 text-sm">{error}</p>;
  if (!s || !data || !cats) return <LoadingRow className="py-10" />;

  const set = (p: Partial<HelpCentreSettings>) => {
    markDirty();
    setS({ ...s, ...p });
  };
  const spaceName = (id: number) => data.spaces.find((x) => x.id === id);
  const addable = data.spaces.filter((x) => !x.private && !s.spaces.includes(x.id));

  function moveCat(key: string, by: number) {
    if (!cats) return;
    const from = cats.findIndex((c) => c.key === key);
    const to = from + by;
    if (from < 0 || to < 0 || to >= cats.length) return;
    const next = [...cats];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    setCats(next);
    set({ order: next.map((c) => c.key) });
  }

  function toggleHidden(c: AdminCategory) {
    if (!s || !cats) return;
    const hide = !c.hidden;
    setCats(cats.map((x) => (x.key === c.key ? { ...x, hidden: hide } : x)));
    set({ hidden: hide ? [...s.hidden, c.key] : s.hidden.filter((k) => k !== c.key) });
  }

  async function save() {
    if (!s) return;
    setBusy(true);
    try {
      const d = await sendJson<Loaded>(API, "PUT", { ...s, order: cats ? cats.map((c) => c.key) : s.order }, "Couldn't save the Help Center settings.");
      take(d);
      markClean(JSON.stringify({ ...d.settings, hero_image: "" }));
      toast("ok", d.settings.enabled ? "Help Center saved. It's showing in the portal." : "Help Center saved. It's hidden from the portal.");
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadHero(file: File | undefined) {
    if (!file) return;
    setHeroBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/helpdesk/admin/portal/hero", { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { settings?: HelpCentreSettings; error?: string };
      if (!res.ok || !body.settings) throw new Error(body.error || "Couldn't upload the image.");
      setS((cur) => (cur ? { ...cur, hero_image: body.settings!.hero_image } : cur));
      toast("ok", "Hero image updated.");
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setHeroBusy(false);
      if (heroFile.current) heroFile.current.value = "";
    }
  }

  async function removeHero() {
    setHeroBusy(true);
    try {
      const d = await sendJson<{ settings: HelpCentreSettings }>("/api/helpdesk/admin/portal/hero", "DELETE", undefined, "Couldn't remove the image.");
      setS((cur) => (cur ? { ...cur, hero_image: d.settings.hero_image } : cur));
      toast("ok", "Hero image removed.");
    } catch (e) {
      toast("error", (e as Error).message);
    } finally {
      setHeroBusy(false);
    }
  }

  function setTopic(key: string, patch: Partial<Omit<TopicMeta, "key">>) {
    if (!s) return;
    const cur = s.topics.find((t) => t.key === key) ?? { key, icon: "", description: "" };
    const next = { ...cur, ...patch };
    const rest = s.topics.filter((t) => t.key !== key);
    set({ topics: next.icon || next.description ? [...rest, next] : rest });
  }

  const visible = cats.filter((c) => !c.hidden);
  const articleName = (id: number) => data.articles.find((a) => a.id === id);
  const addableArticles = data.articles.filter((a) => !s.featured.includes(a.id));
  const heroSrc = s.hero_image ? `/api/helpdesk/admin/portal/hero?v=${s.hero_image.slice(0, 12)}` : null;
  const votes = data.feedback.yes + data.feedback.no;
  const shownArticles = visible.reduce((n, c) => n + c.count, 0);

  return (
    <>
      <div className="flex flex-col gap-4">
        {data.setup.length > 0 && (
          <Card id="help-center-setup" className="scroll-mt-6" icon={<ListChecks />} title="Set up your Help Center" description="So the Help Center never looks empty. Each item disappears once it's done.">
            <ul className="space-y-2" aria-label="Still to do">
              {data.setup.map((item) => (
                <li key={item.key} className="flex flex-wrap items-start gap-x-3 gap-y-0.5 text-sm" data-setup={item.key}>
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {item.href.startsWith("#") ? (
                      <a href={item.href} className="font-medium text-compass-700 hover:underline">
                        {item.label}
                      </a>
                    ) : (
                      <Link href={item.href} className="font-medium text-compass-700 hover:underline">
                        {item.label}
                      </Link>
                    )}
                    <span className="block text-slate-500">{item.help}</span>
                    {item.links && item.links.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                        {item.links.map((l) => (
                          <Link key={l.href} href={l.href} className="text-compass-700 hover:underline">
                            {l.label}
                          </Link>
                        ))}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <Toggle
            label="Show a Help Center"
            help="Customers search these articles before raising a request, and see suggestions as they type."
            checked={s.enabled}
            onChange={(v) => set({ enabled: v })}
            size="full"
          />
          {s.enabled && !data.portal_on && (
            <p className="notice-warn mt-3 rounded-lg border px-3 py-2 text-sm">
              The customer portal is off, so nobody sees the Help Center yet. Turn the portal on in the Settings tab.
            </p>
          )}
          <Toggle
            className="mt-4"
            label="Let search engines index the Help Center"
            help="Off: the Help Center asks search engines not to list it. Your requests and sign-in are never indexed."
            checked={s.indexing}
            onChange={(v) => set({ indexing: v })}
            size="full"
          />
        </Card>

        <Card id="help-center-hero" className="scroll-mt-6" title="Hero" description="The top of the Help Center's home: the workspace accent, with an image behind it if you add one.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Eyebrow" help="A short line over the heading, like “Acme support”. Optional.">
              <TextInput value={s.eyebrow} maxLength={FRONT_LIMITS.eyebrow} placeholder="Acme support" onChange={(e) => set({ eyebrow: e.target.value })} />
            </Field>
            <Field label="Heading" help={`The line above the search box. Leave it empty for “${HC_DEFAULT_GREETING}”`}>
              <TextInput value={s.greeting} maxLength={HC_LIMITS.greeting} placeholder={HC_DEFAULT_GREETING} onChange={(e) => set({ greeting: e.target.value })} />
            </Field>
          </div>
          <p className="mb-1 mt-4 text-sm font-medium text-slate-800">Image</p>
          <div className="flex flex-wrap items-center gap-2.5">
            {heroSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={heroSrc} alt="" className="h-12 w-20 shrink-0 rounded-lg object-cover ring-1 ring-slate-200" />
            ) : (
              <span aria-hidden className="hc-hero h-12 w-20 shrink-0 rounded-lg" />
            )}
            <input ref={heroFile} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => uploadHero(e.target.files?.[0])} aria-hidden />
            <Button variant="secondary" size="sm" icon={<ImagePlus />} busy={heroBusy} onClick={() => heroFile.current?.click()}>
              {s.hero_image ? "Change image" : "Upload image"}
            </Button>
            {s.hero_image && (
              <Button variant="ghost" size="sm" icon={<Trash2 />} disabled={heroBusy} onClick={removeHero}>
                Remove image
              </Button>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">PNG, JPEG, GIF or WebP, up to 4 MB, at least 1600 pixels wide. It sits under a dark scrim so the text stays readable, in light and dark mode.</p>
        </Card>

        <Card id="help-center-home" className="scroll-mt-6" title="Home page" description="What the Help Center's home shows under the hero. A section with nothing in it stays hidden.">
          <Field label="Start here" help={`Up to ${FRONT_LIMITS.featured} articles, in this order. Until you choose some, the most opened and then the newest articles fill it.`}>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Start here articles">
              {s.featured.map((id, i) => {
                const a = articleName(id);
                const name = a?.title ?? "An article that isn't public";
                return (
                  <span key={id} className={chipClass(a ? "neutral" : "warn", "md", "max-w-full pr-1 text-sm")}>
                    <span className="text-xs text-slate-500">{i + 1}.</span>
                    <span className="truncate">{name}</span>
                    <button
                      type="button"
                      className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200"
                      aria-label={`Remove ${name} from Start here`}
                      data-tt="Remove"
                      onClick={() => set({ featured: s.featured.filter((x) => x !== id) })}
                    >
                      <X className="h-3 w-3" aria-hidden />
                    </button>
                  </span>
                );
              })}
              {s.featured.length < FRONT_LIMITS.featured && addableArticles.length > 0 && (
                <Select
                  aria-label="Add an article to Start here"
                  className="max-w-xs py-1 text-sm"
                  value=""
                  onChange={(e) => e.target.value && set({ featured: [...s.featured, Number(e.target.value)] })}
                >
                  <option value="">Add an article…</option>
                  {addableArticles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title} · {a.category}
                    </option>
                  ))}
                </Select>
              )}
              {data.articles.length === 0 && <SectionEmpty>No public articles yet.</SectionEmpty>}
            </div>
          </Field>
          <p className="mt-4 text-sm text-slate-500">While Start here and Topics both show, the home stops there; Popular, Recently updated and the space cards fill in when they don&apos;t.</p>
          <div className="mt-4 space-y-4">
            <Toggle
              label="Request tiles"
              help={`“What do you need?”: up to ${HC_LIMITS.tiles} of the things customers can ask for, as tiles that open the request form. Shown while there are no articles yet; with articles, Talk to us → Raise a request opens them.`}
              checked={s.show_tiles}
              onChange={(v) => set({ show_tiles: v })}
              size="full"
            />
            <Toggle
              label="Popular articles"
              help="The most opened articles in the last 90 days. Counted without personal data: a number per article per day."
              checked={s.show_popular}
              onChange={(v) => set({ show_popular: v })}
              size="full"
            />
            <Toggle label="Recently updated" help="The articles changed most recently." checked={s.show_recent} onChange={(v) => set({ show_recent: v })} size="full" />
            <Toggle
              label="Spaces"
              help="A card per space with its description, article count and top articles. Off: the home lists the categories instead."
              checked={s.show_spaces}
              onChange={(v) => set({ show_spaces: v })}
              size="full"
            />
          </div>
        </Card>

        <Card id="help-center-public" className="scroll-mt-6" title="What's public">
          <div className="space-y-2.5">
            <OptionCard
              checked={s.from_spaces}
              onChange={(v) => set({ from_spaces: v })}
              title="Documents in chosen spaces"
              body="Only published documents. Drafts, private spaces, handbook-only policies and internal notes are never shown."
            />
            {s.from_spaces && (
              <div className="flex flex-wrap items-center gap-1.5 pl-1" aria-label="Chosen spaces" role="group">
                {s.spaces.length === 0 && <SectionEmpty className="mr-1">No spaces chosen yet.</SectionEmpty>}
                {s.spaces.map((id) => {
                  const sp = spaceName(id);
                  const name = sp?.name ?? "A deleted space";
                  return (
                    <span key={id} className={chipClass(sp?.private ? "error" : "neutral", "md", "max-w-full pr-1 text-sm")}>
                      {sp?.private && <Lock className="h-3 w-3 shrink-0" aria-hidden />}
                      <span className="truncate">{name}</span>
                      {sp?.private && <span className="sr-only"> (private, never shown)</span>}
                      <button
                        type="button"
                        className="ml-0.5 rounded-full p-0.5 hover:bg-slate-200"
                        aria-label={`Remove ${name}`}
                        data-tt={sp?.private ? "Private spaces are never public. Remove it." : "Remove"}
                        onClick={() => set({ spaces: s.spaces.filter((x) => x !== id) })}
                      >
                        <X className="h-3 w-3" aria-hidden />
                      </button>
                    </span>
                  );
                })}
                <AddSpace spaces={addable} onAdd={(id) => set({ spaces: [...s.spaces, id] })} />
              </div>
            )}
            <OptionCard
              checked={s.tagged}
              onChange={(v) => set({ tagged: v })}
              title={
                <>
                  Documents tagged <code className="rounded bg-slate-100 px-1 py-px font-mono text-[0.85em] text-slate-800">public</code>
                </>
              }
              body="From any space except private ones."
            />
          </div>
        </Card>

        <Card
          id="help-center-categories"
          className="scroll-mt-6"
          title="Categories"
          description={
            cats.length
              ? `From the spaces' folders: the Help Center's topics. Drag to reorder, and give each an icon and a line. ${articleCount(shownArticles)} in ${visible.length === 1 ? "1 category" : `${visible.length} categories`}.`
              : "From the spaces' folders."
          }
        >
          {cats.length === 0 ? (
            <SectionEmpty>Nothing is public yet. Choose a space with published documents, or tag documents public.</SectionEmpty>
          ) : (
            <CategoryRows cats={cats} topics={s.topics} onMove={moveCat} onToggle={toggleHidden} onTopic={setTopic} />
          )}
        </Card>

        <Card title="Last 30 days">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Searches" value={data.stats.searches.toLocaleString("en")} />
            <Stat label="Answered without a request" value={data.stats.answered_pct === null ? null : `${data.stats.answered_pct}%`} hint="Of the visits that searched or opened an article, the share that opened one and raised no request within 30 minutes." />
            <Stat label="Top search" value={data.stats.top_search} />
            <Stat
              label="Found helpful"
              value={votes === 0 ? null : `${Math.round((data.feedback.yes / votes) * 100)}%`}
              hint={`Of the answers to “Was this helpful?” on articles: ${data.feedback.yes} yes, ${data.feedback.no} no.`}
            />
          </dl>
          <p className="mt-3 text-xs text-slate-500">Counted without personal data: no names, addresses or sign-ins, and typed emails and numbers are blanked.</p>
        </Card>
      </div>
      <SaveRow dirty={dirty} busy={busy} onSave={save} label="Save Help Center" />
    </>
  );
}

/** An option card: the whole card is the checkbox's label; on, it takes the accent edge and tint. */
function OptionCard({ checked, onChange, title, body }: { checked: boolean; onChange: (v: boolean) => void; title: React.ReactNode; body: string }) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition ${
        checked ? "border-compass-400 bg-compass-50" : "border-slate-200 bg-surface hover:bg-slate-50"
      }`}
    >
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="mt-0.5 block text-slate-500">{body}</span>
      </span>
    </label>
  );
}

/** "+ Space": a menu of the spaces not chosen yet (private ones are never offered). */
function AddSpace({ spaces, onAdd }: { spaces: SpaceOption[]; onAdd: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <span className="relative">
      <button
        ref={ref}
        type="button"
        className={buttonClass("secondary", "sm")}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        disabled={spaces.length === 0}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden /> Space
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label="Add a space" width="w-64" className="max-h-72 overflow-y-auto">
        {spaces.map((x) => (
          <MenuItem key={x.id} icon={<BookOpen />} onClick={() => (setOpen(false), onAdd(x.id))}>
            {x.name}
          </MenuItem>
        ))}
        <p className="border-t border-slate-100 px-2.5 py-2 text-xs text-slate-500">Private spaces can&apos;t be public, so they aren&apos;t listed.</p>
      </Popover>
    </span>
  );
}

/**
 * The categories as hairline rows: a grip (drags with a pointer; clicked,
 * or from the keyboard, it opens Move up / Move down, and Alt+Arrow moves
 * straight away), the name and count, and the eye that switches it off.
 */
function CategoryRows({
  cats,
  topics,
  onMove,
  onToggle,
  onTopic,
}: {
  cats: AdminCategory[];
  topics: TopicMeta[];
  onMove: (key: string, by: number) => void;
  onToggle: (c: AdminCategory) => void;
  onTopic: (key: string, patch: Partial<Omit<TopicMeta, "key">>) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const grips = useRef(new Map<string, HTMLButtonElement>());
  const [announce, setAnnounce] = useState("");

  function move(key: string, by: number) {
    const from = cats.findIndex((c) => c.key === key);
    const to = from + by;
    if (from < 0 || to < 0 || to >= cats.length) return;
    onMove(key, by);
    setAnnounce(`${cats[from].name} moved to position ${to + 1} of ${cats.length}.`);
    requestAnimationFrame(() => grips.current.get(key)?.focus());
  }

  return (
    <>
      <ol aria-label="Categories, in the order customers see them">
        {cats.map((c, i) => (
          <li
            key={c.key}
            draggable={drag === c.key}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", c.key);
            }}
            onDragOver={(e) => {
              if (!drag || drag === c.key) return;
              e.preventDefault();
              const from = cats.findIndex((x) => x.key === drag);
              if (from >= 0 && from !== i) onMove(drag, i - from);
            }}
            onDragEnd={() => setDrag(null)}
            className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-slate-100 py-2 last:border-b-0 ${drag === c.key ? "opacity-60" : ""}`}
          >
            <GripMenu
              label={c.name}
              first={i === 0}
              last={i === cats.length - 1}
              buttonRef={(el) => (el ? grips.current.set(c.key, el) : grips.current.delete(c.key))}
              onPointerDown={() => setDrag(c.key)}
              onPointerUp={() => setDrag(null)}
              onMove={(by) => move(c.key, by)}
            />
            <span className={`min-w-0 flex-1 truncate text-sm ${c.hidden ? "text-slate-500" : "text-slate-800"}`}>{c.name}</span>
            {c.hidden && <span className={chipClass("neutral", "sm")}>Hidden</span>}
            <span className="hidden shrink-0 text-xs text-slate-500 sm:inline">{articleCount(c.count)}</span>
            <button
              type="button"
              onClick={() => onToggle(c)}
              aria-pressed={!c.hidden}
              aria-label={`Show ${c.name} in the Help Center`}
              data-tt={c.hidden ? "Hidden: its articles aren't public. Show it." : "Showing. Hide it and its articles."}
              className={iconButtonClass("quiet", "sm")}
            >
              {c.hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </button>
            <TopicControls name={c.name} meta={topics.find((t) => t.key === c.key)} onChange={(patch) => onTopic(c.key, patch)} />
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
    </>
  );
}

/** A topic's icon (a select of lucide names, its icon beside it) and one-line description, under its row. */
function TopicControls({ name, meta, onChange }: { name: string; meta?: TopicMeta; onChange: (patch: Partial<Omit<TopicMeta, "key">>) => void }) {
  const Icon = topicIcon(meta?.icon);
  return (
    <div className="flex w-full flex-wrap items-center gap-2 pl-9">
      <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-compass-50 text-compass-700">
        <Icon className="h-4 w-4" />
      </span>
      <Select aria-label={`Icon for ${name}`} className="w-40 py-1 text-sm" value={meta?.icon ?? ""} onChange={(e) => onChange({ icon: e.target.value })}>
        <option value="">Book (default)</option>
        {TOPIC_ICON_NAMES.filter((n) => n !== "book-open").map((n) => (
          <option key={n} value={n}>
            {n.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())}
          </option>
        ))}
      </Select>
      <TextInput
        aria-label={`One-line description of ${name}`}
        className="min-w-0 flex-1 py-1 text-sm"
        maxLength={FRONT_LIMITS.topicLine}
        placeholder="One line: what's in this topic"
        value={meta?.description ?? ""}
        onChange={(e) => onChange({ description: e.target.value })}
      />
    </div>
  );
}

function GripMenu({
  label,
  first,
  last,
  buttonRef,
  onPointerDown,
  onPointerUp,
  onMove,
}: {
  label: string;
  first: boolean;
  last: boolean;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onPointerDown: () => void;
  onPointerUp: () => void;
  onMove: (by: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement | null>(null);
  return (
    <span className="relative">
      <button
        ref={(el) => {
          ref.current = el;
          buttonRef(el);
        }}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Move ${label}`}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        data-tt="Drag to move, or click for Move up and Move down"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          if (e.key === "ArrowUp" && !first) onMove(-1);
          if (e.key === "ArrowDown" && !last) onMove(1);
        }}
        className={`${iconButtonClass("quiet", "sm")} cursor-grab active:cursor-grabbing`}
      >
        <GripVertical aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={ref} role="menu" label={`Move ${label}`} width="w-44">
        <MenuItem icon={<ArrowUp />} disabled={first} onClick={() => (setOpen(false), onMove(-1))}>
          Move up
        </MenuItem>
        <MenuItem icon={<ArrowDown />} disabled={last} onClick={() => (setOpen(false), onMove(1))}>
          Move down
        </MenuItem>
      </Popover>
    </span>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | null; hint?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-slate-500">
        {hint ? (
          <span data-tt={hint} data-tt-wrap="" tabIndex={0} className="cursor-help underline decoration-slate-300 decoration-dotted underline-offset-4">
            {label}
          </span>
        ) : (
          label
        )}
      </dt>
      <dd className={`mt-0.5 truncate ${value === null ? "text-sm text-slate-500" : "text-xl font-bold text-slate-900"}`}>{value ?? "Not enough yet"}</dd>
    </div>
  );
}
