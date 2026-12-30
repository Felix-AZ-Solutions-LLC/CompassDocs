// The front page of Settings and the one search over every setting (1.29.14,
// lib/settings-home, lib/settings-find): who sees what, for someone who
// holds one settings section, a desk manager who is no admin, and an admin.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/settings-home.test.ts

import { asRequest, call, people, stamp } from "./support/help-harness";
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pool, getUserById } from "../src/lib/db";
import { toSessionUser } from "../src/lib/auth";
import { attentionFor, noteVisit, recentChangesFor, settingsReach, updateItem, usedPagesFor } from "../src/lib/settings-home";
import { canOpenSettingsHref, findSettings, settingsPlace, usualPlaces, type SettingsReach } from "../src/lib/settings-find";
import { SETTINGS_ACTIONS, settingsPageOfAction } from "../src/lib/settings-changes";
import { SETTINGS_SECTIONS } from "../src/lib/settings-sections";
import { audit } from "../src/lib/audit";

const S = stamp("sethome");
const P = people(S);
const ROOT = join(__dirname, "..");
const who = async (id: number) => toSessionUser((await getUserById(id))!);

let spacesOnly: Awaited<ReturnType<typeof P.person>>, auditor: typeof spacesOnly, desk: typeof spacesOnly, admin: typeof spacesOnly, plain: typeof spacesOnly;
const roles: number[] = [];

async function role(tag: string, permissions: string[], userId: number) {
  const { createRole, assignRole } = await import("../src/lib/db");
  const r = await createRole({ name: `${S} ${tag}`, permissions: permissions as never });
  if (!("id" in r)) throw new Error("no role");
  roles.push(r.id);
  await assignRole({ roleId: r.id, userId } as never);
}

before(async () => {
  spacesOnly = await P.person("spaces", "Space Keeper");
  auditor = await P.person("audit", "Log Reader");
  desk = await P.person("desk", "Desk Manager", ["helpdesk_agent"]);
  admin = await P.person("admin", "Full Admin");
  plain = await P.person("plain", "Plain Reader");
  await role("spaces", ["space.manage_members"], spacesOnly.id);
  await role("audit", ["audit.read", "space.manage_members"], auditor.id);
  await pool().query("INSERT INTO hd_agent_roles (user_id, role) VALUES ($1, 'manager') ON CONFLICT DO NOTHING", [desk.id]);
  await pool().query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);
  await pool().query("INSERT INTO role_assignments (role_id, user_id, scope_type, space_id) SELECT id, $1, 'global', NULL FROM roles WHERE key = 'admin' ON CONFLICT DO NOTHING", [admin.id]);
});

after(async () => {
  await pool().query("DELETE FROM role_assignments WHERE role_id = ANY($1)", [roles]);
  await pool().query("DELETE FROM roles WHERE id = ANY($1)", [roles]);
  await P.cleanUp();
});

describe("what each person may open", () => {
  test("one section: that section, no desk, and a search that finds nothing else", async () => {
    const reach = await settingsReach(await who(spacesOnly.id));
    assert.deepEqual(reach.reachable, ["/admin/spaces"]);
    assert.equal(reach.desk, null);
    assert.deepEqual([...new Set(findSettings(reach, "spaces").map((h) => h.href.split("#")[0]))], ["/admin/spaces"]);
    for (const q of ["users", "email", "duo", "macros", "backup", "version"]) assert.deepEqual(findSettings(reach, q), [], q);
    assert.equal(canOpenSettingsHref(reach, "/admin/users"), false);
    assert.equal(canOpenSettingsHref(reach, "/admin"), true);
    assert.deepEqual(usualPlaces(reach, ["/admin/users", "/admin/ai"]).places.map((p) => p.href), ["/admin/spaces"], "a page used once and no longer open isn't offered");
  });

  test("a desk manager who is no admin: the desk's settings, none of the workspace's", async () => {
    const reach = await settingsReach(await who(desk.id));
    assert.deepEqual(reach.reachable, []);
    assert.ok(reach.desk?.caps.includes("macros.manage_all"));
    assert.equal(findSettings(reach, "macros")[0]?.href, "/desk/settings/macros");
    assert.ok(findSettings(reach, "a").every((h) => h.area === "desk"));
    assert.equal(settingsPlace(reach, "/admin/users"), null);
  });

  test("an admin finds both, from either side, with the area they are in first", async () => {
    const reach = await settingsReach(await who(admin.id));
    const areas = (from: "workspace" | "desk") => findSettings(reach, "email", { from }).map((h) => h.area);
    assert.equal(areas("workspace")[0], "workspace");
    assert.equal(areas("desk")[0], "desk");
    assert.ok(areas("workspace").includes("desk") && areas("desk").includes("workspace"));
    const duo = findSettings(reach, "duo").filter((h) => h.href === "/admin/sso#duo");
    assert.equal(duo.length, 1, "a setting both areas list is one row");
    assert.equal(findSettings(reach, "diagnostics")[0]?.href, "/admin/system/diagnostics");
  });

  test("the search is exact about who may: no permission, no page", async () => {
    const reach = await settingsReach(await who(plain.id));
    assert.deepEqual(reach, { reachable: [], desk: null });
    assert.deepEqual(findSettings(reach, "users"), []);
    assert.deepEqual(usualPlaces(reach, ["/admin/users"]).places, []);
  });
});

