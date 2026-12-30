// Helpdesk 1.29.8: an agent's reply in the email's html part. The reply is
// Markdown; Get help and the portal show it formatted, but the email carried
// it as plain text, so a bold word arrived as a plain one. The four things
// the reply box has buttons for now come through: bold, italic, a list and a
// link. Everything else is what lib/helpdesk/inbound-parse markdownToPlain
// makes of it, as before, and all of it is escaped here before any tag is
// added: the result goes into the mail as it is (lib/email-templates), so
// nothing but <strong>, <em>, <br> and links to http, https and mailto can
// come out. Only for what an agent wrote; a customer's words stay text.

import { markdownToPlain } from "./inbound-parse";

const B = "\uE000";
const B_END = "\uE001";
const I = "\uE002";
const I_END = "\uE003";
const LINK = "\uE004";
const LINK_END = "\uE005";
const MARKS = /[\uE000-\uE005]/g;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\r?\n/g, "<br>");
}

export function replyHtml(md: string): string {
  const links: { label: string; url: string }[] = [];
  const marked = md
    .replace(MARKS, "")
    .replace(/(?<![\\!])\[([^[\]\n]{1,300})\]\((https?:\/\/[^\s()<>"]{1,2000}|mailto:[^\s()<>"]{1,300})\)/gi, (_m, label: string, url: string) => {
      links.push({ label: markdownToPlain(label), url });
      return `${LINK}${links.length - 1}${LINK_END}`;
    })
    .replace(/(?<![\\*])\*\*(?=[^\s*])([^\n*]{1,500})(?<=[^\s*\\])\*\*(?!\*)/g, `${B}$1${B_END}`)
    .replace(/(?<![\\\w*_])([*_])(?=[^\s*_])([^\n*_\uE000\uE001]{1,500})(?<=[^\s*_\\])\1(?![\w*_])/g, `${I}$2${I_END}`)
    .replace(/^([ \t]{0,6})[-*] +(?=\S)/gm, "$1• ");
  return escapeHtml(markdownToPlain(marked))
    .replace(/\uE000/g, "<strong>")
    .replace(/\uE001/g, "</strong>")
    .replace(/\uE002/g, "<em>")
    .replace(/\uE003/g, "</em>")
    .replace(/\uE004(\d+)\uE005/g, (_m, i: string) => {
      const l = links[Number(i)];
      return l ? `<a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a>` : "";
    });
}
