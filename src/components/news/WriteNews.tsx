"use client";

// The one way to start writing news (1.29.11): "Write" on the News page, with
// a choice for somebody who may write both, or the one thing they may.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Megaphone, Newspaper, PenLine } from "lucide-react";
import { Button } from "@/components/Button";
import { MenuItem, Popover } from "@/components/Popover";
import { toast } from "@/components/Toasts";

/** Make an empty draft and open it. Pressed twice, it is still one. */
export function useNewNewsletter(): { create: () => Promise<void>; creating: boolean } {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const going = useRef(false);
  async function create() {
    if (going.current) return;
    going.current = true;
    setCreating(true);
    const res = await fetch("/api/newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok && data?.newsletter?.id) return router.push(`/newsletter/${data.newsletter.id}`);
    going.current = false;
    setCreating(false);
    toast("error", data?.error || "Couldn't start a newsletter. Try again.");
  }
  return { create, creating };
}

export function WriteNews({ announcements, newsletters }: { announcements: boolean; newsletters: boolean }) {
  const router = useRouter();
  const { create, creating } = useNewNewsletter();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  if (!announcements && !newsletters) return null;
  const announce = () => router.push("/announcements?new=1");
  if (!announcements || !newsletters) {
    return (
      <Button icon={<PenLine />} busy={creating} onClick={() => (announcements ? announce() : void create())}>
        {announcements ? "New announcement" : "New newsletter"}
      </Button>
    );
  }
  const pick = (what: () => void) => () => {
    setOpen(false);
    btn.current?.focus();
    what();
  };
  return (
    <div className="relative">
      <Button ref={btn} icon={<PenLine />} busy={creating} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Write <ChevronDown className="h-4 w-4" aria-hidden />
      </Button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="Write" align="end" width="w-64">
        <MenuItem icon={<Megaphone />} onClick={pick(announce)}>
          Announcement
        </MenuItem>
        <MenuItem icon={<Newspaper />} onClick={pick(() => void create())}>
          Newsletter
        </MenuItem>
      </Popover>
    </div>
  );
}
