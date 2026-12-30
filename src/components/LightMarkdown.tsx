import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import type { Components } from "react-markdown";
import { externalHost } from "@/lib/external-host";
import { LIGHT_SANITIZE_SCHEMA, remarkLight } from "@/lib/light-markdown";

const COMPONENTS: Components = {
  a: ({ href, children }) => {
    const away = !!externalHost(href);
    return (
      <a href={href} className="font-medium underline underline-offset-2 hover:no-underline" {...(away ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
      </a>
    );
  },
};

/**
 * An announcement's text (1.29.11, lib/light-markdown): bold, italic, links,
 * lists and line breaks, in the ink of the card it sits on. The email shows
 * the same. Everything longer is MarkdownView's.
 */
export function LightMarkdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div
      className={`space-y-2 [overflow-wrap:anywhere] [&_blockquote]:border-l-2 [&_blockquote]:border-current/30 [&_blockquote]:pl-3 [&_code]:font-mono [&_code]:text-[0.9em] [&_hr]:border-current/20 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto [&_td]:pr-4 [&_th]:pr-4 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-5 ${className}`}
    >
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkLight]} rehypePlugins={[[rehypeSanitize, LIGHT_SANITIZE_SCHEMA]]} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
