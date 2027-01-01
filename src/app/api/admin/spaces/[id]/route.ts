import { NextResponse } from "next/server";
import {
  updateSpace,
  deleteSpace,
  getSpaceById,
  getUserById,
  setSpaceGroups,
  getSpaceGroupIds,
  setSpaceSubscriptionGroups,
  setSpaceEditors,
  setSpaceEditorGroups,
  canSeeSpace,
} from "@/lib/db";
import { apiGuard } from "@/lib/api-auth";
import { audit, actorFrom, ipFrom } from "@/lib/audit";
import { diffLayers, mergeLayer, parsePolicyDefaultsPatch, sanitizeLayer } from "@/lib/ack-due";
import type { PolicyDefaultsLayer } from "@/lib/ack-due";
import { isFrontStyle } from "@/lib/space-front-shared";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "space.update");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const existing = Number.isInteger(id) ? await getSpaceById(id) : undefined;
  if (!existing) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const patch: {
    name?: string;
    description?: string;
    icon?: string;
    color?: string;
    visibility?: string;
    default_template_id?: number | null;
    default_view?: string;
    front_style?: string;
    policy_defaults?: PolicyDefaultsLayer;
  } = {};
  if (body?.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2 || name.length > 60) {
      return NextResponse.json({ error: "Space name must be 2–60 characters." }, { status: 400 });
    }
    patch.name = name;
  }
  if (body?.description !== undefined) patch.description = String(body.description).trim().slice(0, 280);
  if (body?.icon !== undefined) patch.icon = String(body.icon).trim().slice(0, 8) || "📁";
  if (body?.color !== undefined) {
    if (!/^#[0-9a-fA-F]{6}$/.test(body.color)) {
      return NextResponse.json({ error: "Color must be a hex value like #2e75bd." }, { status: 400 });
    }
    patch.color = body.color;
  }
  if (body?.visibility !== undefined) {
    if (!["public", "internal", "private"].includes(body.visibility)) {
      return NextResponse.json(
        { error: "Visibility must be public, internal, or private." },
        { status: 400 }
      );
    }
    patch.visibility = body.visibility;
  }
  if (body?.default_template_id !== undefined) {
    if (body.default_template_id === null) {
      patch.default_template_id = null;
    } else {
      const tplId = Number(body.default_template_id);
      const { getTemplate } = await import("@/lib/doc-templates");
      if (!Number.isInteger(tplId) || !(await getTemplate(tplId))) {
        return NextResponse.json({ error: "Template not found." }, { status: 400 });
      }
      patch.default_template_id = tplId;
    }
  }
  if (body?.default_view !== undefined) {
    const { SPACE_VIEWS } = await import("@/lib/types");
    if (!SPACE_VIEWS.includes(body.default_view)) {
      return NextResponse.json({ error: "Unknown view." }, { status: 400 });
    }
    patch.default_view = body.default_view;
  }
  if (body?.front_style !== undefined) {
    if (!isFrontStyle(body.front_style)) return NextResponse.json({ error: "Unknown front page style." }, { status: 400 });
    patch.front_style = body.front_style;
  }

  // Policy defaults (E1): the space layer of the deadline cascade. The body
  // sends any subset of the seven numbers and owner_user_id; null clears a
  // key (inherit from the workspace). Merged over what the space holds, so
  // a partial save keeps the rest; each key that moves is audited below.
  // The owner hears who is overdue on this space's policies by name (E2),
  // so they must be an active account that can see the space, judged
  // against the space as it stands (the ack-settings route refuses a
  // policy's own owner with the same sentence).
  let defaultsChanges: ReturnType<typeof diffLayers> = [];
  if (body?.policy_defaults !== undefined) {
    const parsed = parsePolicyDefaultsPatch(body.policy_defaults, { owner: true, prefix: "policy_defaults." });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    if (parsed.patch.owner_user_id != null) {
      if (!(await getUserById(parsed.patch.owner_user_id))) {
        return NextResponse.json({ error: "Owner not found." }, { status: 400 });
      }
      if (!(await canSeeSpace(parsed.patch.owner_user_id, id))) {
        return NextResponse.json({ error: "The owner must be an active account that can see this space." }, { status: 400 });
      }
    }
    const before = sanitizeLayer(existing.policy_defaults);
    const next = mergeLayer(before, parsed.patch);
    defaultsChanges = diffLayers(before, next);
    patch.policy_defaults = next;
  }

  const space = await updateSpace(id, patch);

  // Group grants only matter for private spaces; leaving the private tier
  // clears them so a later flip back starts from an explicit empty grant.
  let groupIds: number[] | undefined;
  if (space && space.visibility !== "private") {
    await setSpaceGroups(id, []);
    groupIds = [];
  } else if (Array.isArray(body?.groupIds)) {
    groupIds = body.groupIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0);
    await setSpaceGroups(id, groupIds!);
  } else {
    groupIds = await getSpaceGroupIds(id);
  }

  if (Array.isArray(body?.subscriptionGroupIds)) {
    await setSpaceSubscriptionGroups(
      id,
      body.subscriptionGroupIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    );
  }

  // Per-space edit grants (who may author here). Empty arrays = unrestricted.
  if (Array.isArray(body?.editorUserIds)) {
    await setSpaceEditors(
      id,
      body.editorUserIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    );
  }
  if (Array.isArray(body?.editorGroupIds)) {
    await setSpaceEditorGroups(
      id,
      body.editorGroupIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    );
  }

  await audit({
    actor: actorFrom(gate),
    action: "space.update",
    targetType: "space",
    targetId: id,
    targetLabel: space?.name,
    details: {
      fields: Object.keys(patch).concat(Array.isArray(body?.groupIds) ? ["groups"] : []),
    },
    ip: ipFrom(req),
  });
  for (const change of defaultsChanges) {
    await audit({
      actor: actorFrom(gate),
      action: "ack.defaults_set",
      targetType: "space",
      targetId: id,
      targetLabel: space?.name,
      details: { scope: "space", space_id: id, key: change.key, from: change.from, to: change.to },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json({ space, groupIds });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await apiGuard("admin", "space.delete");
  if (gate instanceof NextResponse) return gate;

  const id = Number((await params).id);
  const existing = Number.isInteger(id) ? await getSpaceById(id) : undefined;
  if (!existing) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }

  const res = await deleteSpace(id);
  if (!res.ok) {
    return NextResponse.json(
      {
        error: `This space still has ${res.docCount} document${res.docCount === 1 ? "" : "s"}. Move or delete them first.`,
      },
      { status: 409 }
    );
  }
  // 1.20.30: what left the customer portal's help centre settings with it (lib/helpdesk/portal-refs).
  const { helpCentrePruneDetails } = await import("@/lib/helpdesk/portal-refs");
  const pruned = helpCentrePruneDetails(res.helpCentre);
  await audit({
    actor: actorFrom(gate),
    action: "space.delete",
    targetType: "space",
    targetId: id,
    targetLabel: existing.name,
    ...(Object.keys(pruned).length ? { details: pruned } : {}),
    ip: ipFrom(req),
  });
  // Handbooks 1.18.0: the space's handbooks went with it (lib/db deleteSpace,
  // which also reconciled the policies they held); each is on the record as
  // a handbook delete puts it (lib/handbooks deleteHandbook), naming the
  // space delete that took it.
  for (const h of res.handbooks) {
    await audit({
      actor: actorFrom(gate),
      action: "handbook.deleted",
      targetType: "handbook",
      targetId: h.id,
      targetLabel: h.title,
      details: {
        handbook_id: h.id,
        status: h.status,
        owner: existing.name,
        policies: h.doc_ids.length,
        doc_ids: h.doc_ids,
        via: "space.delete",
        space_id: id,
      },
      ip: ipFrom(req),
    });
  }
  return NextResponse.json({ ok: true });
}
