import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { listWebhooks, createWebhook } from "@/lib/db";
import { WEBHOOK_EVENTS, WEBHOOK_FORMATS } from "@/lib/webhooks";
import { personalWebhookCheck } from "@/lib/personal-webhook";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import type { SessionUser } from "@/lib/types";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validEmails(list: string): boolean {
  const parts = list.split(",").map((a) => a.trim()).filter(Boolean);
  // Length first (an address is at most 254 characters): EMAIL_RE backtracks quadratically on a long run of dots.
  return parts.length > 0 && parts.every((a) => a.length <= 254 && EMAIL_RE.test(a));
}

/** Webhook URLs embed their secret — only ever return a masked preview. */
function maskUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.length > 18 ? u.pathname.slice(0, 12) + "…" : u.pathname;
    return `${u.origin}${path}`;
  } catch {
    return url.slice(0, 30) + "…";
  }
}

function view(hooks: Awaited<ReturnType<typeof listWebhooks>>) {
  return hooks.map((h) => ({
    id: h.id,
    name: h.name,
    url_preview: h.format === "email" ? h.url : maskUrl(h.url),
    format: h.format,
    events: h.events,
    space_ids: h.space_ids ?? [],
    enabled: h.enabled === 1,
    last_sent_at: h.last_sent_at,
    last_status: h.last_status,
  }));
}

export async function GET() {
  const gate = await apiGuard("admin", "integration.webhook_read");
  if (gate instanceof NextResponse) return gate;
  return NextResponse.json({ webhooks: view(await listWebhooks()) });
}

export async function POST(req: Request) {
  const gate = await apiGuard("admin", "integration.webhook_manage");
  if (gate instanceof NextResponse) return gate;
  const user = gate as SessionUser;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const format = WEBHOOK_FORMATS.includes(body?.format) ? body.format : "generic";
  const url = String(body?.url ?? "").trim();
  if (format === "email") {
    if (!validEmails(url)) {
      return NextResponse.json(
        { error: "Enter one or more email addresses, comma-separated." },
        { status: 400 }
      );
    }
  } else if (format === "google_chat") {
    // 1.24.0: a Google Chat space's incoming webhook, https, in the one shape Chat hands out.
    const checked = personalWebhookCheck(url);
    if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  } else {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    } catch {
      return NextResponse.json({ error: "Enter a valid http(s) webhook URL." }, { status: 400 });
    }
  }
  const events = (Array.isArray(body?.events) ? body.events : []).filter((e: string) =>
    (WEBHOOK_EVENTS as readonly string[]).includes(e)
  );
  if (!events.length) {
    return NextResponse.json({ error: "Pick at least one event." }, { status: 400 });
  }

  const spaceIds = (Array.isArray(body?.space_ids) ? body.space_ids : [])
    .map((n: unknown) => Number(n))
    .filter((n: number) => Number.isInteger(n) && n > 0);
  await createWebhook({ name: String(body?.name ?? "").trim(), url, format, events, spaceIds });
  await audit({
    actor: actorFrom(user),
    action: "settings.webhook_created",
    details: { format, events },
    ip: ipFrom(req),
  });
  return NextResponse.json({ ok: true, webhooks: view(await listWebhooks()) }, { status: 201 });
}
