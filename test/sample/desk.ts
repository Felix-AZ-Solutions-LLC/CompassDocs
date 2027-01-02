// The sample company's helpdesk as it is set up: 5 teams with 12 agents and
// every way of sharing tickets out, two offices' hours, targets, forms,
// fields, workflows, checklists, rules, schedules and saved replies. The
// tickets are in tickets.ts.

import { AGENT_IDS, COMPANY, DOCUMENTS, PEOPLE, SIZE, SPACES, TEAMS } from "./company";
import { DAY, HOUR, OfficeClock, addDays, dayOf, ids, iso, type Office, type Row, type Tables } from "./kit";
import { GROUPS } from "./people";
import { ISSUES } from "./words";

export type TeamKey = keyof typeof TEAMS;
export type Priority = "urgent" | "high" | "normal" | "low";

// --- Hours and targets --------------------------------------------------------------------------

const AUSTIN = "America/Chicago";
const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** Berlin closes early on Fridays and for lunch; Austin opens when Berlin's afternoon is half over. */
function offices(now: number): { berlin: Office; austin: Office } {
  const day = [[480, 750], [780, 1020]] as const;
  const outing = addDays(dayOf(now, COMPANY.timezone), -100);
  return {
    berlin: {
      zone: COMPANY.timezone,
      week: [[], day, day, day, day, [[480, 900]], []],
      holidays: [
        { date: "01-01", name: "Neujahr" }, { date: "05-01", name: "Tag der Arbeit" }, { date: "10-03", name: "Tag der Deutschen Einheit" }, { date: "12-25", name: "1. Weihnachtstag" }, { date: "12-26", name: "2. Weihnachtstag" },
        { date: "12-24", name: "Heiligabend", from: 720 }, { date: "12-31", name: "Silvester", from: 720 }, { date: outing, name: "Betriebsausflug" },
      ],
    },
    austin: {
      zone: AUSTIN,
      week: [[], ...Array.from({ length: 5 }, () => [[540, 1020]] as const), []],
      holidays: [{ date: "01-01", name: "New Year’s Day" }, { date: "07-04", name: "Independence Day" }, { date: "12-25", name: "Christmas Day" }, { date: addDays(outing, 30), name: "Inventory day", from: 780 }],
    },
  };
}

/** Minutes to the first reply and to the solution, by priority. */
export const TARGETS: Record<Priority, { first: number; resolve: number }> = { urgent: { first: 60, resolve: 480 }, high: { first: 240, resolve: 960 }, normal: { first: 480, resolve: 2400 }, low: { first: 960, resolve: 4800 } };
/** Customer care's own. Its urgent ones count around the clock. */
export const CUSTOMER_TARGETS: Partial<Record<Priority, { first: number; resolve: number; always?: true }>> = { urgent: { first: 60, resolve: 1440, always: true }, high: { first: 120, resolve: 720 } };

export interface Desk {
  /** Each team's office clock, over everything that happens in the sample. */
  hours: Record<TeamKey, OfficeClock>;
  /** Who answers in each team, the people with open tickets among them. */
  members: Record<TeamKey, number[]>;
  /** Request types by slug. */
  types: ReadonlyMap<string, number>;
  workflow: Row[];
  checklist: { key: string; title: string; section: string; required?: boolean; team_id?: number }[];
}

const A = { it: [1013, 1014, 1016, 1011, 1015], people: [1017, 1012], facilities: [1018, 1019], customers: [1020, 1021, 1014], service: [1022, 1019, 1016] };

// --- The 16 steps ----------------------------------------------------------------------------------

