import { Newspaper } from "lucide-react";
import { EmptyState } from "@/components/form";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { NewsFeed } from "@/components/news/NewsFeed";
import { NewsTabs } from "@/components/news/NewsTabs";
import { WriteNews } from "@/components/news/WriteNews";
import { requireUser } from "@/lib/auth";
import { one, oneOf, text, whole } from "@/lib/list-params";
import { newsFor } from "@/lib/news";
import { NEWS_KINDS } from "@/lib/news-shared";
import { canUseNewsletter } from "@/lib/newsletter-access";
import { canAccessSection } from "@/lib/section-access";

export const dynamic = "force-dynamic";
export const metadata = { title: "News" };

// News (1.29.11), for everyone: the announcements and newsletters this person
// was meant to get, also the ones off their dashboard. The people who write
// them have two more tabs.

export default async function NewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const kind = oneOf(NEWS_KINDS, "all").read(one(params.kind));
  const q = text().read(one(params.q));
  let page = whole(0, 100_000).read(one(params.page));
  let [{ items, total }, announcements] = await Promise.all([newsFor(user.id, { kind, q, page }), canAccessSection(user, "announcements")]);
  // An old address: back to the start.
  if (items.length === 0 && page > 0) ({ items, total } = await newsFor(user.id, { kind, q, page: (page = 0) }));
  const newsletters = canUseNewsletter(user);
  return (
    <PageContainer>
      <PageHeader
        icon={<Newspaper />}
        title="News"
        subtitle="Announcements and newsletters for you, newest first. What you dismiss from the dashboard stays here."
        actions={<WriteNews announcements={announcements} newsletters={newsletters} />}
        className="mb-5"
      />
      <NewsTabs announcements={announcements} newsletters={newsletters} />
      {total === 0 && !q && kind === "all" ? (
        <EmptyState icon={<Newspaper />} title="No news yet" body="Announcements and newsletters for you are kept here, so you can read them again." />
      ) : (
        <NewsFeed items={items} total={total} page={page} />
      )}
    </PageContainer>
  );
}
