// /support/search?q=…: the help centre's results (Helpdesk 1.19.4, C3),
// what Enter in the search box opens (a plain GET form, so it works
// without script). Only public articles (lib/helpdesk/help-centre
// publicHelpArticles). Never indexed. 40 searches a minute per network
// address, as the suggestions route. The search is counted only when the
// help centre's own form opened this page (Sec-Fetch-Site same-origin, the
// suggestions route's rule), never from a link elsewhere or an unfurl bot,
// and with the tab's journey (?j=), so it joins the suggestions' row
// rather than counting twice.
//
// 1.23.0 (the front door, design sheet Direction C): while the assistant
// answers (Desk settings → Customer portal → AI answers on, an AI provider
// set, not paused at its cap or the plan's), the answer card sits above the
// results (AnswerCard: public articles only, numbered citations, Yes / No,
// "Raise a request with this answer"); off, paused, capped or limited, the
// page is plain search and says nothing about it (and with no public article
// at all there is no Ask either). The card asks by itself only after a search
// submitted on this page (help/ask-flag): a q that arrives in a link pre-fills
// the box and runs plain search, and the card offers Ask. ?ask=1 without a question
// (Talk to us → Ask the assistant) opens "Ask a question" with the box
// focused. No match: the three biggest topics and New request.

import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/form";
import { ipFrom } from "@/lib/audit";
import { offeredTypes, portalOriginRejection } from "@/lib/helpdesk/portal";
import { portalView } from "@/lib/helpdesk/portal-preview";
import {
  HC_LIMITS,
  articleCount,
  categoryHref,
  cleanHelpQuery,
  getHelpCentreSettings,
  helpCentreCategories,
  helpCentreOpen,
  helpSearchLimited,
  publicHelpArticles,
  searchHelpCentre,
} from "@/lib/helpdesk/help-centre";
import { getPortalAi, portalAiDisclaimer, portalAiState } from "@/lib/helpdesk/help-front";
import { ArticleRows, HelpBack, StillNeedHelp } from "@/components/helpdesk/portal/help/HelpCentre";
import { HelpSearch } from "@/components/helpdesk/portal/help/HelpSearch";
import { AnswerCard } from "@/components/helpdesk/portal/help/FrontDoorClient";
import { topicIcon } from "@/components/helpdesk/portal/help/topic-icon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search", robots: { index: false, follow: false, nocache: true } };

export default async function HelpSearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [hc, { settings: portal, preview }] = await Promise.all([getHelpCentreSettings(), portalView()]);
  if (!(await helpCentreOpen({ hc, portal }))) notFound();
  const sp = await searchParams;
  const q = cleanHelpQuery(typeof sp.q === "string" ? sp.q : "");
  const asking = sp.ask === "1";
  const asked = new Request("http://portal.invalid/", { headers: await headers() });
  const ip = ipFrom(asked) ?? "unknown";
  const fromHere = portalOriginRejection(asked) === null;
  const limited = q.length >= 2 && helpSearchLimited(ip);
  const ai = await getPortalAi();
  const [results, types, aiState, anyPublic] = await Promise.all([
    q.length >= 2 && !limited ? searchHelpCentre(q, { journey: sp.j, source: "home", limit: HC_LIMITS.results, record: fromHere && !preview }, { hc, portal }) : Promise.resolve([]),
    offeredTypes(portal),
    portalAiState({ hc, portal, ai }),
    ai.enabled ? publicHelpArticles({ limit: 1 }, { hc, portal }).catch(() => []) : Promise.resolve([]),
  ]);
  // No public article at all: nothing to answer from, so no Ask and no card.
  const answers = aiState.on && !aiState.paused && anyPublic.length > 0;
  const canRaise = types.length > 0;
  // No match: the three biggest topics, so the page never ends at a dead end.
  const topics =
    q.length >= 2 && !limited && results.length === 0
      ? (await helpCentreCategories({ hc, portal }))
          .slice()
          .sort((a, b) => b.count - a.count)
          .slice(0, 3)
          .map((c) => ({ ...c, icon: hc.topics.find((t) => t.key === c.key)?.icon ?? "" }))
      : [];
  return (
    <div className="mx-auto mt-6 w-full max-w-3xl sm:mt-8">
      <HelpBack />
      <h1 className="mt-2 text-2xl font-bold text-slate-900">{asking && !q && answers ? "Ask a question" : "Search the Help Center"}</h1>
      <HelpSearch initial={q} wide ask={answers} canRaise={canRaise} autoFocus={asking && !q} className="mt-4" />
      {answers && q.length >= 3 && !limited && (
        <div className="mt-5">
          <AnswerCard q={q} canRaise={canRaise} disclaimer={portalAiDisclaimer(ai)} />
        </div>
      )}
      <div className="mt-5">
        {limited ? (
          <p className="notice-warn rounded-lg border px-4 py-3 text-sm">Too many searches right now. Wait a moment and try again.</p>
        ) : q.length < 2 ? null : results.length === 0 ? (
          <EmptyState icon={<SearchX />} title="No articles match that" body="Try other words, browse a topic, or raise a request and we'll help.">
            {topics.length > 0 && (
              <ul className="mx-auto mt-4 flex max-w-md flex-wrap justify-center gap-2" aria-label="Biggest topics">
                {topics.map((t) => {
                  const Icon = topicIcon(t.icon);
                  return (
                    <li key={t.key}>
                      <Link href={categoryHref(t.key)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-surface px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-compass-300 hover:text-compass-700">
                        <Icon className="h-3.5 w-3.5 text-compass-600" aria-hidden />
                        {t.name}
                        <span className="text-xs font-normal text-slate-500">{articleCount(t.count)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </EmptyState>
        ) : (
          <>
            <p className="mb-2 text-sm text-slate-500" role="status">
              {results.length === 1 ? "1 article" : `${results.length} articles`} for “{q}”
            </p>
            <ArticleRows articles={results} label="Search results" showCategory />
          </>
        )}
      </div>
      <StillNeedHelp canRaise={canRaise} className="mt-6" />
    </div>
  );
}
