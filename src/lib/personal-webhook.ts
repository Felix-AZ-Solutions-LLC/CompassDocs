// A person's own chat webhook (Account → Notifications → Chat webhook): the
// rules for the URL and the words for a test's answer (1.24.0). Pure, no I/O:
// the account route saves the URL, the webhook-test route sends one message,
// and lib/notifications posts their notifications to it as { text }, which
// Google Chat, Slack and Teams incoming webhooks all take.

export const PERSONAL_WEBHOOK_MAX = 500;

/** The chat service a webhook URL belongs to, in words ("Google Chat"), or "the webhook" when it is none we know. */
export function webhookService(url: string): string {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "the webhook";
  }
  if (host === "chat.googleapis.com") return "Google Chat";
  if (host === "hooks.slack.com") return "Slack";
  if (host.endsWith(".webhook.office.com") || host.endsWith(".logic.azure.com") || host.endsWith(".environment.api.powerplatform.com")) return "Microsoft Teams";
  if (host.endsWith(".webex.com") || host === "webexapis.com") return "Webex";
  return "the webhook";
}

export type WebhookCheck = { ok: true; url: string; service: string } | { ok: false; error: string };

/**
 * Check a personal webhook URL before it is saved or tested: https only (it
 * carries the channel's secret), at most 500 characters, no user name or
 * password in it. A Google Chat URL must be a space's incoming webhook
 * (/v1/spaces/…/messages with its key and token), the one shape Chat hands
 * out, so a copied space link is caught here rather than failing silently.
 * An empty URL is "off" for saving; the caller decides whether it may be.
 */
export function personalWebhookCheck(raw: string): WebhookCheck {
  const url = raw.trim();
  if (!url) return { ok: false, error: "Paste the webhook URL first." };
  if (url.length > PERSONAL_WEBHOOK_MAX) return { ok: false, error: "That webhook URL is too long." };
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, error: "That isn't a web address. Paste the whole webhook URL." };
  }
  if (u.protocol !== "https:") return { ok: false, error: "Webhook URL must start with https://." };
  if (u.username || u.password) return { ok: false, error: "A webhook URL has no user name or password in it." };
  if (u.hostname.toLowerCase() === "chat.googleapis.com") {
    const space = /^\/v1\/spaces\/[^/]+\/messages$/.test(u.pathname);
    if (!space || !u.searchParams.get("key") || !u.searchParams.get("token")) {
      return {
        ok: false,
        error: "That isn't a Google Chat webhook. In the space, open Apps & integrations, then Webhooks, add one and copy its URL: it ends in /messages?key=…&token=….",
      };
    }
  }
  return { ok: true, url, service: webhookService(url) };
}

/** The test message itself. */
export function personalWebhookTestText(name: string): string {
  return `Test from CompassDocs: ${name}'s notifications will be posted here.`;
}

/** A test's answer in a sentence, from the HTTP status the chat service gave. */
export function webhookAnswer(status: number, service: string): { ok: boolean; status: number; message: string } {
  if (status >= 200 && status < 300) return { ok: true, status, message: `Delivered: ${service} accepted the test (HTTP ${status}).` };
  if (status === 401 || status === 403)
    return { ok: false, status, message: `${service} refused the test (HTTP ${status}). The webhook may have been deleted, or webhooks are turned off for the space.` };
  if (status === 404) return { ok: false, status, message: `${service} doesn't know this webhook (HTTP 404). Copy its URL again.` };
  if (status === 429) return { ok: false, status, message: `${service} asked to slow down (HTTP 429). Try again in a minute.` };
  return { ok: false, status, message: `${service} answered HTTP ${status}, so the test didn't arrive.` };
}

/**
 * A webhook URL on screen, rebuilt on its chat service's own fixed host, or
 * null when it is on no host we know (1.24.0). The webhook test sends to a
 * URL the request carries, so its host must never come from the request
 * (CodeQL js/request-forgery, as lib/chat-ask slackResponseUrl): Google
 * Chat's and Slack's hosts are constants here, and anything else is tested
 * only once it is saved (the saved URL is the one sent to).
 */
export function fixedHostWebhookUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
  const path = u.pathname.replace(/^\/+/, "");
  if (u.hostname === "chat.googleapis.com") return `https://chat.googleapis.com/${path}${u.search}`;
  if (u.hostname === "hooks.slack.com") return `https://hooks.slack.com/${path}${u.search}`;
  return null;
}
