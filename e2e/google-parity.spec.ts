import { test, expect, type Page, type Route } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { ADMIN, api, login } from "./helpers";

// Google Workspace parity, release 1 (1.24.0), end to end. Nothing here may
// reach Google or Microsoft: a Send test and the one-click Microsoft setup
// are played in the browser (page.route), and a webhook to Google Chat is
// created only for as long as a test runs (one worker: nothing else fires
// events meanwhile) and deleted after it.
//
//   - Settings → Notifications → Webhooks: the Google Chat format, its URL
//     check, and a test's answer under the row.
//   - Account → Notifications: a personal Google Chat webhook, its rules,
//     and Send test's answer.
//   - Settings → Backups: Use Google Cloud Storage.
//   - Settings → Connections: every Microsoft and Google connection with its
//     secret's expiry (seeded through the settings APIs, the expiry dates
//     written as the one-click setups write them).
//   - Licensed rig only (the community build shows the upsell instead):
//     Single sign-on's identity provider picker with Google's steps, the
//     Google SAML walkthrough, and a one-click setup that Conditional
//     Access blocked.
//
// Screenshots at deviceScaleFactor 2, light and dark, when E2E_SHOTS_DIR is set.

const SHOTS = process.env.E2E_SHOTS_DIR || "";
test.use({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });

async function shoot(page: Page, name: string, target?: ReturnType<Page["locator"]>): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(250);
    if (target) await target.screenshot({ path: path.join(SHOTS, `${name}-${scheme}.png`) });
    else await page.screenshot({ path: path.join(SHOTS, `${name}-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** A day from today (UTC), YYYY-MM-DD. */
function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

async function withDb<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}
const setPlain = (key: string, value: string) =>
  withDb((c) => c.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, value]));
const unset = (...keys: string[]) => withDb((c) => c.query("DELETE FROM settings WHERE key = ANY($1)", [keys]));

const CHAT_URL = "https://chat.googleapis.com/v1/spaces/AAAAe2eTest/messages?key=e2e-not-a-key&token=e2e-not-a-token";
const TENANT = "8f4c2b7e-3d1a-4e6f-9b2c-5a7d1e0f4c93";
const CLIENT = "f9c3ef03-83fb-4d50-ae7e-4296271ca096";
const DIR_CLIENT = "2b1d4a6e-9c3f-4e8a-b7d2-1f6e0c9a5b34";
// A throwaway self-signed certificate (public part only), valid to 29 Nov 2031: Google's SAML signing certificate stands in.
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

async function deleteHooks(page: Page, name: string): Promise<void> {
  const list = await api(page, "/api/admin/webhooks");
  for (const h of (list.body?.webhooks ?? []) as { id: number; name: string }[]) {
    if (h.name === name) await api(page, `/api/admin/webhooks/${h.id}`, { method: "DELETE" });
  }
}

test.describe("Google Chat notifications", () => {
  test("a workspace webhook in Google Chat's format: its URL check, and a test's answer under the row", async ({ page }) => {
    const name = `#it-notices e2e ${Date.now()}`;
    await login(page, ADMIN);
    try {
      await page.goto("/admin/notifications");
      await page.locator("#webhooks").getByRole("button", { name: "Add a webhook" }).click();
      const form = page.locator("#webhooks form");
      await form.getByLabel("Name").fill(name);
      await form.getByLabel("Platform").selectOption("google_chat");
      await expect(form.getByTestId("webhook-url-help")).toContainText("Apps & integrations, then Webhooks");
      // A space link is not a webhook: refused with how to find the right URL.
      await form.getByLabel(/Webhook URL/).fill("https://chat.googleapis.com/v1/spaces/AAAAe2eTest");
      await form.getByRole("button", { name: "Add webhook" }).click();
      await expect(page.getByText(/That isn't a Google Chat webhook/).first()).toBeVisible();
      await form.getByLabel(/Webhook URL/).fill(CHAT_URL);
      await form.getByRole("button", { name: "Add webhook" }).click();
      const row = page.locator("#webhooks li").filter({ hasText: name });
      await expect(row).toBeVisible();
      await expect(row.getByText("Google Chat", { exact: true })).toBeVisible();

      // The test is played: the server would post to Google.
      await page.route("**/api/admin/webhooks/*", (route: Route) =>
        route.request().method() === "PATCH" && route.request().postDataJSON()?.action === "test"
          ? route.fulfill({ json: { ok: true, status: "ok (200)" } })
          : route.fallback()
      );
      await row.getByRole("button", { name: "Test" }).click();
      const result = row.getByTestId("test-result");
      await expect(result).toHaveAttribute("role", "status");
      await expect(result).toContainText("Delivered");
      await expect(result).toContainText("Google Chat accepted the test message: ok (200).");
      await shoot(page, "webhook-google-chat", page.locator("#webhooks"));
    } finally {
      await deleteHooks(page, name);
    }
  });

  test("your own Google Chat webhook: the URL's rules, Send test's answer, and saving", async ({ page }) => {
    await login(page, ADMIN);
    // The test route checks the URL before it sends anything.
    const bad = await api(page, "/api/account/notifications/webhook-test", { method: "POST", body: { url: "http://chat.googleapis.com/v1/spaces/x/messages" } });
    expect(bad.status).toBe(400);
    expect(bad.body?.error).toContain("https://");
    try {
      await page.goto("/account/notifications");
      const card = page.locator("#chat-webhook");
      await expect(card).toContainText("Google Chat, Slack or Teams");
      const field = card.getByTestId("chat-webhook-url");
      await field.fill("https://chat.googleapis.com/v1/spaces/AAAAe2eTest");
      await card.getByRole("button", { name: "Save" }).click();
      await expect(card.getByRole("alert")).toContainText("That isn't a Google Chat webhook");
      await field.fill(CHAT_URL);
      await expect(card.getByText("Unsaved changes")).toBeVisible();
      let sent: unknown = null;
      await page.route("**/api/account/notifications/webhook-test", (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { ok: true, status: 200, message: "Delivered: Google Chat accepted the test (HTTP 200)." } });
      });
      await card.getByRole("button", { name: "Send test" }).click();
      await expect(card.getByTestId("test-result")).toContainText("Delivered: Google Chat accepted the test (HTTP 200).");
      expect(sent).toEqual({ url: CHAT_URL });
      await shoot(page, "personal-chat-webhook", card);
      await card.getByRole("button", { name: "Save" }).click();
      await expect(page.getByText("Your notifications now go to Google Chat too.")).toBeVisible();
      const saved = await api(page, "/api/account/notifications");
      expect(saved.body?.notify_webhook_url).toBe(CHAT_URL);
      // A refusal is said too, and stays.
      await page.unroute("**/api/account/notifications/webhook-test");
      await page.route("**/api/account/notifications/webhook-test", (route) =>
        route.fulfill({ json: { ok: false, status: 404, message: "Google Chat doesn't know this webhook (HTTP 404). Copy its URL again." } })
      );
      await card.getByRole("button", { name: "Send test" }).click();
      await expect(card.getByTestId("test-result")).toContainText("Not delivered");
    } finally {
      await api(page, "/api/account/notifications", { method: "PATCH", body: { notify_webhook_url: "" } });
    }
  });
});

