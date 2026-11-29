// POST /api/account/notifications/webhook-test { url } → { ok, status, message }
//   Account → Notifications, Chat webhook (1.24.0): one test message to the
//   webhook URL on screen. A Google Chat or Slack URL is tried before it is
//   saved, rebuilt on that service's fixed host (lib/personal-webhook
//   fixedHostWebhookUrl: the host never comes from the request); any other
//   URL (Teams' hosts vary by tenant) is tested once it is saved, and the
//   saved URL is the one sent to. The same body notifications
//   send ({ text }), through the same SSRF-guarded fetch, five seconds at
//   most; the answer says what the chat service said, in a sentence. Rate
//   limited per person. Sends nothing else and changes nothing.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { readJson } from "@/lib/helpdesk/access";
import { webhookTestRateLimited } from "@/lib/rate-limit";
import { fixedHostWebhookUrl, personalWebhookCheck, personalWebhookTestText, webhookAnswer } from "@/lib/personal-webhook";
import { getUserById } from "@/lib/db";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await apiGuard("viewer", "account.notification_prefs_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;
  if (webhookTestRateLimited(String(user.id))) {
    return NextResponse.json({ error: "That's a lot of tests. Wait a minute and try again." }, { status: 429 });
  }
  const body = await readJson(req, 4 * 1024);
  const checked = personalWebhookCheck(typeof body?.url === "string" ? body.url : "");
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  let target = fixedHostWebhookUrl(checked.url);
  if (!target) {
    const saved = (await getUserById(user.id))?.notify_webhook_url?.trim() ?? "";
    if (!saved || saved !== checked.url) {
      return NextResponse.json({ error: "Save the webhook first, then send a test: only Google Chat and Slack webhooks can be tried before they are saved.", code: "save_first" }, { status: 409 });
    }
    target = saved;
  }
  try {
    const { safeFetch } = await import("@/lib/safe-fetch");
    const res = await safeFetch(target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: personalWebhookTestText(user.name || user.username) }),
      signal: AbortSignal.timeout(5_000),
    });
    return NextResponse.json(webhookAnswer(res.status, checked.service));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, status: 0, message: `The test didn't reach ${checked.service}: ${why.slice(0, 160)}` });
  }
}
