import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canAccessSection } from "@/lib/section-access";
import { listGroups, listWebhooks } from "@/lib/db";
import { listAnnouncements } from "@/lib/announcements";
import { mailConfigured } from "@/lib/mail-config";
import { canUseNewsletter } from "@/lib/newsletter-access";
import { AnnouncementsAdmin } from "@/components/AnnouncementsAdmin";
import { PageContainer } from "@/components/PageWidth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Announcements" };

// Writing announcements: a tab of News since 1.29.11, at its old address.
// Admins plus anyone granted the Announcements section (Settings → Section
// access); everyone else reads News.

export default async function AnnouncementsPage() {
  const user = await requireUser();
  if (!(await canAccessSection(user, "announcements"))) redirect("/news");
  const [announcements, groups, hooks, mail] = await Promise.all([listAnnouncements(), listGroups(), listWebhooks(), mailConfigured()]);
  return (
    <PageContainer>
      <AnnouncementsAdmin
        // Dates as the API sends them.
        initial={JSON.parse(JSON.stringify(announcements))}
        groups={groups.map((g) => ({ id: g.id, name: g.name, member_count: g.member_count }))}
        mailReady={mail}
        webhookCount={hooks.filter((h) => h.enabled === 1 && (h.events ?? []).includes("announcement.posted")).length}
        newsletters={canUseNewsletter(user)}
      />
    </PageContainer>
  );
}
