// The bar across the top of the app (1.32.0, STYLEGUIDE §The sidebar): whose
// workspace this is, and the search box. Nothing in it changes when the
// side panel opens or closes. Its color is the rail's, so the two read as
// one frame around the page.

import Link from "next/link";
import { BrandTile } from "./Brand";
import { PaletteTrigger } from "./palette/PaletteTrigger";

export function AppBar({ companyName, logoUrl }: { companyName: string; logoUrl?: string }) {
  return (
    <header data-app-bar className="nav-rail flex h-app-bar shrink-0 items-center gap-3 bg-compass-800 pl-3 pr-3 text-white md:gap-6 md:pl-[1.125rem] md:pr-5 print:hidden">
      <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl">
        <BrandTile logoUrl={logoUrl} className="h-9 w-9" />
        <span className="min-w-0 truncate text-base font-bold tracking-tight">{companyName}</span>
      </Link>
      <PaletteTrigger />
    </header>
  );
}
