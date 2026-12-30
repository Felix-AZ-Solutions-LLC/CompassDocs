// /support/new: raise a request in the customer portal (Helpdesk 1.19.1).
// Only the request types the admin exposed that need nothing from the
// directory; their own questions, never prefilled. ?type=<id> preselects
// (and, signed out, comes back after signing in: 1.20.37).
// With the help centre on (1.19.4, C3) the form suggests articles from the
// subject.
//
// 1.23.0 (the front door, design sheet Direction C): while the assistant
// answers and its triage is on (Desk settings → Customer portal → AI
// answers), the page starts from a description ("Tell us what's going on",
// PortalTriage): the assistant suggests the type and a subject and an
// article that might fix it, then the form opens filled in; the person can
// always change the type. Off, paused or capped: the type picker, as
// before. ?about=<article> (No on "Was this helpful?") starts the
// description with the article's title and address, only for a public
// article; ?from=answer starts from "Raise a request with this answer" and
// ?from=draft from what was typed when a session ran out (both wait in
// localStorage for 30 minutes, and survive signing in).

import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { offeredTypes } from "@/lib/helpdesk/portal";
import { portalView, viewContact } from "@/lib/helpdesk/portal-preview";
import { PortalNewRequest } from "@/components/helpdesk/portal/PortalNewRequest";
import { PortalTriage } from "@/components/helpdesk/portal/PortalTriage";
import { getHelpCentreSettings, helpCentreOpen, publicHelpArticles } from "@/lib/helpdesk/help-centre";
import { portalFormLimits } from "@/lib/helpdesk/portal-uploads";
import { getPortalAi, portalAiState } from "@/lib/helpdesk/help-front";

export const dynamic = "force-dynamic";
export const metadata = { title: "New request" };

const ID_RE = /^[1-9]\d{0,9}$/;

export default async function PortalNew({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const view = await portalView();
  if (!view.open) notFound();
  const { settings } = view;
  const sp = await searchParams;
  const initial = typeof sp.type === "string" && ID_RE.test(sp.type) ? Number(sp.type) : null;
  const about = typeof sp.about === "string" && ID_RE.test(sp.about) ? Number(sp.about) : null;
  // A draft waiting in the browser: "Raise a request with this answer", or what was typed when a session ran out.
  const fromAnswer = sp.from === "answer" || sp.from === "draft";
  const contact = await viewContact(view);
  // 1.20.37: a Help Center tile's chosen type survives signing in (1.23.0: and the article a request is about).
  // And the draft waiting in the browser (?from=answer / ?from=draft), for the sign-in link's new tab.
  if (!contact && !view.preview) {
    const back = initial ? `/support/new?type=${initial}` : about ? `/support/new?about=${about}` : fromAnswer ? `/support/new?from=${sp.from}` : "/support/new";
    redirect(`/support?next=${encodeURIComponent(back)}`);
  }
  const [types, hc, ai] = await Promise.all([offeredTypes(settings), getHelpCentreSettings(), getPortalAi()]);
  const helpCentre = await helpCentreOpen({ hc, portal: settings });
  // The article a request is about: its title and public path. The form writes the description with the
  // address the person is on (window.location), so no stored setting ever rides into a draft it may keep.
  let aboutArticle: { title: string; href: string } | null = null;
  if (about && helpCentre) {
    const [a] = await publicHelpArticles({ ids: [about], limit: 1 }, { hc, portal: settings });
    if (a) aboutArticle = { title: a.title, href: a.href };
  }
  const state = helpCentre && ai.enabled && ai.triage && !view.preview ? await portalAiState({ hc, portal: settings, ai }) : null;
  const triage = !!state && state.on && !state.paused && initial === null && !aboutArticle && !fromAnswer && types.length > 1;
  const limits = await portalFormLimits(settings);
  const formTypes = types.map((t) => ({ id: t.id, title: t.title, description: t.description, eta_label: t.eta_label, form: t.form }));
  return (
    <div className={`mx-auto mt-6 w-full sm:mt-8 ${triage ? "max-w-4xl" : "max-w-3xl"}`}>
      <Link href="/support/requests" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-compass-700">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Your requests
      </Link>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">{triage ? "Tell us what's going on" : "New request"}</h1>
      <p className="mt-1 text-sm text-slate-500">
        {triage ? "Write it in your own words. We'll suggest the right form and fill in what we can." : "Tell us what you need. We'll email you when there's a reply."}
      </p>
      <div className="mt-5">
        {types.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-surface px-4 py-6 text-sm text-slate-500">There&apos;s nothing you can raise here at the moment.</p>
        ) : triage ? (
          <PortalTriage limits={limits} types={formTypes} askName={!contact?.name} helpCentre={helpCentre} />
        ) : (
          <PortalNewRequest limits={limits} types={formTypes} askName={!contact?.name} initialType={initial} helpCentre={helpCentre} aboutArticle={aboutArticle} fromAnswer={fromAnswer} />
        )}
      </div>
    </div>
  );
}
