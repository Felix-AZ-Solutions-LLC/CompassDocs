import { AccountPage } from "@/components/AccountPage";
import { requireUser } from "@/lib/auth";
import { getAppSettings } from "@/lib/settings-store";
import { PreferencesPanel } from "@/components/PreferencesPanel";

export const dynamic = "force-dynamic";
export const metadata = { title: "Preferences" };

export default async function PreferencesPage() {
  const user = await requireUser();
  const settings = await getAppSettings();

  return (
    <AccountPage href="/account/preferences">
      <PreferencesPanel
        initialTheme={user.theme}
        initialDarkStyle={user.dark_style ?? "workspace"}
        workspaceDarkStyle={settings.dark_style}
        initialScale={user.ui_scale}
        initialTimezone={user.timezone}
        browserTimezone={user.browser_timezone ?? ""}
        initialDateFormat={user.date_format}
        initialSingleKey={user.single_key_shortcuts}
        workspaceTimezone={settings.timezone}
      />
    </AccountPage>
  );
}
