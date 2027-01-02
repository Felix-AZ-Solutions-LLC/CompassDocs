// The sample company's 10 spaces and 500 documents, with their versions,
// files, drafts, dates, comments and everything people do around them.

import { GUIDE_SECTIONS } from "../../src/lib/mcp/writing-guide";
import { COMPANY, DOCUMENTS, PEOPLE, SIZE, SPACES } from "./company";
import { KINDS, type Files, type Stored } from "./files";
import { DAY, HOUR, MIN, Random, ids, iso, type Row, type Tables } from "./kit";
import { GROUPS, type Person } from "./people";
import { LONG_TITLE, docTitle, heading, page, paragraph, sentence, slug, type Lang } from "./words";

type SpaceKey = keyof typeof SPACES;

/** How many documents each space holds: SIZE.documents together. */
const ROOM: Record<SpaceKey, number> = { company: 60, product: 50, help: 50, engineering: 70, production: 70, policies: 45, runbooks: 50, finance: 35, leadership: 20, german: 50 };
const LOOK: Record<SpaceKey, { icon: string; color: string; visibility: "public" | "internal" | "private"; text: string; view: string; style: string }> = {
  company: { icon: "🏢", color: "#3366f2", visibility: "internal", text: "News, people and how we work.", view: "front", style: "blue" },
  product: { icon: "📗", color: "#0f766e", visibility: "public", text: "Guides for everything we sell.", view: "cards", style: "open" },
  help: { icon: "🛟", color: "#b45309", visibility: "public", text: "Short answers for customers.", view: "front", style: "soft" },
  engineering: { icon: "📐", color: "#7c3aed", visibility: "internal", text: "Design, tests and releases.", view: "tree", style: "blue" },
  production: { icon: "🏭", color: "#be123c", visibility: "internal", text: "Lines, shifts and checks.", view: "table", style: "halves" },
  policies: { icon: "📜", color: "#1d4ed8", visibility: "internal", text: "What everyone confirms.", view: "table", style: "blue" },
  runbooks: { icon: "🖥️", color: "#334155", visibility: "internal", text: "For the day something stops.", view: "board", style: "blue" },
  finance: { icon: "💶", color: "#15803d", visibility: "private", text: "Closing, budgets and buying.", view: "front", style: "blue" },
  leadership: { icon: "🔒", color: "#111827", visibility: "private", text: "For the board.", view: "timeline", style: "blue" },
  german: { icon: "🥨", color: "#a16207", visibility: "internal", text: "Alles für das Werk Süd.", view: "tags", style: "blue" },
};

export interface Doc {
  id: number;
  space: SpaceKey;
  title: string;
  type: "sop" | "technical" | "policy" | "knowledge";
  /** The newest version's id. */
  version: number;
  content: string;
  author: Person;
  created: number;
  updated: number;
  row: Row;
}

/** The writing guide's example of every block, with the sample's own files and a page that exists. */
export function everyBlock(file: { picture: () => number; video: () => number; text: () => number }): string {
  const parts = GUIDE_SECTIONS.map((s) => `## ${s.title}\n\n${s.example}`);
  return ["This page has one of every block the editor can make.", ...parts]
    .join("\n\n")
    .replace(/\/api\/attachments\/(\d+)/g, (_m, n: string) => `/api/attachments/${n === "15" ? file.text() : n === "16" ? file.video() : file.picture()}`)
    .replace(/\/doc\/\d+/g, `/doc/${DOCUMENTS.firstPolicy}`);
}

const TRAINING = `# Lifting and carrying

${"Most back injuries at work come from one quick lift. This takes ten minutes."}

---

## Before you lift

- Look at the way you will walk.
- Ask for help above 20 kg.

---

## How to lift

Bend your knees, keep the load close, and turn with your feet.

:::quiz
Q: What do you bend?
- [ ] Your back
- [x] Your knees

Q: When do you ask for help?
- [x] Above 20 kg
- [x] When the way is not clear
- [ ] Never
:::

---

## Done

:::compliance
I confirm that I have completed this training and understood the material.
:::`;

