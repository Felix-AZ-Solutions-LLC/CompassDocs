// Which of an item's links this person can open. An address nobody here
// recognizes is not opened either: the file can come from the website
// (lib/whats-new/remote), so a link is kept only when it is a page this
// person's own navigation would offer.

import "server-only";
import { navCapabilities, capAllowed } from "@/lib/nav-capabilities";
import { NAV_ITEMS } from "@/lib/nav-items";
import { currentNavHref } from "@/lib/nav-sections";
import { reachableSettingsSections } from "@/lib/auth";
import { ACCOUNT_SECTIONS } from "@/lib/account-sections";
import { SETTINGS_SECTIONS, canOpenPage } from "@/lib/settings-sections";
import type { SessionUser } from "@/lib/types";
import type { NewsItem, NewsRelease } from "@/lib/whats-new/select";
import { SETTINGS_CAP, canOpenSettings, deskAccess } from "../(desk)/desk-access";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** Says, for one person, whether a path of the app opens for them. */
export async function linkOpener(user: SessionUser): Promise<(href: string) => Promise<boolean>> {
  const [caps, reachable, desk] = await Promise.all([navCapabilities(user), reachableSettingsSections(user), deskAccess(user).catch(() => null)]);
  return async (href) => {
    const path = href.split(/[?#]/)[0];
    // Your own account; never in a support session, which may not open it.
    if (under(path, "/account")) return !user.support && ACCOUNT_SECTIONS.some((s) => s.href === path);
    // 1.29.14: the front page of Settings, for anyone with a settings page of their own.
    if (path === "/admin") return reachable.length > 0;
    if (under(path, "/admin")) {
      return SETTINGS_SECTIONS.some((s) => (s.href === path ? reachable.includes(s.href) : (s.pages ?? []).some((p) => p.href === path && canOpenPage(reachable, s, p))));
    }
    if (under(path, "/desk/settings")) {
      if (!desk?.licensed || !desk.any) return false;
      const page = path.split("/")[3];
      if (page === "notifications") return desk.agent;
      return !!page && Object.hasOwn(SETTINGS_CAP, page) && canOpenSettings(user, page);
    }
    if (under(path, "/desk/reports")) return !!desk?.licensed && desk.reports;
    // The queue, and what is worked from it.
    if (under(path, "/desk")) return !!desk?.licensed && desk.agent;
    // Tabs of News, for the people who write there.
    if (under(path, "/announcements")) return caps.showAnnouncements;
    if (under(path, "/newsletter")) return caps.showNewsletter;
    // 1.29.10: their old addresses lead to the person's own list.
    if (path === "/training" || path === "/compliance") return capAllowed(caps, "showTodo");
    const at = currentNavHref(path, NAV_ITEMS);
    const item = NAV_ITEMS.find((i) => i.href === at);
    return !!item && capAllowed(caps, item.cap);
  };
}

/** The same releases, without the links this person can't open. The item itself stays. */
export async function withOpenLinks(releases: NewsRelease[], opens: (href: string) => Promise<boolean>): Promise<NewsRelease[]> {
  const keep = async (item: NewsItem): Promise<NewsItem> => (item.link && !(await opens(item.link.href)) ? { ...item, link: undefined } : item);
  return Promise.all(releases.map(async (r) => ({ ...r, items: await Promise.all((r.items ?? []).map(keep)) })));
}
