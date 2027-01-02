// What people confirm: policies, handbooks and training, each with people
// who have, who still have time and who are late. Also the newsletters, the
// links page and the status board.
//
// A server that starts on this has nobody to remind and nobody to add: every
// person a policy is for has their row, and who is late was reminded today.

import { createHash } from "node:crypto";
import { COMPANY, DOCUMENTS, HANDBOOKS, PEOPLE, POLICIES, SIZE, SPACES } from "./company";
import type { Doc } from "./documents";
import type { Files } from "./files";
import { DAY, HOUR, Random, ids, iso, type Row, type Tables } from "./kit";
import { GROUPS, type Person } from "./people";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const STATEMENT = "I confirm that I have read and understood this document.";

/** Who each policy is for, in turn. */
const FOR = [GROUPS.all, GROUPS.department("Production"), GROUPS.department("Engineering"), GROUPS.department("IT"), GROUPS.department("Sales and customers"), GROUPS.wardens];

export interface Confirmed {
  /** People with an open row, and how many of them confirmed, are late, have time left. */
  asked: number;
  confirmed: number;
  late: number;
  due: number;
}

export function addPolicies(t: Tables, files: Files, now: number, people: Person[], docs: Doc[]): { policies: Confirmed; handbooks: number } {
  const r = new Random("policies");
  const active = people.filter((p) => p.active);
  const members = (group: number) => new Set(t.of("group_members").filter((m) => m.group_id === group).map((m) => m.user_id));
  const owner = people[16];
  const sum: Confirmed = { asked: 0, confirmed: 0, late: 0, due: 0 };
  const ack = ids();
  const assignment = ids();
  const decision = ids();
  const rule = ids();
  const notice = ids();

  for (let i = 0; i < SIZE.policies + SIZE.retiredPolicies; i++) {
    const doc = docs[DOCUMENTS.firstPolicy + i - 1001];
    const retired = i >= SIZE.policies;
    const group = FOR[i % FOR.length];
    const late = (POLICIES.late as readonly number[]).includes(doc.id);
    const due = (POLICIES.due as readonly number[]).includes(doc.id);
    const revised = doc.updated;
    Object.assign(doc.row, {
      ack_required: 1,
      ack_version_id: doc.version,
      ack_revision_at: iso(revised),
      ack_signature: i % 5 === 1 ? 1 : 0,
      ack_statement: i % 7 === 3 ? "Ich habe die Anweisung gelesen und verstanden und halte mich daran." : null,
      ...(i % 6 === 5 && !retired ? { ack_recert_months: 12, ack_next_recert_at: iso(now + 200 * DAY) } : {}),
      ...(retired ? { ack_retired_at: iso(now - (40 + i) * DAY), ack_retired_by: owner.id, ack_retired_by_name: owner.name, ack_retired_reason: "No longer needed.", ack_superseded_by: i === SIZE.policies ? DOCUMENTS.firstPolicy : null } : {}),
    });
    t.add("policy_settings", { document_id: doc.id, audience_mode: "targeted", owner_user_id: owner.id, due_days: 14, requested_by: owner.id, requested_at: iso(revised) });
    t.add("policy_audience_rules", { id: rule(), document_id: doc.id, kind: "group", ref: String(group), effect: "include" });
    const decided = { document_id: doc.id, document_title: doc.title, version_id: doc.version, decided_by: owner.id, decided_by_name: owner.name, eligible: members(group).size };
    t.add("ack_decisions", { id: decision(), ...decided, outcome: "reset", source: "edit", reason: "New rules", change_pct: 12.5, decided_at: iso(revised), notified_at: iso(revised) });
    if (retired) t.add("ack_decisions", { id: decision(), ...decided, outcome: "retired", source: "manual", reason: "No longer needed.", decided_at: doc.row.ack_retired_at });

    const readers = active.filter((p) => members(group).has(p.id));
    // At most this long ago: a confirmation comes after what it confirms.
    const window = Math.max(1, Math.floor((now - revised) / HOUR) - 2);
    const dueAt = late ? now - r.int(2, 12) * DAY : due ? now + r.int(6, 25) * DAY : null;
    readers.forEach((p, n) => {
      // Everyone, or about three in four; the named reader has some of each.
      const done = !late && !due ? true : p.id === PEOPLE.viewer.id ? i % 2 === 1 : (n * 7 + i) % 4 !== 0;
      const excused = (late || due) && !done && n % 24 === 0;
      if (done) {
        const at = iso(revised + r.int(1, window) * HOUR);
        t.add("acknowledgements", {
          id: ack(), document_id: doc.id, user_id: p.id, acknowledged_at: at, ip: `192.0.2.${p.id % 250}`, version_id: doc.version, content_sha256: sha(doc.content), read_seconds: r.int(20, 600), reached_end: 1,
          statement_text: doc.row.ack_statement ?? STATEMENT, signed_name: doc.row.ack_signature ? p.name : null, identity_proof: doc.row.ack_signature ? "password" : "", user_name: p.name, user_email: p.email, document_title: doc.title,
        });
      }
      t.add("policy_assignments", {
        id: assignment(), document_id: doc.id, user_id: p.id, source: "group", assigned_at: iso(revised), cycle_started_at: iso(revised), due_at: dueAt && iso(dueAt),
        ...(!done && !excused && late ? { reminded_at: iso(now - r.int(2, 9) * HOUR), reminder_count: 2, escalated_at: iso(now - 9 * HOUR) } : {}),
        ...(excused ? { exempt_at: iso(now - DAY), exempt_by: owner.id, exempt_by_name: owner.name, exempt_reason: "Parental leave" } : {}),
      });
      if (retired) return;
      if (!excused) sum.asked++;
      if (done) sum.confirmed++;
      else if (!excused) sum[late ? "late" : "due"]++;
      if (!done && !excused && late) t.add("ack_notices", { id: notice(), user_id: p.id, user_name: p.name, user_email: p.email, document_id: doc.id, document_title: doc.title, kind: "overdue", channels: ["inapp", "email"], sent_at: iso(now - 9 * HOUR) });
    });
    // What was confirmed stays readable when the document is gone for good.
    t.add("attested_texts", { version_id: doc.version, document_id: doc.id, document_title: doc.title, title: doc.title, content: doc.content, content_sha256: sha(doc.content), author: doc.author.name, version_created_at: iso(doc.updated), archived_at: iso(doc.updated) });
  }
  t.add("ack_outbox", { id: 1001, document_id: DOCUMENTS.firstPolicy, mode: "request", source: "edit", actor_id: owner.id, actor_name: owner.name, not_before: iso(now - 7 * DAY), claimed_at: iso(now - 7 * DAY), done_at: iso(now - 7 * DAY), attempts: 1, emailed: 180, noticed: 190 });
  t.add("policy_sets", { id: 1001, name: "First week", description: "For everyone who starts", assign_new_members: 0, created_by: owner.id, created_at: iso(now - 300 * DAY) });
  t.add("policy_set_docs", ...[0, 6, 2].map((n, position) => ({ set_id: 1001, document_id: DOCUMENTS.firstPolicy + n, position })));

  const handbooks = addHandbooks(t, now, r, active, docs);
  addTraining(t, now, r, active, docs);
  addNewsletters(t, files, now, people, active);
  addLinksAndStatus(t, files, now, r, active);
  return { policies: sum, handbooks };
}