/** "New starter": an approval, tasks as tickets and as lines, steps side by side, waits, messages and a finish. */
export const STEPS: Row[] = [
  { key: "approve", kind: "approval", title: "Manager agrees", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 48, stage: "before" },
  { key: "contract", kind: "task", title: "Write the contract", team_id: TEAMS.people.id, due: { field: "start", offset_days: -20 }, where: "ticket", stage: "before", outputs: [{ key: "signed", label: "Signed on", type: "date", required: true }] },
  { key: "payroll", kind: "task", title: "Add to payroll", team_id: TEAMS.people.id, due: { field: "start", offset_days: -10 }, where: "line", stage: "before" },
  { key: "account", kind: "task", title: "Make the account", team_id: TEAMS.it.id, due: { field: "start", offset_days: -5 }, where: "ticket", stage: "before", outputs: [{ key: "username", label: "User name", type: "text", required: true }] },
  { key: "tell_account", kind: "notify", title: "Tell the requester the account is ready", to: "requester", message: "The account for {{answers.name}} is ready.", stage: "before" },
  {
    key: "equipment", kind: "parallel", title: "Things to hand over", stage: "week",
    steps: [
      { key: "laptop", kind: "task", title: "Set up the laptop", team_id: TEAMS.it.id, due: { field: "start", offset_days: -2 }, where: "ticket" },
      { key: "phone", kind: "task", title: "Set up the phone", team_id: TEAMS.it.id, due: { field: "start", offset_days: -2 }, where: "line" },
      { key: "badge", kind: "task", title: "Print the badge", team_id: TEAMS.facilities.id, due: { field: "start", offset_days: -1 }, where: "line" },
      { key: "desk", kind: "task", title: "Schreibtisch vorbereiten", team_id: TEAMS.facilities.id, due: { field: "start", offset_days: -1 }, where: "ticket" },
    ],
  },
  { key: "wait_start", kind: "wait", title: "Wait for the first day", until: { field: "start" }, stage: "week" },
  { key: "welcome", kind: "task", title: "Welcome and tour", team_id: TEAMS.people.id, due: { field: "start" }, where: "line", stage: "week" },
  { key: "safety", kind: "task", title: "Sicherheitsunterweisung", team_id: TEAMS.facilities.id, due: { field: "start", offset_days: 3 }, where: "line", stage: "week", when: { match: "all", rules: [{ source: "answer", field: "place", op: "equals", value: "werk" }] } },
  { key: "access", kind: "task", title: "Check every access", team_id: TEAMS.it.id, due: { field: "start", offset_days: 5 }, where: "line", stage: "after" },
  { key: "wait_month", kind: "wait", title: "A month later", until: { after_hours: 720 }, stage: "after" },
  { key: "talk", kind: "task", title: "Talk after the first month", team_id: TEAMS.people.id, due: { after_hours: 120 }, where: "line", stage: "after" },
  { key: "finish", kind: "finish", title: "All done", csat: true, stage: "after" },
];
const STAGES = [{ key: "before", title: "Before the first day" }, { key: "week", title: "The first week" }, { key: "after", title: "Afterwards" }];
/** "New laptop": approve, hand over, done. */
export const SHORT_STEPS: Row[] = [
  { key: "approve", kind: "approval", title: "Manager agrees", approver: { kind: "manager" }, on_decline: "close", remind_after_hours: 48 },
  { key: "order", kind: "task", title: "Order and set up", team_id: TEAMS.it.id, due: { after_hours: 480 } },
  { key: "finish", kind: "finish", title: "Done", csat: true },
];

export const FORMS = { starter: 1001, laptop: 1002, repair: 1007, question: 1008 } as const;

/** The 40 items of "Moving a test bench", in five sections. */
function checklist(): Desk["checklist"] {
  const sections: [string, string[]][] = [
    ["Plan", ["Agree the date with production", "Book the crane", "Tell the neighbors about the noise", "Maße der neuen Fläche prüfen", "Check the floor load", "Order the new cables", "Print the wiring plan", "Name a person for questions"]],
    ["Before the move", ["Finish open measurements", "Back up the settings", "Strom abschalten lassen", "Drain the cooling water", "Label every cable", "Take photos from all sides", "Remove the sensors", "Pack the sensors"]],
    ["The move", ["Close the corridor", "Fit the lifting straps", "Lift and place the bench", "Waagerecht ausrichten", "Bolt it to the floor", "Carry the cabinet", "Carry the pump", "Open the corridor"]],
    ["Starting again", ["Connect power", "Connect the cooling water", "Connect the network", "Fit the sensors", "Restore the settings", "Referenzmessung durchführen", "Compare with the last values", "Sign the report"]],
    ["Afterwards", ["Update the room plan", "Update the asset list", "Alte Fläche reinigen", "Return the straps", "Throw away the packing", "Tell everyone it works again", "Archive the photos", "Write down what we learned"]],
  ];
  const teams = [TEAMS.service.id, TEAMS.facilities.id, null, TEAMS.it.id];
  return sections.flatMap(([section, titles], s) => titles.map((title, i) => ({ key: `i${s * 8 + i + 1}`, title, section, ...(i % 3 === 0 ? { required: true } : {}), ...(teams[i % 4] ? { team_id: teams[i % 4]! } : {}) })));
}

// --- Everything -----------------------------------------------------------------------------------

