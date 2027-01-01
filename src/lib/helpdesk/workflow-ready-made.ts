// A ready-made workflow becomes a draft (1.42.0): its steps with the teams
// picked on the New workflow screen, unpublished, and the request form that
// starts it. A form the desk has is used when it asks what the steps read and
// starts nothing yet; else one is made, switched off, so nobody sees it in
// Get help before the workflow is published (the builder then offers to
// switch it on). Someone who may not manage request types gets the workflow
// without a form, and is told.

import { slugify } from "../db";
import { hqOne } from "./db-core";
import { createRequestType, lastRequestTypePosition, listRequestTypes, validateRequestTypeInput } from "./request-types";
import { WORKFLOW_LIMITS, createWorkflow, saveWorkflowDraft, validateWorkflowDefinition, type HdWorkflowListRow } from "./workflows";
import { WORKFLOW_ROLES, buildReadyMade, formThatFits, newFormTitle, readyMade, type WorkflowRole } from "./workflow-templates";
import type { HdRequestType, HdWorkflowDefinition } from "./types";

export interface ReadyMadeInput {
  template: unknown;
  title?: unknown;
  /** { it: 3, hr: 5 }; a job left out or null has no team. */
  teams: unknown;
}

export type ReadyMadeMade = {
  workflow: HdWorkflowListRow;
  /** The form that starts it; null when the person may not make one. */
  form: { id: number; title: string; made: boolean } | null;
  /** The type made, for the audit log. */
  type: HdRequestType | null;
};

export async function createReadyMade(
  input: ReadyMadeInput,
  dept: number | null,
  /** May they make a request type in this department, and which do they see? */
  forms: { mayMake: boolean; sees: (t: HdRequestType) => boolean }
): Promise<{ ok: true; value: ReadyMadeMade } | { ok: false; error: string }> {
  const t = readyMade(input.template);
  if (!t) return { ok: false, error: "There's no such ready-made workflow." };
  const raw = (typeof input.teams === "object" && input.teams !== null ? input.teams : {}) as Record<string, unknown>;
  const teams: Partial<Record<WorkflowRole, number>> = {};
  for (const { role, needed } of t.roles) {
    const v = raw[role];
    if (v === undefined || v === null || v === "") {
      if (needed) return { ok: false, error: `Choose the team for ${WORKFLOW_ROLES[role].label}.` };
      continue;
    }
    if (typeof v !== "number" || !Number.isInteger(v) || v <= 0) return { ok: false, error: `Choose the team for ${WORKFLOW_ROLES[role].label}.` };
    teams[role] = v;
  }
  const title = typeof input.title === "string" && input.title.trim() ? input.title.trim() : t.title;
  if (title.length > WORKFLOW_LIMITS.workflowTitle) return { ok: false, error: `A workflow needs a name (at most ${WORKFLOW_LIMITS.workflowTitle} characters).` };

  const steps = buildReadyMade(t, teams) as HdWorkflowDefinition;
  const checked = await validateWorkflowDefinition(steps, null, dept);
  if (!checked.ok) return checked;

  // The form first, so a workflow never points at one that couldn't be made.
  const types = (await listRequestTypes()).filter(forms.sees);
  const dd = await import("./desk-departments");
  let type: HdRequestType | null = formThatFits(t, steps, types.filter((x) => dd.fitsDept(x.desk_department_id, dept)));
  let made: HdRequestType | null = null;
  if (!type && forms.mayMake) {
    const owner = t.owner.map((r) => teams[r]).find(Boolean) ?? Object.values(teams)[0] ?? null;
    const name = newFormTitle(title, await listRequestTypes());
    const base = slugify(name).slice(0, 50).replace(/-+$/, "") || "request";
    let slug = base;
    for (let n = 2; await hqOne("SELECT 1 FROM hd_request_types WHERE slug = $1", [slug]); n++) slug = `${base}-${n}`;
    const rt = await validateRequestTypeInput({
      title: name,
      slug,
      description: t.form.description,
      icon: t.icon,
      team_id: owner,
      form: t.form.fields,
      eta_label: t.form.eta,
      active: 0,
      position: await lastRequestTypePosition(),
    });
    if (!rt.ok) return rt;
    made = type = await createRequestType(rt.value, dept);
  }

  const base = slugify(title).slice(0, WORKFLOW_LIMITS.slug - 5).replace(/-+$/, "") || "workflow";
  let slug = base;
  for (let n = 2; await hqOne("SELECT 1 FROM hd_workflows WHERE slug = $1", [slug]); n++) slug = `${base}-${n}`;
  const meta = { title, slug, description: t.says };
  let workflow = await createWorkflow(meta, checked.value, dept);
  if (type) workflow = (await saveWorkflowDraft(workflow.id, meta, { ...checked.value, trigger: { request_type_id: type.id } })) ?? workflow;
  return { ok: true, value: { workflow, form: type ? { id: type.id, title: type.title, made: !!made } : null, type: made } };
}