function addHandbooks(t: Tables, now: number, r: Random, active: Person[], docs: Doc[]): number {
  const by = PEOPLE.approver;
  const section = ids();
  const item = ids();
  const confirmed = ids();
  const book = (id: number, title: string, more: Row, parts: [string, number[]][]) => {
    t.add("handbooks", { id, title, introduction: "What applies to you, in one place.", space_id: SPACES.policies.id, created_by: by.id, created_by_name: by.name, updated_by_name: by.name, created_at: iso(now - 200 * DAY), updated_at: iso(now - 30 * DAY), ...more });
    const items: { doc_id: number; version_id: number }[] = [];
    parts.forEach(([name, list], position) => {
      const section_id = section();
      t.add("handbook_sections", { id: section_id, handbook_id: id, title: name, position });
      list.forEach((document_id, at) => {
        t.add("handbook_items", { id: item(), handbook_id: id, section_id, document_id, position: at });
        items.push({ doc_id: document_id, version_id: docs[document_id - 1001].version });
      });
    });
    return items;
  };
  const p = (...n: number[]) => n.map((x) => DOCUMENTS.firstPolicy + x);
  const published = { status: "published", published_at: iso(now - 180 * DAY), confirm_whole: 1 };
  const employee = book(HANDBOOKS.employee, "Employee handbook", { ...published, require_signature: 1 }, [["Welcome", [DOCUMENTS.files, ...p(0)]], ["Time and money", p(2, 4, 5)], ["Devices and data", p(1, 6, 9, 19)], ["If something is wrong", p(10, 11)]]);
  const production = book(HANDBOOKS.production, "Handbuch Produktion", { ...published, audience: "groups" }, [["Sicherheit", p(3, 8, 18)], ["Schicht", [DOCUMENTS.sentBack]]]);
  book(HANDBOOKS.draft, "Field service handbook", { status: "draft" }, [["On the road", p(12, 13)]]);
  t.add("handbook_audience", { handbook_id: HANDBOOKS.production, group_id: GROUPS.department("Production") });

  let n = 0;
  const confirm = (handbook_id: number, handbook_title: string, items: typeof employee, who: Person[], signed: boolean) => {
    for (const u of who) {
      n++;
      t.add("handbook_confirmations", { id: confirmed(), handbook_id, handbook_title, user_id: u.id, user_name: u.name, confirmed_at: iso(now - r.int(1, 24) * DAY), fingerprint: sha(items.map((i) => `${i.doc_id}:${i.version_id}`).join("\n")), items, policies_confirmed: 0, signed_name: signed ? u.name : null, ip: "192.0.2.10" });
    }
  };
  const inProduction = active.filter((u) => u.department === "Production");
  confirm(HANDBOOKS.employee, "Employee handbook", employee, active.slice(4, 94), true);
  confirm(HANDBOOKS.production, "Handbuch Produktion", production, inProduction.slice(0, 40), false);
  t.add("handbook_notices", { id: 1001, handbook_id: HANDBOOKS.employee, kind: "published", about_at: iso(now - 180 * DAY), people: active.length, sent_by: by.id, sent_by_name: by.name, created_at: iso(now - 180 * DAY) });
  t.add("handbook_places", ...active.slice(0, 20).map((u) => ({ user_id: u.id, handbook_id: HANDBOOKS.employee, document_id: DOCUMENTS.firstPolicy, updated_at: iso(now - 20 * DAY) })));
  t.add("handbook_reminders", ...inProduction.slice(40, 45).map((u) => ({ handbook_id: HANDBOOKS.production, user_id: u.id, reminded_at: iso(now - 2 * DAY) })));
  return n;
}

