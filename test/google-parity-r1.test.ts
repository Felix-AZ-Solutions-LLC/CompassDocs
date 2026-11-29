// Google Workspace parity, release 1 (core 1.24.0): the pure rules behind
// the SSO vendor, Google Chat notifications, the Connections page, the
// Conditional Access message and a CompassDocs Cloud trial. No database and
// no network: every function here is pure (lib/connections' two helpers read
// nothing).
//
// Run: npx tsx --tsconfig ./tsconfig.test.json --test test/google-parity-r1.test.ts

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { aadstsCodes, blockedByConditionalAccess, CONDITIONAL_ACCESS_CODE, isConditionalAccessCode } from "../src/lib/ms-device-errors";
import { fixedHostWebhookUrl, personalWebhookCheck, webhookAnswer, webhookService } from "../src/lib/personal-webhook";
import {
  daysUntil,
  entraCredentialsHref,
  expiringKeys,
  expiryChip,
  expiryDay,
  expiryState,
  type ConnectionRow,
} from "../src/lib/connections-shared";
import { buildPayload, googleChatText, plainText, WEBHOOK_FORMATS } from "../src/lib/webhooks";
import { asSsoVendor, GOOGLE_OIDC_AUTHORITY } from "../src/lib/sso-vendor";
import { licenseGraceDays, GRACE_DAYS } from "../src/lib/license";
import { parsePlanClaim, spendingInForce, trialConvertHref, trialDaysLeft, trialEndsAtOf, trialLabel, trialView, SALES_EMAIL } from "../src/lib/plan-shared";
import { certificateEnd, intuneExpiryFor } from "../src/lib/connections";

const NOW = new Date("2026-11-29T15:00:00Z");

// A throwaway self-signed certificate (public part only, no key anywhere), valid to 29 Nov 2031.
const CERT = `-----BEGIN CERTIFICATE-----
MIIDSTCCAjGgAwIBAgIUHLzPItmHgfYeYIpQO1QwrtKVeAYwDQYJKoZIhvcNAQEL
BQAwNDEPMA0GA1UEAwwGR29vZ2xlMRQwEgYDVQQKDAtHb29nbGUgSW5jLjELMAkG
A1UEBhMCVVMwHhcNMjYxMTI5MTg0MzEzWhcNMzExMTI5MTg0MzEzWjA0MQ8wDQYD
VQQDDAZHb29nbGUxFDASBgNVBAoMC0dvb2dsZSBJbmMuMQswCQYDVQQGEwJVUzCC
ASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAJ37U1u9o1br+1kEHTU5jE3L
qRv/7UReGM+wBC6s9vED9bp5oxJyVls3z5SlwFrsi2mYMCB8uEqEPL5+cW1MR6lQ
ysLZN2/2SXQ3yd9wcZfGMxNA7gyk7hLXl7MCd0nNWE8Jk0uYccwJ69JHAUg+4puJ
DKYUvLF+hZPKlXQLGl3NxUfXtTQ5zXikfyKAwPTsK4rzadeLZlfdc3wF+Vil5XaH
hj7AL7na7Xlr7c7jearWzHO5EvpwdbownNcySMiDwHva+FGPJecHA3bhbq4b2FAX
AfEdsw2vB+LWa/VXNgDG44/YwnWAhuCIe07y67sP/mA/FB/t6fGSe5bnQile8VkC
AwEAAaNTMFEwHQYDVR0OBBYEFBv/NZHrmfPR2j8paOe+VjUdEfX9MB8GA1UdIwQY
MBaAFBv/NZHrmfPR2j8paOe+VjUdEfX9MA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZI
hvcNAQELBQADggEBAAWeCidBty7Ot7kMUo388AFCWdChHA7WVEmkhmdguestxaoK
A/5urp10AVakFme8SOe5yum1Xn9gdUp2cTzvgqcETT6FsU+4t6WkHwio6eoU77W8
pC13nAum5fZpmhHB2t2hPKKGMLqiLx6b3kAo6BvNCn0TsF6qzR0R1LaHxQ1Hvil8
wg970QTK5fqXsMOUA96FJ6GcwiTz0T6TpT9Cui75tSQ7T6P8OfVlqPL/o7NAQ3e+
df6Ngct/bLkOMj5lOUIHBSdxRO9tpnKNe735+ub/sr8a3f4hgZ0DbWJkFiobGWz5
3+JkA5+TYzlDNxfyZLckTx+ENLMLBIqZATuiCqM=
-----END CERTIFICATE-----`;

