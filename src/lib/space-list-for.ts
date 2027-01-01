import "server-only";

// Whose list of a space it is (1.37.0): the one place the space's page and
// its API work out what this person is listed there. The caller has checked
// that they may see the space.

import { canSeeDrafts } from "./access";
import { findScopeFor } from "./handbook-visibility";
import { getAppSettings } from "./settings-store";
import type { ListFor } from "./space-list";
import type { SessionUser } from "./types";

export async function listFor(user: SessionUser, spaceId: number): Promise<ListFor> {
  const [drafts, find, settings] = await Promise.all([canSeeDrafts(user, spaceId), findScopeFor(user), getAppSettings()]);
  return { spaceId, drafts, find, me: [user.name, user.username].filter(Boolean), nested: settings.nested_pages_enabled };
}
