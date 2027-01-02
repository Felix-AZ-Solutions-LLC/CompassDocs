"use client";

// A link the desk always shows many of (the rail, the views, the list's
// rows): next/link asks the server for every link on the screen ahead of
// time, and beside an open ticket that was some thirty requests for pages
// nobody was going to. This one asks when the pointer, a finger or the focus
// reaches it, so the page that is opened still has its head start.

import Link from "next/link";
import { useState, type ComponentProps } from "react";

export function DeskLink({ onPointerEnter, onFocus, ...props }: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  return (
    <Link
      {...props}
      prefetch={near ? null : false}
      onPointerEnter={(e) => {
        setNear(true);
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        setNear(true);
        onFocus?.(e);
      }}
    />
  );
}
