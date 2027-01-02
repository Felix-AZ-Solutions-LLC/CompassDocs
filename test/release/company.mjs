// Who looks at the sample company (test/sample, started by company.sh), and at
// what: the people, the pages with an id in them, and the ten most used.

import { createHash, randomBytes } from "node:crypto";
import * as playwright from "@playwright/test";
import pg from "pg";
import { DOCUMENTS, HANDBOOKS, PASSWORD, PEOPLE, PORTAL_CUSTOMER, SPACES, TEAMS, TICKETS } from "../sample/company.ts";
import { PAGES } from "../support/access-grid.ts";
import { signIn } from "./walk.mjs";

const D = DOCUMENTS;
const documents = [D.everyBlock, D.veryLong, D.fifthLevel, D.files, D.firstPolicy].map((id) => `/doc/${id}`);
const reading = [
  ...documents, `/doc/${D.veryLong}/history`, `/spaces/${SPACES.company.slug}`, `/spaces/${SPACES.engineering.slug}`,
  `/handbooks/${HANDBOOKS.employee}`, `/handbooks/${HANDBOOKS.employee}/${D.firstPolicy}`, `/handbooks/${HANDBOOKS.employee}/confirm`, `/handbooks/${HANDBOOKS.employee}/print`,
  `/public/${SPACES.product.slug}`, `/support/spaces/${SPACES.help.id}`, `/directory/${PEOPLE.approver.id}`, `/directory/${PEOPLE.approver.id}/team`, "/help/new/new-laptop", "/search?q=calibration",
];
const tickets = (...ids) => ids.flatMap((id) => [`/desk/tickets/${id}`]);
const desk = [
  // All of them with a team sample.agent is in.
  ...tickets(TICKETS.longThread, TICKETS.portal, TICKETS.mergeTarget, TICKETS.merged, TICKETS.stopped, TICKETS.approval, TICKETS.incident, TICKETS.spanish),
  `/desk/tickets/${TICKETS.longThread}/reply`, `/desk/tickets/${TICKETS.longThread}/print`, "/desk/calendar/print", "/desk/assets/1001",
];
const managing = [...tickets(TICKETS.workflow, TICKETS.checklist, TICKETS.event), `/desk/tickets/${TICKETS.workflow}/print`, "/desk/workflows/new-starter", `/desk/settings/teams/${TEAMS.it.id}`];

/**
 * The people who look. `is`: the words of the access grid
 * (test/support/access-grid.ts) that mean them, so a page they may open and
 * can't is a fault, and one they may not open may say so. `pages`: on top of
 * every page without an id, and of those a link leads to. `none`: theirs,
 * but the company has none for them.
 */
export const WHO = {
  admin: {
    username: PEOPLE.admin.username,
    is: ["open", "signed-in", "editors", "approvers", "team", "team-agents", "leads", "managers", "desk-admins", "admin"],
    pages: [
      ...reading, ...desk, ...managing, `/doc/${D.private}`, `/doc/${D.sentBack}`, ...[D.everyBlock, D.veryLong, D.draft, D.training].map((id) => `/doc/${id}/edit`),
      ...["", "/history", "/settings"].map((p) => `/doc/${D.firstPolicy}/acknowledgements${p}`), `/handbooks/${HANDBOOKS.employee}/edit`, "/training/preview/1001",
      `/compliance/person/${PEOPLE.viewer.id}`, `/training/person/${PEOPLE.viewer.id}`, `/desk/recycle-bin/${TICKETS.deleted}`, "/desk/settings/before-you-solve/1001",
    ],
    // No other system is connected: it would be called.
    none: ["/desk/settings/integrations/[id]"],
  },
  manager: { username: PEOPLE.deskManager.username, is: ["open", "signed-in", "desk", "agents", "team", "team-agents", "leads", "managers", "manager"], pages: [...reading, ...desk, ...managing, `/desk/recycle-bin/${TICKETS.deleted}`], none: ["/help/requests/[number]"] },
  agent: { username: PEOPLE.agent.username, is: ["open", "signed-in", "desk", "agents", "agent"], pages: [...reading, ...desk], none: ["/desk/recycle-bin/[number]", "/help/requests/[number]"] },
  viewer: { username: PEOPLE.viewer.username, is: ["open", "signed-in", "viewer"], pages: [...reading, ...[TICKETS.workflow, TICKETS.checklist].map((id) => `/help/requests/${id}`)] },
  customer: { is: ["open", "customer"], pages: [`/support/requests/${TICKETS.portal}`, `/support/spaces/${SPACES.help.id}`, `/public/${SPACES.product.slug}`, "/support/search?q=sensor"] },
  nobody: { is: ["open", "nobody"], pages: [`/public/${SPACES.product.slug}`, `/public/${SPACES.help.slug}`, `/support/spaces/${SPACES.help.id}`, "/public/search?q=sensor"] },
};

