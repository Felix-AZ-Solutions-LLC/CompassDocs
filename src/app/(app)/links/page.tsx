import Link from "next/link";
import { buttonClass } from "@/components/Button";
import { Plus, SquareArrowOutUpRight, Link2 } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { listLinkCategories, listLinksVisibleTo } from "@/lib/db";
import type { QuickLink } from "@/lib/db";
import { getAppSettings } from "@/lib/settings-store";
import { EmptyState } from "@/components/form";
import { SettingsLink } from "@/components/SettingsLink";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { LinksBoard } from "@/components/LinksBoard";
import { getPinnedQuickLinks } from "@/lib/quick-links";
import { helpTrigger } from "@/components/helpdesk/help/trigger-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Links" };

// The Quick links launchpad: admin-curated external shortcuts, grouped by
// category and filtered to what the signed-in user's groups may see. Each
// card keeps the link's real href; TrackedLink records the click (1.17.0).
// The filter and the pins are LinksBoard's (1.29.2).
export default async function LinksPage() {
  const user = await requireUser();
  const [categories, links, settings, broken, pinned] = await Promise.all([
    listLinkCategories(),
    listLinksVisibleTo(user.role === "admin" ? "all" : user.id),
    getAppSettings(),
    // "This link is broken" (Helpdesk 1.19.0), when the person may raise a request.
    helpTrigger(user, "link"),
    getPinnedQuickLinks(user),
  ]);

  const byCategory = new Map<number | null, QuickLink[]>();
  for (const l of links) {
    const key = l.category_id;
    (byCategory.get(key) ?? byCategory.set(key, []).get(key)!).push(l);
  }
  const sections: { name: string; links: QuickLink[] }[] = [];
  for (const c of categories) {
    const rows = byCategory.get(c.id);
    if (rows?.length) sections.push({ name: c.name, links: rows });
  }
  const uncategorized = byCategory.get(null);
  if (uncategorized?.length) sections.push({ name: "General", links: uncategorized });

  return (
    <PageContainer>
      <PageHeader
        icon={<Link2 />}
        title="Links"
        subtitle="Shortcuts to the tools and sites your team uses."
        actions={
          user.role === "admin" && (
            <Link
              href="/admin/links"
              className={buttonClass("secondary")}
            >
              Manage links
            </Link>
          )
        }
      />

      {sections.length === 0 && (
        <EmptyState
          icon={<SquareArrowOutUpRight />}
          title="No links yet"
          body={
            user.role === "admin"
              ? <>Add shortcuts to the tools your team uses in <SettingsLink href="/admin/links" />.</>
              : "Your admin hasn't added any shortcuts yet."
          }
          action={
            user.role === "admin"
              ? { href: "/admin/links", label: "Add links", icon: <Plus /> }
              : undefined
          }
        />
      )}

      {sections.length > 0 && (
        <LinksBoard
          sections={sections.map((s) => ({
            name: s.name,
            links: s.links.map((l) => ({ id: l.id, title: l.title, url: l.url, description: l.description, image: imageOf(l, settings.logo_url) })),
          }))}
          pins={pinned.flatMap((p) => (p.pinId === null ? [] : [{ pinId: p.pinId, linkId: p.linkId ?? null }]))}
          broken={broken}
        />
      )}
    </PageContainer>
  );
}

// Icon precedence: cached favicon / custom upload → workspace logo (brand) →
// none (LinksBoard draws a letter tile in the accent colour).
function imageOf(link: QuickLink, brandLogo?: string): string | undefined {
  if (link.icon_file && link.icon_mime) return `/api/links/icon/${link.id}`;
  return link.icon_type === "brand" && brandLogo ? brandLogo : undefined;
}
