"use client";

// Account → Preferences: theme, dark style, page width, time zone, and date format.
// Everything saves immediately; time zone and date format override the
// workspace defaults just for this user. The time zone is one of three
// choices (lib/zone): Browser (automatic), the default; Workspace default;
// or a zone picked from the list.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Monitor, Moon, Sun } from "lucide-react";
import { Field, FormError, Select, Toggle } from "./form";
import { SINGLE_KEY_EVENT, storeSingleKey } from "./palette/single-key";
import { WidthPreference } from "./PageWidth";
import { Segmented, type SegmentedOption } from "./Segmented";
import { applyThemePref, storeThemePref, type Pref } from "./ThemeToggle";
import { UI_SCALES, applyUiScale, storeUiScale, type UiScale } from "./UiScale";
import { DarkStylePicker, type DarkStyleOption } from "./DarkStylePicker";
import { applyDarkStyle, rememberDarkStyle } from "./DarkStyleSync";
import { toast } from "./Toasts";
import { browserZone, resolveZone, zoneAbbr, ZONE_PREF_BROWSER, ZONE_PREF_WORKSPACE, zonePrefMode } from "@/lib/zone";
import {
  DARK_STYLES,
  DARK_STYLE_DESCRIPTION,
  DARK_STYLE_LABEL,
  resolveDarkStyle,
  type DarkStyle,
  type DarkStylePref,
} from "@/lib/dark-style";

const THEMES: SegmentedOption<Pref>[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Auto", icon: Monitor },
];

type Df = "auto" | "medium" | "long" | "iso" | "us" | "eu";
const DATE_FORMATS: Df[] = ["auto", "medium", "long", "iso", "us", "eu"];
const SAMPLE = new Date("2026-03-31T17:30:00Z");