/** The spaces come before the people: a role in a space names both. */
export function addSpaces(t: Tables, now: number): void {
  const categoryId = ids();
  (Object.keys(SPACES) as SpaceKey[]).forEach((k, i) => {
    const { icon, color, visibility, text, view, style } = LOOK[k];
    t.add("spaces", { id: SPACES[k].id, slug: SPACES[k].slug, name: SPACES[k].name, description: text, icon, color, visibility, default_view: view, front_style: style, contacts_mode: k === "help" ? "chosen" : "auto", created_at: iso(now - (900 - i) * DAY) });
    if (["production", "engineering", "german"].includes(k)) t.add("space_categories", ...["Daily work", "Safety", "Archive"].map((name, position) => ({ id: categoryId(), space_id: SPACES[k].id, name, position })));
  });
}

export function addDocuments(t: Tables, files: Files, now: number, people: Person[]): Doc[] {
  const r = new Random("documents");
  const writers = people.filter((p) => p.active && p.role !== "viewer");
  const reviewer = people[1];
  const keys = Object.keys(SPACES) as SpaceKey[];

  // Named first, so they are written before what belongs to them.
  t.add("documents");
  t.add("doc_versions");
  const attachmentId = ids();
  const attach = (document_id: number, filename: string, f: Stored, more: Row = {}) => {
    const id = attachmentId();
    t.add("attachments", { id, document_id, filename, ...f, created_by: writers[id % writers.length].id, created_at: iso(now - (20 + (id % 300)) * DAY), ...more });
    return id;
  };

  // Who sits where: the named ones first, then each space is filled up.
  const pinned = new Map<number, SpaceKey>([
    [DOCUMENTS.everyBlock, "product"], [DOCUMENTS.veryLong, "engineering"], [1003, "engineering"], [1004, "engineering"], [1005, "engineering"], [1006, "engineering"], [DOCUMENTS.fifthLevel, "engineering"],
    [DOCUMENTS.files, "company"], [DOCUMENTS.training, "company"], [DOCUMENTS.draft, "engineering"], [DOCUMENTS.scheduled, "company"], [DOCUMENTS.sentBack, "production"], [DOCUMENTS.deleted, "engineering"], [DOCUMENTS.private, "finance"],
  ]);
  for (let i = 0; i < SIZE.policies + SIZE.retiredPolicies; i++) pinned.set(DOCUMENTS.firstPolicy + i, "policies");
  const room = { ...ROOM };
  for (const k of pinned.values()) room[k]--;
  const left = keys.flatMap((k) => Array<SpaceKey>(room[k]).fill(k));
  const queue = r.shuffle(left);

  const titles: Record<number, string> = {
    [DOCUMENTS.everyBlock]: "Every block there is",
    [DOCUMENTS.veryLong]: LONG_TITLE,
    1003: "Pressure sensors", 1004: "PX series", 1005: "PX-40", 1006: "PX-40: calibration", [DOCUMENTS.fifthLevel]: "PX-40: calibration at low temperature",
    [DOCUMENTS.files]: "Downloads: a file of every kind",
    [DOCUMENTS.training]: "Training: lifting and carrying",
    [DOCUMENTS.draft]: "Draft: new housing for the data logger",
    [DOCUMENTS.scheduled]: "Summer party: what is planned ☀️",
    [DOCUMENTS.sentBack]: "Shift handover, Werk Süd",
    [DOCUMENTS.deleted]: "Old price list (do not use)",
    [DOCUMENTS.private]: "Closing the year: who does what",
  };
  // By number, so how many there are of each is the same at every seed and every --now.
  const filler: number[] = [];
  for (let id = 1001; id < 1001 + SIZE.documents; id++) if (!pinned.has(id)) filler.push(id);
  const take = (n: number) => new Set(filler.splice(0, n));
  const drafts = take(19).add(DOCUMENTS.draft);
  const scheduled = take(5).add(DOCUMENTS.scheduled);
  const deleted = take(11).add(DOCUMENTS.deleted);
  const sentBack = take(7).add(DOCUMENTS.sentBack);
  const waiting = take(6);
  const branches = take(4);
  const leaving = take(3);

  const docs: Doc[] = [];
  const versionId = ids();
  const seen = new Set<string>();
  const inSpace = new Map<SpaceKey, Doc[]>(keys.map((k) => [k, []]));
  for (let id = 1001; id < 1001 + SIZE.documents; id++) {
    const space = pinned.get(id) ?? queue.pop()!;
    const lang: Lang = space === "german" ? "de" : space === "help" && r.chance(0.3) ? "es" : r.chance(0.08) ? "de" : "en";
    const policy = id >= DOCUMENTS.firstPolicy && id < DOCUMENTS.firstPolicy + SIZE.policies + SIZE.retiredPolicies;
    const type: Doc["type"] = policy ? "policy" : r.pick(space === "production" ? ["sop", "sop", "technical"] : space === "engineering" || space === "runbooks" ? ["technical", "technical", "sop"] : ["knowledge", "knowledge", "sop"]);
    const title = policy ? policyTitle(id - DOCUMENTS.firstPolicy) : titles[id] ?? docTitle(r, lang);
    const author = r.pick(writers);
    const draft = drafts.has(id) || scheduled.has(id) || branches.has(id);
    const created = now - r.int(draft ? 5 : 60, draft ? 40 : 860) * DAY - r.int(0, 9) * HOUR;
    let content = page(r, lang);
    if (id === DOCUMENTS.everyBlock) {
      // Two pictures in a row side by side want two pictures, so each place in the text has a file of its own.
      content = everyBlock({
        picture: () => attach(id, "picture.png", files.picture(), { on_page: true }),
        video: () => attach(id, "enrolling.mp4", files.of("mp4"), { on_page: true }),
        text: () => attach(id, "backup.txt", files.of("txt"), { on_page: true }),
      });
    } else if (id === DOCUMENTS.veryLong) content = veryLong(r);
    else if (id === DOCUMENTS.training) content = TRAINING;
    else if (id === DOCUMENTS.files) {
      const list = Object.keys(KINDS).map((ext) => `- [sample.${ext}](/api/attachments/${attach(id, `sample.${ext}`, files.of(ext), { on_page: true })})`);
      content = `One small file of every kind, and [the largest one that fits](/api/attachments/${attach(id, "messdaten-archiv.bin", files.atTheLimit(), { on_page: true })}).\n\n${list.join("\n")}`;
    } else if (r.chance(0.12)) {
      const pic = attach(id, r.pick(["foto.png", "screen.png", "Übersicht.png"]), files.picture(), { on_page: true });
      content += `\n\n![${heading(r, lang)}](/api/attachments/${pic} "w=60%")`;
    } else if (r.chance(0.08)) attach(id, r.pick(["Prüfplan.xlsx", "form.docx", "data sheet.pdf"]).replace(/^(.*)\.(\w+)$/, "$1.$2"), files.of(r.pick(["xlsx", "docx", "pdf"])), { on_page: false });
    // Links between pages, for "Linked from".
    const earlier = inSpace.get(space)!.filter((d) => d.row.status === "published" && !d.row.deleted_at);
    if (earlier.length > 3 && !titles[id] && r.chance(0.5)) {
      const to = r.pick(earlier);
      content += `\n\nSee also [${to.title}](/doc/${to.id}).`;
      t.add("doc_links", { from_id: id, to_id: to.id });
    }
    let name = slug(title) || `page-${id}`;
    if (seen.has(name)) name = `${name}-${id}`;
    seen.add(name);

    // Versions: each later one added something to the one before it.
    const count = id === DOCUMENTS.veryLong ? 3 : draft ? 1 : r.pick([1, 1, 2, 2, 3, 5]);
    const updated = count === 1 ? created : now - r.int(2, Math.max(3, Math.floor((now - created) / DAY) - 1)) * DAY - r.int(0, 5) * HOUR;
    let version = 0;
    for (let v = 1; v <= count; v++) {
      version = versionId();
      const last = v === count;
      const at = last ? updated : created + Math.floor(((updated - created) * (v - 1)) / count);
      t.add("doc_versions", {
        id: version,
        document_id: id,
        title,
        content: last ? content : `${content.split("\n\n").slice(0, Math.max(1, v * 2)).join("\n\n")}\n\n${sentence(r, lang)}`,
        author: author.name,
        note: v === 1 ? "" : r.pick(["Typo", "New photo", "Werte aktualisiert", "After the audit", ""]),
        created_at: iso(at),
        published_by: draft ? null : author.id,
        published_by_name: draft ? "" : author.name,
        approved_by: draft || v === 1 ? null : reviewer.id,
        approved_by_name: draft || v === 1 ? "" : reviewer.name,
      });
    }
    const own = t.of("space_categories").filter((c) => c.space_id === SPACES[space].id);
    const parent = id > 1003 && id <= DOCUMENTS.fifthLevel ? id - 1 : !titles[id] && !policy && !draft && !deleted.has(id) && r.chance(0.3) ? r.pick(earlier)?.id ?? null : null;
    const row: Row = {
      id,
      space_id: SPACES[space].id,
      title,
      slug: name,
      type,
      status: draft ? "draft" : "published",
      content,
      summary: r.chance(0.7) ? sentence(r, lang) : "",
      tags: r.some(["calibration", "safety", "how-to", "Werk Süd", "2026", "ISO 9001", "onboarding"], r.int(0, 3)).join(","),
      author: author.name,
      created_at: iso(created),
      updated_at: iso(updated),
      parent_id: parent,
      position: inSpace.get(space)!.length,
      category_id: own.length ? r.pick(own).id : null,
      publish_at: scheduled.has(id) ? iso(now + (40 + id % 50) * DAY) : null,
      archive_at: leaving.has(id) ? iso(now + 120 * DAY) : null,
      deleted_at: deleted.has(id) ? iso(now - (1 + (id % 9)) * DAY) : null,
      // The product stamps this at a start where it is missing.
      ack_version_id: version,
      deleted_by: deleted.has(id) ? 1001 : null,
      deleted_by_name: deleted.has(id) ? PEOPLE.admin.name : "",
      // A review that is due has been reminded of: a server starting on it has nobody to write to.
      ...(r.chance(0.15) && !draft ? { review_interval_days: 180, review_due_at: iso(now + r.int(30, 170) * DAY), last_reviewed_at: iso(updated), last_reviewed_by: author.name } : {}),
      ...(r.chance(0.1) && !policy ? { summary_points: [sentence(r, lang), sentence(r, lang)], applies_to: "Everyone in Berlin and Austin", cover: r.chance(0.5) } : {}),
    };
    const doc: Doc = { id, space, title, type, version, content, author, created, updated, row };
    docs.push(doc);
    inSpace.get(space)!.push(doc);
    t.add("documents", row);
  }
  const overdue = docs.find((d) => d.row.review_due_at)!.row;
  Object.assign(overdue, { review_due_at: iso(now - 12 * DAY), review_reminded_at: iso(now - 12 * DAY) });
  // Working copies of published pages.
  const open = docs.filter((d) => d.row.status === "published" && !d.row.deleted_at && d.type !== "policy" && d.id > 1100);
  [...branches].forEach((id, i) => Object.assign(docs[id - 1001].row, { branch_of: open[i * 5].id, space_id: open[i * 5].row.space_id, title: open[i * 5].title }));

  addChanges(t, now, docs, [...sentBack], [...waiting], reviewer);
  addAround(t, files, now, people, docs, open);
  return docs;
}

