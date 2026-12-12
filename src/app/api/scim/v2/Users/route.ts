import {
  scimGuard,
  scimLapsed,
  SCIM_LAPSED_DETAIL,
  scimJson,
  scimError,
  toScimUser,
  parseScimUser,
  parseScimFilter,
  SCIM_LIST_SCHEMA,
  SCIM_PROVIDER,
} from "@/lib/scim";
import {
  listUsers,
  getUserById,
  getUserByUsername,
  getUserByAnyExternalId,
  scimCreateUser,
} from "@/lib/db";
import { audit } from "@/lib/audit";
import { requestOrigin } from "@/lib/oauth";
import type { User } from "@/lib/types";

export const dynamic = "force-dynamic";

const SCIM_ACTOR = { name: "SCIM provisioning" };

export async function GET(req: Request) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  const origin = requestOrigin(req);
  const url = new URL(req.url);

  const filter = parseScimFilter(url.searchParams.get("filter") ?? "");
  if (filter && "error" in filter) return scimError(400, filter.error, "invalidFilter");

  let matches: User[];
  if (filter) {
    let hit: User | undefined;
    if (filter.attr === "userName") hit = await getUserByUsername(filter.value);
    // SSO review F9: within provisioning's own provider. Across providers, an id that is another
    // provider's (a SAML NameID) answered as if it were the directory's user.
    else if (filter.attr === "externalId") hit = await getUserByAnyExternalId(filter.value, SCIM_PROVIDER);
    else hit = await getUserById(Number(filter.value) || 0);
    matches = hit ? [hit] : [];
  } else {
    matches = await listUsers();
  }

  // SCIM pagination is 1-based.
  const startIndex = Math.max(1, Number(url.searchParams.get("startIndex")) || 1);
  const count = Math.min(200, Math.max(0, Number(url.searchParams.get("count")) || 100));
  const page = matches.slice(startIndex - 1, startIndex - 1 + count);

  return scimJson({
    schemas: [SCIM_LIST_SCHEMA],
    totalResults: matches.length,
    startIndex,
    itemsPerPage: page.length,
    Resources: page.map((u) => toScimUser(u, origin)),
  });
}

export async function POST(req: Request) {
  const denied = await scimGuard(req);
  if (denied) return denied;
  // 1.20.27: a lapsed licence deactivates but never creates.
  if (await scimLapsed()) return scimError(403, SCIM_LAPSED_DETAIL);
  const origin = requestOrigin(req);

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return scimError(400, "Request body must be JSON.", "invalidSyntax");
  }
  const input = parseScimUser(payload);
  if (!input.userName) return scimError(400, "userName is required.", "invalidValue");

  // Uniqueness: the provisioning client resolves 409s by re-querying with a
  // filter and adopting the existing resource.
  if (await getUserByUsername(input.userName)) {
    return scimError(409, `A user with userName "${input.userName}" already exists.`, "uniqueness");
  }
  // Unique per provider (SSO review F9): the account is created under SCIM_PROVIDER.
  if (input.externalId && (await getUserByAnyExternalId(input.externalId, SCIM_PROVIDER))) {
    return scimError(409, `A user with externalId "${input.externalId}" already exists.`, "uniqueness");
  }

  const user = await scimCreateUser({
    username: input.userName,
    name: input.name ?? input.userName,
    email: input.email ?? (input.userName.includes("@") ? input.userName : ""),
    externalId: input.externalId ?? null,
    active: input.active ?? true,
    authProvider: SCIM_PROVIDER,
  });
  await audit({
    actor: SCIM_ACTOR,
    action: "scim.user_create",
    targetType: "user",
    targetId: user.id,
    targetLabel: user.username,
    details: { externalId: input.externalId ?? null },
  });
  return scimJson(toScimUser(user, origin), 201);
}