export function addDesk(t: Tables, now: number): Desk {
  const made = iso(now - 560 * DAY);
  const at = { created_at: made, updated_at: made };
  const by = PEOPLE.deskAdmin.id;
  const all = offices(now);
  const teamKeys = Object.keys(TEAMS) as TeamKey[];

  // Settings of the workspace and of the desk.
  const setting = (key: string, value: unknown) => t.add("settings", { key, value: typeof value === "string" ? value : JSON.stringify(value) });
  setting("company_name", COMPANY.name);
  setting("timezone", COMPANY.timezone);
  setting("nested_pages_enabled", "1");
  setting("backlinks_enabled", "1");
  setting("trash_retention_days", "0");
  setting("backup_frequency", "off");
  setting("public_site_enabled", "1");
  setting("helpdesk_portal", { enabled: true, types: [{ id: FORMS.repair, team_id: null }, { id: FORMS.question, team_id: null }] });
  setting("helpdesk_portal_hc", { enabled: true, from_spaces: true, spaces: [SPACES.help.id] });
  setting("helpdesk_settings", { timezone: COMPANY.timezone, days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00", holidays: [], outside_senders: false, csat_enabled: true, setup_steps_done: ["teams", "hours", "email", "forms", "csat"], email_from_name: "Brightmoor helpdesk", setup_complete: true });

  // Two offices' hours, closed days with and without a year, and targets.
  const sets: [number, string, Office][] = [[1001, "Berlin", all.berlin], [1002, "Austin", all.austin]];
  const holiday = ids();
  for (const [id, name, office] of sets) {
    t.add("hd_calendars", { id, name: `${name} office`, timezone: office.zone, schedule: office.week.map((d) => d.map(([a, b]) => ({ start: clock(a), end: clock(b) }))), is_default: id === 1001 ? 1 : 0, ...at });
    t.add("hd_holiday_sets", { id, name: `${name} holidays`, description: "" });
    t.add("hd_calendar_holiday_sets", { calendar_id: id, set_id: id });
    for (const h of office.holidays) t.add("hd_holidays", { id: holiday(), set_id: id, date: h.date.length === 5 ? `2024-${h.date}` : h.date, name: h.name, recurring_yearly: h.date.length === 5 ? 1 : 0, ...(h.from ? { closed_from: clock(h.from) } : {}) });
  }
  t.add("hd_teams"); // before what belongs to them
  const policy = ids();
  for (const [priority, v] of Object.entries(TARGETS)) t.add("hd_sla_policies", { id: policy(), name: priority, priority, first_reply_minutes: v.first, resolve_minutes: v.resolve, business_hours: 1 });
  for (const [priority, v] of Object.entries(CUSTOMER_TARGETS)) t.add("hd_team_sla_targets", { team_id: TEAMS.customers.id, priority, first_reply_minutes: v.first, resolve_minutes: v.resolve, business_hours: v.always ? 0 : 1, updated_by: by, updated_at: made });

  // Teams, and how each shares its tickets out.
  const looks: Record<TeamKey, { icon: string; description: string; mode: string; more?: Row }> = {
    it: { icon: "laptop", description: "Computers, accounts and the network", mode: "round_robin" },
    people: { icon: "users", description: "Contracts, leave and pay", mode: "manual" },
    facilities: { icon: "building", description: "Räume, Heizung, Schlüssel", mode: "load_balanced", more: { eligible: "available_or_away", max_open_per_agent: 60, reassign_when_away: 1, respect_shift: 0 } },
    customers: { icon: "lifebuoy", description: "Orders and questions from customers", mode: "round_robin", more: { sticky_requester: 1, unanswered_minutes: 480 } },
    service: { icon: "wrench", description: "Repairs and visits", mode: "manual" },
  };
  teamKeys.forEach((k, position) => {
    const { id, name } = TEAMS[k];
    t.add("hd_teams", { id, name, description: looks[k].description, icon: looks[k].icon, position, created_at: made, calendar_id: k === "customers" ? 1002 : null, ask_time_on_solve: k === "service" ? 1 : 0 });
    t.add("hd_team_assignment", { team_id: id, mode: looks[k].mode, updated_by: by, updated_at: made, ...looks[k].more });
    t.add("hd_team_members", ...A[k].map((user_id, i) => ({ team_id: id, user_id, role: i ? "agent" : "lead" })));
    if (looks[k].mode !== "manual") t.add("hd_assignment_cursor", { team_id: id, last_user_id: A[k][0], updated_at: iso(now - DAY) });
  });
  t.add("hd_assignment_members", { team_id: TEAMS.customers.id, user_id: 1020, weight: 3, updated_at: made }, { team_id: TEAMS.customers.id, user_id: 1014, weight: 1, paused: 1, updated_at: made });
  const roles: Record<number, string> = { 1011: "admin", 1012: "manager", 1013: "team_lead", 1015: "newbie", 1018: "team_lead", 1022: "team_lead" };
  t.add("hd_agent_roles", ...AGENT_IDS.map((user_id) => ({ user_id, role: roles[user_id] ?? "agent", assigned_by: by, assigned_at: made })));
  t.add("hd_agent_prefs", ...AGENT_IDS.map((user_id) => ({ user_id, availability: user_id === PEOPLE.away.id ? "away" : user_id === 1021 ? "offline" : "available", updated_at: iso(now - 2 * DAY) })));
  t.add("hd_skills", { id: 1001, name: "Calibration", position: 0, created_by: by, created_at: made }, { id: 1002, name: "Macs", position: 1, created_by: by, created_at: made });
  t.add("hd_agent_skills", { user_id: 1022, skill_id: 1001 }, { user_id: 1019, skill_id: 1001 }, { user_id: 1014, skill_id: 1002 });
  t.add("hd_languages", ...["de", "es"].map((code) => ({ code, created_by: by, created_at: made })));
  t.add("hd_agent_languages", ...[[1013, "de"], [1016, "de"], [1015, "es"], [1020, "es"], [1018, "de"], [1022, "de"]].map(([user_id, code]) => ({ user_id, code })));
  // On call for field service: three people, a week each, some weeks ahead.
  const today = dayOf(now, COMPANY.timezone);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const turn = [1022, 1019, 1016];
  t.add("hd_on_call_rotation", { team_id: TEAMS.service.id, user_ids: turn, length_days: 7, handover_time: "09:00", timezone: COMPANY.timezone, starts_on: addDays(monday, -21), updated_by: by, updated_at: made });
  // Somebody swapped one of the weeks.
  const week = Date.parse(`${addDays(monday, 14)}T08:00:00Z`);
  t.add("hd_on_call", { id: 1001, team_id: TEAMS.service.id, user_id: 1019, starts_at: iso(week), ends_at: iso(week + 7 * DAY), source: "override", created_by: by, created_at: iso(now - 5 * DAY) });

  const { types, categories } = addForms(t, by, at);
  const list = checklist();
  t.add("hd_checklist_templates", { id: 1001, name: "Moving a test bench", items: list, created_by: by, ...at }, { id: 1002, name: "Laptop back", items: [{ key: "a", title: "Wipe the disk", required: true, team_id: TEAMS.it.id }, { key: "b", title: "Put it on the shelf" }], request_type_ids: [], created_by: by, ...at });
  t.add(
    "hd_workflows",
    { id: 1001, slug: "new-starter", title: "New starter", description: "From the signature to the end of the first month.", definition: { trigger: { request_type_id: FORMS.starter }, stages: STAGES, show_steps: true, steps: STEPS }, published: 1, version: 3, start_by: "groups", ...at },
    { id: 1002, slug: "new-laptop", title: "New laptop", definition: { trigger: { request_type_id: FORMS.laptop }, steps: SHORT_STEPS }, published: 1, version: 1, ...at },
    { id: 1003, slug: "leaving", title: "Someone leaves", definition: { trigger: {}, steps: [] }, draft: { trigger: {}, steps: SHORT_STEPS }, published: 0, version: 1, ...at }
  );
  t.add("hd_workflow_start_groups", { workflow_id: 1001, group_id: GROUPS.department("People") });

  addReplies(t, by, at, now);
  addRules(t, by, at, now, categories);
  addSchedules(t, by, at, now);
  addPortal(t, by, now);
  const open = (o: Office) => new OfficeClock(o, now - 600 * DAY, now + 400 * DAY);
  const berlin = open(all.berlin);
  return { hours: { it: berlin, people: berlin, facilities: berlin, service: berlin, customers: open(all.austin) }, members: A, types, workflow: STEPS, checklist: list };
}

function addForms(t: Tables, by: number, at: Row): { types: Map<string, number>; categories: string[] } {
  // Categories and sub-categories: what the tickets use, and one that was put away.
  const id = ids();
  const names = [...new Set(ISSUES.map((i) => i.category))];
  names.forEach((name, position) => {
    const parent = id();
    t.add("hd_categories", { id: parent, name, position, created_by: by, ...at });
    [...new Set(ISSUES.filter((i) => i.category === name).map((i) => i.sub))].forEach((sub, n) => t.add("hd_categories", { id: id(), parent_id: parent, name: sub, position: n, created_by: by, ...at }));
  });
  t.add("hd_categories", { id: id(), name: "Fax", position: 99, archived_at: at.created_at, created_by: by, ...at });

  const o = (...list: string[]) => list.map((v) => ({ value: v.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label: v }));
  const why = { key: "why", label: "Why do you need it?", type: "textarea", required: true };
  const forms: [slug: string, title: string, icon: string, team: TeamKey, category: string, sub: string, form: Row[], more?: Row][] = [
    ["new-starter", "New starter", "user-plus", "people", "Joining and leaving", "", [{ key: "name", label: "Name", type: "text", required: true }, { key: "start", label: "First day", type: "date", required: true }, { key: "manager", label: "Manager", type: "user", required: true }, { key: "place", label: "Where", type: "select", options: [{ value: "berlin", label: "Berlin" }, { value: "werk", label: "Werk Süd" }, { value: "austin", label: "Austin" }], required: true }, { key: "laptop", label: "Needs a laptop", type: "checkbox" }], { workflow_id: 1001, eta_label: "Two weeks" }],
    ["new-laptop", "New laptop", "laptop", "it", "Hardware", "Laptop", [{ key: "model", label: "Which one", type: "choice", options: o("Light", "Large", "Workstation"), required: true }, why], { workflow_id: 1002, eta_label: "A week" }],
    ["access", "Access to something", "key-round", "it", "Accounts", "Access", [{ key: "what", label: "What do you need to open?", type: "text", required: true }, { key: "until", label: "Until when", type: "date", help: "Leave it empty if you always need it." }]],
    ["leave", "Leave and holidays", "coffee", "people", "Leave", "Holiday", [{ key: "from", label: "From", type: "date", required: true }, { key: "days", label: "Days", type: "number", required: true }]],
    ["badge", "Badge or key", "key", "facilities", "Keys and badges", "Badge", [{ key: "kind", label: "What happened", type: "select", options: o("Lost", "Broken", "New"), required: true }]],
    ["room-event", "Room with setup", "flag", "facilities", "Building", "Room", [{ key: "start", label: "From", type: "datetime", required: true }, { key: "end", label: "To", type: "datetime" }, { key: "room", label: "Room", type: "select", options: o("Löwe", "Panda", "Hall 3"), required: true }, { key: "people", label: "People", type: "number" }], { calendar: { enabled: true, start_field: "start", end_field: "end", place_field: "room", lead_minutes: 60 } }],
    ["repair", "Repair or calibration", "wrench", "service", "Repairs", "Sensor", [{ key: "serial", label: "Serial number", type: "text", required: true, help: "On the back, with the dashes." }, { key: "fault", label: "What is wrong", type: "textarea" }]],
    ["question", "Ask a question", "help", "customers", "Products", "Question", [], {}],
    ["fax", "Fax line", "printer", "it", "Hardware", "", [], { active: 0 }],
  ];
  const types = new Map<string, number>();
  forms.forEach(([slug, title, icon, team, category, subcategory, form, more], i) => {
    types.set(slug, 1001 + i);
    t.add("hd_request_types", { id: 1001 + i, slug, title, description: `${title}: tell us what you need.`, icon, team_id: TEAMS[team].id, category, subcategory, form, position: i, visibility: slug === "new-starter" ? "groups" : "all", ...at, ...more });
  });
  t.add("hd_request_type_groups", ...["People", "Production", "IT"].map((d) => ({ request_type_id: FORMS.starter, group_id: GROUPS.department(d) })));
  t.add("hd_request_types_gone", { request_type_id: 1900, title: "Company bicycle", form: [] });

  // A field of each kind, for every team or for one.
  const fields: [key: string, label: string, type: string, more?: Row][] = [
    ["cost_center", "Cost center", "text", { visibility: "public" }], ["serial_no", "Serial number", "text", { all_teams: 0, team_ids: [TEAMS.service.id] }], ["hours_spent", "Hours on site", "number", { all_teams: 0, team_ids: [TEAMS.service.id] }],
    ["visit_on", "Visit on", "date"], ["cause", "Cause", "select", { options: o("Wear", "Wrong use", "Unknown") }], ["warranty", "Under warranty", "checkbox"], ["helper", "Who helped", "user"],
  ];
  fields.forEach(([key, label, type, more], i) => t.add("hd_custom_fields", { id: 1001 + i, key, label, type, position: i, created_by: by, ...at, ...more }));
  t.add("hd_solve_requirement_sets", { id: 1001, name: "Repairs", enabled: 1, team_ids: [TEAMS.service.id], ticket_fields: ["category"], fields: [{ key: "repaired", label: "What was done", type: "text", required: true }], created_by: by, ...at });
  return { types, categories: names };
}

function addReplies(t: Tables, by: number, at: Row, now: number): void {
  const saved: [string, string, string, Row?][] = [
    ["Thanks, on it", "Hello {{requester.first_name}},\n\nthank you for writing. We are looking into #{{ticket.number}} and will get back to you today.", "Greetings"],
    ["Danke für Ihre Nachricht", "Guten Tag {{requester.first_name}},\n\nvielen Dank für Ihre Nachricht. Wir melden uns heute noch.", "Greetings"],
    ["Gracias por escribir", "Hola {{requester.first_name}}:\n\ngracias por escribir. Te respondemos hoy mismo.", "Greetings"],
    ["Reset your password", "1. Open the sign-in page.\n2. Choose **Forgot password**.\n3. Follow the link in the email.", "IT", { team_id: TEAMS.it.id }],
    ["Where to send a repair", "Please send the sensor to: Brightmoor Instruments, Werk Süd, Tor 2.", "Service", { team_id: TEAMS.service.id }],
    ["My sign-off", "Schöne Grüße\nSam", "", { owner_id: PEOPLE.agent.id, desk_department_id: null }],
  ];
  saved.forEach(([title, body, folder, more], i) => t.add("hd_canned_responses", { id: 1001 + i, title, body, folder, created_by: by, ...at, ...more }));
  for (let i = 0; i < 40; i++) t.add("hd_canned_uses", { id: 1001 + i, canned_id: 1001 + (i % 5), user_id: AGENT_IDS[i % AGENT_IDS.length], used_at: iso(now - (1 + i) * 12 * HOUR) });
  const macros: [string, string, Row, Row?][] = [
    ["Ask for the serial number", "Could you send us the serial number, please?", { status: "pending", tags_add: ["needs-serial"] }],
    ["Hand to field service", "", { team_id: TEAMS.service.id, priority: "high" }],
    ["Gelöst, danke", "Das sollte jetzt wieder funktionieren. Melden Sie sich gern, falls nicht.", { status: "solved" }],
    ["Laptop back", "", { checklist_ids: [1002], tags_add: ["return"] }, { team_id: TEAMS.it.id }],
    ["Sam’s quick one", "On my way!", { status: "open" }, { owner_id: PEOPLE.agent.id, desk_department_id: null }],
  ];
  macros.forEach(([title, body, actions, more], i) => t.add("hd_macros", { id: 1001 + i, title, body, actions, created_by: by, ...at, ...more }));
  t.add(
    "hd_saved_views",
    { id: 1001, name: "Urgent and open", team_id: TEAMS.it.id, filters: { priority: "urgent", status: "open" }, position: 0, ...at },
    { id: 1002, name: "Waiting too long", owner_id: PEOPLE.agent.id, filters: { status: "pending", assignee: "me" }, position: 0, ...at }
  );
}

/** SIZE.rules rules, one on every event and with every kind of action. They answer to what happens from now on. */
function addRules(t: Tables, by: number, at: Row, now: number, categories: string[]): void {
  const it = TEAMS.it.id;
  const more = (field: string, op: string, value?: string | string[]) => ({ more: [{ field, op, ...(value === undefined ? {} : { value }) }] });
  const quiet = (waiting_for: string, days: number) => ({ quiet: { waiting_for, amount: days, unit: "days", working: true } });
  // No ticket of the sample has this tag: a rule about old, quiet tickets has nothing to start on.
  const marked = more("tags", "in", ["rule-check"]);
  const rules: [name: string, event: string, conditions: Row, actions: Row, off?: true][] = [
    ["Urgent words", "ticket_created", { subject_contains: ["urgent", "dringend", "urgente"] }, { priority: "high" }],
    ["Printers", "ticket_created", { keywords: ["printer", "drucker"] }, { tags_add: ["printer"], category: "Hardware", subcategory: "Printer" }],
    ["Locked out", "ticket_created", { subject_contains: ["locked out"] }, { team_id: it, category: "Accounts", subcategory: "Password" }],
    ["Repairs to field service", "ticket_created", { categories: ["Repairs"] }, { team_id: TEAMS.service.id }],
    ["Managing director", "ticket_created", more("requester_department", "equals", "Leadership"), { priority: "high", notify: "team" }],
    ["Evening requests", "ticket_created", more("hours", "equals", "closed"), { internal_note: "Came in outside office hours." }],
    ["Room requests", "ticket_created", { categories: ["Building"] }, { tags_add: ["building"] }],
    ["Out of office replies", "ticket_created", { subject_contains: ["out of office", "abwesenheit"] }, { stop: true }],
    ["Serial number in the text", "ticket_created", { body_pattern: { pattern: "PX-40-\\d{4}" } }, { copy_values: [{ from: "body", pattern: "(PX-40-\\d{4})", field_key: "serial_no" }] }],
    ["Lab first", "ticket_created", { match: "any", body_contains: ["the lab"], priorities: ["urgent"] }, { give: "on_call", team_id: TEAMS.service.id }],
    ["VPN", "ticket_created", { body_contains: ["vpn"] }, { team_id: it, give: "load_balanced" }],
    ["Checklist for returns", "ticket_created", { subject_contains: ["return laptop"] }, { checklist_ids: [1002] }],
    ["Newsletter noise", "ticket_created", { subject_contains: ["unsubscribe"] }, { status: "closed" }, true],
    ["Went urgent", "ticket_updated", { priorities: ["urgent"] }, { notify: "team" }],
    ["Solved by hand-over", "ticket_updated", more("status", "in", ["solved"]), { tags_add: ["done"] }, true],
    ["No owner yet", "ticket_updated", more("owner", "is_empty"), { give: "team" }, true],
    ["Customer wrote again", "requester_message", { team_ids: [TEAMS.customers.id] }, { notify: "assignee" }],
    ["Thanks only", "requester_message", { body_contains: ["thank you, solved"] }, { status: "solved" }, true],
    ["Nearly late", "sla_nearing", {}, { notify: "assignee" }],
    ["Nearly late, urgent", "sla_nearing", { priorities: ["urgent"] }, { notify: { user_id: PEOPLE.lead.id } }],
    ["Late", "sla_breached", {}, { priority: "high", notify: "team" }],
    ["Late repairs", "sla_breached", { team_ids: [TEAMS.service.id] }, { internal_note: "Past its time. Please call the customer." }],
    ["Nobody answered", "ticket_quiet", { ...quiet("us", 2), ...marked }, { priority: "high" }],
    ["Close what went quiet", "ticket_quiet", { ...quiet("requester", 10), ...marked }, { macro_id: 1003 }],
    ["Long silence", "ticket_quiet", { ...quiet("anyone", 30), ...marked }, { internal_note: "Nobody has written for a month." }, true],
  ];
  if (rules.length !== SIZE.rules || !categories.includes("Repairs")) throw new Error("The sample's rules and company.ts disagree.");
  rules.forEach(([name, event, conditions, actions, off], position) =>
    t.add("hd_automations", { id: 1001 + position, name, event, conditions, actions, active: off ? 0 : 1, position, ...at, ...(event === "ticket_quiet" ? { quiet_from: iso(now) } : {}) })
  );
  Object.assign(t.of("hd_automations")[12], { published: 0, draft_by: by, draft_by_name: PEOPLE.deskAdmin.name, draft_at: iso(now - 3 * DAY), draft_via: "mcp" });

  // Who gets a new ticket: each way there is, one rule each.
  const when = (field: string, op: string, value?: string | string[]) => ({ match: "all", rules: [{ field, op, ...(value === undefined ? {} : { value }) }] });
  const ways: [string, Row, Row, Row?][] = [
    ["Spanish to someone who speaks it", when("language", "equals", "es"), { assign: "skills", skills: { language: "es", skill_ids: [], fallback: "team" } }],
    ["Calibration", when("category", "equals", "Repairs"), { assign: "skills", team_id: TEAMS.service.id, skills: { language: null, skill_ids: [1001], fallback: "queue" } }],
    ["Visits to whoever is on call", when("category", "equals", "On-site visits"), { assign: "on_call", team_id: TEAMS.service.id }],
    ["Payroll to one person", when("category", "equals", "Payroll"), { assign: "user", user_id: 1017 }],
    ["Keys in turn", when("category", "equals", "Keys and badges"), { assign: "round_robin_in_team", team_id: TEAMS.facilities.id }],
    ["Network to the least busy", when("category", "equals", "Network"), { assign: "load_balanced_in_team", team_id: it }],
    ["Products as the team does it", when("category", "equals", "Products"), { assign: "team_mode" }],
    ["Leave these for the lead", when("tags", "in", ["for-the-lead"]), { assign: "leave_unassigned" }, { enabled: 0 }],
  ];
  ways.forEach(([name, conditions, action, extra], position) => t.add("hd_assignment_rules", { id: 1001 + position, name, position, conditions, action, created_by: by, ...at, ...extra }));
}

/** Tickets that open by themselves: paused, or next due so far ahead that no check lives to see it. */
function addSchedules(t: Tables, by: number, at: Row, now: number): void {
  const list: [string, TeamKey, Row, number, Row?][] = [
    ["Check the fire extinguishers", "facilities", { kind: "monthly", mode: "day", day: 1, months: [1, 4, 7, 10], time: "08:00" }, 0],
    ["Backup: Wiederherstellung testen", "it", { kind: "weekly", days: [1], time: "09:00" }, 0],
    ["Yearly calibration of the reference sensors", "service", { kind: "monthly", mode: "nth_weekday", nth: 2, weekday: 2, months: [3], time: "08:00" }, 400, { checklist_ids: [1002] }],
    ["Water the plants 🌿", "facilities", { kind: "interval", unit: "weeks", every: 2, start: dayOf(now, COMPANY.timezone), time: "10:00" }, 0],
  ];
  list.forEach(([subject, team, pattern, inDays, more], i) => {
    const next = inDays ? now + inDays * DAY : null;
    t.add("hd_recurring", { id: 1001 + i, team_id: TEAMS[team].id, subject, body: "Please do this and note the result here.", pattern, timezone: COMPANY.timezone, enabled: inDays ? 1 : 0, next_run_at: next && iso(next), next_key: next && dayOf(next, COMPANY.timezone), created_by: by, ...at, ...more });
  });
  t.add("hd_dashboards", { id: 1001, name: "This week", owner_id: PEOPLE.deskManager.id, visibility: "everyone", layout: { widgets: [] }, position: 1, ...at });
  t.add("hd_report_schedules", { id: 1001, dashboard_id: 1001, created_by: PEOPLE.deskManager.id, recipients: { teams: [], users: [PEOPLE.deskManager.id] }, enabled: 0, ...at });
  t.add("hd_deleted_settings", { id: 1001, kind: "macro", item_id: 900, title: "Old greeting", data: { title: "Old greeting", body: "Dear all", actions: {} }, deleted_by: by, deleted_by_name: PEOPLE.deskAdmin.name, deleted_at: iso(now - 3 * DAY) });
  t.add("hd_calendar_feeds", { id: 1001, owner_id: PEOPLE.agent.id, token_hash: "sample-not-a-hash", last4: "0000", created_at: iso(now - 90 * DAY), revoked_at: iso(now - 60 * DAY), revoked_by_name: PEOPLE.deskAdmin.name });
  t.add("hd_notify_prefs", { user_id: PEOPLE.agent.id, prefs: {}, updated_at: iso(now - 90 * DAY) });
  t.add("hd_calendar_prefs", { user_id: PEOPLE.agent.id, prefs: {}, updated_at: iso(now - 90 * DAY) });
  t.add("hd_desk_look", { user_id: PEOPLE.lead.id, updated_at: iso(now - 90 * DAY) });
  t.add("hd_team_status_services", { team_id: TEAMS.it.id, service_id: 1002, popup_level: "outage", added_by: by, created_at: iso(now - 90 * DAY) });
}

/** The help center's readers, and the notices on the portal. */
function addPortal(t: Tables, by: number, now: number): void {
  t.add(
    "hd_portal_notices",
    { id: 1001, kind: "info", title: "Certificates can now be ordered online", body: "See the help article.", link: `/help/${SPACES.help.slug}`, starts_at: iso(now - 20 * DAY), created_by: by, created_at: iso(now - 20 * DAY), updated_at: iso(now - 20 * DAY) },
    { id: 1002, kind: "incident", title: "Deliveries are a day late", starts_at: iso(now - 60 * DAY), ended_at: iso(now - 58 * DAY), created_by: by, created_at: iso(now - 60 * DAY), updated_at: iso(now - 58 * DAY) }
  );
  for (let i = 0; i < 60; i++) {
    const day = addDays(dayOf(now, COMPANY.timezone), -i);
    t.add("hd_hc_article_views", { document_id: DOCUMENTS.everyBlock, day, views: 3 + (i % 9) });
    if (i % 3 === 0) t.add("hd_hc_article_feedback", { document_id: DOCUMENTS.everyBlock, day, yes: 2, no: i % 2 });
    t.add("hd_hc_searches", { id: 1001 + i, journey: `sample-journey-${i % 20}`, q: ["certificate", "fm-12 oil", "rücksendung", "garantía"][i % 4], results: i % 5, source: "home", at: iso(now - i * DAY) });
  }
  for (let i = 0; i < 20; i++) t.add("hd_hc_journeys", { id: `sample-journey-${i}`, started_at: iso(now - i * DAY - HOUR), last_at: iso(now - i * DAY), searched: true, opened: i % 4, submitted: i % 7 === 0 });
}