const POLICY_TITLES = (
  "Code of conduct|Information security|Working hours and breaks|Arbeitsschutz im Werk Süd|Travel and expenses|Gifts and invitations|Passwords and devices|Working from home|" +
  "Umgang mit Gefahrstoffen|Data protection|Equal treatment|Reporting a concern|Use of company cars|Visitors on site|Alcohol and drugs|Purchasing|Trade secrets|" +
  "Datenschutz in der Personalabteilung|Fire safety|Use of AI tools|Smoking on site (2019)|Fax machines|Dienstanweisung Telefonanlage|Mobile phones (2018)|Parking"
).split("|");
const policyTitle = (i: number) => POLICY_TITLES[i];

/** Ten parts of ten chapters with two sections each: SIZE.longHeadings headings. */
function veryLong(r: Random): string {
  const out: string[] = [];
  const parts = SIZE.longHeadings / 30;
  for (let p = 1; p <= parts; p++) {
    for (let c = 1; c <= 10; c++) {
      out.push(`## ${p}.${c} ${heading(r, c % 3 ? "de" : "en")}`, paragraph(r, c % 3 ? "de" : "en", 4));
      for (const s of ["a", "b"]) out.push(`### ${p}.${c}${s} ${heading(r, "de")}`, paragraph(r, "de", 3), "- Prüfen\n- Eintragen\n- Unterschreiben");
    }
  }
  return out.join("\n\n");
}

