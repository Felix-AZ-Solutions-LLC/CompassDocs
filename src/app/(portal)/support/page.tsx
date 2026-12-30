// /support: the customer portal's home (Helpdesk 1.19.1, mock #13).
// With the Help Center on (1.19.4, C3, mock h1) it is the Help Center for
// everyone, signed in or not; the sign-in form then answers at
// /support?signin=1 and wherever a page sends someone to sign in
// (?next=…, ?expired=1). With it off, the home is the sign-in as before.
// Signed in already, on the sign-in form: straight to ?next, else to Your
// requests.
//
// 1.20.37: the home is a branded header band and its sections (Popular
// articles, Recently updated, Spaces, the request tiles), each through the
// Help Center's one rule (lib/helpdesk/help-centre helpCentreHome) and each
// switched on or off in Desk settings → Customer portal → Help Center. The
// tiles are the request types the portal offers (offeredTypes: its
// configured order, the admin's choice, nothing a type's visibility or
// directory needs blocks), shown whenever something can be raised: the
// rule "Still need help?" follows, signed in or not (a signed-out visitor
// signs in first and comes back to the chosen form). Review M2: while the
// portal admits only some addresses (access "domains"), the catalog is
// shown only to a signed-in contact the rule admits (currentPortalContact
// re-checks it); a signed-out visitor sees the header's Sign in instead.
//
// 1.23.0 (the front door, design sheet Direction C): the hero (the eyebrow,
// the heading, an optional image, the search with Ask while the assistant
// answers, the status line), notices, Start here, Topics, the lists, the
// tiles and Talk to us, by the sheet's empty-state rules
// (lib/helpdesk/help-front frontDoorHome).

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cleanNextPath, listContactRequests, offeredTypes, portalBrand } from "@/lib/helpdesk/portal";
import { helpRobots, portalView, viewContact } from "@/lib/helpdesk/portal-preview";
import { HC_LIMITS, getHelpCentreSettings, helpCentreOpen, helpGreeting, requestTypesVisible } from "@/lib/helpdesk/help-centre";
import { contactCard, frontDoorHome, getFrontDoor, getPortalAi, liveNotices, portalAiState, statusLine } from "@/lib/helpdesk/help-front";
import { heroImageUrl } from "@/lib/helpdesk/help-front-shared";
import { PortalSignIn } from "@/components/helpdesk/portal/PortalSignIn";
import { HelpCentreHome } from "@/components/helpdesk/portal/help/HelpCentre";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

/** The Help Center home, rather than the sign-in form. */
function wantsHome(sp: SP): boolean {
  return sp.next === undefined && sp.signin === undefined && sp.expired === undefined;
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<SP> }): Promise<Metadata> {
  try {
    const sp = await searchParams;
    const [hc, view] = await Promise.all([getHelpCentreSettings(), portalView()]);
    if (wantsHome(sp) && (await helpCentreOpen({ hc, portal: view.settings }))) {
      return { title: "Help Center", robots: helpRobots(hc.indexing, view) };
    }
  } catch {
    /* no database: the layout's defaults */
  }
  return { title: "Sign in" };
}

export default async function PortalHome({ searchParams }: { searchParams: Promise<SP> }) {
  const view = await portalView();
  if (!view.open) notFound();
  const { settings } = view;
  const sp = await searchParams;
  const hc = await getHelpCentreSettings();
  if (wantsHome(sp) && (await helpCentreOpen({ hc, portal: settings }))) {
    const ctx = { hc, portal: settings };
    const [home, types, brand, contact, front, ai, notices] = await Promise.all([
      frontDoorHome(ctx),
      offeredTypes(settings),
      portalBrand(settings),
      viewContact(view),
      getFrontDoor(),
      getPortalAi(),
      liveNotices(),
    ]);
    const [status, talk, aiState] = await Promise.all([statusLine(front), contactCard(front), portalAiState({ ...ctx, ai })]);
    const canRaise = types.length > 0;
    // 1.29.7: a signed-in customer's own requests waiting for their answer, above everything.
    const waiting = contact ? (await listContactRequests(contact.id)).filter((r) => r.waiting) : [];
    const tiles = hc.show_tiles && requestTypesVisible(settings, contact) ? types : [];
    return (
      <HelpCentreHome
        brand={{ name: brand.name, logoUrl: brand.logo_url }}
        greeting={helpGreeting(hc)}
        tiles={tiles.slice(0, HC_LIMITS.tiles).map((t) => ({ id: t.id, title: t.title, description: t.description, icon: t.icon }))}
        moreTiles={tiles.length > HC_LIMITS.tiles}
        popular={home.popular}
        recent={home.recent}
        spaces={home.spaces}
        categories={home.categories}
        total={home.total}
        canRaise={canRaise}
        waiting={waiting.map((r) => ({ number: r.number, subject: r.subject, who: "We" }))}
        eyebrow={hc.eyebrow}
        heroImage={heroImageUrl(hc.hero_image)}
        // No public article: nothing to answer from, so neither Ask nor its card.
        assistant={aiState.on && !aiState.paused && home.total > 0}
        status={status}
        notices={notices}
        size={home.size}
        start={home.start}
        topics={home.topics}
        contact={talk}
      />
    );
  }
  const next = cleanNextPath(typeof sp.next === "string" ? sp.next : "");
  if (await viewContact(view)) redirect(next || "/support/requests");
  return <PortalSignIn next={next} />;
}
