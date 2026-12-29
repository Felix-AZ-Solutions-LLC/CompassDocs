import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isCloud } from "@/lib/cloud";
import { attentionFor, recentChangesFor, settingsReach, usedPagesFor } from "@/lib/settings-home";
import { knownUpdate } from "@/lib/version";
import { SettingsHome } from "@/components/SettingsHome";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

// The front page of Settings (1.29.14, lib/settings-home). Until then this address was System, which is at
// /admin/system with its checks beside it. Open to anyone with a settings page of their own.
export default async function SettingsFrontPage() {
  const user = await requireUser();
  const reach = await settingsReach(user);
  if (reach.reachable.length === 0) redirect("/");
  const [attention, used, recent] = await Promise.all([attentionFor(user, reach), usedPagesFor(user), recentChangesFor(reach)]);
  return <SettingsHome reach={reach} attention={attention} used={used} recent={recent} askUpdate={!isCloud() && reach.reachable.includes("/admin/system") && knownUpdate() === null} />;
}