/** Changes that wait for a decision, and ones that were sent back with a reason. */
function addChanges(t: Tables, now: number, docs: Doc[], sentBack: number[], waiting: number[], reviewer: Person): void {
  const id = ids();
  const change = (docId: number, more: Row) => {
    const d = docs[docId - 1001];
    t.add("change_requests", {
      id: id(), document_id: d.id, kind: "edit", title: d.title, content: `${d.content}\n\nAdded: a new photo is needed here.`, summary: d.row.summary, tags: d.row.tags, type: d.type,
      target_status: "published", created_by: docId === DOCUMENTS.sentBack ? PEOPLE.editor.id : d.author.id, space_id: d.row.space_id, ...more,
    });
  };
  for (const s of sentBack) change(s, { note: "Please have a look", status: "rejected", created_at: iso(now - (5 + (s % 20)) * DAY), reviewed_by: reviewer.id, reviewed_at: iso(now - (4 + (s % 20)) * DAY), review_note: "The second table is from last year. Bitte die neuen Werte eintragen." });
  for (const w of waiting) change(w, { note: "New values", status: "pending", created_at: iso(now - (1 + (w % 5)) * DAY) });
  for (const d of docs.filter((x) => x.id > 1400 && x.row.status === "published").slice(0, 15)) change(d.id, { content: d.content, status: "approved", created_at: iso(d.updated - DAY), reviewed_by: reviewer.id, reviewed_at: iso(d.updated) });
}

