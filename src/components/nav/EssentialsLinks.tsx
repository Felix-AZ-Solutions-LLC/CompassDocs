"use client";

// Directory, Links, News and Status, in the bar across the top (1.34.0,
// STYLEGUIDE §The sidebar): one click from any page. The one you are on is lit
// as a section on the rail is. A phone's bar has no room for them, so there
// they are the rail's Essentials (SidebarClient).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "@/lib/nav-items";
import { NAV_GROUPS, currentNavHref } from "@/lib/nav-sections";
import { LinkPending } from "../PendingLink";
import { BAR_BUTTON } from "../NotificationsBell";

const ESSENTIALS = NAV_GROUPS.filter((g) => g.id === "essentials").flatMap((g) => g.hrefs);

export function EssentialsLinks({ allowed, serviceProblems }: { allowed: string[]; serviceProblems: number }) {
  const pathname = usePathname();
  const at = currentNavHref(pathname, NAV_ITEMS);
  const items = ESSENTIALS.flatMap((href) => (allowed.includes(href) ? NAV_ITEMS.filter((i) => i.href === href) : []));
  if (items.length === 0) return null;
  return (
    <nav aria-label="Essentials" className="mr-1 hidden items-center gap-0.5 border-r border-white/20 pr-2 md:flex">
      {items.map(({ href, label, icon: Icon }) => {
        const problems = href === "/status" ? serviceProblems : 0;
        return (
          <Link
            key={href}
            href={href}
            aria-label={problems > 0 ? `${label}, ${problems} ${problems === 1 ? "service problem" : "service problems"}` : label}
            aria-current={href === at ? (pathname === href ? "page" : "true") : undefined}
            data-tt={label}
            data-tt-pos="bottom"
            className={`${BAR_BUTTON} ${href === at ? "bg-surface text-compass-700" : ""}`}
          >
            <Icon className="h-4.5 w-4.5" aria-hidden />
            {problems > 0 && <span className="nav-dot" data-testid="status-dot" aria-hidden />}
            <LinkPending className="absolute bottom-0.5 right-0.5" />
          </Link>
        );
      })}
    </nav>
  );
}
