// The sample company's fixed facts (RELEASE-TESTING.md sections 4 to 6): what
// a check may name without looking it up. Made up from start to end: the
// company, its people, its customers and every address (.example).
//
// Ids are fixed: everything in the sample starts at 1001, above anything a
// first start puts in by itself. A ticket's id is also its number.

export const COMPANY = { name: "Brightmoor Instruments", domain: "brightmoor.example", timezone: "Europe/Berlin" } as const;

/** Every sample account signs in with this. */
export const PASSWORD = "Sample!Company-2031";

export const FIRST_ID = 1001;

/** How much of everything there is: the same at every --now, on every machine. */
export const SIZE = {
  people: 200,
  customers: 40,
  groups: 11,
  spaces: 10,
  documents: 500,
  policies: 20,
  retiredPolicies: 5,
  handbooks: 3,
  teams: 5,
  agents: 12,
  tickets: 2000,
  merged: 30,
  /** In the recycle bin. */
  binned: 10,
  rules: 25,
  /** The very long document's headings. */
  longHeadings: 300,
  workflowSteps: 16,
  checklistItems: 40,
} as const;

/** Tickets by status, the workflow steps' own tickets, the merged and the binned ones included. */
export const TICKET_STATUSES = { new: 60, open: 130, pending: 70, on_hold: 40, solved: 520, closed: 1180 } as const;

/** One of each kind of person, to sign in as (username) with PASSWORD. */
export const PEOPLE = {
  admin: { id: 1001, username: "sample.admin", name: "Mira Holt" },
  /** Approver, and the head of a department. */
  approver: { id: 1002, username: "sample.approver", name: "Jürgen Brandt" },
  editor: { id: 1003, username: "sample.editor", name: "Elena Márquez" },
  /** A reader with no desk role, who asked for the workflow and the checklist ticket. */
  viewer: { id: 1004, username: "sample.viewer", name: "Tom Ashby" },
  disabled: { id: 1005, username: "sample.disabled", name: "Ralf Gone" },
  deskAdmin: { id: 1011, username: "sample.deskadmin", name: "Nora Whitfield" },
  deskManager: { id: 1012, username: "sample.manager", name: "Søren Lindqvist" },
  lead: { id: 1013, username: "sample.lead", name: "Petra Vogel" },
  /** IT support, with open tickets and steps of their own. */
  agent: { id: 1014, username: "sample.agent", name: "Sam Okoro" },
  newbie: { id: 1015, username: "sample.newbie", name: "Lucía Prieto" },
  /** On the desk, marked away. */
  away: { id: 1016, username: "sample.away", name: "Dieter Kühn" },
} as const;

/** The people on the desk, 1011 to 1022. */
export const AGENT_IDS: readonly number[] = Array.from({ length: SIZE.agents }, (_, i) => 1011 + i);

/** A customer of the portal (no account), with requests of their own. */
export const PORTAL_CUSTOMER = { id: 1001, email: "ines.duarte@orbisfarm.example", name: "Inês Duarte" } as const;

export const SPACES = {
  company: { id: 1001, slug: "brightmoor-company", name: "Company" },
  /** Public, as is help. */
  product: { id: 1002, slug: "product-guides", name: "Product guides" },
  help: { id: 1003, slug: "help-articles", name: "Help articles" },
  /** Its pages go five deep. */
  engineering: { id: 1004, slug: "instrument-engineering", name: "Instrument engineering" },
  production: { id: 1005, slug: "production", name: "Production" },
  policies: { id: 1006, slug: "policies", name: "Policies" },
  runbooks: { id: 1007, slug: "it-runbooks", name: "IT runbooks" },
  /** Private: the Finance group reads it, one of them writes. */
  finance: { id: 1008, slug: "finance", name: "Finance" },
  /** Private: four named people. */
  leadership: { id: 1009, slug: "leadership", name: "Leadership" },
  german: { id: 1010, slug: "werk-sued", name: "Werk Süd" },
} as const;

export const DOCUMENTS = {
  /** Every block the editor can make. */
  everyBlock: 1001,
  /** SIZE.longHeadings headings. */
  veryLong: 1002,
  /** The bottom page of a chain of five. */
  fifthLevel: 1007,
  /** With a file of every kind, and the one at the size limit. */
  files: 1008,
  /** A training deck with a quiz. */
  training: 1009,
  draft: 1010,
  scheduled: 1011,
  /** Published, with a change that was sent back. */
  sentBack: 1012,
  deleted: 1013,
  /** In the private Finance space. */
  private: 1014,
  /** The first of the SIZE.policies policies people confirm; 1101 on. */
  firstPolicy: 1101,
  /** The first of the retired ones, right after them. */
  firstRetired: 1121,
} as const;

