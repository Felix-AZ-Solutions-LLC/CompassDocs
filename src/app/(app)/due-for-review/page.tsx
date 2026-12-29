import { CalendarClock } from "lucide-react";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { WorkList } from "@/components/WorkList";
import { canSeeDrafts } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { formatDue, settingsForUser } from "@/lib/format";
import { one, text, whole } from "@/lib/list-params";
import { getAppSettings } from "@/lib/settings-store";
import { reviewsDue } from "@/lib/work-lists";

export const dynamic = "force-dynamic";
export const metadata = { title: "Due for review" };

const PAGE_SIZE = 50;

export default async function DueForReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  if (!(await canSeeDrafts(user))) notFound();
  const params = await searchParams;
  const q = text().read(one(params.q));
  let page = whole().read(one(params.page));
  let { rows, total } = await reviewsDue(user, { q, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  // An old address: back to the start.
  if (rows.length === 0 && page > 0) ({ rows, total } = await reviewsDue(user, { q, limit: PAGE_SIZE, offset: (page = 0) }));
  const settings = settingsForUser(await getAppSettings(), user);
  return (
    <PageContainer>
      <PageHeader
        icon={<CalendarClock />}
        title="Due for review"
        subtitle="Published documents whose review date has come, the longest overdue first. Open one, check it, and mark it as reviewed there."
      />
      {total === 0 && !q ? (
        <EmptyState icon={<CalendarClock />} title="Nothing is due" body="A document with a review schedule appears here on its date. Set one with the calendar button on a document." />
      ) : (
        <WorkList
          rows={rows.map((d) => ({ id: d.id, title: d.title, href: `/doc/${d.id}`, space: `${d.space_icon} ${d.space_name}`, when: d.review_due_at ? formatDue(d.review_due_at, settings) : "" }))}
          total={total}
          page={page}
          pageSize={PAGE_SIZE}
          filterLabel="Filter documents due for review"
          whenLabel="Due"
        />
      )}
    </PageContainer>
  );
}