function addTraining(t: Tables, now: number, r: Random, active: Person[], docs: Doc[]): void {
  const by = PEOPLE.deskManager.id;
  const deck = docs[DOCUMENTS.training - 1001];
  // A second deck out of an ordinary page: pages without a quiz can be assigned too.
  const plain = docs.find((d) => d.space === "company" && d.id > 1130 && d.row.status === "published" && !d.row.deleted_at)!;
  t.add("training_decks", { id: 1001, document_id: deck.id, due_days: 30, created_by: by, created_at: iso(now - 150 * DAY), tag: "safety" }, { id: 1002, document_id: plain.id, created_by: by, created_at: iso(now - 100 * DAY), require_signature: 1 });
  t.add("training_programs", { id: 1001, name: "New in production", assign_new_members: 0, created_by: by, created_at: iso(now - 150 * DAY) });
  t.add("training_program_decks", { program_id: 1001, deck_id: 1001, position: 0 }, { program_id: 1001, deck_id: 1002, position: 1 });
  const id = ids();
  const past = ids();
  const quiz = { quiz_total: 2, quiz_answers: [[1], [0, 1]] };
  active.slice(0, 90).forEach((p, n) => {
    const state = (["done", "done", "done", "due", "late"] as const)[n % 5];
    const at = now - r.int(25, 120) * DAY;
    t.add("training_assignments", {
      id: id(), deck_id: 1001, user_id: p.id, assigned_by: PEOPLE.deskManager.name, assigned_at: iso(at), due_at: iso(state === "due" ? now + r.int(8, 40) * DAY : state === "late" ? now - r.int(1, 20) * DAY : at + 30 * DAY),
      ...(state === "done" ? { completed_at: iso(at + r.int(1, 20) * DAY), last_slide: 3, confirmed_version: deck.version, quiz_score: 2, ...quiz, content_sha256: sha(deck.content) } : state === "late" ? { last_slide: 1, progress_at: iso(now - 3 * DAY), reminded_at: iso(now - 5 * HOUR), escalated_at: iso(now - 5 * HOUR) } : {}),
    });
    if (n % 9 === 0) t.add("training_completion_history", { id: past(), deck_id: 1001, user_id: p.id, assigned_at: iso(now - 500 * DAY), completed_at: iso(now - 490 * DAY), quiz_score: 2, ...quiz, source: "manual", closed_at: iso(at), user_name: p.name, user_email: p.email, deck_title: deck.title });
  });
  // One halfway through the quiz.
  t.add("training_quiz_drafts", { assignment_id: 1004, answers: [[1], []], quiz_sha: sha("sample"), updated_at: iso(now - HOUR) });
}

