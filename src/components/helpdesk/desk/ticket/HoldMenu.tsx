"use client";

// "On hold until…" (1.29.8, lib/helpdesk/hold-until): Tomorrow, Monday, In a
// week or a date, as the ticket's team opens that day, in the agent's own
// time zone. In the reply box it sends what is written with it; in the
// header, on a ticket already on hold, it changes the day.

import { useEffect, useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import { Button, buttonClass, type ButtonVariant } from "@/components/Button";
import { Field, TextInput } from "@/components/form";
import { Popover } from "@/components/Popover";
import { useAppSettings } from "@/components/SettingsProvider";
import { LoadingRow } from "@/components/Spinner";
import type { HdHoldChoice } from "@/lib/helpdesk/hold-until-shared";
import { getJson } from "../api";

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function HoldMenu({
  number,
  label = "On hold until…",
  heading,
  variant = "secondary",
  side = "top",
  disabled = false,
  onPick,
}: {
  number: number;
  label?: string;
  /** Above the choices: what picking one does. */
  heading: string;
  variant?: ButtonVariant;
  side?: "top" | "bottom";
  disabled?: boolean;
  /** A day ("2027-01-04") or an instant, as the routes take it. */
  onPick: (until: string) => void;
}) {
  const h12 = useAppSettings().time_format === "12h";
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ choices: HdHoldChoice[]; zone: string } | null>(null);
  const [error, setError] = useState("");
  const [date, setDate] = useState("");
  const btn = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (data) firstRef.current?.focus();
  }, [data]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setData(null);
    setError("");
    setDate("");
    getJson<{ choices: HdHoldChoice[]; zone: string }>(`/api/helpdesk/tickets/${number}/hold${h12 ? "?h12=1" : ""}`, "Couldn't load the days.").then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message)
    );
    return () => {
      live = false;
    };
  }, [open, number, h12]);
  const pick = (until: string) => {
    setOpen(false);
    onPick(until);
  };
  const now = new Date();
  const first = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const last = localDay(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate()));
  return (
    <span className="relative inline-flex">
      <button ref={btn} type="button" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-haspopup="dialog" aria-expanded={open} className={buttonClass(variant, "sm")} data-testid="hold-until">
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        {label}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="dialog" label={label.replace("…", "")} side={side} width="w-[min(20rem,calc(100vw-2rem))]" padding="p-0">
        <div className="p-3">
          <p className="text-sm text-slate-600">{heading}</p>
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-600">
              {error}
            </p>
          )}
          {!data && !error && <LoadingRow className="py-4" />}
          <div className="-mx-1 mt-2">
            {data?.choices.map((c, i) => (
              <button
                key={c.at}
                type="button"
                ref={i === 0 ? firstRef : undefined}
                onClick={() => pick(c.at)}
                className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50"
              >
                <span className="font-medium text-slate-800">{c.label}</span>
                <span className="text-xs text-slate-500">{c.when}</span>
              </button>
            ))}
          </div>
          {data && (
            <div className="mt-2 flex items-end gap-2 border-t border-slate-100 pt-3">
              <Field label="Or a date" className="min-w-0 flex-1">
                <TextInput type="date" min={first} max={last} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Button variant="secondary" disabled={!date} onClick={() => pick(date)}>
                Set
              </Button>
            </div>
          )}
          {data && <p className="mt-2 text-xs text-slate-500">Times are {data.zone}. A reply from the customer brings it back sooner.</p>}
        </div>
      </Popover>
    </span>
  );
}
