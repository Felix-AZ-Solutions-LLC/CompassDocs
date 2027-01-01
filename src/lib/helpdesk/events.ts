// Helpdesk 1.19.0: what happens after a ticket write commits. The core
// (tickets, messages) calls these once its transaction is done and no
// pool client is held; each step loads what it needs by id and never
// throws (a failing notice or rule must not fail the write that caused it).
//
//   created    workflow start (B, engine), the acknowledgement and "new in
//              my teams" notices (C, notify), the ticket_created rules (C)
//   message    the reply notices (C), the requester_message rules (C)
//   updated    the assignment notice (C), the ticket_updated rules (C)
//   solved     the workflow (B, onTicketSolved: a task's step completes, a
//              request's run stops) and the solved + CSAT notice (C)
//
// Automations apply their own actions through updateTicket/addMessage with
// `fromAutomation`, which skips the rules here so a rule cannot trigger
// itself. Server-only.

import "server-only";
import { logEvent } from "../log";

export interface HdHookContext {
  /** Who did it (never notified of their own action). */
  actorId?: number | null;
  actorName?: string;
  /** Absolute origin for links in notices (the request's). */
  origin?: string;
  /** The write came from an automation: run no rules, so none can loop. */
  fromAutomation?: boolean;
  /** Skip the notices (seed, imports, tests). */
  silent?: boolean;
  /** 1.19.2: a message posted for a major incident: its author doesn't start following the ticket (lib/helpdesk/incidents). */
  noAutoFollow?: boolean;
  /** 1.19.2 (agent W5): an email's own To/Cc (lower-case): those people already have it, so the notice mails them no copy. */
  directRecipients?: string[];
  /** 1.29.7 (lib/helpdesk/sorted): the requester solved it themselves: they get no "is solved" mail (the page asks how it went); the agent hears who did it. */
  sortedByRequester?: boolean;
  /**
   * 1.20.21 (lib/helpdesk/workflow-start): a request an agent raised from the desk with a workflow:
   * called inside the run's insert transaction (engine startWorkflowForRequest `onStarted`), so the
   * "Workflow started by …" note lands before the run's first step and names the pinned version.
   */
  onWorkflowStarted?: (client: import("pg").PoolClient, run: import("./engine").StartedRun) => Promise<void>;
  /** 1.41.0: the workflow an agent chose for a new request, which may have no request type (lib/helpdesk/workflow-start). */
  workflowId?: number;
}

async function safely(step: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    logEvent("error", "helpdesk.hook_failed", { step, error: e instanceof Error ? e.message : String(e) });
  }
}

async function rules(event: "ticket_created" | "ticket_updated" | "requester_message", ticketId: number, ctx: HdHookContext, messageId?: number) {
  if (ctx.fromAutomation) return;
  await safely(`automations.${event}`, async () => {
    const { runAutomations } = await import("./automations");
    // 1.20.20: triggeredBy, for the reply lock. 1.20.33: messageId, the message requester_message rules read.
    await runAutomations(event, ticketId, { triggeredBy: ctx.actorId ?? null, messageId: messageId ?? null });
  });
}

/** 1.40.0: what this event sets off tells each person once (lib/helpdesk/notify oneNoticeEach). */
export async function afterTicketCreated(...args: Parameters<typeof onTicketCreated>): Promise<void> {
  await (await import("./notify")).oneNoticeEach(() => onTicketCreated(...args));
}

