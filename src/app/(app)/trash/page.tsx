import { Trash2 } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { listTrashedDocuments, purgeExpiredTrash } from "@/lib/db";
import { getAppSettings } from "@/lib/settings-store";
import { settingsForUser } from "@/lib/format";
import { TrashClient } from "@/components/TrashClient";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import type { DocStatus, DocType } from "@/lib/types";
import { one, text, whole } from "@/lib/list-params";
import { mayPreview, mayPurge, mayRestore, trashSeenBy } from "@/lib/trash";

export const dynamic = "force-dynamic";
export const metadata = { title: "Trash" };

const PAGE_SIZE = 50;

export default async function TrashPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Editors and up can see the Trash of the spaces they can see; permanent
  // deletion has a right of its own (lib/trash).
  const user = await requirePermission("editor", "document.restore");
  const settings = await getAppSettings();
  const params = await searchParams;
  const q = text().read(one(params.q));
  let page = whole().read(one(params.page));

  // Enforce the retention window whenever the Trash is opened.
  await purgeExpiredTrash(settings.trash_retention_days);

  const seen = await trashSeenBy(user);
  let { rows, total } = await listTrashedDocuments({ ...seen, q, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  // An old address, or the last rows of the last page just restored: back to the start.
  if (rows.length === 0 && page > 0) ({ rows, total } = await listTrashedDocuments({ ...seen, q, limit: PAGE_SIZE, offset: (page = 0) }));
  const can = new Map<number, { can_preview: boolean; can_restore: boolean }>();
  for (const id of new Set(rows.map((d) => d.space_id))) can.set(id, { can_preview: await mayPreview(user, id), can_restore: await mayRestore(user, id) });
  const retention = settings.trash_retention_days;

  return (
    <PageContainer>
      <PageHeader
        icon={<Trash2 />}
        title="Trash"
        subtitle={
          retention > 0 ? (
            <>
              Deleted documents are kept here and can be restored. They&rsquo;re
              permanently removed <strong>{retention}</strong> day{retention === 1 ? "" : "s"} after
              being trashed.
            </>
          ) : (
            <>Deleted documents are kept here until permanently removed. Auto-purge is off.</>
          )
        }
      />

      <TrashClient
        docs={rows.map((d) => ({
          id: d.id,
          title: d.title,
          type: d.type as DocType,
          status: d.status as DocStatus,
          space_name: d.space_name,
          space_icon: d.space_icon,
          deleted_at: d.deleted_at ?? null,
          deleted_by: d.deleted_by,
          ...can.get(d.space_id)!,
          // Confirmations on record keep a row out of the retention sweep
          // (G3, 1.12.0): the row says so with a chip.
          ack_count: d.ack_count,
          ack_retired_at: d.ack_retired_at ?? null,
        }))}
        total={total}
        page={page}
        pageSize={PAGE_SIZE}
        query={q}
        canPurge={await mayPurge(user)}
        settings={settingsForUser(settings, user)}
        retentionDays={retention}
      />
    </PageContainer>
  );
}
