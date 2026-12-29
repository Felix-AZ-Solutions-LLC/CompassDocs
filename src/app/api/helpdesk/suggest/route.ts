// GET /api/helpdesk/suggest?q=&limit=   articles from the workspace's documents
//   [{doc_id, title, space_name, read_minutes, url}], under the caller's space
//   scope and handbook find scope (lib/helpdesk/suggest).
//   &forms=1 (1.29.7, Get help's one search box): also request_types, up to
//   four of the forms this person may send (listRequestTypesForUser, the
//   same list as Get help's cards), matched with the everyday words, the
//   workspace's own included.
// Helpdesk 1.19.0 (helpdesk.request). Rate-limited like search.

import { NextResponse } from "next/server";
import { helpdeskGate, hdRateLimited, tooMany } from "@/lib/helpdesk/access";
import { suggestArticles } from "@/lib/helpdesk/suggest";
import { matchRequestTypes } from "@/lib/helpdesk/find-forms";
import { listRequestTypesForUser } from "@/lib/helpdesk/request-types";
import { ownWords } from "@/lib/search-words";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await helpdeskGate("request");
  if (gate instanceof NextResponse) return gate;
  if (hdRateLimited(`hd-suggest:${gate.id}`, 60, 60_000)) return tooMany();
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 200);
  const limit = Math.min(8, Math.max(1, Number(url.searchParams.get("limit")) || 5));
  if (url.searchParams.get("forms") !== "1") return NextResponse.json({ articles: await suggestArticles(gate, q, limit) });
  const [articles, types, own] = await Promise.all([suggestArticles(gate, q, limit), listRequestTypesForUser(gate), ownWords()]);
  return NextResponse.json({
    request_types: matchRequestTypes(types, q, 4, own).map(({ id, slug, title, icon, eta_label }) => ({ id, slug, title, icon, eta_label })),
    articles,
  });
}