async function onTicketCreated(
  ticket: { id: number; request_type_id: number | null; source: string; parent_ticket_id: number | null },
  ctx: HdHookContext = {}
): Promise<void> {
  // 1.20.6: a request type that goes on the calendar fills in the ticket's event from the form (lib/helpdesk/desk-calendar),
  // before the webhook below so ticket.created carries it.
  if (ticket.request_type_id && ticket.parent_ticket_id === null) {
    await safely("calendar.requestType", async () => (await import("./desk-calendar")).eventFromRequestType(ticket.id, { origin: ctx.origin }));
  }
  // 1.19.4: outgoing webhooks first (C2, lib/helpdesk/webhooks), so ticket.created is queued before anything
  // below can change the ticket (assignment, rules: ticket.updated) or open its task tickets (their own ticket.created).
  await safely("webhooks.created", async () => (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.created", { ticketId: ticket.id, actor: { id: ctx.actorId, name: ctx.actorName }, origin: ctx.origin }));
  // 1.19.2: the request type's checklists before anything can solve it (agent W3, lib/helpdesk/checklists).
  if (ticket.request_type_id && ticket.parent_ticket_id === null) {
    await safely("checklists.requestType", async () => (await import("./checklists")).addRequestTypeChecklists(ticket.id));
  }
  // 1.19.2: the ticket's language before assignment, so its rules can route on it (agent W2, lib/helpdesk/skills).
  await safely("skills.language", async () => (await import("./skills/store")).assignLanguageOnCreate(ticket.id));
  // Auto-assignment first (agent N), then rules, so a rule can override the
  // owner and both are in place for the notices.
  await safely("assignment.created", async () => {
    const { assignTicket } = await import("./assignment/engine");
    await assignTicket(ticket.id, { trigger: "created" });
  });
  await rules("ticket_created", ticket.id, ctx);
  if ((ticket.request_type_id || ctx.workflowId) && ticket.parent_ticket_id === null) {
    await safely("engine.startWorkflowForRequest", async () => {
      const { startWorkflowForRequest } = await import("./engine");
      await startWorkflowForRequest(ticket.id, { onStarted: ctx.onWorkflowStarted, workflowId: ctx.workflowId });
    });
  }
  if (!ctx.silent && ticket.source !== "workflow") {
    await safely("notify.requestReceived", async () => {
      const { notifyRequestReceived } = await import("./notify");
      await notifyRequestReceived(ticket.id, { origin: ctx.origin, actorId: ctx.actorId, actorName: ctx.actorName });
    });
  }
  // 1.19.2: an open major incident's rule links a matching new ticket (agent W1, lib/helpdesk/incidents).
  if (!ctx.silent && ticket.source !== "workflow") {
    await safely("incidents.autoLink", async () => (await import("./incidents")).autoLinkNewTicket(ticket.id, { origin: ctx.origin }));
  }
  // 1.20.34 (lib/helpdesk/desk-calendar-park): a request from a type that goes on the calendar parks itself until its
  // event is due, last: after the ticket_created rules (they may set its team or owner), the workflow start and the
  // acknowledgement. Too close to its event: it stays open. A meeting invite's ticket parks from lib/helpdesk/inbound.
  if (ticket.request_type_id && ticket.parent_ticket_id === null) {
    await safely("calendar.autoPark", async () => (await import("./desk-calendar-park")).autoPark(ticket.id, "request_type", { origin: ctx.origin }));
  }
}

/**
 * 1.40.0: a workflow step's own ticket started (lib/helpdesk/engine, after the run's commit). A step had none of this:
 * no webhook, no rule could see it, and no owner however its team shares tickets out. The order: the webhook; the
 * ticket_created rules that say "Came in through: Workflow" (no others: a rule written for requests must not move a step
 * its author gave to a team); then, when neither the step nor a rule named someone, the team's own way (never the
 * assignment rules, for the same reason). One notice: to the owner, or to the whole team when nobody got it.
 */
export async function afterTaskStarted(...args: Parameters<typeof onTaskStarted>): Promise<void> {
  await (await import("./notify")).oneNoticeEach(() => onTaskStarted(...args));
}

async function onTaskStarted(ticketId: number, info: { dueLabel?: string } = {}): Promise<void> {
  const { hqOne } = await import("./db-core");
  const owner = async () => (await hqOne<{ assignee_id: number | null }>("SELECT assignee_id FROM hd_tickets WHERE id = $1", [ticketId]))?.assignee_id ?? null;
  const named = await owner();
  await safely("webhooks.taskStarted", async () => (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.created", { ticketId, actor: { name: "Workflow" } }));
  await safely("automations.task_started", async () => (await import("./automations")).runAutomations("ticket_created", ticketId, { onlySource: "workflow" }));
  const byRule = await owner();
  if (byRule && byRule !== named) return; // told by the rule's own change
  if (byRule) {
    await safely("assignment.task_named", async () => {
      const t = await hqOne<{ team_id: number | null }>("SELECT team_id FROM hd_tickets WHERE id = $1", [ticketId]);
      await (await import("./assignment/engine")).recordManualAssignment(ticketId, { fromUserId: null, toUserId: byRule, teamId: t?.team_id ?? null, actorId: null, method: "automation" });
    });
  } else {
    // "team_changed": the team's mode alone, for a ticket nobody owns.
    const { assignTicket } = await import("./assignment/engine");
    const got = await assignTicket(ticketId, { trigger: "team_changed" });
    if (got.outcome === "assigned") return; // told by the assignment
  }
  await safely("notify.taskStarted", async () => (await import("./notify")).notifyTaskAssigned(ticketId, { dueLabel: info.dueLabel }));
}

/**
 * 1.41.0: a step that is a line in the request started (lib/helpdesk/engine startLine, after the run's commit): the
 * webhook, then an owner by the team's own way when the step names nobody, then one notice, as for a step with a ticket.
 * Rules are about tickets, so none runs here (the automation page says so).
 */
export async function afterStepStarted(stepId: number, info: { dueLabel?: string } = {}): Promise<void> {
  await safely("webhooks.stepStarted", async () => (await import("./webhooks")).emitStepWebhookEvent("step.started", stepId, { name: "Workflow" }));
  await safely("assignment.step", async () => (await import("./assignment/step-lines")).assignStepLine(stepId, { trigger: "start" }));
  await safely("notify.stepStarted", async () => (await import("./notify")).notifyStepAssigned(stepId, { dueLabel: info.dueLabel }));
}

/** 1.41.0: a line's owner, team or due date changed by hand, or it was given to someone ahead of its turn. */
export async function afterStepChanged(stepId: number, change: { changed: string[]; tell: boolean }, ctx: HdHookContext = {}): Promise<void> {
  await safely("webhooks.stepUpdated", async () => (await import("./webhooks")).emitStepWebhookEvent("step.updated", stepId, { id: ctx.actorId, name: ctx.actorName }, change.changed));
  if (change.tell) await safely("notify.stepAssigned", async () => (await import("./notify")).notifyStepAssigned(stepId, { actorId: ctx.actorId, actorName: ctx.actorName, origin: ctx.origin }));
}

/** 1.41.0: a line was ticked, or recorded as "can't be done" (engine recordStepOutcome, after its commit). */
export async function afterStepFinished(stepId: number, ctx: HdHookContext = {}): Promise<void> {
  await safely("webhooks.stepDone", async () => (await import("./webhooks")).emitStepWebhookEvent("step.done", stepId, { id: ctx.actorId, name: ctx.actorName }));
}

/** 1.41.0: a line under way isn't needed any more: its request was solved, its workflow stopped, or it was skipped. */
export async function afterStepCalledOff(stepId: number, ctx: HdHookContext = {}): Promise<void> {
  await safely("webhooks.stepCalledOff", async () => (await import("./webhooks")).emitStepWebhookEvent("step.updated", stepId, { id: ctx.actorId, name: ctx.actorName }, ["state"]));
  await safely("notify.stepCalledOff", async () => (await import("./notify")).notifyStepCalledOff(stepId, ctx));
}

/** 1.41.0: and it is needed after all (the request's "This is sorted" was taken back, or it was sent back to this step). */
export async function afterStepReopened(stepId: number, ctx: HdHookContext = {}): Promise<void> {
  await safely("webhooks.stepReopened", async () => (await import("./webhooks")).emitStepWebhookEvent("step.updated", stepId, { id: ctx.actorId, name: ctx.actorName ?? "Workflow" }, ["state"]));
  await safely("notify.stepReopened", async () => (await import("./notify")).notifyStepAssigned(stepId, { actorId: ctx.actorId, actorName: ctx.actorName }));
}

/** 1.40.0: a step's ticket closed because its request was solved, or its workflow stopped, first (engine cancelRun, after its commit). */
export async function afterTaskCalledOff(ticketId: number, ctx: HdHookContext = {}): Promise<void> {
  await safely("webhooks.taskCalledOff", async () => (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.updated", { ticketId, changed: ["status"], actor: { id: ctx.actorId, name: ctx.actorName } }));
  await safely("notify.taskCalledOff", async () => (await import("./notify")).notifyTaskCalledOff(ticketId, ctx));
}

/** 1.40.0: the request's "This is sorted" was taken back, so its steps are open again (engine resumeRun). */
export async function afterTaskReopened(ticketId: number): Promise<void> {
  await safely("webhooks.taskReopened", async () => (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.updated", { ticketId, changed: ["status"], actor: { name: "Workflow" } }));
  await safely("notify.taskReopened", async () => (await import("./notify")).notifyTaskAssigned(ticketId));
}

/** 1.40.0: what this event sets off tells each person once (lib/helpdesk/notify oneNoticeEach). */
export async function afterMessageAdded(...args: Parameters<typeof onMessageAdded>): Promise<void> {
  await (await import("./notify")).oneNoticeEach(() => onMessageAdded(...args));
}

async function onMessageAdded(
  ticketId: number,
  messageId: number,
  info: { kind: string; fromRequester: boolean; reopened: boolean },
  ctx: HdHookContext = {}
): Promise<void> {
  if (info.kind === "system") return;
  if (!ctx.silent) {
    await safely("notify.reply", async () => {
      const { notifyReply } = await import("./notify");
      await notifyReply(ticketId, messageId, { origin: ctx.origin, actorId: ctx.actorId, actorName: ctx.actorName, reopened: info.reopened, directRecipients: ctx.directRecipients });
    });
  }
  if (info.fromRequester && info.kind === "public") await rules("requester_message", ticketId, ctx, messageId);
  // Followers hear of it; an agent who wrote it follows (1.19.1, agent V3, lib/helpdesk/ccs).
  await safely("ccs.afterMessage", async () => {
    const { notifyFollowers, autoFollowOnReply } = await import("./ccs");
    if (!ctx.silent) await notifyFollowers(ticketId, { kind: "message", messageId }, ctx);
    if (!ctx.noAutoFollow) await autoFollowOnReply(ticketId, messageId);
  });
  // 1.19.4: outgoing webhooks; a reply held for review is skipped there and sent on approval (C2, lib/helpdesk/webhooks).
  await safely("webhooks.message", async () =>
    (await import("./webhooks")).emitHelpdeskWebhookEvent(info.kind === "internal" ? "note.created" : "message.created", {
      ticketId,
      messageId,
      actor: { id: ctx.actorId, name: ctx.actorName },
      origin: ctx.origin,
    })
  );
}

/** 1.40.0: what this event sets off tells each person once (lib/helpdesk/notify oneNoticeEach). */
export async function afterTicketUpdated(...args: Parameters<typeof onTicketUpdated>): Promise<void> {
  await (await import("./notify")).oneNoticeEach(() => onTicketUpdated(...args));
}

async function onTicketUpdated(
  ticketId: number,
  change: {
    assigneeChangedTo: number | null | undefined;
    solved: boolean;
    changed: string[];
    /** A team move: from → to (B's task transfer). */
    team?: { from: number | null; to: number | null; source: string };
    reopened?: boolean;
  },
  ctx: HdHookContext = {}
): Promise<void> {
  // 1.19.4: outgoing webhooks, queued before ticket.solved (C2, lib/helpdesk/webhooks).
  if (change.changed.length) {
    await safely("webhooks.updated", async () =>
      (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.updated", {
        ticketId,
        changed: change.changed,
        previousTeamId: change.team?.from,
        actor: { id: ctx.actorId, name: ctx.actorName },
        origin: ctx.origin,
      })
    );
  }
  if (change.solved) await afterTicketSolved(ticketId, ctx);
  // 1.19.2: a major incident's own ticket reopened opens the incident again (agent W1, lib/helpdesk/incidents).
  if (change.reopened) await safely("incidents.reopened", async () => (await import("./incidents")).onIncidentTicketReopened(ticketId, ctx.actorName));
  // A new team, or a reopened ticket, finds an owner when nobody has it (agent N).
  if (!ctx.fromAutomation && (change.team || change.reopened)) {
    const trigger = change.team ? "team_changed" : "reopened";
    await safely(`assignment.${trigger}`, async () => {
      const { assignTicket } = await import("./assignment/engine");
      await assignTicket(ticketId, { trigger });
    });
  }
  if (change.team && change.team.source === "workflow") {
    const { from, to } = change.team;
    await safely("engine.onTaskTransferred", async () => {
      const { onTaskTransferred } = await import("./engine");
      await onTaskTransferred(ticketId, from, to, { actor: ctx.actorId || ctx.actorName ? { id: ctx.actorId ?? null, name: ctx.actorName ?? "" } : null });
    });
  }
  if (!ctx.silent && change.assigneeChangedTo) {
    const to = change.assigneeChangedTo;
    await safely("notify.assigned", async () => {
      const { notifyAssigned } = await import("./notify");
      await notifyAssigned(ticketId, to, { origin: ctx.origin, actorId: ctx.actorId, actorName: ctx.actorName });
    });
  }
  if (change.changed.length) await rules("ticket_updated", ticketId, ctx);
  // A status change reaches the ticket's followers (1.19.1, agent V3, lib/helpdesk/ccs).
  if (!ctx.silent && change.changed.includes("status")) {
    await safely("ccs.followersStatus", async () => {
      const { notifyFollowers } = await import("./ccs");
      await notifyFollowers(ticketId, { kind: "status" }, ctx);
    });
  }
}

/** Every path that sets a ticket to solved ends here, after its commit. */
export async function afterTicketSolved(ticketId: number, ctx: HdHookContext = {}): Promise<void> {
  // 1.19.2: a major incident's own ticket solved or closed ends the incident (its Status page incident too; agent W1).
  await safely("incidents.ended", async () => (await import("./incidents")).onIncidentTicketEnded(ticketId, ctx.actorName));
  await safely("engine.onTicketSolved", async () => {
    const { onTicketSolved } = await import("./engine");
    await onTicketSolved(ticketId, { actorId: ctx.actorId, actorName: ctx.actorName });
  });
  if (!ctx.silent && ctx.sortedByRequester) {
    await safely("notify.sorted", async () => (await import("./notify")).notifySorted(ticketId, false, { origin: ctx.origin, actorId: ctx.actorId, actorName: ctx.actorName }));
  } else if (!ctx.silent) {
    await safely("notify.solved", async () => {
      const { notifySolvedCsat } = await import("./notify");
      // 1.19.2: a workflow Finish without the survey, held open by its checklist, keeps that choice (agent W3).
      const csat = await (await import("./checklists")).heldFinishCsat(ticketId).catch(() => undefined);
      await notifySolvedCsat(ticketId, { origin: ctx.origin, actorId: ctx.actorId, actorName: ctx.actorName, ...(csat === false ? { csat } : {}) });
    });
  }
  // 1.19.4: outgoing webhooks (C2, lib/helpdesk/webhooks).
  await safely("webhooks.solved", async () => (await import("./webhooks")).emitHelpdeskWebhookEvent("ticket.solved", { ticketId, actor: { id: ctx.actorId, name: ctx.actorName }, origin: ctx.origin }));
}
