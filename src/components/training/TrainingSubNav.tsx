"use client";

// Training's pages, in Compliance's order. A client component because icon
// components can't cross from the server layout into the shared SubNav.

import { Boxes, ChartColumn, Layers, Settings2, ShieldCheck, Users } from "lucide-react";
import { SubNav, type SubNavItem } from "@/components/SubNav";

const ITEMS: SubNavItem[] = [
  { href: "/training/overview", label: "Overview", icon: ChartColumn },
  { href: "/training/decks", label: "Decks", icon: Layers },
  { href: "/training/people", label: "People", icon: Users },
  { href: "/training/programs", label: "Programs", icon: Boxes },
  { href: "/training/evidence", label: "Evidence", icon: ShieldCheck },
  { href: "/training/settings", label: "Settings", icon: Settings2 },
];

export function TrainingSubNav() {
  return <SubNav label="Training" items={ITEMS} className="print:hidden" />;
}