test.describe("Backups to Google Cloud Storage", () => {
  test("Use Google Cloud Storage fills the endpoint and region and says where the HMAC key comes from", async ({ page }) => {
    await login(page, ADMIN);
    const before = await api(page, "/api/admin/backup-destinations");
    test.skip(before.status !== 200, "backups are the platform's here (cloud mode)");
    test.skip(Boolean(before.body?.s3?.configured), "an S3 destination is already set up on this server");
    try {
      await page.goto("/admin/backups");
      const card = page.getByTestId("backup-s3");
      await card.getByRole("button", { name: "Use Google Cloud Storage" }).click();
      await expect(card.getByLabel(/^Endpoint/)).toHaveValue("https://storage.googleapis.com");
      await expect(card.getByLabel("Region")).toHaveValue("auto");
      await expect(card.getByTestId("backup-gcs-help")).toContainText("Interoperability");
      await expect(card.getByText("Google Cloud Storage", { exact: true })).toBeVisible();
      await card.getByLabel("Bucket").fill("district-backups-e2e");
      await card.getByLabel("HMAC access key").fill("GOOG1EE2ENOTAREALKEY");
      await card.getByLabel(/HMAC secret/).fill("e2e-not-a-secret");
      await shoot(page, "backup-gcs", card);
      // Save only: Save & test would reach Google.
      await card.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Destination saved.")).toBeVisible();
      const after = await api(page, "/api/admin/backup-destinations");
      expect(after.body?.s3?.endpoint).toBe("https://storage.googleapis.com");
      expect(after.body?.s3?.region).toBe("auto");
    } finally {
      await api(page, "/api/admin/backup-destinations", { method: "PATCH", body: { provider: "s3", clear: true } });
    }
  });
});

