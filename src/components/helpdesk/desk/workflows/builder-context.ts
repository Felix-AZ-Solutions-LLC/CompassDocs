"use client";

// What every line of the outline needs to know and do, so it isn't handed
// down through each layer (1.42.0).

import { createContext, useContext } from "react";
import type { HdFormField, HdWorkflowDefinition } from "@/lib/helpdesk/types";
import type { PersonLite } from "../people";
import type { TeamWithPeople } from "../workflow-multi/WhoDoesIt";
import type { Done, LineStep, Outline } from "./outline";

export interface Builder {
  def: HdWorkflowDefinition;
  outline: Outline;
  form: HdFormField[];
  teams: TeamWithPeople[];
  people: PersonLite[];
  /** The team of the request type: whose calendar a wait counts, and who takes a stopped request back. */
  requestTeamId: number | null;
  readOnly: boolean;
  /** Change a step in place; typing with the same tag is one step back. */
  edit: (keys: string[], fn: (s: LineStep) => LineStep, tag?: string) => void;
  /** Put a changed definition in place. */
  change: (next: HdWorkflowDefinition | ((now: HdWorkflowDefinition) => HdWorkflowDefinition), tag?: string) => void;
  /** An operation's answer: put in place, or say why not. True when it went through. */
  run: (r: Done, then?: { focus?: string; /** Select the whole name, ready to type over. */ all?: boolean; said?: string }) => boolean;
  /** Put the cursor in a line's name (or a stage's) after the next change. */
  focus: (key: string, where?: "start" | "end" | "all") => void;
}

export const BuilderCtx = createContext<Builder | null>(null);

export function useBuilder(): Builder {
  const b = useContext(BuilderCtx);
  if (!b) throw new Error("Used outside the workflow builder");
  return b;
}