function addNewsletters(t: Tables, files: Files, now: number, people: Person[], active: Person[]): void {
  const by = PEOPLE.editor;
  const asset = files.picture();
  t.add("newsletter_assets", { stored_name: asset.stored_name, created_by: by.id, created_at: iso(now - 70 * DAY) });
  const body = `## Hello everyone 👋\n\nThe new test hall is open.\n\n<div class="nl-spacer" style="height:32px"></div>\n\n<a class="email-btn" href="https://intranet.${COMPANY.domain}/hall">See the pictures</a>\n\nBis bald!`;
  const letter = (id: number, subject: string, status: string, days: number, more: Row = {}) => t.add("newsletters", { id, subject, body, author_name: by.name, created_by: by.id, status, created_at: iso(now - days * DAY), updated_at: iso(now - days * DAY), sent_at: null, ...more });
  const sent = (days: number) => ({ sent_at: iso(now - days * DAY), audience: "Everyone", sent_count: 120 });
  letter(1001, "Spring news from Brightmoor", "sent", 200, sent(199));
  letter(1002, "Neues aus dem Werk Süd", "sent", 70, { ...sent(69), readers: "groups", mode: "groups", group_ids: String(GROUPS.department("Production")) });
  letter(1003, "Autumn news", "draft", 3);
  letter(1004, "Who won the bicycle?", "in_review", 2);
  letter(1005, "Parking in winter", "changes_requested", 5);
  t.add("newsletter_deliveries", ...active.slice(0, 120).map((p) => ({ newsletter_id: 1001, email: p.email, state: "sent", attempts: 1, updated_at: iso(now - 199 * DAY) })));
  t.add("newsletter_dismissals", ...active.slice(0, 15).map((p) => ({ newsletter_id: 1002, user_id: p.id })));
  t.add("newsletter_approvers", { newsletter_id: 1004, user_id: people[1].id });
  t.add("newsletter_comments", { id: 1001, newsletter_id: 1005, user_id: people[1].id, author_name: people[1].name, body: "Please name the second car park too.", kind: "changes_requested", created_at: iso(now - 4 * DAY) });
  t.add("newsletter_files", { id: 1001, newsletter_id: 1001, filename: "program.pdf", ...files.of("pdf"), created_at: iso(now - 200 * DAY) });
  t.add("newsletter_send_jobs", { newsletter_id: 1001, payload: "{}", audience: "Everyone", actor_id: by.id, actor_name: by.name, state: "done", finished_once: true, created_at: iso(now - 199 * DAY), finished_at: iso(now - 199 * DAY) });
}

