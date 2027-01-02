// The sample company's 200 people: accounts with every role, a directory with
// a chain of managers, groups with leads, and what people set for themselves.

import { scryptSync } from "node:crypto";
import { AGENT_IDS, COMPANY, PASSWORD, PEOPLE, SIZE, SPACES } from "./company";
import { DAY, HOUR, Random, addDays, dayOf, ids, iso, type Tables } from "./kit";
import { FIRST, LAST, handle, type Lang } from "./words";

export interface Person {
  id: number;
  name: string;
  username: string;
  email: string;
  role: "viewer" | "editor" | "approver" | "admin";
  department: string;
  managerId: number | null;
  active: boolean;
  lang: Lang;
  joined: number;
}

/** Department → how many people, and who leads it. */
const DEPARTMENTS: [name: string, people: number, head: number][] = [
  ["Leadership", 6, 1006],
  ["Engineering", 44, 1007],
  ["Production", 60, 1002],
  ["Sales and customers", 26, 1008],
  ["People", 10, 1009],
  ["Finance", 10, 1010],
  ["Facilities", 14, 1023],
  ["IT", 30, 1024],
];
/** The people a check names, and the desk's agents, sit in fixed departments. */
const PLACED: Record<number, string> = {
  1001: "IT", 1002: "Production", 1003: "Engineering", 1004: "Production", 1005: "Sales and customers", 1006: "Leadership", 1007: "Engineering", 1008: "Sales and customers",
  1009: "People", 1010: "Finance", 1011: "IT", 1012: "IT", 1013: "IT", 1014: "IT", 1015: "IT", 1016: "IT", 1017: "People", 1018: "Facilities", 1019: "Facilities",
  1020: "Sales and customers", 1021: "Sales and customers", 1022: "Engineering", 1023: "Facilities", 1024: "IT",
};
const TITLES: Record<string, string[]> = {
  Leadership: ["Board member", "Assistant to the board"],
  Engineering: ["Design engineer", "Test engineer", "Firmware developer", "Technical writer"],
  Production: ["Assembler", "Machine operator", "Quality inspector", "Shift planner"],
  "Sales and customers": ["Account manager", "Customer adviser", "Sales assistant"],
  People: ["HR adviser", "Payroll clerk", "Recruiter"],
  Finance: ["Accountant", "Controller", "Buyer"],
  Facilities: ["Caretaker", "Electrician", "Receptionist"],
  IT: ["Systems engineer", "Support engineer", "Data analyst"],
};
/** The second time zone. */
const AUSTIN = "America/Chicago";

export const GROUPS = { all: 1001, wardens: 1010, council: 1011, department: (name: string) => 1002 + DEPARTMENTS.findIndex(([d]) => d === name) } as const;

