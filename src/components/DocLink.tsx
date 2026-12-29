"use client";

// External links in rendered documents/newsletters: a subtle chip with the
// target site's favicon (served through our cached proxy). Internal links
// render as ordinary accent links. The favicon hides itself if the site has
// none (or the viewer is anonymous — the proxy needs a session).

import { useState } from "react";
import { externalHost } from "@/lib/external-host";
import { fileLinkProps, opensInTab } from "@/lib/file-preview-shared";

/** An attachment's address: in the app, on a share link (its token), and in the public help center. */
const FILE_ADDRESS = /^\/(?:api\/attachments|support\/api\/help\/files)\/\d+(?:\?share=[^&#]*)?$/;

export function DocLink({
  href,
  children,
}: {
  href?: string;
  children?: React.ReactNode;
}) {
  const host = externalHost(href);
  const [iconOk, setIconOk] = useState(true);

  if (!host) {
    // 1.29.8: a link to a file of the workspace, named as one, opens like the file in the list below the page.
    const name = typeof children === "string" ? children : Array.isArray(children) && children.every((c) => typeof c === "string") ? children.join("") : "";
    if (href && FILE_ADDRESS.test(href) && opensInTab(name.trim())) return <a {...fileLinkProps(href, name.trim())}>{children}</a>;
    return <a href={href}>{children}</a>;
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="ext-link">
      {iconOk && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/favicon?host=${encodeURIComponent(host)}`}
          alt=""
          loading="lazy"
          className="ext-link-icon"
          onError={() => setIconOk(false)}
        />
      )}
      {children}
    </a>
  );
}
