"use client";

import { useEffect, useState } from "react";
import { useAppSettings } from "./SettingsProvider";
import { zonedHour } from "@/lib/zone";

/**
 * Time-of-day greeting, computed after hydration so the server HTML never
 * shows the wrong half of the day. It reads the viewer's own zone (lib/zone:
 * their choice, else their browser's), never the workspace's: a reader in
 * Tokyo is not told "good evening" at 9am because the workspace is in UTC.
 * The weekday + long-month shape it prints has no equivalent in the
 * DateFormat set, so it formats with Intl in that zone directly.
 */
export function DashboardGreeting({ name }: { name: string }) {
  const firstName = name.split(/\s+/)[0] || name;
  const [line, setLine] = useState<{ hello: string; date: string } | null>(null);
  const { timezone } = useAppSettings();

  useEffect(() => {
    const now = new Date();
    const h = zonedHour(now, timezone);
    const hello = h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
    const date = now.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: timezone,
    });
    setLine({ hello, date });
  }, [timezone]);

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">
        {line ? `${line.hello}, ${firstName}` : `Hello, ${firstName}`}
      </h1>
      <p className="mt-1 text-slate-500">
        {line ? line.date : " "}
      </p>
    </div>
  );
}