export function addPeople(t: Tables, now: number, roleIds: ReadonlyMap<string, number>): Person[] {
  const r = new Random("people");
  const known = new Map<number, { username: string; name: string }>(Object.values(PEOPLE).map((p) => [p.id, p]));
  const taken = new Set(Object.values(PEOPLE).map((p) => handle(p.name)));
  const room = new Map(DEPARTMENTS.map(([d, n]) => [d, n]));
  for (const d of Object.values(PLACED)) room.set(d, room.get(d)! - 1);

  const people: Person[] = [];
  const leads = new Map<string, number[]>();
  for (let id = 1001; id < 1001 + SIZE.people; id++) {
    let name = known.get(id)?.name ?? "";
    while (!name) {
      const n = `${r.pick(FIRST)} ${r.pick(LAST)}`;
      if (!taken.has(handle(n))) name = n;
    }
    taken.add(handle(name));
    const department = PLACED[id] ?? [...room].find(([, n]) => n > 0)![0];
    if (!PLACED[id]) room.set(department, room.get(department)! - 1);
    const head = DEPARTMENTS.find(([d]) => d === department)![2];
    // Board ← head ← team lead ← everyone else: every eighth person placed leads the next seven.
    const own = leads.get(department) ?? [];
    let managerId: number | null = id === 1006 ? null : id === head ? 1006 : head;
    if (!PLACED[id] && department !== "Leadership") {
      const nth = people.filter((p) => p.department === department && !PLACED[p.id]).length;
      if (nth % 8 === 0) leads.set(department, [...own, id]);
      else managerId = own[own.length - 1];
    }
    const role = id === 1001 || id === 1024 || id === 1012 ? "admin" : id === 1002 || (id >= 1006 && id <= 1010) ? "approver" : id === 1003 ? "editor" : known.has(id) ? "viewer" : r.chance(0.18) ? "editor" : r.chance(0.04) ? "approver" : "viewer";
    people.push({
      id,
      name,
      username: known.get(id)?.username ?? handle(name),
      email: `${handle(name)}@${COMPANY.domain}`,
      role,
      department,
      managerId,
      active: id !== PEOPLE.disabled.id && id !== 1100 && id !== 1150,
      lang: AGENT_IDS.includes(id) ? "en" : r.chance(0.25) ? "de" : r.chance(0.12) ? "es" : "en",
      joined: now - r.int(20, 2400) * DAY,
    });
  }

  // One password for everyone, hashed once, with a fixed salt so that the same --now gives the same rows.
  const salt = "0f".repeat(16);
  const hash = `s2$${scryptSync(PASSWORD, salt, 64, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex")}`;
  const austin = (p: Person) => p.department === "Sales and customers" || p.id % 17 === 0;
  for (const p of people) {
    const title = p.id === 1006 ? "Managing director" : DEPARTMENTS.some(([, , h]) => h === p.id) ? `Head of ${p.department}` : leads.get(p.department)?.includes(p.id) ? "Team lead" : r.pick(TITLES[p.department]);
    t.add("directory_people", {
      id: p.id,
      source: "manual",
      name: p.name,
      title,
      department: p.department,
      email: p.email,
      phone: `+49 30 5550 ${p.id}`,
      mobile: r.chance(0.4) ? `+49 151 5550 ${p.id}` : "",
      office: austin(p) ? "Austin" : p.department === "Production" ? "Werk Süd" : "Berlin",
      hidden: p.active ? 0 : 1,
      created_at: iso(p.joined),
      updated_at: iso(p.joined),
      custom: p.id % 5 === 0 ? { cost_centre: `CC-${4000 + (p.id % 9) * 10}` } : {},
    });
    t.add("users", {
      id: p.id,
      username: p.username,
      email: p.email,
      name: p.name,
      password_hash: hash,
      password_salt: salt,
      role: p.role,
      status: p.active ? "active" : "disabled",
      auth_provider: "local",
      created_at: iso(p.joined),
      last_login_at: p.active && p.id % 23 ? iso(now - r.int(1, 20 * 24) * HOUR) : null,
      theme: r.pick(["system", "system", "light", "dark"]),
      timezone: p.id % 17 === 0 ? AUSTIN : "",
      browser_timezone: austin(p) ? AUSTIN : COMPANY.timezone,
      date_format: p.id % 11 === 0 ? "iso" : "auto",
      directory_person_id: p.id,
      newsletter_role: p.id === 1003 ? "contributor" : p.id === 1002 ? "approver" : "none",
    });
    if (p.managerId) t.add("directory_person_links", { person_id: p.id, field_key: "manager", target_id: p.managerId, source: "manual", created_at: iso(p.joined) });
  }
  t.add("directory_person_links", { person_id: 1006, field_key: "assistant", target_id: people.find((p) => p.department === "Leadership" && p.id > 1024)!.id, source: "manual", created_at: iso(now - 900 * DAY) });
  t.add("directory_fields", { id: 1001, key: "cost_centre", label: "Cost center", show_in_card: 1, sort: 40, created_at: iso(now - 700 * DAY) });
  t.add(
    "directory_corrections",
    { id: 1001, person_id: 1004, field: "phone", was: "+49 30 5550 1004", suggested: "+49 30 5550 7004", note: "I moved desks.", created_by: 1004, created_by_name: PEOPLE.viewer.name, created_at: iso(now - 3 * DAY) },
    { id: 1002, person_id: 1031, field: "office", was: "Berlin", suggested: "Austin", created_by: 1031, created_by_name: people[30].name, created_at: iso(now - 40 * DAY), status: "done", answer: "Thank you, changed.", answered_by: 1009, answered_at: iso(now - 39 * DAY) }
  );

  addGroupsAndRoles(t, now, people, roleIds);
  addOwnSettings(t, now, r, people);
  return people;
}