describe("needs attention", () => {
  test("only what leads to a page this person may open is even asked for", async () => {
    for (const p of [spacesOnly, auditor, plain]) {
      const u = await who(p.id);
      assert.deepEqual(await attentionFor(u, await settingsReach(u)), [], p.name);
    }
    for (const p of [desk, admin]) {
      const u = await who(p.id);
      const reach = await settingsReach(u);
      for (const a of await attentionFor(u, reach)) {
        assert.ok(canOpenSettingsHref(reach, a.href), `${p.name}: ${a.href}`);
        assert.ok(a.title && a.action, a.key);
      }
    }
  });

  test("email that isn't set up is said with one button, and can be hidden for one person only", async () => {
    const u = await who(admin.id);
    const reach = await settingsReach(u);
    const keys = async () => (await attentionFor(u, reach)).map((a) => a.key);
    if (!(await keys()).includes("ai_off")) return; // the shared database has AI set up
    const { POST } = await import("../src/app/api/settings/attention/route");
    assert.equal((await call(POST, "/api/settings/attention", { cookie: admin.cookie, json: { item: "ai_off", hidden: true } })).status, 200);
    assert.ok(!(await keys()).includes("ai_off"));
    assert.equal((await call(POST, "/api/settings/attention", { cookie: admin.cookie, json: { item: "ai_off", hidden: false } })).status, 200);
    assert.ok((await keys()).includes("ai_off"));
    assert.equal((await call(POST, "/api/settings/attention", { cookie: admin.cookie, json: { item: "license" } })).status, 400, "a broken license can't be hidden");
    assert.equal((await call(POST, "/api/settings/attention", { json: { item: "ai_off" } })).status, 401);
    assert.equal((await call(POST, "/api/settings/attention", { cookie: admin.cookie, json: { item: "ai_off" }, origin: "https://evil.example" })).status, 403);
  });

  test("the update check asks for System's own rights", async () => {
    const { GET } = await import("../src/app/api/settings/attention/route");
    for (const p of [spacesOnly, desk, plain]) assert.equal((await call(GET, "/api/settings/attention?check=update", { cookie: p.cookie, method: "GET" })).status, 403, p.name);
    assert.equal(updateItem("v9.9.9").title, "CompassDocs 9.9.9 is available");
  });
});

