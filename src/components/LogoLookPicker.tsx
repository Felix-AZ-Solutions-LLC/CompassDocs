"use client";

// How the logo looks in the bar across the top (1.33.0, lib/logo-look): radio
// cards, each a piece of the real bar in the accent chosen above, saved or
// not. A card whose logo would melt into what is behind it says so. Without a
// word logo its two cards wait for one. Saved with the page.

import { useId } from "react";
import { barColor } from "@/lib/theme";
import { behindLogo, canBeSeen, isWordLook, LOGO_LOOK_DESCRIPTION, LOGO_LOOK_LABEL, LOGO_LOOKS, shownLook, type LogoLook } from "@/lib/logo-look";
import { BarBrand } from "./Brand";
import { usePixels } from "./logo-pixels";

export function LogoLookPicker({ name, logoUrl, wordUrl, accent, value, onChange }: { name: string; logoUrl?: string; wordUrl?: string; accent: string; value: LogoLook; onChange: (next: LogoLook) => void }) {
  const id = useId();
  const logo = usePixels(logoUrl || "/brand/mark.png");
  const word = usePixels(wordUrl);
  const now = shownLook(value, wordUrl);
  return (
    <div>
      <h4 id={id} className="mb-1 text-xs font-medium text-slate-500">
        In the bar at the top
      </h4>
      <div role="radiogroup" aria-labelledby={id} className="card-grid gap-2 [--card-min:13rem]">
        {LOGO_LOOKS.map((look) => {
          const waits = isWordLook(look) && !wordUrl;
          const px = isWordLook(look) ? word : logo;
          const lost = !waits && px !== null && !canBeSeen(px, behindLogo(look, accent));
          const checked = look === now;
          const rid = `${id}-${look}`;
          return (
            // The whole card takes a click, the preview included (as DarkStylePicker's).
            <div
              key={look}
              data-logo-look={look}
              onClick={(e) => {
                if (checked || waits || (e.target as HTMLElement).closest("label, input")) return;
                onChange(look);
              }}
              className={`flex flex-col gap-2 rounded-lg border p-2.5 transition ${
                checked ? "border-compass-300 bg-compass-50/60 dark:border-compass-500" : waits ? "border-slate-200" : "cursor-pointer border-slate-200 hover:bg-slate-50"
              }`}
            >
              <span aria-hidden className="flex h-14 items-center gap-3 overflow-hidden rounded-md px-3 text-white" style={{ backgroundColor: barColor(accent) }}>
                {waits ? <span className="text-sm text-white/85">Upload a word logo first</span> : <BarBrand name={name} logoUrl={logoUrl} wordUrl={wordUrl} look={look} />}
              </span>
              <span className="flex items-start gap-2">
                <input
                  type="radio"
                  id={rid}
                  name="workspace-logo-look"
                  value={look}
                  checked={checked}
                  disabled={waits}
                  onChange={() => onChange(look)}
                  aria-describedby={`${rid}-desc`}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span className="min-w-0">
                  <label htmlFor={rid} className={`block text-sm font-medium ${waits ? "text-slate-500" : "cursor-pointer text-slate-800"}`}>
                    {LOGO_LOOK_LABEL[look]}
                  </label>
                  <span id={`${rid}-desc`} className={`block text-xs ${lost ? "ink-warn" : "text-slate-500"}`}>
                    {lost ? "Your logo is hard to see here." : LOGO_LOOK_DESCRIPTION[look]}
                  </span>
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