test.describe("Settings → Connections", () => {
  test("every Microsoft and Google connection, each secret's expiry, and what is expiring", async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, ADMIN);
    const hook = `Google Chat e2e ${Date.now()}`;
    const gcsBefore = await api(page, "/api/admin/backup-destinations");
    const backups = gcsBefore.status === 200 && !gcsBefore.body?.s3?.configured;
    try {
      // Microsoft: single sign-on, its secret 12 days from expiry; directory sync, its secret expired 5 days ago.
      expect((await api(page, "/api/admin/sso", { method: "PATCH", body: { vendor: "microsoft", tenant: TENANT, client_id: CLIENT, client_secret: "e2e-not-a-secret", authority: "" } })).status).toBe(200);
      await setPlain("sso_secret_expires", day(12));
      expect((await api(page, "/api/admin/directory/graph", { method: "PATCH", body: { tenant: TENANT, client_id: DIR_CLIENT, client_secret: "e2e-not-a-secret" } })).status).toBe(200);
      await setPlain("directory_graph_secret_expires", day(-5));
      // Google: the SAML app with its certificate, a Chat webhook, Cloud Storage backups.
      expect((await api(page, "/api/admin/saml", { method: "PATCH", body: { idp_issuer: "https://accounts.google.com/o/saml2?idpid=C01e2etest", idp_sso_url: "https://accounts.google.com/o/saml2/idp?idpid=C01e2etest", idp_cert: CERT, allowed_domains: "district.k12.example.us" } })).status).toBe(200);
      expect((await api(page, "/api/admin/webhooks", { method: "POST", body: { name: hook, url: CHAT_URL, format: "google_chat", events: ["policy.retired"] } })).status).toBe(201);
      if (backups) await api(page, "/api/admin/backup-destinations", { method: "PATCH", body: { provider: "s3", bucket: "district-backups-e2e", region: "auto", endpoint: "https://storage.googleapis.com", access_key_id: "GOOG1EE2ENOTAREALKEY", secret_access_key: "e2e-not-a-secret" } });

      await page.goto("/admin/connections");
      await expect(page.getByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
      // What is expiring, most urgent first, each linked to its page.
      const notice = page.getByTestId("connections-expiring");
      await expect(notice).toContainText("2 secrets expire within 30 days or have expired.");
      const links = notice.getByRole("link");
      await expect(links.nth(0)).toHaveText("Microsoft: Directory sync");
      await expect(links.nth(1)).toHaveText("Microsoft: Single sign-on");
      await expect(links.nth(0)).toHaveAttribute("href", "/admin/directory/sync");

      await expect(page.getByTestId("connections-microsoft-summary")).toContainText("2 of 6 connected.".replace("6", String(await page.getByTestId("connections-microsoft").locator("[data-connection]").count())));
      await expect(notice).toContainText(`(expired ${short(day(-5))})`);
      const ms = page.getByTestId("connections-microsoft");
      const sso = ms.locator('[data-connection="ms_sso"]');
      await expect(sso).toHaveAttribute("data-status", "connected");
      await expect(sso.getByTestId("expiry-chip")).toContainText("Expires in 12 days");
      await expect(sso.getByRole("link", { name: "Renew Single sign-on" })).toHaveAttribute("href", "/admin/sso#oidc");
      await expect(sso.getByRole("link", { name: /Certificates & secrets in Entra/ })).toHaveAttribute("href", new RegExp(`/Credentials/appId/${CLIENT}$`));
      const dir = ms.locator('[data-connection="ms_directory"]');
      await expect(dir.getByTestId("expiry-chip")).toContainText(`Expired ${short(day(-5))}`);
      await expect(dir).toHaveAttribute("data-expiry", "expired");
      const mail = ms.locator('[data-connection="ms_workspace_mail"]');
      await expect(mail).toHaveAttribute("data-status", "not_set_up");
      await expect(mail.getByRole("link", { name: "Set up Workspace email" })).toBeVisible();

      const g = page.getByTestId("connections-google");
      const saml = g.locator('[data-connection="google_saml"]');
      await expect(saml).toHaveAttribute("data-status", "connected");
      await expect(saml.getByTestId("expiry-chip")).toContainText("Expires 29 Nov 2031");
      await expect(saml).toContainText("district.k12.example.us");
      await expect(g.locator('[data-connection="google_chat"]')).toContainText("1 webhook");
      await expect(g.locator('[data-connection="google_sso"]')).toHaveAttribute("data-status", "not_set_up");
      await expect(g.locator('[data-connection="google_sso"]')).toContainText("Sign-in uses Microsoft.");
      if (backups) await expect(g.locator('[data-connection="google_gcs"]').getByTestId("expiry-chip")).toContainText("Doesn't expire");
      // The desk's three appear only where the helpdesk is licensed and the viewer may open its settings.
      const desk = await api(page, "/api/helpdesk/admin/settings");
      await expect(ms.locator('[data-connection="ms_teams_bot"]')).toHaveCount(desk.status === 200 ? 1 : 0);

      // The full page, at a laptop and a phone.
      const tall = await page.evaluate(() => (document.querySelector("main")?.scrollHeight ?? 0) + 8);
      await page.setViewportSize({ width: 1280, height: Math.max(900, tall) });
      await shoot(page, "connections");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.getByTestId("connections-expiring")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await shoot(page, "connections-390");
    } finally {
      await deleteHooks(page, hook);
      await api(page, "/api/admin/sso", { method: "PATCH", body: { tenant: "", client_id: "", clear_secret: true } });
      await api(page, "/api/admin/directory/graph", { method: "PATCH", body: { tenant: "", client_id: "", clear_secret: true } });
      await api(page, "/api/admin/saml", { method: "PATCH", body: { idp_issuer: "", idp_sso_url: "", idp_cert: "", allowed_domains: "" } });
      if (backups) await api(page, "/api/admin/backup-destinations", { method: "PATCH", body: { provider: "s3", clear: true } });
      await unset("sso_secret_expires", "directory_graph_secret_expires");
    }
  });

  test("the rail and the settings search find it", async ({ page }) => {
    await login(page, ADMIN);
    await page.goto("/admin");
    await page.getByLabel("Search settings").fill("secret expiry");
    await expect(page.getByRole("link", { name: /Connections/ }).first()).toBeVisible();
  });
});

