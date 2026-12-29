import { Bell, Settings } from "lucide-react";
import { buttonClass } from "@/components/Button";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one, oneOf } from "@/lib/list-params";
import { listNotificationsFor, unreadNotificationCount } from "@/lib/db";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { NotificationsInbox } from "@/components/NotificationsInbox";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications" };

const PAGE = 50;

// The full inbox behind the bell (1.5.2): everything the dropdown shows,
// plus history. The bell caps at 30 rows with no way to the older ones.
export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const view = oneOf(["all", "unread"], "all").read(one((await searchParams).show));
  const [rows, unread] = await Promise.all([
    listNotificationsFor(user.id, PAGE + 1, undefined, view === "unread"),
    unreadNotificationCount(user.id),
  ]);
  const more = rows.length > PAGE;

  return (
    <PageContainer>
      <PageHeader
        icon={<Bell />}
        title="Notifications"
        subtitle="Mentions, comments, review requests and reminders, newest first."
        actions={
          <Link href="/account/notifications" className={buttonClass("secondary")}>
            <Settings className="h-4 w-4" aria-hidden /> Settings
          </Link>
        }
      />
      <NotificationsInbox
        initial={more ? rows.slice(0, PAGE) : rows}
        initialMore={more}
        initialUnread={unread}
        view={view}
      />
    </PageContainer>
  );
}
