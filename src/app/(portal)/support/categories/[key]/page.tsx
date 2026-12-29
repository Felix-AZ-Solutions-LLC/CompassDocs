// /support/categories/<key>: one help centre category's articles
// (Helpdesk 1.19.4, C3). A key is "c<id>" (a space's folder) or "s<id>"
// (a space's documents in no folder). Only what the help centre's rule
// makes public (lib/helpdesk/help-centre publicHelpArticles); a category
// with nothing public, switched off, or unknown is the portal's 404. The
// count is the true one; past the first 300 the page says how many it
// shows and points to search.
//
// 1.23.0 (the front door, design sheet Direction C): a banner with the
// topic's icon and line (Desk settings → Customer portal → Help Center →
// Categories), the topic's live notices, one featured article (the admin's
// first "Start here" article in this topic, else its most opened one; none
// for a topic of one article) and the rest as the list.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { offeredTypes } from "@/lib/helpdesk/portal";
import { helpRobots, portalView } from "@/lib/helpdesk/portal-preview";
import { articleCount, getHelpCentreSettings, helpCentreCategory, publicHelpArticles, toSuggestion, topicMeta } from "@/lib/helpdesk/help-centre";
import { liveNotices } from "@/lib/helpdesk/help-front";
import { ArticleRows, HelpBack, StillNeedHelp } from "@/components/helpdesk/portal/help/HelpCentre";
import { ArticleLink } from "@/components/helpdesk/portal/help/HelpBits";
import { NoticeBanners } from "@/components/helpdesk/portal/help/FrontDoor";
import { topicIcon } from "@/components/helpdesk/portal/help/topic-icon";

export const dynamic = "force-dynamic";

type Params = Promise<{ key: string }>;

async function load(key: string) {
  const [hc, { settings: portal, preview }] = await Promise.all([getHelpCentreSettings(), portalView()]);
  const category = await helpCentreCategory(key, { hc, portal });
  return category ? { category, hc, portal, preview } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  try {
    const got = await load((await params).key);
    if (got) return { title: got.category.name, robots: helpRobots(got.hc.indexing, got) };
  } catch {
    /* no database: the layout's defaults */
  }
  return { title: "Help Center" };
}

export default async function HelpCategoryPage({ params }: { params: Params }) {
  const got = await load((await params).key);
  if (!got) notFound();
  const { category, hc, portal } = got;
  const meta = topicMeta(hc, category.key);
  const Icon = topicIcon(meta.icon);
  const [types, notices] = await Promise.all([offeredTypes(portal), liveNotices({ topic: category.key })]);
  const canRaise = types.length > 0;
  // One featured article, only when there is a list to set it apart from.
  let featuredId: number | null = null;
  if (category.articles.length > 1) {
    const inTopic = new Set(category.articles.map((a) => a.id));
    featuredId = hc.featured.find((id) => inTopic.has(id)) ?? null;
    if (featuredId === null) {
      const [top] = await publicHelpArticles({ category: category.key, order: "popular", limit: 1 }, { hc, portal });
      featuredId = top && (top.views ?? 0) > 0 ? top.id : category.articles[0].id;
    }
  }
  const featured = featuredId ? category.articles.find((a) => a.id === featuredId) ?? null : null;
  const rest = category.articles.filter((a) => a.id !== featured?.id).map(toSuggestion);
  return (
    <>
      <section aria-labelledby="hc-topic-title" className="hc-band -mx-4 border-b border-slate-200 px-4 pb-7 pt-6 sm:-mx-6 sm:px-6 sm:pt-8 print:border-b-0 print:px-0 print:pb-2 print:pt-0" data-help-section="topic-banner">
        <div className="mx-auto w-full max-w-3xl">
          <HelpBack />
          <div className="mt-3 flex items-start gap-3.5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-surface text-compass-700 shadow-xs ring-1 ring-slate-200 print:hidden">
              <Icon className="h-6 w-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 id="hc-topic-title" className="break-words text-2xl font-bold text-slate-900">
                {category.name}
              </h1>
              {meta.description && <p className="mt-0.5 text-base text-slate-600">{meta.description}</p>}
              <p className="mt-0.5 text-sm text-slate-500">{articleCount(category.total)}</p>
            </div>
          </div>
        </div>
      </section>
      <div className="mx-auto mt-6 w-full max-w-3xl">
        <NoticeBanners notices={notices} className="mb-5" />
        {featured && (
          <ArticleLink
            href={featured.href}
            className="mb-4 flex items-start gap-3 rounded-xl border border-compass-200 bg-compass-50 p-4 transition hover:border-compass-300 dark:border-compass-500/40 sm:p-5"
          >
            <Star className="mt-0.5 h-5 w-5 shrink-0 text-compass-600" aria-hidden />
            <span className="min-w-0" data-testid="hc-featured">
              <span className="block text-xs font-semibold uppercase tracking-wider text-compass-700">Featured</span>
              <span className="mt-0.5 block break-words text-lg font-semibold text-slate-900">{featured.title}</span>
              {featured.summary && <span className="mt-0.5 line-clamp-2 block text-sm text-slate-600">{featured.summary}</span>}
            </span>
          </ArticleLink>
        )}
        {rest.length > 0 && <ArticleRows articles={rest} label={`Articles in ${category.name}`} />}
        {category.total > category.articles.length && (
          <p className="mt-3 text-sm text-slate-500" role="note">
            Showing the first {category.articles.length.toLocaleString("en")} of {category.total.toLocaleString("en")}. Search to find the others.
          </p>
        )}
        <StillNeedHelp canRaise={canRaise} className="mt-6" />
      </div>
    </>
  );
}
