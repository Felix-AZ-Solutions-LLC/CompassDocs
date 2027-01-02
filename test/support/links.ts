// next/link for a screen in jsdom, where nothing is ever on the screen: every
// link is drawn as <a>, and `ahead` has the addresses the real one would ask
// the server for before anybody opens them. Import it before the screen.
import React, { useEffect } from "react";

export const ahead = new Set<string>();

function Link({ prefetch, href, children, replace, scroll, ...rest }: Record<string, unknown> & { href: string; prefetch?: boolean | null }) {
  useEffect(() => void (prefetch !== false && ahead.add(href)), [prefetch, href]);
  return React.createElement("a", { href, ...rest }, children as React.ReactNode);
}

const at = require.resolve("next/link");
require.cache[at] = { id: at, filename: at, loaded: true, exports: Object.assign(Link, { __esModule: true, default: Link, useLinkStatus: () => ({ pending: false }) }) } as never;

// A screen's own stylesheet says nothing here.
require.extensions[".css"] = () => {};
