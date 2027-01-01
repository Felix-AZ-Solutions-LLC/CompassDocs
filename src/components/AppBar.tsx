// The bar across the top of the app (1.32.0, STYLEGUIDE §The sidebar): whose
// workspace this is, the search box and, at the right, the Essentials pages
// (1.34.0), New, the bell and your picture (1.33.0). Nothing in it changes when the side panel opens or
// closes. Its color is the rail's, so the two read as one frame around the
// page.

import Link from "next/link";
import type { LogoLook } from "@/lib/logo-look";
import type { SessionUser } from "@/lib/types";
import { BarBrand } from "./Brand";
import { EssentialsLinks } from "./nav/EssentialsLinks";
import { MenuButton } from "./nav/MenuButton";
import { NewDocumentButton } from "./nav/NewDocumentButton";
import { NotificationsBell } from "./NotificationsBell";
import { PaletteTrigger } from "./palette/PaletteTrigger";
import { UserMenu } from "./UserMenu";

export function AppBar({
  companyName,
  logoUrl,
  wordUrl,
  logoLook,
  user,
  spaces,
  allowed,
  serviceProblems = 0,
  canWrite,
  unreadNotifications = 0,
}: {
  companyName: string;
  logoUrl?: string;
  /** The full word logo, when the workspace has one. */
  wordUrl?: string;
  logoLook: LogoLook;
  user: SessionUser;
  /** The spaces they may read: New starts in the one they are in. */
  spaces: { id: number; slug: string }[];
  /** The addresses this person's navigation has (lib/nav-capabilities). */
  allowed: string[];
  /** Services with a problem right now: the dot on Status. */
  serviceProblems?: number;
  canWrite: boolean;
  /** Unread inbox notifications: the bell's first dot. */
  unreadNotifications?: number;
}) {
  return (
    // Both ends take the same share, so the search box is in the middle whatever is beside it.
    <header data-app-bar className="nav-rail app-bar flex h-app-bar shrink-0 items-center gap-2 bg-compass-800 pl-3 pr-2 text-white md:gap-6 md:pl-[1.125rem] md:pr-4 print:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-1 md:basis-0">
        <MenuButton />
        <Link href="/" className="flex min-w-0 items-center gap-3 rounded-xl">
          <BarBrand name={companyName} logoUrl={logoUrl} wordUrl={wordUrl} look={logoLook} />
        </Link>
      </div>
      <PaletteTrigger />
      <div className="flex shrink-0 items-center justify-end gap-0.5 md:flex-1 md:basis-0 md:gap-1.5">
        <EssentialsLinks allowed={allowed} serviceProblems={serviceProblems} />
        {canWrite && <NewDocumentButton spaces={spaces} />}
        <NotificationsBell initialUnread={unreadNotifications} />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
