"use client";

// App-wide page width. The preference lives on the user (Settings default:
// Wide) and is provided to every page via context: `PageContainer` wraps a
// page's content at the chosen width, and `WidthToggle` (shown on document
// pages and the account page) updates the preference for the whole app,
// persisting it to the account via the preferences API.

import { createContext, useContext, useState } from "react";
import { DEFAULT_READING, type ReadingPrefs } from "@/lib/reading-prefs";
import { Segmented } from "./Segmented";
import { useSettingsSubPage } from "./SettingsSubPage";

export type Width = "normal" | "wide" | "full";

// Normal and Wide are 56rem / 72rem, so they grow with the interface scale.
// Full is bounded at 112rem (about 1,790px at a 16px root, 2,016px at 18px):
// a wide, centred page rather than edge-to-edge on an ultrawide. Nothing
// changes below roughly 2,100px of viewport, where the cap is never reached.
const WIDTH_CLASS: Record<Width, string> = {
  normal: "max-w-4xl",
  wide: "max-w-6xl",
  full: "max-w-[112rem]",
};
const OPTIONS: { value: Width; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "wide", label: "Wide" },
  { value: "full", label: "Full" },
];

const WidthContext = createContext<{
  width: Width;
  setWidth: (w: Width) => void;
  reading: ReadingPrefs;
  setReading: (next: Partial<ReadingPrefs>) => void;
}>({
  width: "wide",
  setWidth: () => {},
  reading: DEFAULT_READING,
  setReading: () => {},
});

// Persist to the account (fire-and-forget; the UI already updated).
// keepalive: a reload or a click away right after choosing still saves it.
function save(body: Record<string, string>) {
  void fetch("/api/account/preferences", {
    method: "PATCH",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {});
}

export function WidthProvider({
  initial,
  reading: readingAtFirst = DEFAULT_READING,
  children,
}: {
  initial: Width;
  /** How they read documents: a width and a text size of their own (1.37.0). */
  reading?: ReadingPrefs;
  children: React.ReactNode;
}) {
  const [width, setWidthState] = useState<Width>(initial);
  const [reading, setReadingState] = useState<ReadingPrefs>(readingAtFirst);

  function setWidth(w: Width) {
    setWidthState(w);
    save({ page_width: w });
  }
  function setReading(next: Partial<ReadingPrefs>) {
    setReadingState((r) => ({ ...r, ...next }));
    save({ ...(next.width && { read_width: next.width }), ...(next.size && { read_size: next.size }) });
  }

  return <WidthContext.Provider value={{ width, setWidth, reading, setReading }}>{children}</WidthContext.Provider>;
}

export function usePageWidth() {
  return useContext(WidthContext);
}

/** The width and text size this person reads documents with ("Aa" on a document). */
export function useReading() {
  const { reading, setReading } = useContext(WidthContext);
  return { ...reading, setReading };
}

/** The standard page wrapper: consistent padding, user-preferred width. */
export function PageContainer({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { width } = usePageWidth();
  // 1.20.13: a settings tab sits inside its section's container already.
  const sub = useSettingsSubPage();
  if (sub) return <div className={className || undefined}>{children}</div>;
  return (
    // data-page-width drives the document reading measure in globals.css.
    // Choosing a wider page is a request for density, so the measure widens
    // with it rather than pinning text to one number at every setting — see
    // STYLEGUIDE "Reading measure". The attribute is inert on pages that
    // render no document body.
    // 1.20.27: a 16px gutter on a phone (32px from sm), the gutter the desk's
    // ticket, queue and settings bar already use; at 32px a settings card's
    // text started 57px in and ran about 275px wide on a 390px phone.
    <div
      data-page-width={width}
      className={`mx-auto px-4 py-5 sm:px-8 sm:py-8 print:max-w-none ${WIDTH_CLASS[width]} ${className}`}
    >
      {children}
    </div>
  );
}

/** Compact Normal/Wide/Full switch above the document editor; changes apply
 *  app-wide and persist. A document being read has "Aa" instead
 *  (components/doc/ReadingOptions). */
export function WidthToggle() {
  const { width, setWidth } = usePageWidth();
  return (
    <Segmented
      size="sm"
      label="Page width"
      options={OPTIONS.map((o) => ({ ...o, hint: `${o.label} width (applies everywhere)` }))}
      value={width}
      onChange={setWidth}
      className="print:hidden"
    />
  );
}

/** The account Preferences picker: the same live context, so the page
 *  re-flows as the choice is made — that is the preview. */
export function WidthPreference() {
  const { width, setWidth } = usePageWidth();
  return <Segmented label="Page width preference" options={OPTIONS} value={width} onChange={setWidth} />;
}

/** The document editor's page: the container, the width switch top right, and
 *  the measure this person reads with (data-read-width), so a line wraps in
 *  the editor where it will wrap on the page. */
export function PageWidth({ children }: { children: React.ReactNode }) {
  const { width } = useReading();
  return (
    <PageContainer>
      <div className="mb-2 flex justify-end print:hidden">
        <WidthToggle />
      </div>
      <div data-read-width={width}>{children}</div>
    </PageContainer>
  );
}
