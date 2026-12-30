import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Megaphone } from "lucide-react";
import { NoticeCard } from "@/components/news/NoticeCard";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { requireUser } from "@/lib/auth";
import { noticeFor } from "@/lib/news";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "News" };

// One announcement (1.29.11): where its email and its row in News lead.
// Somebody it isn't for, or who comes after it was taken down, lands on News.

export default async function NoticePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const notice = await noticeFor(user.id, Number((await params).id));
  if (!notice) redirect("/news");
  return (
    <PageContainer>
      <PageHeader back={{ href: "/news", label: "News" }} icon={<Megaphone />} title={notice.title} />
      <NoticeCard body={notice.body} level={notice.level} author={notice.author_name} at={notice.at} edited={notice.edited_at} groups={notice.groups} />
    </PageContainer>
  );
}
