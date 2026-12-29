import { requireSettingsSection } from "@/lib/auth";
import { SettingsPage } from "@/components/SettingsPage";
import { SubNav } from "@/components/SubNav";

export const dynamic = "force-dynamic";

export default async function SystemLayout({ children }: { children: React.ReactNode }) {
  await requireSettingsSection("/admin/system");
  return (
    <SettingsPage href="/admin/system">
      <SubNav label="System settings" section="/admin/system" root="/admin/system" />
      {children}
    </SettingsPage>
  );
}