function addGroupsAndRoles(t: Tables, now: number, people: Person[], roleIds: ReadonlyMap<string, number>): void {
  const made = iso(now - 800 * DAY);
  const group = (id: number, name: string, members: number[], leads: number[]) => {
    t.add("groups", { id, name, source: "manual", created_at: made });
    t.add("group_members", ...members.map((user_id) => ({ group_id: id, user_id })));
    t.add("group_leads", ...leads.map((user_id) => ({ group_id: id, user_id })));
  };
  group(GROUPS.all, "All staff", people.map((p) => p.id), [1009]);
  for (const [name, , head] of DEPARTMENTS) group(GROUPS.department(name), name, people.filter((p) => p.department === name).map((p) => p.id), [head]);
  group(GROUPS.wardens, "Fire wardens", people.filter((p) => p.active && p.id % 9 === 0).map((p) => p.id), [1023]);
  group(GROUPS.council, "Betriebsrat", people.filter((p) => p.active && p.id % 29 === 0).map((p) => p.id), []);

  const id = ids();
  const role = (key: string) => {
    const found = roleIds.get(key);
    if (!found) throw new Error(`No role "${key}" in this database: has it been started once?`);
    return found;
  };
  // Every role the product ships is someone's (the four ladder roles follow users.role by themselves), and one the company made.
  t.add("roles", { id: 1001, key: "plant-auditor", name: "Plant auditor", description: "Reads the confirmation record for an audit.", is_builtin: false, created_at: made });
  t.add("role_permissions", { role_id: 1001, permission: "compliance.program_read" });
  const give = (role_id: number, who: { user_id?: number; group_id?: number }, space_id?: number) =>
    t.add("role_assignments", { id: id(), role_id, user_id: who.user_id ?? null, group_id: who.group_id ?? null, scope_type: space_id ? "space" : "global", space_id: space_id ?? null, created_at: made });
  give(1001, { user_id: 1040 });
  give(role("announcements-manager"), { user_id: 1009 });
  give(role("compliance-manager"), { user_id: 1017 });
  give(role("training-manager"), { user_id: 1009 });
  give(role("newsletter-contributor"), { user_id: 1003 });
  give(role("newsletter-approver"), { user_id: 1002 });
  for (const a of AGENT_IDS) give(role(a === PEOPLE.deskManager.id ? "helpdesk-manager" : "helpdesk-agent"), { user_id: a });
  // The two private spaces: one is a group's, one is four people's.
  give(role("space-member"), { group_id: GROUPS.department("Finance") }, SPACES.finance.id);
  give(role("space-author"), { user_id: 1010 }, SPACES.finance.id);
  for (const u of [1002, 1006, 1007, 1010]) give(role("space-member"), { user_id: u }, SPACES.leadership.id);
  give(role("space-author"), { user_id: 1006 }, SPACES.leadership.id);
}

function addOwnSettings(t: Tables, now: number, r: Random, people: Person[]): void {
  const active = people.filter((p) => p.active);
  for (const p of r.some(active, 30)) t.add("user_favorite_people", { user_id: p.id, person_id: r.pick(active.filter((x) => x.id !== p.id)).id, label: r.pick(["", "Ask about parts", "Ersthelfer"]), created_at: iso(now - r.int(1, 90) * DAY) });
  t.add("user_notify_prefs", { user_id: PEOPLE.viewer.id, prefs: {}, updated_at: iso(now - 30 * DAY) });
  t.add("settings_page_visits", { user_id: PEOPLE.admin.id, href: "/admin/people", at: iso(now - 2 * DAY) });
  t.add("settings_hidden_notes", { user_id: PEOPLE.admin.id, item: "sample", at: iso(now - 2 * DAY) });
  const linkId = ids();
  t.add("user_quick_links", { id: linkId(), user_id: PEOPLE.viewer.id, title: "Shift plan", url: `https://plan.${COMPANY.domain}/week`, created_at: iso(now - 60 * DAY) }, { id: linkId(), user_id: PEOPLE.agent.id, link_id: 1001, position: 1, created_at: iso(now - 60 * DAY) });
  // Announcements, in every state they can be in. What had to be mailed has been.
  const day = dayOf(now, COMPANY.timezone);
  t.add(
    "announcements",
    { id: 1001, title: "Site closed between the years", body: `The Berlin site is closed from December 24 to January 1. The gate is staffed.\n\nWe are back on ${addDays(`${day.slice(0, 4)}-01-01`, 1)}. 🎄`, level: "info", author_name: people[8].name, created_by: 1009, created_at: iso(now - 20 * DAY), posted_at: iso(now - 20 * DAY), send_email: true, mail_state: "done" },
    { id: 1002, title: "Fire drill in Werk Süd", body: "Please leave by the marked exits and meet at the north gate.", level: "warning", author_name: people[22].name, created_by: 1023, created_at: iso(now - 4 * DAY), posted_at: iso(now - 4 * DAY), audience: "groups" },
    { id: 1003, title: "Payroll runs a day early", body: "", level: "info", author_name: people[8].name, created_by: 1009, created_at: iso(now - 90 * DAY), posted_at: iso(now - 90 * DAY), expires_at: iso(now - 80 * DAY), archived_at: iso(now - 80 * DAY) },
    { id: 1004, title: "Open day next season", body: "Invitations follow.", level: "info", author_name: people[8].name, created_by: 1009, created_at: iso(now - DAY), state: "scheduled", publish_at: iso(now + 300 * DAY) }
  );
  t.add("announcement_groups", { announcement_id: 1002, group_id: GROUPS.department("Production") });
  t.add("announcement_deliveries", ...active.slice(0, 50).map((p) => ({ announcement_id: 1001, email: p.email, state: "sent", updated_at: iso(now - 20 * DAY) })));
  t.add("announcement_dismissals", ...active.slice(10, 40).map((p) => ({ announcement_id: 1001, user_id: p.id })));
}
