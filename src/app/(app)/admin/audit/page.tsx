import { requireSettingsSection } from "@/lib/auth";
import { listAuditLog, auditCategories } from "@/lib/audit";
import { featureEnabled } from "@/lib/ee";
import { AuditLog } from "@/components/AuditLog";
import { SettingsPage } from "@/components/SettingsPage";

import { settingsMetadata } from "@/lib/settings-sections";
import { day, one, whole } from "@/lib/list-params";
export const dynamic = "force-dynamic";
export const metadata = settingsMetadata("/admin/audit");

const PAGE_SIZE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireSettingsSection("/admin/audit");
  // 1.21.4: ?category= opens the log filtered (Support access links to "support"). 1.29.0: the days and the page
  // are in the address too, and the rows come from it.
  const sp = await searchParams;
  const asked = one(sp.category) ?? "";
  const from = day().read(one(sp.from));
  const to = day().read(one(sp.to));
  const categories = await auditCategories();
  const category = categories.includes(asked) ? asked : "";
  // UTC days, as the export reads them (api/admin/audit).
  const list = (page: number) =>
    listAuditLog({
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      ...(category ? { category } : {}),
      ...(from ? { from: `${from}T00:00:00Z` } : {}),
      ...(to ? { to: `${to}T23:59:59.999Z` } : {}),
    });
  let page = whole().read(one(sp.page));
  const exportEnabled = await featureEnabled("audit_export");
  let { rows, total } = await list(page);
  // An old address past the end of the log opens it at the start.
  if (rows.length === 0 && page > 0) ({ rows, total } = await list((page = 0)));
  return (
    <SettingsPage href="/admin/audit">
    <AuditLog
      initial={{ rows, total, categories, limit: PAGE_SIZE, page }}
      exportEnabled={exportEnabled}
    />
    </SettingsPage>
  );
}
