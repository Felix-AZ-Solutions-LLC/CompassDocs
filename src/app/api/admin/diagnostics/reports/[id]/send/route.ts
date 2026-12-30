// POST { to, reply_to, note? } → { sent: true }: email a kept diagnostics
// report (1.31.0) to support, as a file, with what is wrong in the text. Sent
// at once, not queued, so an answer here means the mail service took it; when
// it doesn't, 502 says why and the page offers the download instead.

import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { actorFrom, audit, ipFrom } from "@/lib/audit";
import { pool } from "@/lib/db";
import { getReport, reportEmail, reportFilename } from "@/lib/diag/report";
import { scrub } from "@/lib/diag/scrub";
import { readJson } from "@/lib/helpdesk/access";
import { diagnosticsSendRateLimited } from "@/lib/rate-limit";
import { validEmail } from "@/lib/plan-shared";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "system.diagnostics_read");
  if (gate instanceof NextResponse) return gate;
  const report = await getReport((await params).id);
  if (!report) return NextResponse.json({ error: "That report isn't kept any more. Run a full check again." }, { status: 404 });
  const b = await readJson(req, 16 * 1024);
  if (!b) return NextResponse.json({ error: "Send the request as JSON." }, { status: 400 });
  const address = (v: unknown) => (typeof v === "string" && v.trim().length <= 254 && validEmail(v) ? v.trim() : null);
  const [to, replyTo] = [address(b.to), address(b.reply_to)];
  if (!to) return NextResponse.json({ error: "Enter one address to send it to.", field: "to" }, { status: 400 });
  if (!replyTo) return NextResponse.json({ error: "Enter the address support should answer.", field: "reply_to" }, { status: 400 });
  if (diagnosticsSendRateLimited(String(gate.id))) return NextResponse.json({ error: "That's ten reports in an hour. Download this one instead, or try again later." }, { status: 429 });
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 4000) : "";
  const { subject, text } = reportEmail(report, note, { name: gate.name || gate.username, email: replyTo });
  try {
    const [{ sendMailWith }, { getMailMethod }] = await Promise.all([import("@/lib/mailer"), import("@/lib/mail-config")]);
    await sendMailWith(await getMailMethod(), { to: [to], subject, text, replyTo, attachments: [{ filename: reportFilename(report), content: JSON.stringify(report, null, 2) }] });
  } catch (e) {
    const why = scrub(e instanceof Error ? e.message : String(e), 300);
    return NextResponse.json({ error: `The email could not be sent: ${why}` }, { status: 502 });
  }
  await pool().query("UPDATE diag_reports SET sent_to = $2, sent_at = now() WHERE id = $1", [report.id, to]);
  await audit({ actor: actorFrom(gate), action: "diagnostics.send", details: { report: report.id, to }, ip: ipFrom(req) });
  return NextResponse.json({ sent: true });
}
