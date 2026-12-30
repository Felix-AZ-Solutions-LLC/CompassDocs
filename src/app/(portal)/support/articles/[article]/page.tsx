// /support/articles/<id>-<slug>: one help centre article (Helpdesk 1.19.4,
// C3). Anyone who can reach the portal reads it while the portal and the
// help centre are on; no sign-in. Only an article the help centre's rule
// makes public (lib/helpdesk/help-centre publicHelpArticles) opens; any
// other number is the portal's 404, like one that does not exist. The
// body (comments removed: publicBody) is drawn by the sanitising renderer
// the share and public pages use (MarkdownView), and every address in it
// is decided on the parsed tree by helpCentreUrl (rewriteUrl). No
// author, tags, comments or history. A wrong or missing slug redirects to
// the article's own address.
//
// 1.20.37: opening an article counts one view for the home's Popular
// articles (lib/helpdesk/help-centre countArticleView: a number per article
// per day, no visitor data; bots and prefetches skipped), after the page is
// sent. Nothing on the page changes.
//
// 1.23.0 (the front door, design sheet A's article pieces in C's frame):
// a fuller breadcrumb (Help Center / where it sits / topic / the article),
// the topic's other articles in a side nav, "On this page" (core's DocToc:
// a card above the body on narrow screens, a sticky rail from lg), the
// topic's live notices, "Was this helpful?" (counts only; No offers a
// request with the article linked), related articles (lib/relations through
// publicArticleScope, else the same topic) and Talk to us in the rail. On
// paper: the article alone (rails, the TOC, feedback and related are
// print:hidden).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Paperclip } from "lucide-react";
import { DownloadFile, FileLink } from "@/components/files/FileLink";
import { MarkdownView } from "@/components/MarkdownView";
import { ToastHost } from "@/components/Toasts";
import { offeredTypes } from "@/lib/helpdesk/portal";
import { helpRobots, portalView } from "@/lib/helpdesk/portal-preview";
import { headers } from "next/headers";
import { after } from "next/server";
import { ipFrom } from "@/lib/audit";
import { articleIdFrom, categoryHref, countArticleView, getHelpCentreSettings, helpCentreArticle, helpCentreOwnHosts, helpCentreUrl } from "@/lib/helpdesk/help-centre";
import { contactCard, getFrontDoor, getPortalAi, liveNotices, portalAiState, readMinutes, relatedArticles, topicArticles } from "@/lib/helpdesk/help-front";
import { HelpBack } from "@/components/helpdesk/portal/help/HelpCentre";
import { ArticleDate, ArticleLink } from "@/components/helpdesk/portal/help/HelpBits";
import { NoticeBanners, TalkToUs, cardGridClass } from "@/components/helpdesk/portal/help/FrontDoor";
import { ArticleFeedback, PortalToc } from "@/components/helpdesk/portal/help/FrontDoorClient";

export const dynamic = "force-dynamic";

type Params = Promise<{ article: string }>;

async function load(segment: string) {
  const id = articleIdFrom(segment);
  if (!id) return null;
  const [hc, { settings: portal, preview }] = await Promise.all([getHelpCentreSettings(), portalView()]);
  const article = await helpCentreArticle(id, { hc, portal });
  return article ? { article, hc, portal, preview } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  try {
    const got = await load((await params).article);
    if (got) {
      return {
        title: got.article.title,
        description: got.article.summary || undefined,
        robots: helpRobots(got.hc.indexing, got),
      };
    }
  } catch {
    /* no database: the layout's defaults */
  }
  return { title: "Help Center" };
}

