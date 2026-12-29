import { headers } from "next/headers";
import { SearchClient } from "@/components/SearchClient";
import { requireUser } from "@/lib/auth";
import { draftScopeFor, spaceScopeFor, userHolds } from "@/lib/access";
import { aiAvailable } from "@/lib/ai-config";
import { askedHere } from "@/lib/asked-here";
import { listPopularDocuments, listSpaces, starterDocuments } from "@/lib/db";
import { getEmbeddingsConfig } from "@/lib/embeddings";
import { findScopeFor } from "@/lib/handbook-visibility";
import { navCapabilities } from "@/lib/nav-capabilities";
import { starterQuestions } from "@/lib/starter-questions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search" };

// The search (?q=) and whether to ask it (?ask=1) are read by SearchClient (lib/use-list-state).
export default async function SearchPage() {
  const user = await requireUser();
  const [scope, drafts, find, ai, embeddings, caps, report] = await Promise.all([
    spaceScopeFor(user),
    draftScopeFor(user),
    findScopeFor(user),
    aiAvailable(),
    getEmbeddingsConfig(),
    navCapabilities(user),
    userHolds(user, "suggestion.create", { legacyMin: "viewer" }),
  ]);
  // The first-run state (1.9.3): what people here read most, scoped to this
  // viewer, questions made from documents they find (1.29.6), and the spaces
  // they can narrow to.
  const [popular, starters, spaces] = await Promise.all([
    // Handbooks 1.18.0 (H6): handbook-only documents stay out of a reader's suggestions.
    listPopularDocuments(scope, drafts, 6, find),
    ai ? starterDocuments(scope, find) : [],
    listSpaces(scope),
  ]);
  return (
    <SearchClient
      userId={user.id}
      ai={ai}
      mayAsk={askedHere(await headers())}
      meaning={embeddings.provider !== "off" && Boolean(embeddings.apiKey)}
      starters={starterQuestions(starters)}
      popular={popular.map((d) => ({ id: d.id, title: d.title, type: d.type, space_name: d.space_name, space_icon: d.space_icon }))}
      spaces={spaces.map((s) => ({ slug: s.slug, name: s.name, icon: s.icon }))}
      may={{ create: caps.canAuthor, request: caps.showHelp, report }}
    />
  );
}
