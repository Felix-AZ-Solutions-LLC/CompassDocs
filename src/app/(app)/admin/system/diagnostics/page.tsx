import { requireSettingsSection } from "@/lib/auth";
import { isCloud } from "@/lib/cloud";
import { recentEvents } from "@/lib/diag/journal";
import { listReports } from "@/lib/diag/report";
import { runDiagnostics } from "@/lib/diagnostics";
import { SUPPORT_EMAIL } from "@/lib/plan-shared";
import { settingsMetadata } from "@/lib/settings-sections";
import { DiagnosticsPanel } from "@/components/DiagnosticsPanel";

export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/system", "Diagnostics");

/** The checks of every subsystem, on a page of their own (1.29.14): opening System no longer waits for them. 1.31.0: the full check, its reports and the record of errors. */
export default async function DiagnosticsPage() {
  const user = await requireSettingsSection("/admin/system");
  const [initial, errors, reports] = await Promise.all([runDiagnostics(), recentEvents(25, 7), listReports()]);
  return <DiagnosticsPanel initial={initial} errors={errors} reports={reports} supportEmail={SUPPORT_EMAIL} myEmail={user.email ?? ""} command={isCloud() ? null : "docker compose run --rm --no-deps app node diagnose.cjs"} />;
}
