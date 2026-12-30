import { ClipboardCheck } from "lucide-react";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { ReviewScreen } from "@/components/review/ReviewScreen";
import { requirePermission } from "@/lib/auth";
import { one, oneOf, text, whole } from "@/lib/list-params";
import { reviewQueue } from "@/lib/review-queue";
import { REVIEW_KINDS } from "@/lib/review-shared";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review queue" };

const PAGE_SIZE = 50;

export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("approver", "change_request.read");
  const params = await searchParams;
  const q = text().read(one(params.q));
  const kind = oneOf(["all", ...REVIEW_KINDS], "all").read(one(params.show));
  const show = kind === "all" ? undefined : kind;
  let page = show ? whole().read(one(params.page)) : 0;
  let queue = await reviewQueue(user, { q, show, limit: PAGE_SIZE, offset: page * PAGE_SIZE });
  // An old address: back to the start.
  if (show && page > 0 && queue[show].rows.length === 0) queue = await reviewQueue(user, { q, show, limit: PAGE_SIZE, offset: (page = 0) });
  return (
    <PageContainer>
      <ReviewScreen
        queue={queue}
        page={page}
        pageSize={PAGE_SIZE}
        header={<PageHeader icon={<ClipboardCheck />} title="Review queue" subtitle="Read a change and decide, answer suggestions, and check documents whose review date has come." />}
        empty={{ title: "The queue is empty", body: "Changes and suggestions people send, and documents due for review, land here." }}
      />
    </PageContainer>
  );
}
