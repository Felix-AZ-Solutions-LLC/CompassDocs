import { FilePen, Plus } from "lucide-react";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { WorkList } from "@/components/WorkList";
import { canSeeDrafts, editableScopeFor, scopeAllows } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { one, text, whole } from "@/lib/list-params";
import { timeAgo } from "@/lib/ui";
import { myDrafts } from "@/lib/work-lists";

export const dynamic = "force-dynamic";
export const metadata = { title: "My drafts" };

const PAGE_SIZE = 50;

export default async function MyDraftsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  if (!(await canSeeDrafts(user))) notFound();
  const params = await searchParams;
  const q = text().read(one(params.q));
  let page = whole().read(one(params.page));
  let { rows, total } = await myDrafts(user, { q, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  // An old address: back to the start.
  if (rows.length === 0 && page > 0) ({ rows, total } = await myDrafts(user, { q, limit: PAGE_SIZE, offset: (page = 0) }));
  const editable = await editableScopeFor(user);
  return (
    <PageContainer>
      <PageHeader icon={<FilePen />} title="My drafts" subtitle="Documents you started and haven't published, newest first." />
      {total === 0 && !q ? (
        <EmptyState icon={<FilePen />} title="No drafts" body="A document you start and don't publish yet waits here." action={{ href: "/doc/new", label: "New document", icon: <Plus /> }} />
      ) : (
        <WorkList
          rows={rows.map((d) => ({
            id: d.id,
            title: d.title,
            href: scopeAllows(editable, d.space_id) ? `/doc/${d.id}/edit` : `/doc/${d.id}`,
            space: `${d.space_icon} ${d.space_name}`,
            when: timeAgo(d.updated_at),
          }))}
          total={total}
          page={page}
          pageSize={PAGE_SIZE}
          filterLabel="Filter my drafts"
          whenLabel="Last change"
        />
      )}
    </PageContainer>
  );
}