export default async function HelpArticlePage({ params }: { params: Params }) {
  const segment = (await params).article;
  const got = await load(segment);
  if (!got) notFound();
  const { article, hc, portal } = got;
  if (`/support/articles/${segment}` !== article.href) permanentRedirect(article.href);
  const ctx = { hc, portal };
  const [types, siblings, related, notices, front, ai] = await Promise.all([
    offeredTypes(portal),
    topicArticles(article.category.key, ctx),
    relatedArticles(article, ctx),
    liveNotices({ topic: article.category.key }),
    getFrontDoor(),
    getPortalAi(),
  ]);
  const [talk, aiState] = await Promise.all([contactCard(front), portalAiState({ ...ctx, ai })]);
  const canRaise = types.length > 0;
  const h = await headers();
  const viewer = { headers: new Headers(h), ip: ipFrom(new Request("http://portal.invalid/", { headers: h })) };
  if (!got.preview) after(() => countArticleView(article.id, viewer));
  const urls = { publicHrefs: new Map(article.links), ownHosts: await helpCentreOwnHosts(`${h.get("x-forwarded-host") ?? ""},${h.get("host") ?? ""}`) };
  const sideNav = siblings.length > 1;
  const talkProps = { assistant: aiState.on && !aiState.paused, canRaise, contact: talk, compact: true };
  return (
    <div className="mx-auto mt-6 w-full max-w-6xl sm:mt-8">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-slate-500 print:hidden">
        <HelpBack />
        {article.space && article.space !== article.category.name && (
          <>
            <span aria-hidden>/</span>
            <span>{article.space}</span>
          </>
        )}
        <span aria-hidden>/</span>
        <Link href={categoryHref(article.category.key)} className="hover:text-compass-700">
          {article.category.name}
        </Link>
        <span aria-hidden>/</span>
        <span className="min-w-0 max-w-full truncate text-slate-700" aria-current="page">
          {article.title}
        </span>
      </nav>
      <div className={`mt-4 grid gap-8 ${sideNav ? "lg:grid-cols-[12rem_minmax(0,1fr)_15rem]" : "lg:grid-cols-[minmax(0,1fr)_15rem]"}`}>
        {sideNav && (
          <nav aria-label={`Articles in ${article.category.name}`} className="hidden lg:block print:hidden" data-testid="hc-sidenav">
            <p className="pb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{article.category.name}</p>
            <ul className="space-y-0.5">
              {siblings.map((s) => (
                <li key={s.id}>
                  {s.id === article.id ? (
                    <span aria-current="page" className="block rounded-lg bg-compass-50 px-2.5 py-1.5 text-sm font-semibold text-compass-700">
                      {s.title}
                    </span>
                  ) : (
                    <ArticleLink href={s.href} className="block rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 hover:text-compass-700">
                      {s.title}
                    </ArticleLink>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{article.title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Updated <ArticleDate value={article.updated_at} /> · {readMinutes(article.body)} min read
          </p>
          {article.summary && <p className="mt-4 text-lg leading-relaxed text-slate-600">{article.summary}</p>}
          <NoticeBanners notices={notices} className="mt-4 print:hidden" />
          <div className="mt-5 lg:hidden print:hidden">
            <PortalToc placement="card" title={article.title} />
          </div>
          <article className="doc-read mt-5 rounded-xl border border-slate-200 bg-surface p-5 shadow-xs sm:p-8 print:border-0 print:p-0 print:shadow-none">
            <MarkdownView content={article.body} docKey={`hc-${article.id}`} dropTitle={article.title} rewriteUrl={(url) => helpCentreUrl(url, urls)} />
          </article>
          {article.files.length > 0 && (
            <section className="mt-5 rounded-xl border border-slate-200 bg-surface p-5 shadow-xs print:hidden">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <Paperclip className="h-4 w-4 text-slate-500" aria-hidden /> Files
              </h2>
              <ul className="space-y-1">
                {article.files.map((f) => (
                  <li key={f.id} className="flex items-center gap-1">
                    <FileLink href={f.href} name={f.filename} className="link min-w-0 break-words text-sm font-medium" />
                    <DownloadFile href={f.href} name={f.filename} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ArticleFeedback articleId={article.id} canRaise={canRaise} />
          {/* A checklist's Start over, with its Undo: the portal has no notices of its own. */}
          <ToastHost />
          {related.length > 0 && (
            <section aria-labelledby="hc-related" className="mt-7 print:hidden" data-help-section="related">
              <h2 id="hc-related" className="mb-3 text-lg font-semibold text-slate-900">
                Related articles
              </h2>
              <ul className={cardGridClass(related.length)}>
                {related.map((r) => (
                  <li key={r.id} className="min-w-0">
                    <ArticleLink href={r.href} className="block h-full rounded-xl border border-slate-200 bg-surface p-4 shadow-xs transition hover:border-compass-300 hover:bg-slate-50">
                      <span className="block break-words text-sm font-semibold text-slate-900">{r.title}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">{r.category}</span>
                    </ArticleLink>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="mt-7 lg:hidden">
            <TalkToUs {...talkProps} />
          </div>
        </div>
        <aside aria-label="On this page and contact" className="hidden lg:block print:hidden">
          <div className="sticky top-6 space-y-6">
            <PortalToc placement="rail" title={article.title} />
            <TalkToUs {...talkProps} />
          </div>
        </aside>
      </div>
    </div>
  );
}
