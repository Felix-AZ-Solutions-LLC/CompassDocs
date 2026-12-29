import { NextResponse } from "next/server";
import { apiGuard } from "@/lib/api-auth";
import { draftScopeFor, spaceScopeFor } from "@/lib/access";
import { suggestedTags, TAG_SUGGESTIONS_MAX } from "@/lib/db";
import { findScopeFor } from "@/lib/handbook-visibility";

export const dynamic = "force-dynamic";

// 1.29.4: the tags the editor suggests, most used first, from the documents
// this person can open: their spaces, drafts only where they may read drafts,
// handbook-only documents only where they look after the space. `complete` is
// false when there are more than fit, so the field doesn't call a tag new
// that is merely rare.
export async function GET() {
  const user = await apiGuard("editor", "document.lookup");
  if (user instanceof NextResponse) return user;
  const [scope, drafts, find] = await Promise.all([spaceScopeFor(user), draftScopeFor(user), findScopeFor(user)]);
  const tags = await suggestedTags(scope, drafts, find);
  return NextResponse.json({ tags, complete: tags.length < TAG_SUGGESTIONS_MAX });
}
