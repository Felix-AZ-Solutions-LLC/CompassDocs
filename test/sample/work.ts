// What hangs on the sample company's tickets besides their conversation: the
// 16-step workflow partly done and the shorter ones that are over, the
// 40-item checklist, events on the calendar, a major incident and devices.
// Its tickets are the ones company.ts names (TICKETS), then their steps.

import { COMPANY, PEOPLE, PORTAL_CUSTOMER, SIZE, TEAMS, TICKETS } from "./company";
import { FORMS, SHORT_STEPS, STEPS, type TeamKey } from "./desk";
import { DAY, HOUR, MIN, Random, addDays, dayOf, ids, instant, iso, type Row } from "./kit";
import type { Asker, Status, Ticket, TicketBook, Wish } from "./tickets";
import { ISSUES, LONG_SUBJECT, type Issue } from "./words";

const FLOW = { id: null, name: "Workflow" };
const teamById = (id: number) => (Object.keys(TEAMS) as TeamKey[]).find((k) => TEAMS[k].id === id)!;

export function addWork(book: TicketBook, customers: Asker[]): Ticket[] {
  const { now } = book;
  const r = new Random("work");
  const viewer = book.asker(PEOPLE.viewer.id);
  const agent = PEOPLE.agent.id;
  const ago = (days: number, minute = 600) => instant(addDays(dayOf(now, COMPANY.timezone), -days), minute, COMPANY.timezone);
  const issue = (start: string, more: Partial<Issue> = {}): Issue => ({ ...ISSUES.find((i) => i.subject.startsWith(start))!, ...more });
  const make = (id: number, status: Status, about: Issue, created: number, more: Partial<Wish> = {}) => book.add({ id, status, issue: about, created, asker: viewer, ...more });
  const starter: Issue = { team: "people", category: "Joining and leaving", sub: "", subject: "New starter: Aylin Sommer", body: "Aylin starts next month as a test engineer. Please prepare everything.", answer: "Everything is ready." };

  const flow = make(TICKETS.workflow, "open", starter, ago(22), { assignee: 1017, row: { request_type_id: FORMS.starter, form_answers: { name: "Aylin Sommer", start: addDays(dayOf(now, COMPANY.timezone), 30), manager: PEOPLE.approver.id, place: "berlin", laptop: true } } });
  const move: Issue = { team: "service", category: "On-site visits", sub: "Planning", subject: "Move test bench 2 to hall 3", body: "The bench has to stand in hall 3 before the audit. Der Kran ist reserviert.", answer: "It stands and measures." };
  const bench = make(TICKETS.checklist, "open", move, ago(18), { assignee: 1022, messages: 6 });
  make(TICKETS.longThread, "open", issue("CAD says"), ago(40), { assignee: agent, messages: 72, row: { subject: LONG_SUBJECT }, files: [["Anzeige.png", book.files.picture()], ["export.png", book.files.picture()], ["export.zip", book.files.of("zip")]] });
  make(TICKETS.portal, "pending", issue("Certificate for a PX-40"), ago(6), { asker: customers[0], assignee: 1020, messages: 3 });
  const wifi = make(TICKETS.mergeTarget, "open", issue("No Wi-Fi", { subject: "No Wi-Fi in the lab" }), ago(3, 540), { assignee: agent, messages: 2 });
  const same = (id: number, minute: number, who: number) => make(id, "closed", issue("No Wi-Fi", { subject: "Is the Wi-Fi down?" }), ago(3, minute), { asker: book.asker(who), assignee: agent });
  const twins = [same(TICKETS.merged, 560, 1050)];
  const room = make(TICKETS.event, "on_hold", issue("Room for a customer visit", { subject: "Room for the auditors" }), ago(8), { assignee: 1018 });
  const laptop: Issue = { team: "it", category: "Hardware", sub: "Laptop", type: "new-laptop", subject: "New laptop", body: "My laptop is six years old and the battery lasts for twenty minutes.", answer: "It is on your desk. Have fun with it!" };
  const stopped = make(TICKETS.stopped, "open", laptop, ago(14), { assignee: agent });
  const asked = make(TICKETS.approval, "new", laptop, ago(2), { assignee: null });
  const signIn: Issue = { team: "it", category: "Software", sub: "CAD", subject: "Nobody can sign in to the calibration database", body: "Every station shows the same error since this morning.", answer: "It works again." };
  make(TICKETS.incident, "open", signIn, ago(2, 510), { priority: "urgent", assignee: PEOPLE.lead.id, messages: 2 });
  make(TICKETS.deleted, "closed", issue("Letter for my landlord", { subject: "Sent twice by mistake" }), ago(60), { row: { deleted_at: iso(now - 3 * DAY), deleted_by: PEOPLE.deskAdmin.id, deleted_by_name: PEOPLE.deskAdmin.name } });
  make(TICKETS.spanish, "open", issue("No puedo entrar"), ago(4), { assignee: agent, asker: book.asker(book.people.find((p) => p.lang === "es" && p.active)!.id) });
  make(TICKETS.german, "open", issue("Drucker in"), ago(5), { assignee: agent, asker: book.asker(book.people.find((p) => p.lang === "de" && p.active)!.id) });

  const runs = new Runs(book);
  let id: number = TICKETS.german + 1;
  const next = () => id++;
  runs.starter(flow, next);
  runs.short(stopped, "blocked", next);
  runs.short(asked, "waiting", next);
  const askers = book.people.filter((p) => p.active && p.managerId && p.id > 1024);
  for (let i = 0; i < 31; i++) {
    const own = next();
    runs.short(make(own, "closed", laptop, ago(60 + i * 15, 480 + i * 7), { asker: book.asker(r.pick(askers).id), assignee: i % 2 ? agent : 1013 }), i === 30 ? "declined" : "done", next);
  }
  for (const [minute, who] of [[575, 1060], [590, 1070]]) twins.push(same(next(), minute, who));
  for (const k of twins) merge(book, k, wifi);
  book.list.sort((a, b) => a.id - b.id);

  addChecklists(book, bench, r);
  addEvent(book, room, ago(7), 45);
  return [...book.list];
}