/** The ten pages people open most, each as somebody who does. */
export const TEN = [
  { name: "Dashboard", who: "viewer", path: "/" },
  { name: "A document", who: "viewer", path: `/doc/${D.everyBlock}` },
  { name: "The editor", who: "admin", path: `/doc/${D.everyBlock}/edit` },
  { name: "Search", who: "viewer", path: "/search?q=calibration" },
  { name: "A space", who: "viewer", path: `/spaces/${SPACES.company.slug}` },
  { name: "My work", who: "viewer", path: "/todo" },
  { name: "The queue", who: "agent", path: "/desk?status=open" },
  { name: "A ticket", who: "agent", path: `/desk/tickets/${TICKETS.longThread}` },
  { name: "Settings", who: "admin", path: "/admin" },
  { name: "The customer portal", who: "customer", path: "/support" },
];

const strip = (address) => "/" + address.split("/").filter((p) => p && !/^\(.*\)$/.test(p)).join("/");
const grid = new Map(Object.entries(PAGES).map(([address, row]) => [strip(address), row.replace(/ \(.*\)$/, "").split("+")]));
// The grid tries a page by itself; in front of the first two stands the sign-in, and the desk's own door. The third sends on to the ticket.
grid.set("/whats-new", ["signed-in"]).set("/desk/whats-new", ["desk", "admin"]).set("/desk/requests/[number]", ["none"]);
/** Whether the page at `route` (as walk.mjs names it) is for them: it has to open, here. Anywhere else they may be refused or sent on. */
export const may = (who) => (route) => (grid.get(route) ?? []).some((w) => WHO[who].is.includes(w));

export const launch = (name = "chromium") =>
  playwright[name].launch(name === "chromium" ? (process.env.E2E_CHROMIUM_PATH ? { executablePath: process.env.E2E_CHROMIUM_PATH } : { channel: "chromium" }) : {});

/**
 * A page of a browser of their own, signed in as `who`, in the theme of
 * `colorScheme` (light when not given). Nothing leaves this machine: what a
 * document embeds from elsewhere gets an empty answer. The browser's own
 * pages (its PDF viewer is one) are left alone.
 */
export async function open(browser, base, who, { database, ...context } = {}) {
  const c = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "en-US", ...context });
  await c.route((u) => u.origin !== base && ["http:", "https:"].includes(u.protocol), (r) => r.fulfill({ status: 200, contentType: "text/html", body: "" }));
  // Two things the server would fetch from elsewhere for the page.
  await c.route(`${base}/api/plantuml`, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"><rect width="200" height="60" fill="#ccd"/></svg>' }));
  await c.route(`${base}/api/favicon?*`, (r) => r.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  const { username } = WHO[who];
  if (username) {
    const page = await signIn(c, base, username, PASSWORD);
    // What's new opens once, by itself, on the site and on the desk. Seen here, it is out of every check's way.
    for (const first of ["/", "/desk"]) await page.goto(base + first);
    // The account's own choice of theme wins over the browser's: make it this one, in both, so that the first page
    // looked at doesn't change from one to the other while it is measured.
    await page.evaluate((theme) => fetch("/api/account/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme }) }).then((r) => r.ok || Promise.reject(new Error(`theme: ${r.status}`))), context.colorScheme ?? "light");
    await page.evaluate((theme) => localStorage.setItem("compass-theme", theme), context.colorScheme ?? "light");
    return page;
  }
  if (who === "customer") {
    // Their link comes by email, which goes nowhere here: their session is put in as if they had followed it.
    const token = randomBytes(32).toString("base64url");
    const db = new pg.Client({ connectionString: database });
    await db.connect();
    await db.query("INSERT INTO hd_portal_sessions (contact_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '30 days')", [PORTAL_CUSTOMER.id, createHash("sha256").update(token).digest("hex")]);
    await db.end();
    await c.addCookies([{ name: "compass_portal", value: token, domain: new URL(base).hostname, path: "/support", httpOnly: true, sameSite: "Lax" }]);
  }
  return c.newPage();
}
