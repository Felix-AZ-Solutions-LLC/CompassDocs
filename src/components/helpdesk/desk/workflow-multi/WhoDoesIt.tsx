"use client";

// A step's team, and what happens when the person it names can't take it
// (1.40.0; since 1.42.0 the person is picked on the line itself,
// workflows/WhoCell). The team is whose queue and hours the step counts in,
// and who covers: a named person, the request's owner and the person of an
// earlier step all fall back to its usual way of sharing tickets out. A
// named person who isn't in the team is said here, while it can still be
// changed.

import { Field, Select } from "@/components/form";
import { HD_TASK_ASSIGN_KINDS } from "@/lib/helpdesk/workflow-steps-shared";
import type { PersonLite } from "../people";
import type { HdTaskStepDefB } from "./contract";

export interface TeamWithPeople {
  id: number;
  name: string;
  /** Who is in it (absent where the list doesn't say). */
  member_ids?: number[];
  /** Its tickets wait until someone takes them (assignment mode Manual). */
  manual?: boolean;
}

const HELP: Record<(typeof HD_TASK_ASSIGN_KINDS)[number], string> = {
  team: "Shared out the way this team shares out its tickets (Desk settings → Assignment).",
  user: "If they can't take this team's tickets when the step starts, the team's usual way decides.",
  request_owner: "Whoever owns the request when this step starts. Nobody, or someone outside this team: the team's usual way.",
  step: "Whoever finished that step. Someone outside this team: the team's usual way.",
};

export function StepTeam({ step, teams, people, onChange }: { step: HdTaskStepDefB; teams: TeamWithPeople[]; people: PersonLite[]; onChange: (teamId: number) => void }) {
  const a = step.assign;
  const team = teams.find((t) => t.id === step.team_id);
  const person = a?.kind === "user" ? people.find((p) => p.id === a.user_id) : undefined;
  const outside = !!person && !!team?.member_ids && !team.member_ids.includes(person.id);
  return (
    <div>
      <Field label="Team" error={step.team_id ? undefined : "Choose the team that does this."} help={step.route ? "Used when no answer in Route to team matches." : HELP[a?.kind ?? "team"]}>
        <Select hasError={!step.team_id} value={step.team_id || ""} onChange={(e) => onChange(Number(e.target.value))}>
          <option value="" disabled>
            Choose a team
          </option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </Field>
      {outside && (
        <p className="mt-1 text-xs ink-warn" role="status">
          {person.name || person.username} isn&apos;t in {team?.name}. Unless they can work every team&apos;s tickets, the team&apos;s usual way will decide.
        </p>
      )}
    </div>
  );
}