describe("Conditional Access: a blocked device-code sign-in is recognized (lib/ms-device-errors)", () => {
  test("the 530xx family is Conditional Access or security defaults; nothing else is", () => {
    for (const c of [53000, 53001, 53002, 53003, 53004, 530032, 530035, 530036]) assert.equal(isConditionalAccessCode(c), true, String(c));
    for (const c of [50076, 50079, 70020, 50105, 5300, 531000, 52999]) assert.equal(isConditionalAccessCode(c), false, String(c));
  });

  test("the overlay's code, Microsoft's error_codes, or its words from an older overlay", () => {
    assert.equal(blockedByConditionalAccess({ code: CONDITIONAL_ACCESS_CODE, error: "…" }), true);
    assert.equal(blockedByConditionalAccess({ error: "invalid_grant", error_codes: [53003] }), true);
    assert.equal(blockedByConditionalAccess({ error: "AADSTS53003: Access has been blocked by Conditional Access policies. The access policy does not allow token issuance." }), true);
    assert.equal(blockedByConditionalAccess({ error: "Sign-in was blocked by a conditional access policy." }), true);
    assert.equal(blockedByConditionalAccess({ error: "AADSTS70020: The provided value for the input parameter 'device_code' is not valid." }), false);
    assert.equal(blockedByConditionalAccess({ error: "The sign-in window expired — start again." }), false);
    assert.equal(blockedByConditionalAccess(null), false);
    assert.deepEqual(aadstsCodes("AADSTS53003: blocked. Then AADSTS530036."), [53003, 530036]);
  });
});