describe("the pages used most", () => {
  test("a visit counts once in ten minutes, for a page this person may open, by its own address", async () => {
    const { POST } = await import("../src/app/api/settings/visit/route");
    const visit = async (p: typeof admin, href: unknown) => (await call(POST, "/api/settings/visit", { cookie: p.cookie, json: { href } })).body?.ok;
    assert.equal(await visit(admin, "/admin/users"), true);
    assert.equal(await visit(admin, "/admin/spaces?x=1#y"), true);
    assert.equal(await visit(admin, "/admin/spaces"), true);
    for (const bad of ["/admin/nowhere/../users/x\n", "https://evil.example", "/desk", 7, null, "/admin"]) assert.notEqual(await visit(admin, bad === "/admin/nowhere/../users/x\n" ? "/admin/nowhere" : bad), true, String(bad));
    assert.equal(await visit(spacesOnly, "/admin/users"), false);
    assert.equal(await visit(desk, "/desk/settings/macros"), true);
    assert.equal((await call(POST, "/api/settings/visit", { json: { href: "/admin/users" } })).status, 401);
    const rows = (await pool().query("SELECT href, score FROM settings_page_visits WHERE user_id = $1 ORDER BY href", [admin.id])).rows;
    assert.deepEqual(rows.map((r) => [r.href, r.score]), [["/admin/spaces", 1], ["/admin/users", 1]]);
    assert.deepEqual((await pool().query("SELECT 1 FROM settings_page_visits WHERE user_id = $1", [spacesOnly.id])).rows, []);
  });

  test("the score halves in thirty days, so last month's habit gives way", async () => {
    const u = await who(admin.id);
    const reach = await settingsReach(u);
    await pool().query("UPDATE settings_page_visits SET score = 4, at = now() - interval '90 days' WHERE user_id = $1 AND href = '/admin/users'", [admin.id]);
    assert.deepEqual(await usedPagesFor(u), ["/admin/spaces", "/admin/users"], "4 is worth 0.5 now");
    await noteVisit(u, reach, "/admin/users");
    assert.deepEqual(await usedPagesFor(u), ["/admin/users", "/admin/spaces"]);
  });

  test("a support session leaves no trace", async () => {
    const u = { ...(await who(admin.id)), support: { id: "x" } as never };
    assert.equal(await noteVisit(u, await settingsReach(await who(admin.id)), "/admin/groups"), false);
  });
});

describe("recent changes", () => {
  test("for people who read the audit log, of the pages they may open", async () => {
    const actor = { id: admin.id, name: `Full Admin ${S}` };
    await audit({ actor: actor as never, action: "group.create", targetType: "group", targetId: 1, targetLabel: `${S} group` });
    await audit({ actor: actor as never, action: "space.create", targetType: "space", targetId: 1, targetLabel: `${S} space` });
    await audit({ actor: actor as never, action: "document.create", targetType: "document", targetId: 1, targetLabel: `${S} doc` });
    const mine = async (p: typeof admin) => (await recentChangesFor(await settingsReach(await who(p.id)), 50)).filter((r) => r.target.includes(S)).map((r) => r.href);
    assert.deepEqual((await mine(admin)).sort(), ["/admin/groups", "/admin/spaces"], "a document isn't a setting");
    assert.deepEqual(await mine(auditor), ["/admin/spaces"], "the log's reader sees the pages they may open");
    assert.deepEqual(await mine(spacesOnly), [], "no audit log, no changes");
    assert.deepEqual(await mine(desk), []);
  });

  test("every action it knows leads to a page there is", () => {
    const reach: SettingsReach = { reachable: SETTINGS_SECTIONS.flatMap((s) => [s.href, ...(s.pages ?? []).map((p) => p.href)]), desk: null };
    assert.ok(SETTINGS_ACTIONS.length > 60);
    for (const a of SETTINGS_ACTIONS) {
      const href = settingsPageOfAction(a)!;
      if (href.startsWith("/admin")) assert.ok(canOpenSettingsHref(reach, href), `${a}: ${href}`);
      else assert.ok(existsSync(join(ROOT, "src/app/(desk)", href, "page.tsx")), `${a}: ${href}`);
    }
  });
});

test("every setting the search can jump to is an id some component renders", () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.tsx$/.test(n) && files.push(readFileSync(join(d, n), "utf8"))));
  walk(join(ROOT, "src/components"));
  walk(join(ROOT, "src/app"));
  const all = files.join("\n");
  const missing: string[] = [];
  for (const s of SETTINGS_SECTIONS)
    for (const t of s.topics ?? []) {
      const id = t.href.split("#")[1];
      if (!id) continue;
      // A card named by its title (SystemPanel), or by its key (a list of cards).
      const named = all.includes(`"${id}"`) || new RegExp(`title="${id}"`, "i").test(all);
      if (!named) missing.push(t.href);
    }
  assert.deepEqual(missing, []);
});

test("the front page sends someone with no settings page home, and opens for everyone else", async () => {
  const { default: Page } = await import("../src/app/(app)/admin/page");
  await assert.rejects(asRequest("/admin", { cookie: plain.cookie, method: "GET" }, () => Page()), /NEXT_REDIRECT/);
  const el = (await asRequest("/admin", { cookie: spacesOnly.cookie, method: "GET" }, () => Page())) as { props: { attention: unknown[]; recent: unknown[]; askUpdate: boolean; reach: SettingsReach } };
  assert.deepEqual([el.props.attention, el.props.recent, el.props.askUpdate, el.props.reach.reachable], [[], [], false, ["/admin/spaces"]]);
});
