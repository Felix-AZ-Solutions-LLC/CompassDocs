import { shownLook, type LogoLook } from "@/lib/logo-look";

// Renders the workspace mark + name from the configured company_name / logo_url.
// Falls back to the default compass emoji when no logo is set. Server-safe
// (no client hooks) so it can be used directly in server components.

export function Brand({
  name,
  logoUrl,
  size = "md",
  layout = "row",
  showName = true,
  inheritInk = false,
}: {
  name: string;
  logoUrl?: string;
  size?: "md" | "lg";
  layout?: "row" | "col";
  /** Hide the workspace name (icon-only contexts, e.g. a collapsed sidebar). */
  showName?: boolean;
  /** The name in the color of what it sits on (the logo's preview on light and dark). */
  inheritInk?: boolean;
}) {
  const box = size === "lg" ? "h-12 w-12 rounded-xl text-2xl" : "h-8 w-8 rounded-lg text-lg";
  const nameCls =
    size === "lg"
      ? "mt-3 text-2xl font-bold"
      : "text-lg font-bold tracking-tight";

  const mark = logoUrl ? (
    // A customer-supplied logo (white-label): keep it on a light chip since we
    // can't know its shape/colours.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt={showName ? "" : name}
      className={`${box} object-contain bg-white shadow-xs ring-1 ring-slate-200`}
    />
  ) : (
    // The CompassDocs mark — a transparent PNG that sits on any background.
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/mark.png" alt={showName ? "" : name} className={`${box} object-contain`} />
  );

  return (
    <span className={layout === "col" ? "flex flex-col items-center" : "flex min-w-0 items-center gap-2"}>
      {mark}
      {/* Row layout truncates: a 16-character firm name used to collide with
          the bell in the sidebar header (the login column keeps it whole). */}
      {showName && <span className={`${nameCls} ${inheritInk ? "" : "text-slate-900"} ${layout === "row" ? "min-w-0 truncate" : ""}`}>{name}</span>}
    </span>
  );
}

/**
 * The workspace mark alone on a light tile (1.16.0, the sign-in cover and
 * its column lockup): the uploaded logo, else the CompassDocs mark. Always
 * decorative (alt=""): the workspace name is written beside it. Size and
 * ring come from the caller.
 */
export function BrandTile({ logoUrl, className = "" }: { logoUrl?: string; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl bg-white p-1 shadow-xs ${className}`.trim()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl || "/brand/mark.png"} alt="" className="h-full w-full object-contain" />
    </span>
  );
}

/**
 * Whose workspace this is, in the bar across the top (1.33.0, AppBar) and in
 * the settings page's previews of it: the logo in the look the workspace
 * chose with the name beside it, or the full word logo in place of both. Its
 * ink is the bar's.
 */
export function BarBrand({ name, logoUrl, wordUrl, look }: { name: string; logoUrl?: string; wordUrl?: string; look: LogoLook }) {
  const shown = shownLook(look, wordUrl);
  if (shown === "word" || shown === "wordbox") {
    return (
      <span className={`flex h-9 min-w-0 max-w-72 items-center ${shown === "wordbox" ? "rounded-xl bg-white px-2.5 py-1" : ""}`.trim()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wordUrl} alt={name} className="h-full min-w-0 max-w-full object-contain object-left" />
      </span>
    );
  }
  return (
    <>
      {shown === "white" ? (
        <BrandTile logoUrl={logoUrl} className="h-9 w-9" />
      ) : (
        <span className={`grid h-9 w-9 shrink-0 place-items-center ${shown === "soft" ? "rounded-xl bg-white/15 p-1" : ""}`.trim()}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl || "/brand/mark.png"} alt="" className="h-full w-full object-contain" />
        </span>
      )}
      <span className="min-w-0 truncate text-base font-bold tracking-tight">{name}</span>
    </>
  );
}