function addLinksAndStatus(t: Tables, files: Files, now: number, r: Random, active: Person[]): void {
  const at = iso(now - 300 * DAY);
  t.add("link_categories", { id: 1001, name: "Every day", position: 0, created_at: at }, { id: 1002, name: "Production", position: 1, created_at: at });
  const names = ["Time sheet", "Canteen menu", "Travel booking", "Shift plan", "Machine log", "Parts catalog"];
  const icon = () => {
    const { stored_name, mime_type } = files.picture();
    return { icon_type: "custom", icon_file: stored_name, icon_mime: mime_type };
  };
  // A picture of our own, not the site's: nothing is fetched from a made-up address.
  t.add("links", ...names.map((title, i) => ({ id: 1001 + i, category_id: 1001 + Math.floor(i / 3), title, url: `https://tools.${COMPANY.domain}/${i + 1}`, description: i % 2 ? "Sign in with your usual password" : "", ...icon(), position: i % 3, created_at: at, dashboard_featured: i < 2 ? 1 : 0 })));
  t.add("link_groups", { link_id: 1005, group_id: GROUPS.department("Production") });
  const click = ids();
  for (let i = 0; i < 300; i++) t.add("link_clicks", { id: click(), link_id: r.int(1001, 1006), user_id: r.pick(active).id, clicked_at: iso(now - r.int(1, 80 * 24) * HOUR) });

  // Looked after by hand: none of them is asked over the network.
  const service = (id: number, name: string, status: string, detail: string) => t.add("status_services", { id, name, provider: "manual", status, status_detail: detail, last_changed_at: iso(now - 2 * DAY), created_at: at });
  service(1001, "Time sheet", "operational", "");
  service(1002, "Calibration database", "degraded", "Slow in the morning");
  service(1003, "Telefonanlage", "operational", "");
  t.add("status_incidents", { id: 1001, service_id: 1002, title: "Slow in the morning", severity: "degraded", state: "open", created_by: PEOPLE.deskManager.name, created_at: iso(now - 2 * DAY) }, { id: 1002, service_id: 1003, title: "No calls from outside", severity: "outage", state: "resolved", created_by: PEOPLE.deskManager.name, created_at: iso(now - 50 * DAY), resolved_at: iso(now - 49 * DAY) });
  t.add("status_incident_updates", { id: 1001, incident_id: 1001, body: "We are adding memory tonight.", author: PEOPLE.deskManager.name, created_at: iso(now - DAY) }, { id: 1002, incident_id: 1002, body: "Die Leitung ist wieder da.", author: PEOPLE.deskManager.name, created_at: iso(now - 49 * DAY) });

  // Messages in the app, most of them read.
  const note = ids();
  for (const p of active.slice(0, 80)) for (let i = 0; i < 4; i++) {
    const age = r.int(2, 40) * DAY;
    const [kind, title] = r.pick([["doc_update", "A page you follow changed"], ["ack_requested", "Please confirm a policy"], ["comment", "Neue Antwort"]]);
    t.add("notifications", { id: note(), user_id: p.id, kind, title, link: `/doc/${DOCUMENTS.firstPolicy + i}`, created_at: iso(now - age), read_at: i ? iso(now - age + HOUR) : null });
  }
}