function dfExample(df: Df): string {
  const opts: Record<Exclude<Df, "auto">, [string, Intl.DateTimeFormatOptions]> = {
    medium: ["en-US", { year: "numeric", month: "short", day: "numeric" }],
    long: ["en-US", { year: "numeric", month: "long", day: "numeric" }],
    iso: ["en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }],
    us: ["en-US", { year: "numeric", month: "2-digit", day: "2-digit" }],
    eu: ["en-GB", { year: "numeric", month: "2-digit", day: "2-digit" }],
  };
  if (df === "auto") return "";
  const [locale, o] = opts[df];
  return new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" }).format(SAMPLE);
}

export function PreferencesPanel({
  initialTheme,
  initialDarkStyle = "workspace",
  workspaceDarkStyle = "slate",
  initialScale = "default",
  initialTimezone,
  initialDateFormat,
  initialSingleKey = true,
  workspaceTimezone,
  browserTimezone = "",
}: {
  initialTheme: Pref;
  /** The person's dark style choice (1.20.35, lib/dark-style). */
  initialDarkStyle?: DarkStylePref;
  /** What "Workspace default" means today (Settings → Workspace). */
  workspaceDarkStyle?: DarkStyle;
  initialScale?: UiScale;
  /** The stored choice (lib/zone): "" Browser (automatic), "workspace", or a zone. */
  initialTimezone: string;
  /** The zone this person's browser last reported, until this browser says. */
  browserTimezone?: string;
  initialDateFormat: Df;
  initialSingleKey?: boolean;
  workspaceTimezone: string;
}) {
  const [singleKey, setSingleKey] = useState(initialSingleKey);
  const router = useRouter();
  const [theme, setTheme] = useState<Pref>(initialTheme);
  const [darkStyle, setDarkStyle] = useState<DarkStylePref>(initialDarkStyle);
  const [scale, setScale] = useState<UiScale>(initialScale);
  // "browser" is a spelling of "" (lib/zone); the select's value is the stored form.
  const [timezone, setTimezone] = useState(zonePrefMode(initialTimezone) === "browser" ? ZONE_PREF_BROWSER : initialTimezone);
  // Read after hydration: the server can't know it, and the first render must match.
  const [detected, setDetected] = useState(browserTimezone);
  useEffect(() => {
    const tz = browserZone();
    if (tz) setDetected(tz);
  }, []);
  const effectiveZone = resolveZone({ pref: timezone, browser: detected, workspace: workspaceTimezone });
  const [dateFormat, setDateFormat] = useState<Df>(initialDateFormat);
  const [error, setError] = useState("");

  const zones = useMemo<string[]>(() => {
    try {
      return (Intl as any).supportedValuesOf?.("timeZone") ?? [];
    } catch {
      return [];
    }
  }, []);

  async function patch(body: object): Promise<boolean> {
    setError("");
    const res = await fetch("/api/account/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      router.refresh();
      return true;
    }
    setError((await res.json().catch(() => null))?.error || "Couldn't save.");
    return false;
  }

  async function pickTheme(next: Pref) {
    setTheme(next);
    applyThemePref(next);
    storeThemePref(next);
    await patch({ theme: next });
  }

  // Shows at once (the attribute only matters while the page is dark) and
  // saves to the account; only a saved choice reaches this browser's cookie
  // (the response sets it). A refused save puts the choice and the page back.
  async function pickDarkStyle(next: DarkStylePref) {
    const before = darkStyle;
    setDarkStyle(next);
    applyDarkStyle(resolveDarkStyle(next, workspaceDarkStyle));
    let error = "";
    try {
      const res = await fetch("/api/account/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dark_style: next }),
      });
      if (res.ok) {
        rememberDarkStyle(resolveDarkStyle(next, workspaceDarkStyle));
        router.refresh();
        return;
      }
      error = (await res.json().catch(() => null))?.error || "";
    } catch {
      /* offline: said below */
    }
    setDarkStyle(before);
    applyDarkStyle(resolveDarkStyle(before, workspaceDarkStyle));
    toast("error", error || "Couldn't save your dark style. Nothing changed.");
  }

  const darkStyleOptions: DarkStyleOption<DarkStylePref>[] = [
    {
      value: "workspace",
      label: "Workspace default",
      description: `Currently ${DARK_STYLE_LABEL[workspaceDarkStyle]}, set by your administrator.`,
      swatch: workspaceDarkStyle,
    },
    ...DARK_STYLES.map((s) => ({ value: s, label: DARK_STYLE_LABEL[s], description: DARK_STYLE_DESCRIPTION[s], swatch: s })),
  ];

  async function pickScale(next: UiScale) {
    setScale(next);
    applyUiScale(next);
    storeUiScale(next);
    await patch({ ui_scale: next });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-surface p-5 shadow-xs">
        <h3 className="mb-1 text-sm font-semibold text-slate-900">Appearance</h3>
        <p className="mb-3 text-sm text-slate-500">
          Saved to your account, so it follows you to any browser you sign in from.
        </p>
        <Segmented options={THEMES} value={theme} onChange={pickTheme} label="Theme" />
        <div className="mt-4 border-t border-slate-100 pt-4">
          <span id="dark-style-help" className="mb-2 block text-xs font-medium text-slate-500">
            Dark style — how dark mode looks whenever you see it: on Dark, or on Auto while your device is dark
          </span>
          <DarkStylePicker
            label="Dark style"
            name="dark-style"
            value={darkStyle}
            onChange={pickDarkStyle}
            options={darkStyleOptions}
            describedBy="dark-style-help"
          />
          {theme === "light" && (
            <p className="mt-2 text-xs text-slate-500">You&apos;re on Light, so this shows the next time you switch to Dark or Auto.</p>
          )}
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <span className="mb-2 block text-xs font-medium text-slate-500">
            Page width, for the whole app (a document has its own, in Aa on its page)
          </span>
          {/* Inside the app shell the width context is live: picking a width
              re-flows this page at once, which is the preview. */}
          <WidthPreference />
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <span className="mb-2 block text-xs font-medium text-slate-500">
            Interface scale — the size of everything, text and controls alike
          </span>
          <Segmented options={UI_SCALES} value={scale} onChange={pickScale} label="Interface scale" />
          <p className="mt-2 text-xs text-slate-500">
            Default already grows with your monitor. Pick Large or Larger on a 32-inch or ultrawide
            screen, Compact to fit more on a laptop. Browser zoom still works on top.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-surface p-5 shadow-xs">
        <h3 className="mb-1 text-sm font-semibold text-slate-900">Dates &amp; times</h3>
        <p className="mb-3 text-sm text-slate-500">
          Times across CompassDocs and the desk, and in emails to you, show in this zone and style.
          Browser (automatic) follows the zone your device is set to. The weekly digest arrives
          Monday morning in your zone. Due dates and all-day events show the same day wherever you are.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Time zone"
            help={`Times show in ${effectiveZone.replaceAll("_", " ")}${zoneAbbr(effectiveZone) && zoneAbbr(effectiveZone) !== effectiveZone ? ` (${zoneAbbr(effectiveZone)})` : ""}.`}
          >
            <Select
              value={timezone}
              onChange={(e) => {
                setTimezone(e.target.value);
                void patch({ timezone: e.target.value });
              }}
            >
              <option value={ZONE_PREF_BROWSER}>Browser (automatic){detected ? `: ${detected.replaceAll("_", " ")}` : ""}</option>
              <option value={ZONE_PREF_WORKSPACE}>Workspace default ({(workspaceTimezone || "UTC").replaceAll("_", " ")})</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date format">
            <Select
              value={dateFormat}
              onChange={(e) => {
                const df = e.target.value as Df;
                setDateFormat(df);
                void patch({ date_format: df });
              }}
            >
              {DATE_FORMATS.map((df) => (
                <option key={df} value={df}>
                  {df === "auto" ? "Workspace default" : dfExample(df)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <FormError className="mt-3">{error}</FormError>
      </div>

      <div className="rounded-xl border border-slate-200 bg-surface p-5 shadow-xs">
        <h3 className="mb-1 text-sm font-semibold text-slate-900">Keyboard</h3>
        <p className="mb-3 text-sm text-slate-500">
          Ctrl or ⌘ K always opens the palette. The bare keys are a convenience you can switch
          off if they fire by accident — speech input and some assistive tools press keys you
          did not mean.
        </p>
        <Toggle
          label="Single-key shortcuts"
          help="/ @ > # ? and c open the palette or start a document; g then a letter jumps to a page."
          checked={singleKey}
          onChange={(next) => {
            setSingleKey(next);
            storeSingleKey(next);
            window.dispatchEvent(new CustomEvent(SINGLE_KEY_EVENT, { detail: next }));
            void patch({ single_key_shortcuts: next });
          }}
        />
      </div>
    </div>
  );
}
