"use client";

// /desk/workflows with none open (1.42.0): the ready-made workflows to start
// from, beside the rail. They are here for the first one and the tenth.

import { Workflow } from "lucide-react";
import { PageContainer } from "@/components/PageWidth";
import { PageHeader } from "@/components/PageHeader";
import { SECTION_HEADING_TEXT } from "@/components/Heading";
import { StartWorkflowButton } from "../workflow-start/StartButton";
import { ReadyMadeCards } from "./NewWorkflow";
import { useWorkflows } from "./WorkflowsLayout";

export function WorkflowsHome() {
  const { workflows, create } = useWorkflows();
  return (
    <PageContainer>
      <PageHeader icon={<Workflow />} title="Workflows" subtitle="The steps a request goes through: approvals, tasks for each team, waits and notices." actions={<StartWorkflowButton />} className="mb-6" />
      <h2 className={SECTION_HEADING_TEXT}>Make a new one</h2>
      <p className="mb-4 mt-0.5 text-sm text-slate-500">
        Each has its steps, people, dates and request form. You choose the teams, change what you like, and publish when it&apos;s right.
        {workflows?.length ? " Or pick a workflow on the left to change its steps." : ""}
      </p>
      <ReadyMadeCards onPick={create} onEmpty={() => create("empty")} />
    </PageContainer>
  );
}
