"use client";

// The tabs over News (1.29.11): what everyone reads, and for the people who
// write it, where announcements and newsletters are made. Somebody who only
// reads has one page and no tabs.

import { Mail, Megaphone, Newspaper } from "lucide-react";
import { SubNav, type SubNavItem } from "@/components/SubNav";

export function NewsTabs({ announcements, newsletters }: { announcements: boolean; newsletters: boolean }) {
  if (!announcements && !newsletters) return null;
  const items: SubNavItem[] = [{ href: "/news", label: "News", icon: Newspaper }];
  if (announcements) items.push({ href: "/announcements", label: "Announcements", icon: Megaphone });
  if (newsletters) items.push({ href: "/newsletter", label: "Newsletters", icon: Mail });
  return <SubNav label="News" items={items} root="/news" className="print:hidden" />;
}