describe("Google Chat notifications (lib/webhooks, lib/personal-webhook)", () => {
  const info = { title: "Remote work <policy> & you", actor: "Ana", spaceName: "HR", url: "https://docs.example.org/doc/42" };

  test("google_chat is a format; its body is { text } in Chat's own formatting, escaped", () => {
    assert.ok((WEBHOOK_FORMATS as readonly string[]).includes("google_chat"));
    const body = buildPayload("google_chat", "document.published", info) as { text: string };
    assert.deepEqual(Object.keys(body), ["text"]);
    assert.equal(body.text, googleChatText("document.published", info));
    assert.ok(body.text.startsWith("📣 *CompassDocs — Document published*"), body.text);
    assert.ok(body.text.includes("*Ana* published *“Remote work &lt;policy&gt; &amp; you”* in *HR*."), body.text);
    assert.ok(body.text.endsWith("<https://docs.example.org/doc/42|Open in CompassDocs>"), body.text);
    assert.ok(!/\*\*/.test(body.text), "single asterisks only");
    const noLink = googleChatText("document.published", { ...info, url: "javascript:alert(1)" });
    assert.ok(!noLink.includes("<javascript"), "only an http(s) link becomes a link");
  });

  test("the generic envelope carries a text line for chat tools that read only text", () => {
    const g = buildPayload("generic", "change_request.approved", { title: "Handbook", actor: "Sam", url: "https://docs.example.org/r/1" }) as Record<string, unknown>;
    assert.equal(g.text, plainText("change_request.approved", { title: "Handbook", actor: "Sam", url: "https://docs.example.org/r/1" }));
    assert.equal(g.text, "CompassDocs — Change approved: Sam approved the change to “Handbook” — it's now live.\nhttps://docs.example.org/r/1");
    assert.equal(g.title, "Handbook", "the fields stay");
  });

  test("a personal webhook: https, and a Google Chat URL must be a space's webhook", () => {
    const good = "https://chat.googleapis.com/v1/spaces/AAAA1234/messages?key=AIzaKEY&token=TOKEN%3D";
    assert.deepEqual(personalWebhookCheck(good), { ok: true, url: good, service: "Google Chat" });
    for (const bad of ["https://chat.googleapis.com/v1/spaces/AAAA1234", "https://chat.googleapis.com/v1/spaces/AAAA/messages?key=k", "https://chat.google.com/room/AAAA"]) {
      const r = personalWebhookCheck(bad);
      if (bad.startsWith("https://chat.google.com")) assert.equal(r.ok, true, "chat.google.com isn't the API host: left to the test send");
      else assert.equal(r.ok, false, bad);
    }
    assert.equal(personalWebhookCheck("http://hooks.slack.com/services/x").ok, false);
    assert.equal(personalWebhookCheck("https://user:pw@hooks.slack.com/x").ok, false);
    assert.equal(personalWebhookCheck("").ok, false);
    assert.equal(personalWebhookCheck(`https://example.org/${"a".repeat(600)}`).ok, false);
    assert.equal(webhookService("https://hooks.slack.com/services/x"), "Slack");
    assert.equal(webhookService("https://prod-01.westus.logic.azure.com/workflows/x"), "Microsoft Teams");
    assert.equal(webhookService("https://example.org/hook"), "the webhook");
  });

  test("a test before saving goes only to Google Chat's or Slack's own host, rebuilt (never a host from the request)", () => {
    assert.equal(fixedHostWebhookUrl("https://chat.googleapis.com/v1/spaces/A/messages?key=k&token=t"), "https://chat.googleapis.com/v1/spaces/A/messages?key=k&token=t");
    assert.equal(fixedHostWebhookUrl("https://hooks.slack.com/services/T/B/x"), "https://hooks.slack.com/services/T/B/x");
    assert.equal(fixedHostWebhookUrl("https://chat.googleapis.com:8443/v1/spaces/A/messages"), null, "no other port");
    assert.equal(fixedHostWebhookUrl("http://hooks.slack.com/services/x"), null);
    assert.equal(fixedHostWebhookUrl("https://prod-01.westus.logic.azure.com/workflows/x"), null, "Teams: tested once saved");
    assert.equal(fixedHostWebhookUrl("https://chat.googleapis.com.evil.example/v1"), null);
  });

  test("a test's answer in a sentence", () => {
    assert.deepEqual(webhookAnswer(200, "Google Chat"), { ok: true, status: 200, message: "Delivered: Google Chat accepted the test (HTTP 200)." });
    assert.equal(webhookAnswer(403, "Google Chat").ok, false);
    assert.match(webhookAnswer(404, "Slack").message, /doesn't know this webhook/);
    assert.match(webhookAnswer(500, "Slack").message, /answered HTTP 500/);
  });
});

describe("the SSO vendor (lib/sso-vendor)", () => {
  test("google and generic are kept; anything else is Microsoft", () => {
    assert.equal(asSsoVendor("google"), "google");
    assert.equal(asSsoVendor("generic"), "generic");
    assert.equal(asSsoVendor("okta"), "microsoft");
    assert.equal(asSsoVendor(null), "microsoft");
    assert.equal(GOOGLE_OIDC_AUTHORITY, "https://accounts.google.com");
  });
});

describe("Connections: secret expiry (lib/connections-shared, lib/connections)", () => {
  const row = (key: ConnectionRow["key"], date: string | null, status: ConnectionRow["status"] = "connected"): ConnectionRow => ({
    key,
    vendor: "microsoft",
    name: key,
    purpose: "",
    status,
    facts: "",
    note: "",
    expiry: date ? { kind: "date", date, what: "Client secret" } : { kind: "unknown", date: null, what: "Client secret" },
    href: "/admin/sso",
    vendorHref: null,
  });

  test("a stored expiry is a real YYYY-MM-DD day, or nothing", () => {
    assert.equal(expiryDay("2028-11-10"), "2028-11-10");
    assert.equal(expiryDay("2028-11-10T08:00:00.000Z"), "2028-11-10");
    assert.equal(expiryDay("2028-02-30"), null);
    assert.equal(expiryDay(""), null);
    assert.equal(expiryDay(null), null);
  });

  test("expired, expires soon (30 days, today included), fine, or not on record", () => {
    assert.equal(daysUntil("2026-12-09", NOW), 10);
    assert.equal(expiryState(row("ms_sso", "2026-11-28").expiry, NOW), "expired");
    assert.equal(expiryState(row("ms_sso", "2026-11-29").expiry, NOW), "soon", "the day itself still works");
    assert.equal(expiryState(row("ms_sso", "2026-12-29").expiry, NOW), "soon", "30 days");
    assert.equal(expiryState(row("ms_sso", "2026-12-30").expiry, NOW), "ok");
    assert.equal(expiryState(row("ms_sso", null).expiry, NOW), "unknown");
    assert.equal(expiryState({ kind: "none", date: null, what: "HMAC key" }, NOW), "none");
    assert.deepEqual(expiryChip(row("ms_sso", "2026-11-28").expiry, NOW), { tone: "error", text: "Expired 28 Nov 2026" });
    assert.deepEqual(expiryChip(row("ms_sso", "2026-11-29").expiry, NOW), { tone: "warn", text: "Expires today" });
    assert.deepEqual(expiryChip(row("ms_sso", "2026-11-30").expiry, NOW), { tone: "warn", text: "Expires in 1 day" });
    assert.deepEqual(expiryChip(row("ms_sso", "2026-12-11").expiry, NOW), { tone: "warn", text: "Expires in 12 days" });
    assert.deepEqual(expiryChip(row("ms_sso", "2028-03-14").expiry, NOW), { tone: "ok", text: "Expires 14 Mar 2028" });
    assert.deepEqual(expiryChip(row("ms_sso", null).expiry, NOW), { tone: "neutral", text: "Expiry not recorded" });
  });

  test("the notice names what is expiring, most urgent first; not set up and fine ones are left out", () => {
    const rows = [row("ms_sso", "2026-12-11"), row("ms_directory", "2026-11-01"), row("ms_intune", "2028-01-01"), row("ms_teams_bot", null), row("ms_workspace_mail", "2026-11-01", "not_set_up")];
    assert.deepEqual(expiringKeys(rows, NOW), ["ms_directory", "ms_sso"]);
  });

  test("Entra's Certificates & secrets link only for an application (client) ID", () => {
    assert.equal(entraCredentialsHref("F9C3EF03-83FB-4D50-AE7E-4296271CA096"), "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationMenuBlade/~/Credentials/appId/f9c3ef03-83fb-4d50-ae7e-4296271ca096");
    assert.equal(entraCredentialsHref("not-a-guid"), null);
  });

  test("Intune's recorded expiry counts only for the app it was recorded for", () => {
    const raw = JSON.stringify({ client_id: "f9c3ef03-83fb-4d50-ae7e-4296271ca096", expires: "2028-11-10" });
    assert.equal(intuneExpiryFor(raw, "F9C3EF03-83FB-4D50-AE7E-4296271CA096"), "2028-11-10");
    assert.equal(intuneExpiryFor(raw, "00000000-0000-0000-0000-000000000000"), null, "another app registration entered by hand");
    assert.equal(intuneExpiryFor("", "f9c3ef03-83fb-4d50-ae7e-4296271ca096"), null);
    assert.equal(intuneExpiryFor("{oops", "x"), null);
  });

  test("a SAML signing certificate's last day, PEM or bare base64", () => {
    assert.equal(certificateEnd(CERT), "2031-11-29");
    const bare = CERT.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
    assert.equal(certificateEnd(bare), "2031-11-29");
    assert.equal(certificateEnd("not a certificate"), null);
    assert.equal(certificateEnd(""), null);
  });
});

describe("a CompassDocs Cloud trial (cloudPlan.trialEndsAt)", () => {
  const STARTER = { name: "starter", agentsIncluded: 3, agentsMax: 10, activeUsersLimit: 250, storageGb: 25, aiAllowanceUsd: 15, renewsAt: "2026-12-03" };

  test("read as a day; malformed reads as no trial, never as no plan", () => {
    assert.equal(parsePlanClaim({ ...STARTER, trialEndsAt: "2026-12-03" })?.trialEndsAt, "2026-12-03");
    assert.equal(parsePlanClaim({ ...STARTER, trialEndsAt: "2026-12-03T00:00:00Z" })?.trialEndsAt, "2026-12-03");
    for (const bad of ["2026-02-30", "soon", 20261203, null, "", "2026-12-03 junk"]) {
      const p = parsePlanClaim({ ...STARTER, trialEndsAt: bad });
      assert.ok(p, `still a plan: ${String(bad)}`);
      assert.equal(p!.trialEndsAt, null, String(bad));
    }
    assert.equal(parsePlanClaim(STARTER)?.trialEndsAt, null, "a paid plan");
    assert.equal(trialEndsAtOf(undefined), null);
  });

  test("days left, and the words", () => {
    assert.equal(trialDaysLeft(NOW, "2026-12-03"), 4);
    assert.equal(trialDaysLeft(NOW, "2026-11-29"), 0);
    assert.equal(trialDaysLeft(NOW, "2026-11-20"), 0, "never negative");
    assert.equal(trialLabel(4), "Trial: 4 days left");
    assert.equal(trialLabel(1), "Trial: 1 day left");
    assert.equal(trialLabel(0), "Trial: ends today");
    assert.deepEqual(trialView({ trialEndsAt: "2026-12-03" }, NOW), { endsAt: "2026-12-03", daysLeft: 4 });
    assert.equal(trialView({ trialEndsAt: null }, NOW), null);
  });

  test("AI stops at the allowance during a trial, whatever was chosen; a paid plan keeps the choice", () => {
    assert.deepEqual(spendingInForce({ spending: "keep", capUsd: null }, { trialEndsAt: "2026-12-03", aiAllowanceUsd: 15 }), { spending: "stop", capUsd: null, trialCap: true });
    assert.deepEqual(spendingInForce({ spending: "cap", capUsd: 80 }, { trialEndsAt: "2026-12-03", aiAllowanceUsd: 15 }), { spending: "stop", capUsd: null, trialCap: true });
    assert.deepEqual(spendingInForce({ spending: "keep", capUsd: null }, { trialEndsAt: null, aiAllowanceUsd: 15 }), { spending: "keep", capUsd: null, trialCap: false });
    assert.deepEqual(spendingInForce({ spending: "keep", capUsd: null }, { trialEndsAt: "2026-12-03", aiAllowanceUsd: null }), { spending: "keep", capUsd: null, trialCap: false }, "AI by contract: nothing to stop at");
  });

  test("convert: an email to sales naming the workspace", () => {
    const href = trialConvertHref({ name: "Northwind Traders", id: "ws_2c91e4" });
    assert.ok(href.startsWith(`mailto:${SALES_EMAIL}?subject=`));
    assert.equal(decodeURIComponent(href.split("subject=")[1].split("&")[0]), "Convert Northwind Traders (ws_2c91e4) to a paid plan");
  });

  test("no grace after a trial's licence, in cloud mode only; every other licence keeps its 14 days", () => {
    const trial = { cloudPlan: { ...STARTER, trialEndsAt: "2026-12-03" } };
    assert.equal(licenseGraceDays(trial, { COMPASSDOCS_CLOUD: "1" }), 0);
    assert.equal(licenseGraceDays(trial, {}), GRACE_DAYS, "self-hosted: the claim means nothing");
    assert.equal(licenseGraceDays({ cloudPlan: STARTER }, { COMPASSDOCS_CLOUD: "1" }), GRACE_DAYS, "a paid plan");
    assert.equal(licenseGraceDays({}, { COMPASSDOCS_CLOUD: "1" }), GRACE_DAYS, "an Enterprise licence");
    assert.equal(licenseGraceDays({ cloudPlan: { ...STARTER, trialEndsAt: "junk" } }, { COMPASSDOCS_CLOUD: "1" }), GRACE_DAYS);
  });
});
