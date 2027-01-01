"use client";

// "Start a workflow" in a page's header (the desk's Workflows page), for those who may start one with no ticket.

import { Workflow } from "lucide-react";
import { Button } from "@/components/Button";
import { useDeskStart } from "./DeskStart";

export function StartWorkflowButton() {
  const start = useDeskStart();
  if (!start.allowed) return null;
  return (
    <Button icon={<Workflow />} onClick={start.open}>
      Start a workflow
    </Button>
  );
}
