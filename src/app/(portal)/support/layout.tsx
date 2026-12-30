// The customer portal's frame (Helpdesk 1.19.1, agent V6): people outside
// the organisation, with no CompassDocs account. Deliberately outside the
// (app) route group: no app session is read, no sidebar, no link into the
// app; a branded header (the portal's logo and name from Desk settings,
// Customer portal) and, when signed in, the address and Sign out. Never
// indexed (the help centre's own pages excepted, when its admin ticks
// "Let search engines index the help centre": 1.19.4, C3), and no Referer
// leaves a portal page (sign-in links carry a token).
// When the portal is off or unlicensed the pages answer 404 (support/
// not-found) and this frame shows no brand. 1.29.14: someone who may change
// it can look at it while it is off (lib/helpdesk/portal-preview), under a
// strip that says only they can.

import type { Metadata } from "next";
import { portalBrand } from "@/lib/helpdesk/portal";
import { portalView, viewContact } from "@/lib/helpdesk/portal-preview";
import { helpCentreOpen } from "@/lib/helpdesk/help-centre";
import { getFrontDoor } from "@/lib/helpdesk/help-front";
import { PortalPreviewBar } from "@/components/helpdesk/portal/PortalPreviewBar";
import { PortalHeader } from "@/components/helpdesk/portal/PortalHeader";
import { WorkspaceDarkStyle } from "@/components/WorkspaceDarkStyle";
import { DraftOwner } from "@/components/drafts/DraftOwner";
import { contactDrafts } from "@/lib/drafts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  let name = "Support";
  try {
    const view = await portalView();
    if (view.open) name = (await portalBrand(view.settings)).name;
  } catch {
    /* no database: keep the plain name */
  }
  return {
    title: { absolute: name, template: `%s · ${name}` },
    description: `Raise and follow your requests with ${name}.`,
    robots: { index: false, follow: false, nocache: true },
    referrer: "no-referrer",
    manifest: null,
    appleWebApp: null,
  };
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const view = await portalView();
  const { settings, open } = view;
  const brand = open ? await portalBrand(settings) : null;
  const contact = await viewContact(view);
  // The help centre (1.19.4, C3) adds "Help centre · Your requests" to the header.
  const helpCentre = open ? await helpCentreOpen({ portal: settings }).catch(() => false) : false;
  // 1.23.0: the status page, when the Help Center's status line links one.
  const front = helpCentre ? await getFrontDoor().catch(() => null) : null;
  const statusUrl = front && front.status.mode !== "off" ? front.status.page_url : "";
  return (
    <div className="min-h-screen bg-canvas text-slate-700">
      {/* 1.20.35: the portal and its help centre wear the workspace's default dark style. */}
      <WorkspaceDarkStyle />
      {view.preview && <PortalPreviewBar />}
      {brand && <PortalHeader name={brand.name} logoUrl={brand.logo_url} email={contact?.email ?? null} helpCentre={helpCentre} statusUrl={statusUrl} />}
      <main id="main" className="px-4 pb-16 sm:px-6">
        {/* 1.29.0: what a signed-in contact writes is kept in this browser until it is sent (lib/drafts). */}
        {contact ? (
          <DraftOwner owner={contactDrafts(contact.id)} clock="browser">
            {children}
          </DraftOwner>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
