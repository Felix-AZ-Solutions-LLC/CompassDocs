import { requireSettingsSection } from "@/lib/auth";
import { getSystemInfo } from "@/lib/system-info";
import { getAppSettings } from "@/lib/settings-store";
import { settingsForUser } from "@/lib/format";
import { isCloud } from "@/lib/cloud";
import { SystemPanel } from "@/components/SystemPanel";
import { UpdatePanel } from "@/components/UpdatePanel";
import { Card } from "@/components/Card";
import { Chip } from "@/components/Chip";
import { CloudManagedNote } from "@/components/CloudManaged";

import { settingsMetadata } from "@/lib/settings-sections";
export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/system");

export default async function SystemPage() {
  const user = await requireSettingsSection("/admin/system");
  const cloud = isCloud();
  const [info, settings] = await Promise.all([getSystemInfo(), getAppSettings()]);
  return (
    <div className="space-y-4">
      {/* 1.21.0: CompassDocs Cloud installs new versions (lib/cloud), so the
          update check and the one-click updater give way to a note. */}
      {cloud ? (
        <Card
          padding="p-4"
          title="Version & updates"
          actions={<Chip>v{info.app.version}</Chip>}
        >
          <CloudManagedNote area="updates" />
        </Card>
      ) : (
        <UpdatePanel />
      )}
      <SystemPanel info={info} settings={settingsForUser(settings, user)} cloud={cloud} />
    </div>
  );
}
