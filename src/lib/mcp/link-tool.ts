// The Claude connector's link_docs: the typed links between two whole
// documents (Related, Procedure for, Supersedes), which people set on the
// document page. The rules are the relations route's: both documents must be
// readable, and the person needs Manage relations and edit access to the
// space of the one they link from. A link can be made from either of its two
// pages, so edit access to either space is enough. Server-only.

import { canEditSpace, draftScopeFor, spaceScopeFor, userHolds } from "../access";
import { actorFrom, audit } from "../audit";
import { addRelation, RELATION_KINDS, relationsFor, removeRelation, type RelationKind } from "../relations";
import type { User } from "../types";
import { visibleDoc } from "../visible-doc";

export const LINK_TOOL_DEF = {
  name: "link_docs",
  description:
    "Link two whole documents, or take a link away (remove: true). Read it as a sentence: doc_id \"is related to\", \"is a procedure for\" or \"supersedes\" target_id. Both documents show the link, each from its own side (\"Procedure for\" on one, \"Procedures\" on the other). Use it when a procedure carries out a policy, a document replaces an older one, or two belong together; read_doc shows the links a document has. Needs edit access to the space of one of the two. It changes neither text. For a link inside a sentence, write [Title](/doc/ID) in the text instead.",
  inputSchema: {
    type: "object",
    properties: {
      doc_id: { type: "number", description: "The document the sentence starts with: the procedure, or the newer document." },
      target_id: { type: "number", description: "The other document: the policy, or the older document." },
      kind: { type: "string", enum: RELATION_KINDS.map((k) => k.kind), description: "related, procedure_for or supersedes." },
      remove: { type: "boolean", description: "Take this link away instead of adding it (default false)." },
    },
    required: ["doc_id", "target_id", "kind"],
    additionalProperties: false,
  },
} as const;

const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], isError });

/** The links of a document this person may see, as read_doc and link_docs word them. */
export async function linksOf(user: User, docId: number, find?: Parameters<typeof relationsFor>[3]) {
  return relationsFor(docId, await spaceScopeFor(user), await draftScopeFor(user), find);
}

export async function callLinkTool(user: User, args: any, ctx: { ip: string | null }) {
  if (!(await userHolds(user, "document.relation_manage"))) {
    return text("You don't have permission to link documents. Ask an admin for authoring access.", true);
  }
  const kind = RELATION_KINDS.find((k) => k.kind === args?.kind);
  if (!kind) return text(`kind must be one of: ${RELATION_KINDS.map((k) => k.kind).join(", ")}.`, true);
  const doc = await visibleDoc(user, Number(args?.doc_id));
  if (!doc) return text(`No document with id ${args?.doc_id}.`, true);
  const target = await visibleDoc(user, Number(args?.target_id));
  if (!target) return text(`No document with id ${args?.target_id}.`, true);
  if (doc.id === target.id) return text("A document can't be linked to itself.", true);
  if (!(await canEditSpace(user, doc.space_id)) && !(await canEditSpace(user, target.space_id))) {
    return text("You don't have edit access to either document's space.", true);
  }

  const says = `"${doc.title}" ${kind.phrase} "${target.title}"`;
  // Related reads the same from both sides, so one the other way round is this link.
  const mine = (await linksOf(user, doc.id)).filter(
    (r) => r.id === target.id && r.kind === kind.kind && (r.direction === "out" || kind.kind === "related")
  );
  let changed = false;
  if (args?.remove === true) {
    for (const r of mine) changed = (await removeRelation(r.relation_id, doc.id)) !== null || changed;
  } else if (mine.length === 0) {
    changed = await addRelation(doc.id, target.id, kind.kind as RelationKind, user.id);
  }
  if (changed) {
    await audit({
      actor: actorFrom(user),
      action: "document.update",
      targetType: "document",
      targetId: doc.id,
      targetLabel: doc.title,
      details: { via: "mcp", [args?.remove === true ? "link_removed" : "link_added"]: { kind: kind.kind, target_id: target.id, target: target.title } },
      ip: ctx.ip,
    });
  }
  const note =
    args?.remove === true
      ? changed
        ? `Link removed: ${says}.`
        : `Nothing changed: there is no link that says ${says}.`
      : changed
        ? `Linked: ${says}.`
        : `Nothing changed: the link is already there. ${says}.`;
  return text(JSON.stringify({ ok: true, ...(changed ? {} : { unchanged: true }), note, url: `/doc/${doc.id}` }, null, 2));
}