/** Confirmations by policy: `late` past their date, `due` with time left, `done` all confirmed. */
export const POLICIES = { late: [1101, 1102, 1103, 1104, 1105, 1106], due: [1107, 1108, 1109, 1110, 1111, 1112, 1113, 1114], done: [1115, 1116, 1117, 1118, 1119, 1120] } as const;

export const HANDBOOKS = { employee: 1001, production: 1002, draft: 1003 } as const;

/** The largest file a document takes out of the box (lib/settings max_attachment_mb): one byte more is refused. */
export const FILE_LIMIT = { megabytes: 10, bytes: 10 * 1024 * 1024, refused: 10 * 1024 * 1024 + 1 } as const;

export const TEAMS = {
  /** Round robin by weight. */
  it: { id: 1001, name: "IT support" },
  /** Manual: people take tickets themselves. */
  people: { id: 1002, name: "People & HR" },
  /** Load balanced, with a cap, moving on what someone away has. */
  facilities: { id: 1003, name: "Facilities" },
  /** Round robin in Austin's hours, back to whoever helped before. */
  customers: { id: 1004, name: "Customer care" },
  /** Manual, with skills and an on-call rota through its assignment rules. */
  service: { id: 1005, name: "Field service" },
} as const;

export const TICKETS = {
  /** The 16-step workflow, partly done. */
  workflow: 1001,
  /** The 40-item checklist, partly done. */
  checklist: 1002,
  /** More than 60 messages, pictures and a zip. */
  longThread: 1003,
  /** Answered by the customer of the portal (PORTAL_CUSTOMER). */
  portal: 1004,
  /** Three others were merged into it. */
  mergeTarget: 1005,
  merged: 1006,
  /** On the calendar, and parked until then. */
  event: 1007,
  /** A workflow stopped at a step that can't be done. */
  stopped: 1008,
  /** Waits for the viewer's manager to approve. */
  approval: 1009,
  /** A major incident others are linked to. */
  incident: 1010,
  /** In the recycle bin. */
  deleted: 1011,
  /** Open and the sample agent's, as are the long thread, the merge target and the stopped workflow. */
  spanish: 1012,
  german: 1013,
} as const;

/**
 * What the helpdesk's reports must say when the company was loaded with
 * --now REPORTS.now: worked out once by code of its own (test/sample/report.ts),
 * never copied from the app. At any other --now ask expectedReport().
 */
export const REPORTS = {
  now: "2027-01-05T15:00:00.000Z",
  ranges: [
    // A month.
    { from: "2026-12-01", to: "2026-12-31", created: 334, solved: 159, first_reply_median_minutes: 160, resolution_median_minutes: 1342, sla_met_percent: 37.2, csat_percent: 66.7, csat_average: 3.56, csat_responses: 54 },
    // A quarter.
    { from: "2026-10-01", to: "2026-12-31", created: 786, solved: 527, first_reply_median_minutes: 188, resolution_median_minutes: 1257, sla_met_percent: 47.1, csat_percent: 69.9, csat_average: 3.72, csat_responses: 166 },
    // A year.
    { from: "2026-01-01", to: "2026-12-31", created: 1550, solved: 1280, first_reply_median_minutes: 194, resolution_median_minutes: 1162, sla_met_percent: 55.9, csat_percent: 68.9, csat_average: 3.73, csat_responses: 402 },
    // Two weeks with the clock change in them.
    { from: "2026-03-23", to: "2026-04-05", created: 26, solved: 29, first_reply_median_minutes: 345, resolution_median_minutes: 1479, sla_met_percent: 78, csat_percent: 85.7, csat_average: 4.29, csat_responses: 7 },
    // One team.
    { from: "2026-01-01", to: "2026-12-31", team: "customers", created: 228, solved: 182, first_reply_median_minutes: 158, resolution_median_minutes: 1299, sla_met_percent: 49.6, csat_percent: 69, csat_average: 3.81, csat_responses: 58 },
  ] as { from: string; to: string; team?: keyof typeof TEAMS; created: number; solved: number; first_reply_median_minutes: number; resolution_median_minutes: number; sla_met_percent: number; csat_percent: number; csat_average: number; csat_responses: number }[],
};