// --- Licensed rig only --------------------------------------------------------------------------

async function ssoLicensed(page: Page): Promise<boolean> {
  return (await api(page, "/api/admin/sso")).body?.enabled === true;
}

test.describe("Single sign-on (licensed)", () => {
  test.beforeEach(async ({ page }) => {
    await login(page, ADMIN);
    test.skip(!(await ssoLicensed(page)), "the sso entitlement is not licensed in this build: the EE rig runs these");
  });

  test.afterEach(async ({ page }) => {
    await api(page, "/api/admin/sso", { method: "PATCH", body: { vendor: "microsoft", tenant: "", client_id: "", clear_secret: true, authority: "", allowed_domains: "", sso_enabled: false } });
  });

  test("the identity provider picker: Google's steps, ticked from the fields, and the button's words", async ({ page }) => {
    await page.goto("/admin/sso");
    const picker = page.getByRole("radiogroup", { name: "Identity provider" });
    await expect(picker.getByRole("radio", { name: "Microsoft" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("button", { name: "Set up automatically with Microsoft" })).toBeVisible();
    await picker.getByRole("radio", { name: "Google" }).click();
    await expect(page.getByTestId("sso-vendor-pending")).toHaveText("Sign in with Microsoft keeps working until you save.");
    const steps = page.locator("#oidc").getByTestId("connect-google");
    await expect(steps).toContainText("Set up the consent screen as Internal");
    await expect(steps.getByText(/\/api\/ee\/sso\/callback$/)).toBeVisible();
    await expect(steps.getByRole("status")).toHaveText("0 of 4 steps done. Each is ticked from what you fill in below.");
    const oidc = page.locator("#oidc");
    await expect(oidc.getByLabel("Tenant ID")).toHaveCount(0);
    await oidc.getByLabel("Client ID").fill("123456789012-abcdefghijklmnop.apps.googleusercontent.com");
    await oidc.getByLabel(/Client secret/).fill("GOCSPX-e2e-not-a-secret");
    await expect(steps.getByRole("status")).toHaveText("3 of 4 steps done. Each is ticked from what you fill in below.");
    await expect(page.getByTestId("sso-google-no-domain")).toBeVisible();
    await oidc.getByLabel(/Google Workspace domain/).fill("district.k12.example.us");
    await expect(steps.getByRole("status")).toHaveText("Every step is done. Save, then use Test sign-in.");
    await expect(page.getByText("Enable “Sign in with Google” on the login page")).toBeVisible();
    await shoot(page, "sso-google-steps", page.locator("#oidc"));
    await oidc.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Single sign-on settings saved.")).toBeVisible();
    const saved = await api(page, "/api/admin/sso");
    expect(saved.body?.vendor).toBe("google");
    expect(saved.body?.effective_authority).toBe("https://accounts.google.com");
    expect(saved.body?.tenant).toBe("");
    await page.reload();
    await expect(page.getByRole("radiogroup", { name: "Identity provider" }).getByRole("radio", { name: "Google" })).toHaveAttribute("aria-checked", "true");

    // Other: the issuer; a Google issuer typed there is pointed back to Google.
    await page.getByRole("radiogroup", { name: "Identity provider" }).getByRole("radio", { name: "Other" }).click();
    await page.locator("#oidc").getByLabel("Issuer URL").fill("https://accounts.google.com");
    await expect(page.getByTestId("sso-looks-google")).toBeVisible();
    await page.getByTestId("sso-looks-google").getByRole("button", { name: "Use Google" }).click();
    await expect(page.getByRole("radiogroup", { name: "Identity provider" }).getByRole("radio", { name: "Google" })).toHaveAttribute("aria-checked", "true");
  });

  test("Conditional Access blocked the one-click setup: said plainly, with the manual form as the way out", async ({ page }) => {
    let polls = 0;
    await page.route("**/api/ee/sso/setup/start", (route) =>
      route.fulfill({ json: { setup_id: "setup-ca", user_code: "H7KQ2MZP9", verification_uri: "https://microsoft.com/devicelogin", interval: 2, expires_in: 900 } })
    );
    await page.route("**/api/ee/sso/setup/poll", (route) => {
      if (polls++ === 0) return route.fulfill({ json: { status: "pending" } });
      return route.fulfill({
        status: 403,
        json: {
          error: "Your organization's Conditional Access policy blocked this sign-in (sign-in with a code is blocked, as Microsoft recommends), so nothing was created. Enter the app registration by hand instead.",
          code: "conditional_access",
          microsoft: "AADSTS53003: Access has been blocked by Conditional Access policies. The access policy does not allow token issuance.",
        },
      });
    });
    await page.goto("/admin/sso");
    await page.getByRole("button", { name: "Set up automatically with Microsoft" }).click();
    await expect(page.getByText("H7KQ2MZP9")).toBeVisible();
    await expect(page.getByTestId("device-code-blocked-hint")).toContainText("AADSTS53003");
    const notice = page.getByTestId("conditional-access");
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await expect(notice).toContainText("Your organization blocks this kind of Microsoft sign-in.");
    await expect(notice).toContainText("Nothing was created in Entra.");
    await notice.getByText("What Microsoft said").click();
    await expect(notice).toContainText("AADSTS53003: Access has been blocked by Conditional Access policies.");
    await shoot(page, "conditional-access", page.locator("#oidc"));
    await notice.getByRole("button", { name: "Enter the details by hand" }).click();
    await expect(page.locator("#oidc").getByLabel("Tenant ID")).toBeFocused();
  });

  test("Set up with Google Workspace (SAML): the steps, ticked as the app is filled in", async ({ page }) => {
    try {
      await page.goto("/admin/sso");
      const steps = page.getByTestId("saml-google");
      // 1.28.1: SAML needs a workspace address. Without one the page says so and gives no steps to follow.
      if (!(await api(page, "/api/admin/saml")).body.has_address) {
        await expect(page.getByTestId("saml-no-address")).toBeVisible();
        await expect(steps).toHaveCount(0);
        return;
      }
      await expect(steps).not.toHaveAttribute("open", "");
      await steps.getByText("Set up with Google Workspace").click();
      await expect(steps).toContainText("Add a custom SAML app in the Google Admin console");
      await expect(steps.getByRole("status")).toHaveText("0 of 3 steps done. Each is ticked from what you fill in below.");
      await api(page, "/api/admin/saml", { method: "PATCH", body: { idp_issuer: "https://accounts.google.com/o/saml2?idpid=C01e2etest", idp_sso_url: "https://accounts.google.com/o/saml2/idp?idpid=C01e2etest", idp_cert: CERT } });
      await page.reload();
      await expect(page.getByTestId("saml-google")).toHaveAttribute("open", "");
      await expect(page.getByTestId("saml-google").getByRole("status")).toHaveText("2 of 3 steps done. Each is ticked from what you fill in below.");
      await page.getByTestId("saml-google").getByRole("button", { name: "Use “Sign in with Google”" }).click();
      await expect(page.getByTestId("saml-google").getByRole("status")).toHaveText("Everything CompassDocs can check is done. Save, then use Test sign-in.");
      await shoot(page, "saml-google-steps", page.locator("#saml"));
    } finally {
      await api(page, "/api/admin/saml", { method: "PATCH", body: { idp_issuer: "", idp_sso_url: "", idp_cert: "", button_label: "" } });
    }
  });
});
