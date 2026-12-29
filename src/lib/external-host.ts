// The site a link leads to, or null for a link that stays here. Its own file,
// not DocLink's: a document is drawn on the server, which can't call a
// function out of a "use client" file (test/client-boundary).

export function externalHost(href?: string): string | null {
  if (!href || !/^https?:\/\//i.test(href)) return null;
  try {
    const u = new URL(href);
    if (typeof window !== "undefined" && u.host === window.location.host) return null;
    return u.hostname.toLowerCase();
  } catch {
    return null;
  }
}
