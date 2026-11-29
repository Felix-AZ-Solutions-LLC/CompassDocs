// Settings → Connections (1.24.0, Google Workspace parity R1): every
// connection to Microsoft and Google, read-only, with each credential's
// expiry (lib/connections). Each row links to the page that manages it.

import { requireSettingsSection } from "@/lib/auth";
import { connectionsView } from "@/lib/connections";
import { settingsMetadata } from "@/lib/settings-sections";
import { SettingsPage } from "@/components/SettingsPage";
import { ConnectionsList } from "@/components/ConnectionsList";

export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/connections");

export default async function ConnectionsPage() {
  const user = await requireSettingsSection("/admin/connections");
  const now = new Date();
  const view = await connectionsView(user, now);
  return (
    <SettingsPage href="/admin/connections">
      <ConnectionsList view={view} now={now} />
    </SettingsPage>
  );
}