/** Everything said and attached moves over; the ticket itself closes and points there. */
export function merge(book: TicketBook, k: Ticket, into: Ticket): void {
  const by = book.person(k.assignee!);
  Object.assign(k.row, { merged_into: into.id, closed_at: k.row.solved_at, resolve_breached_at: null });
  // It was never solved, so nothing says so.
  const messages = book.t.of("hd_messages").filter((m) => m.ticket_id !== k.id || m.kind !== "system");
  book.t.rows.set("hd_messages", messages);
  for (const m of messages) if (m.ticket_id === k.id) Object.assign(m, { ticket_id: into.id, merged_from: k.id });
  for (const a of book.t.of("hd_attachments")) if (a.ticket_id === k.id) a.ticket_id = into.id;
  book.say(k.id, k.solved!, { id: by.id, name: by.name }, "system", `Merged into #${into.id}`);
  book.say(into.id, k.solved!, { id: by.id, name: by.name }, "internal", `${by.name} merged #${k.id} into this ticket`, { via: "system" });
  if (k.row.requester_id !== into.row.requester_id) book.t.add("hd_ticket_ccs", { id: 5000 + k.id, ticket_id: into.id, user_id: k.row.requester_id, name: k.row.requester_name, email: k.row.requester_email, added_by: by.id, added_at: iso(k.solved!) });
}

// --- Workflows --------------------------------------------------------------------------------

class Runs {
  private readonly run = ids();
  private readonly step = ids();
  private readonly approval = ids();
  constructor(private readonly book: TicketBook) {
    for (const first of ["hd_workflow_runs", "hd_workflow_steps"]) book.t.add(first);
  }

  private start(k: Ticket, workflow: number, version: number, title: string, steps: Row[], index: number, state: string, more: Row = {}, finished?: number): number {
    const id = this.run();
    const definition = this.book.t.of("hd_workflows").find((w) => w.id === workflow)!.definition;
    this.book.t.add("hd_workflow_runs", { id, workflow_id: workflow, workflow_version: version, ticket_id: k.id, state, current: { definition, index, workflow_title: title, ...more }, started_at: iso(k.created), finished_at: finished ? iso(finished) : null });
    k.row.workflow_run_id = id;
    return id;
  }
  private add(run: number, def: Row, state: string, from: number, to: number | null, result: Row, more: Row = {}): number {
    const id = this.step();
    this.book.t.add("hd_workflow_steps", { id, run_id: run, step_key: def.key, kind: def.kind, state, started_at: iso(from), finished_at: to && iso(to), result: { title: def.title, ...result }, ...more });
    return id;
  }

