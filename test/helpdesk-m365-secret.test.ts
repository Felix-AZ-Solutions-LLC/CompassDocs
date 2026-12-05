import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { M365_SECRET_WARN_DAYS, m365SecretNotice, m365SecretState } from "../src/lib/helpdesk/m365-mail-shared";

// 1.26.0: where the desk's Microsoft 365 client secret stands, and what the
// card says above the mailboxes when it needs renewing. Pure: no database.
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/helpdesk-m365-secret.test.ts

const now = new Date("2026-12-05T18:30:00Z");

describe("1.26.0: the desk's client secret, its end and the Renew secret notice", () => {
  test("more than 30 days left is fine; 30 days or fewer is soon; the last day still works; the day after is expired", () => {
    assert.equal(M365_SECRET_WARN_DAYS, 30);
    assert.deepEqual(m365SecretState("2028-12-04", now), { state: "ok", days: 730 });
    assert.deepEqual(m365SecretState("2027-01-05", now), { state: "ok", days: 31 });
    assert.deepEqual(m365SecretState("2027-01-04", now), { state: "soon", days: 30 });
    assert.deepEqual(m365SecretState("2026-12-06", now), { state: "soon", days: 1 });
    assert.deepEqual(m365SecretState("2026-12-05", now), { state: "soon", days: 0 });
    assert.deepEqual(m365SecretState("2026-12-04", now), { state: "expired", days: -1 });
  });

  test("the day is the UTC day, whatever the hour, and an ISO time is read as its day", () => {
    assert.equal(m365SecretState("2026-12-05", new Date("2026-12-05T00:00:01Z")).days, 0);
    assert.equal(m365SecretState("2026-12-05", new Date("2026-12-05T23:59:59Z")).days, 0);
    assert.deepEqual(m365SecretState("2026-12-20T09:00:00Z", now), { state: "soon", days: 15 });
  });

  test("a secret entered by hand has no end on record: unknown, and no notice", () => {
    for (const v of ["", "soon", "2026-13-45x", "12/05/2026"]) {
      assert.equal(m365SecretState(v, now).state, "unknown", v);
      assert.equal(m365SecretNotice(v, now), "", v);
    }
    assert.equal(m365SecretState(undefined as unknown as string, now).state, "unknown");
  });

  test("the notice: nothing while it is fine, the days left when it is close, and what stops once it has expired", () => {
    assert.equal(m365SecretNotice("2027-06-01", now), "");
    assert.match(m365SecretNotice("2026-12-17", now), /^The client secret expires in 12 days \(2026-12-17\)\. Renew it before then/);
    assert.match(m365SecretNotice("2026-12-06", now), /^The client secret expires tomorrow \(2026-12-06\)\./);
    assert.match(m365SecretNotice("2026-12-05", now), /^The client secret expires today \(2026-12-05\)\./);
    assert.equal(
      m365SecretNotice("2026-11-24", now),
      "The client secret expired on 2026-11-24. The desk can't read your help mailboxes or send through Microsoft 365 until it is renewed."
    );
  });
});
