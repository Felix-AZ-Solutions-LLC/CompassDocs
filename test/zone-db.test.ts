// The browser's zone against the database (lib/zone, BrowserZoneSync): the
// zone a browser reports is kept on the account (users.browser_timezone),
// changes only when it moves, and is what "Browser (automatic)", the
// default, reads for the desk's agent zone (userTimeZone), the desk
// calendar (viewerZone) and a signed-in page (settingsForUser over the
// session user). "Workspace default" and a chosen zone ignore it.
//
// Parallel-safe: its own users (stamped); the workspace's zone is read, never
// changed, so the expectations follow whatever another file has set it to.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { getSetting, getUserById, setBrowserZone, setUserPrefs } from "../src/lib/db";
import { toSessionUser } from "../src/lib/auth";
import { settingsForUser } from "../src/lib/format";
import { SETTINGS_DEFAULTS } from "../src/lib/settings";
import { userTimeZone } from "../src/lib/helpdesk/notify-prefs";
import { viewerZone } from "../src/lib/helpdesk/desk-calendar";
import { workspaceZoneOr } from "../src/lib/zone";
import { fixtureQuery } from "./support/retry";

const STAMP = `tz${process.pid}${Date.now().toString(36)}`;
const ids: number[] = [];

async function newUser(tag: string, timezone = ""): Promise<number> {
  const r = await fixtureQuery(
    `INSERT INTO users (username, name, email, role, status, timezone) VALUES ($1, $2, $3, 'viewer', 'active', $4) RETURNING id`,
    [`${STAMP}-${tag}`, `Zone ${tag}`, `${STAMP}-${tag}@example.test`, timezone]
  );
  ids.push(r.rows[0].id);
  return r.rows[0].id;
}

const workspace = async () => workspaceZoneOr(await getSetting("timezone"));

before(async () => {
  await getSetting("__schema_bootstrap__");
});

after(async () => {
  if (ids.length) await fixtureQuery("DELETE FROM users WHERE id = ANY($1)", [ids]);
});

test("a new account has no browser zone and reads the workspace's until its browser reports", async () => {
  const id = await newUser("fresh");
  const u = (await getUserById(id))!;
  assert.equal(u.timezone, "");
  assert.equal(u.browser_timezone, "");
  assert.equal(await userTimeZone(id), await workspace());
});

test("the browser's zone is saved once, and Browser (automatic) reads it everywhere", async () => {
  const id = await newUser("browser");
  assert.equal(await setBrowserZone(id, "America/Phoenix"), true);
  assert.equal(await setBrowserZone(id, "America/Phoenix"), false, "the same zone again changes nothing");
  const u = (await getUserById(id))!;
  assert.equal(u.browser_timezone, "America/Phoenix");
  assert.equal(await userTimeZone(id), "America/Phoenix");
  const session = toSessionUser(u);
  assert.equal(session.browser_timezone, "America/Phoenix");
  assert.equal(await viewerZone(session), "America/Phoenix");
  assert.equal(settingsForUser({ ...SETTINGS_DEFAULTS, timezone: "UTC" }, session).timezone, "America/Phoenix");
  // A trip: the next report moves it.
  assert.equal(await setBrowserZone(id, "Europe/Lisbon"), true);
  assert.equal(await userTimeZone(id), "Europe/Lisbon");
});

test("Workspace default and a chosen zone ignore the browser", async () => {
  const id = await newUser("choices");
  await setBrowserZone(id, "America/Phoenix");
  await setUserPrefs(id, { timezone: "workspace" });
  assert.equal(await userTimeZone(id), await workspace());
  assert.equal(await viewerZone(toSessionUser((await getUserById(id))!)), await workspace());
  await setUserPrefs(id, { timezone: "Asia/Tokyo" });
  assert.equal(await userTimeZone(id), "Asia/Tokyo");
  assert.equal(settingsForUser(SETTINGS_DEFAULTS, toSessionUser((await getUserById(id))!)).timezone, "Asia/Tokyo");
  // Back to Browser (automatic).
  await setUserPrefs(id, { timezone: "" });
  assert.equal(await userTimeZone(id), "America/Phoenix");
});
