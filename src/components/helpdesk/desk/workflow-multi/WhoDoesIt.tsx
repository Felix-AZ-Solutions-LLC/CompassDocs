"use client";

// A task's "Who does it" in the builder's panel (1.40.0): the team's usual
// way of sharing tickets out (the default, stored as nothing), a named
// person, the request's owner, or the person who did an earlier step. The
// last three fall back to the team's usual way when that person can't take
// the team's tickets; the task then says so in an internal line. A named
// person who isn't in the team is said here, while it can still be changed.

import Link from "next/link";
import { EntityPicker } from "@/components/EntityPicker";
import { Field, Select } from "@/components/form";
import { HD_TASK_ASSIGN_KINDS, HD_TASK_ASSIGN_LABEL } from "@/lib/helpdesk/workflow-steps-shared";
import type { HdTaskAssign } from "@/lib/helpdesk/types";
import { personOption, type PersonLite } from "../people";
import type { HdTaskStepDefB } from "./contract";

export interface TeamWithPeople {
  id: number;
  name: string;
  /** Who is in it (absent where the list doesn't say). */
  member_ids?: number[];
  /** Its tickets wait until someone takes them (assignment mode Manual). */
  manual?: boolean;
}

type Kind = (typeof HD_TASK_ASSIGN_KINDS)[number];

const HELP: Record<Kind, string> = {
  team: "Shared out the way this team shares out its tickets (Desk settings → Assignment).",
  user: "If they can't take this team's tickets when the step starts, the team's usual way decides.",
  request_owner: "Whoever owns the request when this step starts. Nobody, or someone outside this team: the team's usual way.",
  step: "Whoever finished that step. Someone outside this team: the team's usual way.",
};

export function WhoDoesIt({
  step,
  earlier,
  teams,
  people,
  onChange,
}: {
  step: HdTaskStepDefB;
  /** The tasks before this one (workflow-steps-shared earlierTasks). */
  earlier: HdTaskStepDefB[];
  teams: TeamWithPeople[];
  people: PersonLite[];
  onChange: (assign: HdTaskAssign | undefined) => void;
}) {
  const a = step.assign;
  const kind: Kind = a?.kind ?? "team";
  const team = teams.find((t) => t.id === step.team_id);
  const members = team?.member_ids;
  const person = a?.kind === "user" ? people.find((p) => p.id === a.user_id) : undefined;
  const name = person ? person.name || person.username : "";
  const outside = a?.kind === "user" && !!a.user_id && !!members && !members.includes(a.user_id);
  // The team's own people first; anyone else after them (an agent who works every team's tickets is in none).
  const options = members ? [...people].sort((x, y) => Number(members.includes(y.id)) - Number(members.includes(x.id))) : people;
  const gone = a?.kind === "step" && !earlier.some((t) => t.key === a.step_key);
  return (
    <div className="space-y-3">
      <Field label="Who does it" help={HELP[kind]}>
        <Select
          value={kind}
          onChange={(e) => {
            const k = e.target.value as Kind;
            if (k === "team") onChange(undefined);
            else if (k === "user") onChange({ kind: "user", user_id: 0 });
            else if (k === "step") onChange({ kind: "step", step_key: earlier[earlier.length - 1]?.key ?? "" });
            else onChange({ kind: "request_owner" });
          }}
        >
          {HD_TASK_ASSIGN_KINDS.map((k) => (
            <option key={k} value={k} disabled={k === "step" && !earlier.length && kind !== "step"}>
              {HD_TASK_ASSIGN_LABEL[k]}
            </option>
          ))}
        </Select>
      </Field>
      {/* Any choice but a person can end at the team's own way, so this is said for the default alone: that's where it is a surprise. */}
      {kind === "team" && team?.manual && (
        <p className="text-xs ink-warn" role="status">
          {team.name} doesn&apos;t share its tickets out, so this step waits until someone takes it. Choose a person here, or{" "}
          <Link href="/desk/settings/assignment" className="link">
            change how {team.name} shares tickets
          </Link>
          .
        </p>
      )}
      {a?.kind === "user" && (
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">{name ? `Person: ${name}` : a.user_id ? "Person: no longer an active account" : "Person"}</p>
          <EntityPicker
            options={options.map((p) => (members?.includes(p.id) ? { ...personOption(p), sublabel: `In ${team?.name}` } : personOption(p)))}
            onPick={(id) => onChange({ kind: "user", user_id: id })}
            label="Person who does it"
            placeholder="Search people…"
          />
          {outside && (
            <p className="mt-1 text-xs ink-warn" role="status">
              {name || "This person"} isn&apos;t in {team?.name}. Unless they can work every team&apos;s tickets, the team&apos;s usual way will decide.
            </p>
          )}
        </div>
      )}
      {a?.kind === "step" && (
        <Field label="Which step" error={gone ? "That step isn't before this one any more. Choose another." : undefined}>
          <Select value={a.step_key} hasError={gone} onChange={(e) => onChange({ kind: "step", step_key: e.target.value })}>
            {gone && <option value={a.step_key}>Choose a step</option>}
            {earlier.map((t) => (
              <option key={t.key} value={t.key}>
                {t.title || t.key}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}
