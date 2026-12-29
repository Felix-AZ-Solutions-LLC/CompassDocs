"use client";

// A pane that scrolls inside the page and is where it was on Back (1.29.0, lib/scroll-memory; STYLEGUIDE §Lists
// keep their place). The app's <main>, the desk's pages and any other box a whole page scrolls in.

import { useRef, type HTMLAttributes, type ReactNode, type Ref } from "react";
import { useScrollMemory } from "@/lib/scroll-memory";

export function ScrollPane({
  as: Tag = "div",
  name = "page",
  children,
  ...rest
}: { as?: "div" | "main"; name?: string; children: ReactNode } & HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  useScrollMemory(ref, name);
  return (
    <Tag ref={ref as Ref<HTMLDivElement>} {...rest}>
      {children}
    </Tag>
  );
}
