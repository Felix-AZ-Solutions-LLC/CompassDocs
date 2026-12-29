"use client";

// The Compliance section's pages (B4, 1.12.0): Overview, Policies, People
// and Sets for compliance.program_read holders, Evidence and Settings by
// their own keys. The layout decides which tabs the viewer may open; this
// row only draws them. A client component because icon components cannot
// cross from the server layout into the shared SubNav. Hidden on paper: a
// navigation row is a control (STYLEGUIDE §Print). My policies and Team
// moved to My to-dos in 1.29.10.

import { ChartColumn, FileCheck, Layers, Settings2, ShieldCheck, Users } from "lucide-react";
import { SubNav, type SubNavItem } from "@/components/SubNav";

export function ComplianceSubNav({
  evidence = false,
  settings,
}: {
  /** Evidence (F2, 1.14.0): compliance.export holders. */
  evidence?: boolean;
  settings: boolean;
}) {
  const items: SubNavItem[] = [
    { href: "/compliance/overview", label: "Overview", icon: ChartColumn },
    { href: "/compliance/policies", label: "Policies", icon: FileCheck },
    { href: "/compliance/people", label: "People", icon: Users },
    { href: "/compliance/sets", label: "Sets", icon: Layers },
  ];
  if (evidence) items.push({ href: "/compliance/evidence", label: "Evidence", icon: ShieldCheck });
  if (settings) items.push({ href: "/compliance/settings", label: "Settings", icon: Settings2 });
  return <SubNav label="Compliance" items={items} className="print:hidden" />;
}
