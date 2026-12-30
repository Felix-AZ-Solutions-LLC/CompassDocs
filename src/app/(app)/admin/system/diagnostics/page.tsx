import { requireSettingsSection } from "@/lib/auth";
import { runDiagnostics } from "@/lib/diagnostics";
import { settingsMetadata } from "@/lib/settings-sections";
import { DiagnosticsPanel } from "@/components/DiagnosticsPanel";

export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/system", "Diagnostics");

/** The checks of every subsystem, on a page of their own (1.29.14): opening System no longer waits for them. */
export default async function DiagnosticsPage() {
  await requireSettingsSection("/admin/system");
  return <DiagnosticsPanel initial={await runDiagnostics()} />;
}
