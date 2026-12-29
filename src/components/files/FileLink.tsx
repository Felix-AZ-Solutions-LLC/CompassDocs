// A file on a page (1.29.8, STYLEGUIDE.md "Opening a file"): its name opens
// it in a new tab, and Download is always beside it. A file a browser can't
// show (Office files, zips), and HTML, SVG and XML, download from the name
// too, as they always did. Server-safe: the server decides what a preview
// shows (lib/file-preview); here the name only picks the link.

import { Download } from "lucide-react";
import { iconButtonClass } from "@/components/Button";
import { fileLinkProps, opensInTab } from "@/lib/file-preview-shared";

/** `href`: the file's own address, the one that downloads it. */
export function FileLink({ href, name, className = "", children, ...rest }: { href: string; name: string; className?: string; children?: React.ReactNode } & { [data: `data-${string}`]: string | undefined }) {
  return (
    <a {...fileLinkProps(href, name)} className={className} {...rest}>
      {children ?? name}
      {opensInTab(name) && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}

/** The Download control of a file's row. `text`: the word instead of the icon, where a row has the room. */
export function DownloadFile({ href, name, text = false, className = "" }: { href: string; name: string; text?: boolean; className?: string }) {
  return text ? (
    <a href={href} download={name} aria-label={`Download ${name}`} className={`text-xs font-medium text-compass-700 underline-offset-2 hover:underline ${className}`}>
      Download
    </a>
  ) : (
    <a href={href} download={name} aria-label={`Download ${name}`} data-tt="Download" className={iconButtonClass("quiet", "sm", className)}>
      <Download className="h-4 w-4" aria-hidden />
    </a>
  );
}
