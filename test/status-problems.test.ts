// What the Status page and the sidebar's Status badge count as "wrong right
// now" (lib/status-problems): one rule for both. An open incident speaks for
// its service, so declaring one on an internal system, whose own status is
// then that incident, or on a tool whose status page reports the same
// outage, is one problem, not two.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/status-problems.test.ts

import { test, after, describe } from "node:test";
import assert from "node:assert/strict";
import { statusProblems } from "../src/lib/status-problems";
import { addStatusService, createStatusIncident, listStatusProblems, pool, resolveStatusIncident, setServiceStatus } from "../src/lib/db";

const svc = (id: number, name: string, status: string) => ({ id, name, status, status_detail: `${name} detail` });
const inc = (service_id: number, title: string, state = "open", severity = "outage") => ({ service_id, title, severity, state });

describe("statusProblems", () => {
  test("an internal system with its declared incident is one problem", () => {
    assert.deepEqual(statusProblems([svc(1, "Phones", "outage"), svc(2, "Mail", "operational")], [inc(1, "Phones are down")]), [
      { name: "Phones", status: "outage", detail: "Phones are down" },
    ]);
  });
  test("so is a tool that reports an outage someone also declared", () => {
    assert.equal(statusProblems([svc(1, "Slack", "degraded")], [inc(1, "Slack is slow")]).length, 1);
  });
  test("another service's trouble, and a second incident, still count; resolved incidents and unknown services don't", () => {
    const list = statusProblems(
      [svc(1, "Phones", "outage"), svc(2, "Slack", "degraded"), svc(3, "Zoom", "maintenance"), svc(4, "New", "unknown")],
      [inc(1, "Down"), inc(1, "Voicemail too"), inc(3, "Old", "resolved")]
    );
    assert.deepEqual(list.map((p) => `${p.name}: ${p.detail}`), ["Phones: Down", "Phones: Voicemail too", "Slack: Slack detail", "Zoom: Zoom detail"]);
  });
});

describe("listStatusProblems (the sidebar badge) follows it", () => {
  const STAMP = `sp-${Date.now()}`;
  const ids: number[] = [];
  after(async () => {
    await pool().query("DELETE FROM status_incidents WHERE service_id = ANY($1)", [ids]);
    await pool().query("DELETE FROM status_services WHERE id = ANY($1)", [ids]);
  });
  const mine = async () => (await listStatusProblems()).filter((p) => p.name.startsWith(STAMP));

  test("one declared incident is one entry, for an internal system and for a polled tool", async () => {
    for (const provider of ["manual", "rss"]) {
      const s = await addStatusService({ name: `${STAMP} ${provider}`, provider, source_url: "" });
      ids.push(s.id);
      await setServiceStatus(s.id, { status: "outage", detail: "Down", url: "" });
      const i = await createStatusIncident({ serviceId: s.id, title: "It is down", severity: "outage", body: "", author: "test" });
      assert.deepEqual(await mine(), [{ name: s.name, status: "outage", detail: "It is down" }], provider);
      await resolveStatusIncident(i, "test");
      await setServiceStatus(s.id, { status: "operational", detail: "", url: "" });
      assert.deepEqual(await mine(), []);
    }
  });
});