/** What people leave on documents: views, comments, thanks, favorites, links, older files. */
function addAround(t: Tables, files: Files, now: number, people: Person[], docs: Doc[], open: Doc[]): void {
  const r = new Random("around documents");
  const readers = people.filter((p) => p.active);
  const ago = (days: number) => iso(now - r.int(1, days * 24) * HOUR);

  const view = ids();
  for (let i = 0; i < 3000; i++) t.add("doc_views", { id: view(), document_id: r.pick(open).id, user_id: r.chance(0.9) ? r.pick(readers).id : null, source: "app", duration_seconds: r.int(5, 900), viewed_at: ago(170) });
  const comment = ids();
  for (let i = 0; i < 160; i++) {
    const p = r.pick(readers);
    const id = comment();
    t.add("doc_comments", { id, document_id: i < 12 ? DOCUMENTS.sentBack : r.pick(open).id, user_id: p.id, author_name: p.name, body: r.pick(["Is this still right?", "Danke, sehr hilfreich 👍", "The photo is upside down.", "¿Alguien sabe desde cuándo?", "Updated, please check again."]), created_at: ago(300), deleted_at: i % 40 === 39 ? ago(10) : null, deleted_by: i % 40 === 39 ? p.name : "" });
    if (i % 10 === 0) t.add("doc_comment_mentions", { comment_id: id, user_id: PEOPLE.editor.id });
  }
  const feedback = ids();
  const voted = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const [d, p] = [r.pick(open).id, r.pick(readers).id];
    if (voted.has(`${d}:${p}`)) continue;
    voted.add(`${d}:${p}`);
    t.add("doc_feedback", { id: feedback(), document_id: d, user_id: p, helpful: r.chance(0.8) ? 1 : 0, note: r.chance(0.1) ? "I could not find the drawing." : "", created_at: ago(300) });
  }
  const suggestion = ids();
  for (let i = 0; i < 12; i++) t.add("suggestions", { id: suggestion(), document_id: i % 3 ? r.pick(open).id : null, proposed_title: i % 3 ? "" : "How to order business cards", body: "Could we add the phone number of the night shift?", status: i % 4 ? "open" : "resolved", created_by: r.pick(readers).id, created_at: ago(60), ...(i % 4 ? {} : { resolved_by: PEOPLE.editor.id, resolved_at: iso(now - HOUR), reply: "Added, thank you." }) });
  const favorite = ids();
  for (const p of readers.slice(0, 60)) t.add("user_favorites", { id: favorite(), user_id: p.id, document_id: open[p.id % open.length].id, position: 0, created_at: ago(200) }, { id: favorite(), user_id: p.id, space_id: SPACES.company.id, position: 1, created_at: ago(200) });
  const relation = ids();
  for (let i = 0; i < 20; i++) t.add("doc_relations", { id: relation(), doc_id: open[i * 3].id, target_id: open[i * 3 + 1].id, kind: r.pick(["related", "procedure_for", "supersedes"]), created_by: PEOPLE.editor.id, created_at: ago(200) });
  t.add("doc_dms_links", { id: 1001, document_id: DOCUMENTS.private, system: "link", title: "Ledger folder", url: `https://files.${COMPANY.domain}/ledger`, added_by: people[9].name, created_at: ago(200) });
  // One share link that works and one that has run out. The tokens are as made up as the rest.
  const share = (id: number, document_id: number, expires: number) => t.add("doc_shares", { id, document_id, token: `sample-share-${id}-${r.hex(24)}`, created_by: PEOPLE.editor.id, created_at: iso(now - 50 * DAY), expires_at: iso(expires), view_count: 4, last_viewed_at: iso(now - 35 * DAY) });
  share(1001, open[2].id, now + 300 * DAY);
  share(1002, open[3].id, now - 30 * DAY);
  for (const k of ["company", "product", "german"] as SpaceKey[]) docs.filter((d) => d.space === k && open.includes(d)).slice(0, 3).forEach((d, position) => t.add("space_pins", { space_id: SPACES[k].id, document_id: d.id, position, pinned_by: PEOPLE.admin.id, created_at: iso(now - 100 * DAY) }));
  t.add("space_contacts", { id: 1001, space_id: SPACES.help.id, person_id: 1020, position: 0 }, { id: 1002, space_id: SPACES.help.id, person_id: 1021, position: 1 });
  t.add("space_subscriptions", ...readers.slice(20, 60).map((p) => ({ space_id: SPACES.product.id, user_id: p.id, state: p.id % 7 ? "subscribed" : "muted", created_at: iso(now - 90 * DAY) })));
  t.add("space_subscription_groups", { space_id: SPACES.production.id, group_id: GROUPS.department("Production") });
  const download = ids();
  const filed = t.of("attachments");
  for (let i = 0; i < 300; i++) {
    const a = r.pick(filed);
    t.add("download_events", { id: download(), attachment_id: a.id, document_id: a.document_id, user_id: r.pick(readers).id, filename: a.filename, downloaded_at: ago(200) });
  }
  const search = ids();
  for (let i = 0; i < 500; i++) t.add("search_events", { id: search(), user_id: r.pick(readers).id, query: r.pick(["calibration", "urlaub", "wifi", "PX-40", "spesen", "vacaciones", "printer", "badge", "altgerät"]), results: r.int(0, 20), searched_at: ago(170) });
  // A file that was replaced: the one before it is kept with the version it belonged to.
  for (const a of filed.filter((x) => x.filename === "screen.png").slice(0, 6)) {
    const f = files.picture();
    t.add("attachment_versions", { id: 1001 + t.of("attachment_versions").length, attachment_id: a.id, version_id: docs[(a.document_id as number) - 1001].version, filename: a.filename, ...f, created_by: a.created_by, replaced_at: iso(now - 9 * DAY), replaced_by: PEOPLE.editor.id });
  }
  t.add("doc_templates", { id: 1001, name: "Prüfanweisung", description: "For a check on the line", doc_type: "sop", title_pattern: "Prüfung: ", body: "## Ziel\n\n## Werkzeug\n\n## Schritte\n\n1. \n\n## Grenzwerte\n", created_by: PEOPLE.editor.id, created_at: iso(now - 400 * DAY), updated_at: iso(now - 30 * DAY) });
  const audit = ids();
  for (const d of docs.slice(0, 400)) t.add("audit_log", { id: audit(), at: iso(d.updated + MIN), actor_id: d.author.id, actor_name: d.author.name, actor_role: d.author.role, action: d.row.status === "draft" ? "document.create" : "document.update", target_type: "document", target_id: String(d.id), target_label: d.title, details: {} });
}