  private approve(k: Ticket, run: number, def: Row, decision: "pending" | "approved" | "declined", at: number | null): void {
    const { book } = this;
    const boss = book.person(book.person(k.row.requester_id as number).managerId!);
    const step = this.add(run, def, decision === "pending" ? "active" : decision === "approved" ? "done" : "declined", k.created, at, { on_decline: def.on_decline, approver_label: boss.name, remind_after_hours: def.remind_after_hours, ...(at ? { decision } : {}) });
    book.t.add("hd_approvals", { id: this.approval(), run_id: run, step_id: step, ticket_id: k.id, approver_kind: "manager", approver_user_id: boss.id, decision, created_at: iso(k.created), ...(at ? { decided_by: boss.id, decided_by_name: boss.name, decided_at: iso(at), note: decision === "declined" ? "Please wait until next year." : "" } : { reminded_at: iso(book.now - 2 * HOUR) }) });
    book.say(k.id, k.created, FLOW, "system", `Waiting for approval from ${boss.name}: ${def.title}.`);
    if (at) book.say(k.id, at, FLOW, "system", `${boss.name} ${decision}: ${def.title}.`);
  }

  /** One task, as a ticket of its own or as a line in the request. */
  private task(k: Ticket, run: number, def: Row, n: number, title: string, from: number, done: { at: number; by: number; outputs?: Row; cant?: string } | null, due: number, own: number | null, owner: number | null): void {
    const { book } = this;
    const team = teamById(def.team_id as number);
    const name = TEAMS[team].name;
    const by = done && book.person(done.by);
    const result: Row = {
      team_id: def.team_id, team_name: name, on_cant_do: "stop", transfers: [], attempts: 1, started_team_id: def.team_id, day_zone: COMPANY.timezone, route_reason: null,
      ...(own ? {} : { description: "" }),
      ...(done ? { outcome: done.cant ? "cant_do" : "done", note: done.cant ?? "", outputs: done.outputs ?? {}, handoff_note: "", solved_by: by!.name, solved_by_id: by!.id, outcome_at: iso(done.at), ...(own ? { ticket_number: own } : {}) } : own ? {} : { needs_ticket: true }),
    };
    this.add(run, def, !done ? "active" : done.cant ? "failed" : "done", from, done?.at ?? null, result, own ? { task_ticket_id: own } : { is_line: true, team_id: def.team_id, assignee_id: owner, due_at: iso(due) });
    book.say(k.id, from, FLOW, "system", `${name} is on it: ${def.title}.`);
    if (done) book.say(k.id, done.at, FLOW, done.cant ? "internal" : "system", done.cant ? `${name} couldn't do it: ${def.title}. "${done.cant}"` : `${name} finished: ${def.title}.`, { via: "system" });
    if (!own) return;

    const row: Row = {
      id: own, number: own, subject: `${def.title}: ${k.row.subject}`, requester_name: k.row.requester_name, team_id: def.team_id, assignee_id: owner, status: done ? k.status === "closed" ? "closed" : "solved" : "open", priority: "normal", category: k.row.category,
      source: "workflow", source_ref: { run_id: run, step_key: def.key, parent_number: k.id }, parent_ticket_id: k.id, step_ref: `${k.id}-${n}`, sla_policy_id: 1003, resolve_due: iso(due), solved_at: done && iso(done.at), closed_at: done && k.status === "closed" ? k.row.closed_at : null,
      resolve_breached_at: done && done.at > due ? iso(due) : null, reply_token: book.r.hex(16), created_at: iso(from), updated_at: iso(done?.at ?? from),
    };
    book.t.add("hd_tickets", row);
    book.list.push({ id: own, team, status: row.status as Status, priority: "normal", created: from, first: null, solved: done?.at ?? null, paused: 0, firstDue: null, resolveDue: due, assignee: owner, row });
    book.say(own, from, FLOW, "system", `A step of the ${title} workflow for request #${k.id} (${k.row.subject}). Record the outcome (or solve this ticket) when it's done; the workflow then moves on.`);
    if (done) {
      book.say(own, done.at, FLOW, "internal", `${by!.name} recorded the outcome: ${done.cant ? `can't be done. "${done.cant}"` : "done."}`, { via: "system" });
      book.say(own, done.at, { id: by!.id, name: by!.name }, "system", `${by!.name} changed the status from New to Solved`);
    }
  }

  /** "New starter" on its way: nine of the 16 steps are behind it, two are being worked on. */
  starter(k: Ticket, next: () => number): void {
    const { book } = this;
    const steps = STEPS.flatMap((s) => (s.kind === "parallel" ? (s.steps as Row[]) : [s]));
    if (steps.length !== SIZE.workflowSteps) throw new Error("The long workflow and company.ts disagree.");
    const clock = book.desk.hours.it;
    const def = (key: string) => steps.find((s) => s.key === key)!;
    const n = (key: string) => steps.findIndex((s) => s.key === key) + 1;
    const first = (k.row.form_answers as { start: string }).start;
    const due = (key: string) => Date.parse(`${addDays(first, (def(key).due as { offset_days?: number }).offset_days ?? 0)}T17:00:00Z`);
    const after = (from: number, minutes: number) => clock.add(from, minutes);
    const run = this.start(k, 1001, 3, "New starter", STEPS, 5, "running");

    const t1 = after(k.created, 200);
    const t2 = after(t1, 700);
    const t3 = after(t2, 400);
    const t4 = after(t3, 600);
    this.approve(k, run, def("approve"), "approved", t1);
    this.task(k, run, def("contract"), n("contract"), "New starter", t1, { at: t2, by: 1017, outputs: { signed: dayOf(t2, COMPANY.timezone) } }, due("contract"), next(), 1017);
    this.task(k, run, def("payroll"), n("payroll"), "New starter", t2, { at: t3, by: 1017 }, due("payroll"), null, 1017);
    this.task(k, run, def("account"), n("account"), "New starter", t3, { at: t4, by: PEOPLE.agent.id, outputs: { username: "aylin.sommer" } }, due("account"), next(), PEOPLE.agent.id);
    this.add(run, def("tell_account"), "done", t4, t4, { to: "requester" });
    book.say(k.id, t4, FLOW, "public", "The account for Aylin Sommer is ready.", { via: "system" });
    this.task(k, run, def("laptop"), n("laptop"), "New starter", t4, null, due("laptop"), next(), PEOPLE.agent.id);
    this.task(k, run, def("phone"), n("phone"), "New starter", t4, null, due("phone"), null, PEOPLE.agent.id);
    this.task(k, run, def("badge"), n("badge"), "New starter", t4, { at: after(t4, 200), by: 1018 }, due("badge"), null, 1018);
    this.task(k, run, def("desk"), n("desk"), "New starter", t4, { at: after(t4, 300), by: 1019 }, due("desk"), next(), 1019);
  }

  /** "New laptop": still waiting for a yes, stopped at its task, declined, or done. */
  short(k: Ticket, how: "waiting" | "blocked" | "declined" | "done", next: () => number): void {
    const { book } = this;
    const [approve, order, finish] = SHORT_STEPS;
    const title = "New laptop";
    const end = k.solved ?? book.now - 9 * DAY;
    const said = how === "declined" ? end : k.created + Math.floor((end - k.created) / 3 / MIN) * MIN;
    const why = "This model is no longer sold.";
    const index = how === "done" ? 2 : how === "blocked" ? 1 : 0;
    const run = this.start(k, 1002, 1, title, SHORT_STEPS, index, how === "waiting" ? "running" : how, how === "blocked" ? { blocked: { at: iso(end), note: why, title: order.title, step_key: order.key } } : {}, how === "done" || how === "declined" ? end : undefined);
    this.approve(k, run, approve, how === "waiting" ? "pending" : how === "declined" ? "declined" : "approved", how === "waiting" ? null : said);
    if (how === "declined") book.say(k.id, end, FLOW, "system", "The request was closed because it was declined.");
    if (how === "waiting" || how === "declined") return;
    this.task(k, run, order, 2, title, said, { at: end, by: k.assignee!, ...(how === "blocked" ? { cant: why } : {}) }, said + 20 * DAY, next(), k.assignee);
    if (how === "blocked") return void book.say(k.id, end, FLOW, "internal", `The workflow is on hold: IT support couldn't do "${order.title}". IT support decides: try the step again, skip it or stop the workflow.`, { via: "system" });
    this.add(run, finish, "done", end, end, {});
    book.say(k.id, end, FLOW, "system", "Solved by the workflow: Done.");
  }
}

// --- Checklists, events ---------------------------------------------------------------------------

/** The 40 items: 23 done, 2 that can't be done, 15 to go, some of them somebody's. */
function addChecklists(book: TicketBook, k: Ticket, r: Random): void {
  const { t, now, desk } = book;
  const item = ids();
  const list = desk.checklist;
  if (list.length !== SIZE.checklistItems) throw new Error("The long checklist and company.ts disagree.");
  const owner = book.person(1022);
  t.add("hd_ticket_checklists", { id: 1001, ticket_id: k.id, template_id: 1001, name: "Moving a test bench", added_by: owner.id, added_by_name: owner.name, created_at: iso(k.created + HOUR) });
  const step = Math.floor((now - DAY - k.created) / 26 / MIN) * MIN;
  const today = dayOf(now, COMPANY.timezone);
  list.forEach((i, position) => {
    const done = position < 24 && position !== 13;
    const cant = position === 13 || position === 24;
    const at = iso(k.created + step * (position + 1));
    const by = position % 3 ? owner : book.person(1019);
    const date = addDays(today, 20 + position);
    t.add("hd_ticket_checklist_items", {
      id: item(), checklist_id: 1001, ticket_id: k.id, position, title: i.title, required: i.required ? 1 : 0, section: i.section, team_id: i.team_id ?? null,
      ...(done ? { done_at: at, done_by: by.id, done_by_name: by.name } : cant ? { cant_at: at, cant_by: by.id, cant_by_name: by.name, cant_why: "The old crane is broken." } : { due_date: date, due_at: `${date}T16:00:00.000Z`, ...(position % 4 === 1 ? { assignee_id: PEOPLE.agent.id, told_at: iso(k.created + 2 * HOUR) } : position === 30 ? { with_owner: 1 } : {}) }),
      ...(position % 9 === 4 ? { note: "Fotos liegen im Ordner „Halle 3“.", note_by_name: owner.name } : {}),
    });
  });
  // A short one on finished tickets.
  const finished = book.list.filter((x) => x.team === "it" && x.status === "closed" && x.row.request_type_id === FORMS.laptop).slice(0, 20);
  finished.forEach((x, n) => {
    const id = 1002 + n;
    t.add("hd_ticket_checklists", { id, ticket_id: x.id, template_id: 1002, name: "Laptop back", source: n % 2 ? "manual" : "automation", source_ref: n % 2 ? "" : "1012", created_at: iso(x.created) });
    ["Wipe the disk", "Put it on the shelf"].forEach((title, position) => t.add("hd_ticket_checklist_items", { id: item(), checklist_id: id, ticket_id: x.id, position, title, required: position ? 0 : 1, done_at: iso(x.solved!), done_by: x.assignee, done_by_name: book.person(x.assignee!).name }));
  });
  t.add("hd_checklist_auto_adds", ...finished.filter((_, n) => n % 2 === 0).map((x) => ({ ticket_id: x.id, source: "automation", source_ref: "1012", template_id: 1002, created_at: iso(x.created) })));
  void r;
}

/** On the calendar in some days, and out of the queue until ten days before. */
function addEvent(book: TicketBook, k: Ticket, parked: number, inDays: number): void {
  const { t, now } = book;
  const day = addDays(dayOf(now, COMPANY.timezone), inDays);
  const from = instant(day, 600, COMPANY.timezone);
  const until = from - 10 * DAY;
  t.add("hd_ticket_events", { ticket_id: k.id, starts_at: iso(from), ends_at: iso(from + 2 * HOUR), timezone: COMPANY.timezone, place: "Löwe", place_key: "löwe", setup_minutes: 60, ready_at: iso(from - HOUR), source: "form", created_by: PEOPLE.viewer.id, created_at: iso(k.created), updated_at: iso(k.created) });
  const at = Math.max(parked, k.first!);
  Object.assign(k.row, { parked_until: iso(until), parked_at: iso(at), park_reason: "agent", sla_paused_at: iso(at), form_answers: { start: `${day}T10:00`, end: `${day}T12:00`, room: "lowe", people: 6 } });
  t.add("hd_ticket_parkings", { id: 1001, ticket_id: k.id, parked_at: iso(at), reason: "agent" });
}

/** What is left once every ticket is there: past events, the incident's tickets, devices, and small records. */
export function addRest(book: TicketBook, named: number): void {
  const { t, now } = book;
  const r = new Random("rest");
  const by = PEOPLE.lead;
  const rest = book.list.slice(named).filter((k) => k.row.merged_into == null && !k.row.deleted_at);
  const today = dayOf(now, COMPANY.timezone);

  // Rooms: most visits are over, some of the finished tickets still have theirs ahead.
  rest.filter((k) => k.row.request_type_id === 1006 && k.solved).forEach((k, i) => {
    const allDay = i % 8 === 5;
    const ahead = i < 6;
    const day = ahead ? addDays(today, 21 + i * 4) : addDays(dayOf(k.solved!, COMPANY.timezone), 1);
    const from = instant(day, allDay ? 0 : 600, COMPANY.timezone);
    const to = allDay ? instant(addDays(day, 1), 0, COMPANY.timezone) : from + 2 * HOUR;
    const room = r.pick(["Löwe", "Panda", "Hall 3"]);
    const setup = from - HOUR;
    t.add("hd_ticket_events", {
      ticket_id: k.id, starts_at: iso(from), ends_at: iso(to), ...(allDay ? { all_day: 1, start_date: day, end_date: day } : {}), timezone: COMPANY.timezone, place: room, place_key: room.toLowerCase(), setup_minutes: 60, ready_at: iso(setup), source: "form", created_at: iso(k.created), updated_at: iso(k.created),
      ...(i === 3 ? { cancelled_at: iso(k.solved!) } : ahead ? {} : { setup_done_at: iso(Math.min(setup, now - HOUR)), setup_done_by: 1018, setup_done_by_name: book.person(1018).name }),
    });
    if (i % 5 === 4 && !ahead) t.add("hd_event_reminders", { ticket_id: k.id, kind: "lead:1440", time_rev: 1, sent_at: iso(from - DAY), recipients: 2 });
  });

  // The major incident and who else it hit.
  const incident = book.list[TICKETS.incident - 1001];
  t.add("hd_incidents", { id: 1001, ticket_id: incident.id, title: "Calibration database is down", declared_by: by.id, declared_by_name: by.name, declared_at: iso(incident.created + HOUR), match_text: "calibration database", banner: "off", updated_at: iso(now - DAY) });
  t.add("hd_incident_links", ...rest.filter((k) => k.team === "it" && k.status === "open").slice(-6).map((k) => ({ ticket_id: k.id, incident_id: 1001, linked_by: by.id, linked_at: iso(now - DAY) })));
  t.add("hd_incident_affected", ...[1031, 1032, 1033].map((user_id) => ({ incident_id: 1001, user_id, created_at: iso(now - DAY) })));
  t.add("hd_incident_updates", { id: 1001, incident_id: 1001, body: "We found the cause and are restoring the data.", author_id: by.id, author_name: by.name, sent_count: 6, created_at: iso(now - DAY) });
  // A service that has been slow for two days, and one that was out some weeks ago.
  t.add("hd_status_episodes", { id: 1001, service_id: 1002, state: "degraded", worst: "degraded", detail: "Slow in the morning", started_at: iso(now - 2 * DAY) }, { id: 1002, service_id: 1003, state: "outage", worst: "outage", detail: "No calls", started_at: iso(now - 50 * DAY), ended_at: iso(now - 49 * DAY), recovery_told: 1 });
  t.add("hd_status_told", { episode_id: 1001, team_id: TEAMS.it.id, created_at: iso(now - 2 * DAY) });
  t.add("hd_status_seen", { user_id: PEOPLE.agent.id, episode_id: 1001, shown_at: iso(now - 2 * DAY), dismissed_at: iso(now - 2 * DAY) });
  t.add("hd_status_incident_watch", { incident_id: 1001, service_id: 1002, created_by: by.id, created_at: iso(now - DAY) });
  t.add("hd_status_asks", { incident_id: 1001, user_id: by.id, dismissed_at: iso(now - DAY), created_at: iso(now - DAY) });

  // Devices, as an asset system handed them over before it was disconnected (nothing may call out): the
  // product then keeps the ones a ticket names, and of one that is gone not whose it was.
  const people = book.people.filter((p) => p.active);
  const models: [string, string][] = [["ThinkPad T14", "Laptops"], ["Latitude 5440", "Laptops"], ["Pixel 8", "Phones"], ["UltraSharp 27", "Monitors"]];
  for (let i = 0; i < 150; i++) {
    const [model, category] = models[i % 4];
    const gone = i % 50 === 49;
    const p = gone ? { email: "", name: "", department: "" } : people[i];
    t.add("hd_assets", { id: 1001 + i, provider: "snipeit", external_id: String(500 + i), tag: `BM-${10000 + i}`, serial: `SN${r.hex(8).toUpperCase()}`, name: `${model} ${i + 1}`, model, category, status_label: i % 15 ? "Deployed" : "In repair", status_kind: i % 15 ? "deployed" : "pending", assigned_email: p.email, assigned_name: p.name, location: p.department === "Production" ? "Werk Süd" : "Berlin", purchase_date: addDays(today, -200 - i * 8), warranty_end: addDays(today, 895 - i * 8), synced_at: iso(now - DAY), gone_at: gone ? iso(now - 20 * DAY) : null });
  }
  const devices = rest.filter((k) => k.row.category === "Hardware" && k.solved).slice(0, 150);
  t.add("hd_ticket_assets", ...t.of("hd_assets").map((a, i) => {
    const k = devices[i % devices.length];
    return { ticket_id: k.id, asset_id: a.id, linked_by: k.assignee, linked_by_name: book.person(k.assignee!).name, linked_at: iso(k.created) };
  }));
  t.add("hd_asset_maintenance_log", { ticket_id: devices[0].id, asset_id: 1001, solved_at: iso(devices[0].solved!), claimed_by: devices[0].assignee, claimed_at: iso(devices[0].solved!), record_id: "77" });

  // A phone call, and a voicemail that no longer counts as an answer.
  const called = rest.filter((k) => k.status === "pending" && k.assignee);
  const noted = (k: Ticket, body: string, more: Row) => book.say(k.id, k.first!, { id: k.assignee, name: book.person(k.assignee!).name }, "internal", body, { contact_at: iso(k.first!), ...more });
  noted(called[0], "Talked it through on the phone.", { contact: "call" });
  noted(called[1], "Left a message.", { contact: "voicemail", contact_until: iso(called[1].first! + DAY), contact_lapsed_at: iso(called[1].first! + DAY) });

  // Small records the desk keeps.
  const open = rest.filter((k) => k.status === "open" && k.assignee);
  t.add("hd_reply_drafts", { id: 1001, ticket_id: TICKETS.spanish, created_by: PEOPLE.agent.id, body: "Hola, ya está corregido.", created_at: iso(now - DAY) }, { id: 1002, ticket_id: open[0].id, created_by: PEOPLE.agent.id, source: "mcp", body: "An older draft.", created_at: iso(now - 9 * DAY), discarded_at: iso(now - 8 * DAY) });
  t.add("hd_message_send_ids", { user_id: PEOPLE.agent.id, ticket_id: open[0].id, client_send_id: "sample-send-000001", created_at: iso(now - HOUR) });
  t.add("hd_request_sorted", { ticket_id: TICKETS.portal, contact_id: PORTAL_CUSTOMER.id, at: iso(now - 20 * DAY), before: { status: "pending" } });
  t.add("hd_workflow_desk_starts", { user_id: 1017, client_start_id: "sample-start-000001", ticket_id: TICKETS.workflow, created_at: iso(now - HOUR) });
  t.add("hd_workflow_start_ids", { user_id: PEOPLE.agent.id, ticket_id: TICKETS.stopped, client_start_id: "sample-start-000002", request_ticket_id: TICKETS.stopped, mode: "this", created_at: iso(now - HOUR) });
  t.add("hd_desk_seen", { user_id: PEOPLE.agent.id, item: "sample", seen_at: iso(now - 90 * DAY) });
  t.add("hd_portal_notice_tickets", { notice_id: 1002, ticket_id: rest.find((k) => k.team === "customers" && k.solved)!.id });
  for (let i = 0; i < 12; i++) t.add("hd_portal_ai_usage", { id: 1001 + i, at: iso(now - i * 5 * DAY), cost_usd: 0.01, reserved: false, helpful: i % 3 ? true : null });
  // What the schedules opened before they were paused.
  rest.filter((k) => k.team === "facilities" && k.row.source === "desk" && k.solved).slice(0, 12).forEach((k) => {
    Object.assign(k.row, { source: "recurring", subject: "Water the plants 🌿", source_ref: { recurring_id: 1004 } });
    t.add("hd_recurring_runs", { recurring_id: 1004, occurrence_key: `${dayOf(k.created, COMPANY.timezone)}#${k.id}`, ticket_id: k.id, created_at: iso(k.created) });
  });
}
