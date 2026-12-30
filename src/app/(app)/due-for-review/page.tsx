import { CalendarClock } from "lucide-react";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { ReviewScreen } from "@/components/review/ReviewScreen";
import { canSeeDrafts } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { one, text, whole } from "@/lib/list-params";
import { dueQueue } from "@/lib/review-queue";

export const dynamic = "force-dynamic";
export const metadata = { title: "Due for review" };

const PAGE_SIZE = 50;

// The review queue's third part on its own (1.29.13), for the people who look
// after a space without reviewing changes for it.
export default async function DueForReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  if (!(await canSeeDrafts(user))) notFound();
  const params = await searchParams;
  const q = text().read(one(params.q));
  let page = whole().read(one(params.page));
  let queue = await dueQueue(user, { q, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  // An old address: back to the start.
  if (page > 0 && queue.due.rows.length === 0) queue = await dueQueue(user, { q, limit: PAGE_SIZE, offset: (page = 0) });
  return (
    <PageContainer>
      <ReviewScreen
        queue={queue}
        page={page}
        pageSize={PAGE_SIZE}
        only="due"
        header={<PageHeader icon={<CalendarClock />} title="Due for review" subtitle="Published documents whose review date has come, the longest overdue first. Read one and say it is still correct, or edit it." />}
        empty={{ title: "Nothing is due", body: "A document with a review schedule appears here on its date. Set one with the calendar button on a document." }}
      />
    </PageContainer>
  );
}
