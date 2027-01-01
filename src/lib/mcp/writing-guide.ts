// What Claude is told about writing a document here: the one list behind the
// connector's writing_guide tool, the block names in its tool descriptions
// and instructions, and the prompt of Write with AI (lib/ai).
//
// A new block is one entry in components/editor/insert-items AND one section
// here (STYLEGUIDE §The editor's tools); test/writing-guide.test.ts refuses
// one without the other. An example is exactly what the rich editor saves, so
// a person can edit the block afterwards: the test puts each one through the
// editor and through the reader's page.
//
// Keep it short: assistants read all of it before every document. No imports:
// everything that writes prose may use this.

/** From how many rows a table has its filter box (components/DocTable). Said once, here. */
const TABLE_FILTER_ROWS = 10;

export interface GuideSection {
  id: string;
  title: string;
  /** The editor's Insert entries this covers (insert-items `key`). */
  inserts?: string[];
  /** What an assistant may have in hand, for the table at the top: "Commands to run". */
  pick?: string;
  /** Its name in one breath, for tool descriptions: "an email ready to copy". */
  name?: string;
  /** How it is written, in one line, for prompts with no room for the guide. */
  short?: string;
  when: string;
  example: string;
  notes?: string;
}

const RGB = { gray: "241, 245, 249", yellow: "254, 243, 199", green: "220, 252, 231", blue: "219, 234, 254", purple: "243, 232, 255", pink: "252, 231, 243" };
const DARK_RGB = { navy: "30, 58, 95", forest: "20, 83, 45", slate: "15, 23, 42" };
const colors = (c: Record<string, string>) =>
  Object.entries(c)
    .map(([name, rgb]) => `${name} rgb(${rgb})`)
    .join(", ");

const CELL = 'colspan="1" rowspan="1"';

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  {
    id: "email",
    title: "Email ready to copy",
    inserts: ["email"],
    pick: "An email or message people will copy and send",
    name: "an email ready to copy (```email)",
    short: "an email people will send: a ```email fence with a Subject: line (To:, Cc: and Bcc: if needed), a blank line, then the message in plain text",
    when: "the page holds the text of an email: an announcement, a reply, a request, a template. Never a quote, a table or a plain code block.",
    example: `\`\`\`email
Subject: Your new laptop is ready
To: [employee]
Cc: [manager]

Hi [name],

Your laptop is ready. Collect it from the IT desk before [date].

Thanks,
IT
\`\`\``,
    notes:
      "Subject:, To:, Cc: and Bcc: lines come first (each optional), then a blank line, then the message. It shows as a letter with Copy subject, Copy body and Copy all. The message is plain text: Markdown inside it is not formatted. One block for each email; put [brackets] where the sender fills something in.",
  },
  {
    id: "commands",
    title: "Commands and code",
    inserts: ["code"],
    pick: "Commands to run, or code to read",
    name: "commands with a Copy button (```bash, ```powershell)",
    short: "commands or code: a fence with its language (```bash, ```powershell, ```json)",
    when: "the reader runs or copies something. Always name the language.",
    example: `\`\`\`powershell
Get-Service -Name Spooler
Restart-Service -Name Spooler
\`\`\`

\`\`\`json
{ "retries": 3 }
\`\`\``,
    notes:
      "bash, sh, shell, zsh, cmd, powershell, ps1, terminal, console and run show as a Run block with Copy commands, so put only commands in it, no prompts and no output. Any other language (json, yaml, sql, python, js, ts, html, css, …) shows as code with Copy. Nothing is ever run by the page.",
  },
  {
    id: "tabs",
    title: "Tabs",
    inserts: ["tabs"],
    pick: "Steps that differ by system, office or role (the reader needs one of them)",
    name: "tabs",
    short: "either/or variants: ::::tabs, then for each :::tab[Windows] … :::, then ::::",
    when: "the same thing is done differently on Windows and macOS, in one office or another.",
    example: `::::tabs
:::tab[Windows]
1. Open **Settings**.
2. Choose **Network**.

:::

:::tab[macOS]
1. Open **System Settings**.
2. Choose **Network**.

:::

::::`,
    notes: "Four colons around the group, three around each tab.",
  },
  {
    id: "checklist",
    title: "Checklist",
    inserts: ["checklist"],
    pick: "Things the reader ticks off",
    name: "checklists",
    short: "things to tick off: - [ ] lines",
    when: "each reader works through the list. Their ticks are their own, kept on their device. For steps that are only read, use a numbered list.",
    example: `- [ ] Collect the badge

- [ ] Return the laptop`,
  },
  {
    id: "decision",
    title: "Decision guide",
    inserts: ["decision"],
    pick: "Troubleshooting: if this, then that",
    name: "decision guides (```decision)",
    short: "click-through troubleshooting: a ```decision fence of \"id: Question?\" lines, each followed by \"- Answer -> other-id or the advice\" lines",
    when: "the next step depends on an answer. The reader clicks through one question at a time.",
    example: `\`\`\`decision
start: Is the service responding?
- Yes -> logs
- No -> Escalate to the on-call engineer.
logs: Any errors in the log?
- Yes -> Follow the runbook for that error.
- No -> Open a ticket with the details.
\`\`\``,
    notes:
      'Each question is "id: Question?" with "- Answer -> target" lines under it. A target that is another question\'s id goes on to it; any other text is the advice at the end. The first question is the start.',
  },
  {
    id: "callout",
    title: "Callout",
    inserts: ["callout"],
    pick: "A warning, a prerequisite or a tip that must not be missed",
    name: "callouts",
    short: "a point not to miss: :::warning[Title] … ::: (note, info, tip, warning or danger)",
    when: "one short point has to stand out. A few on a page at most.",
    example: `:::warning[Before you start]
Back up the database. This can't be undone.

:::`,
    notes: "Five kinds: note, info, tip, warning, danger. The [title] is optional.",
  },
  {
    id: "details",
    title: "Accordion",
    inserts: ["details"],
    pick: "Detail few readers need",
    name: "accordions",
    short: "detail few need: :::details[Title] … :::",
    when: "background or an exception would be in the way of everybody else. Never hide a step or a warning in one.",
    example: `:::details[If the installer fails]
Delete the temporary folder and start again.

:::`,
  },
  {
    id: "table",
    title: "Table",
    inserts: ["table"],
    pick: "Rows people look something up in",
    name: "tables readers can sort and filter",
    short: "rows to look up: an ordinary Markdown table",
    when: "several things are compared on the same points.",
    example: `| Plan | Seats | Support |
| --- | --- | --- |
| Basic | 10 | Email |
| Team | 50 | **Phone** |`,
    notes: `Readers sort by clicking a heading, and a table of ${TABLE_FILTER_ROWS} or more rows gets a filter box by itself. One line of text in a cell; alignment colons (:---:) are not kept.`,
  },
  {
    id: "mermaid",
    title: "Diagram (Mermaid)",
    inserts: ["mermaid"],
    pick: "A process, a timeline or who talks to whom, as a picture",
    name: "Mermaid and PlantUML diagrams",
    short: "a diagram: a ```mermaid fence",
    when: "a flow or a sequence is easier seen than read.",
    example: `\`\`\`mermaid
flowchart LR
  A[Request] --> B{Approved?}
  B -- Yes --> C[Order it]
  B -- No --> D[Tell the requester]
\`\`\``,
    notes: "Any Mermaid type: flowchart, sequenceDiagram, stateDiagram-v2, gantt, pie, … Say what it shows in the text as well.",
  },
  {
    id: "plantuml",
    title: "Diagram (PlantUML)",
    inserts: ["plantuml"],
    when: "the person uses PlantUML already; otherwise Mermaid.",
    example: `\`\`\`plantuml
Alice -> Bob: Request
Bob --> Alice: Response
\`\`\``,
  },
  {
    id: "panel",
    title: "Color panel",
    inserts: ["panel"],
    pick: "The key facts of the page, set apart",
    name: "color panels",
    when: "a short summary or contact box belongs at the top or the end. For a warning or a tip use a callout.",
    example: `<div class="nl-panel" style="background-color: rgb(${RGB.blue}); color: rgb(15, 23, 42);">
<h3>At a glance</h3><p>Owner: <strong>IT</strong></p><ul><li><p>Takes 10 minutes</p></li></ul>
</div>`,
    notes: `Inside it write HTML tags (p, h2, h3, ul, ol, li, strong, em, a), not Markdown, with no blank lines. Light backgrounds take color: rgb(15, 23, 42): ${colors(RGB)}. Dark ones take color: rgb(255, 255, 255): ${colors(DARK_RGB)}.`,
  },
  {
    id: "side-by-side",
    title: "Side by side (a table without borders)",
    pick: "Text next to a picture, or two things side by side",
    name: "side-by-side columns",
    when: "two or three things belong next to each other. For data use a normal table.",
    example: `<table class="nl-borderless" style="min-width: 50px;"><colgroup><col style="min-width: 25px;"><col style="min-width: 25px;"></colgroup><tbody><tr><td ${CELL}><p><strong>Front</strong></p><p>Power and network.</p></td><td ${CELL}><p><img src="/api/attachments/12" alt="The back of the router"></p></td></tr></tbody></table>`,
    notes:
      "All on one line, with HTML tags inside the cells, not Markdown. One <col> for each column; the table's min-width is 25px for each of them. Two pictures alone need no table: see Pictures.",
  },
  {
    id: "pictures",
    title: "Pictures",
    inserts: ["file"],
    pick: "A screenshot or photo",
    name: "sized pictures",
    when: "the page explains something seen on a screen or a device. Say in the [ ] what it shows: it is read aloud and shown when the picture can't load.",
    example: `![The Network page with Wi-Fi switched on](/api/attachments/12 "w=60%")

![Front](/api/attachments/13 "w=45%") ![Back](/api/attachments/14 "w=45%")`,
    notes:
      '"w=NN%" (10 to 100) is the width; leave it out for full width. Two on one line stand side by side. To add a NEW picture call add_image, with source_url when it has an address and insert to place it. One that only exists in the conversation has no bytes you can send: call add_file with how: "ask_person" and in_text: "show", and the person drops it into their open CompassDocs tab.',
  },
  {
    id: "files",
    title: "Files",
    inserts: ["file"],
    pick: "A script, a PDF, a spreadsheet or any other file",
    when: "the reader downloads or opens something.",
    example: `Download [backup.sh](/api/attachments/15).`,
    notes:
      'Attach it with add_file; never tell the person to upload it. Text you can write goes in content (no base64), a public address in source_url, and where you can run commands how: "command" gives a one-time curl upload to run yourself. in_text: "show" writes the link for you. Show a short script in the page as code (in_text: "code" does both, "code_only" just the block). One PDF attached to a page with a line or two of text is shown on the page itself. request_upload, a link for the person to open, is the last resort.',
  },
  {
    id: "video",
    title: "Video",
    inserts: ["video"],
    pick: "A recording",
    name: "videos",
    short: 'a video: ::video[Caption]{src="https://…"} on its own line',
    when: "a walkthrough or a recording exists.",
    example: `::video[How to enroll a phone]{src="https://www.youtube.com/watch?v=VIDEO_ID"}

::video[The same, as a file]{src="/api/attachments/16" poster="/api/attachments/17"}`,
    notes:
      "YouTube, Vimeo, Loom, SharePoint or Stream, Google Drive, Wistia, Dailymotion, a direct video file or an uploaded one. The [caption] is optional, and so is poster, the still picture shown before a video file plays.",
  },
  {
    id: "embed",
    title: "Web page",
    inserts: ["embed"],
    pick: "A live page: a dashboard, a form, a status page",
    name: "embedded web pages",
    short: '::embed{src="https://…" height="500"} on its own line',
    when: "the reader should see another site's page inside this one.",
    example: `::embed{src="https://status.example.com" height="500"}`,
    notes: "https only, and the site has to allow being embedded. height is in pixels.",
  },
  {
    id: "headings",
    title: "Headings",
    inserts: ["h1", "h2", "h3"],
    when: "the page has more than one part. They become its table of contents.",
    example: `## Before you start

### What you need`,
    notes: "The app shows the document's title, so don't repeat it: start at ##. Use ## and ###; the contents list shows those.",
  },
  {
    id: "lists",
    title: "Lists",
    inserts: ["bullets", "numbers"],
    when: "numbers for steps in order, bullets for everything else.",
    example: `1. Open the door
2. Close the door
   - Push until it clicks

Bring:

- A badge
- A key`,
  },
  {
    id: "text",
    title: "Text",
    when: "a word needs weight, a command is named in a sentence, or another page or document is meant.",
    example: `**Bold**, *italic*, ~~struck through~~, <u>underlined</u> and \`code\`.

See the [Leave policy](/doc/12) or the [vendor's page](https://example.com/help).

First line\\
second line of the same paragraph`,
    notes: "Link to a document as /doc/ and its id (from search_docs). The other document then shows this one under Linked from.",
  },
  {
    id: "quote",
    title: "Quote and divider",
    inserts: ["quote", "divider"],
    when: "someone's words are repeated, or the subject changes without a new heading.",
    example: `> Words repeated exactly.

---

What comes next.`,
  },
  {
    id: "page-break",
    title: "Page break",
    inserts: ["pageBreak"],
    pick: "A long page with parts that stand alone",
    name: "page breaks with a section name (::page-break[Name])",
    when: "a long document has parts people read or print apart: the sheet ends there and a new one begins, on paper on a new page. Not between ordinary sections: a heading does that.",
    example: `The last words of this part.

::page-break[Hand it over]

The first words of the next one.

::page-break

One without a name.`,
    notes: "The name is that part's heading, in the contents too: don't write the heading again. Never inside another block, and not in a training page.",
  },
  {
    id: "layout",
    title: "Alignment, indent, heading highlight and font",
    when: "the person asks for it, or a page needs a centered title line. Plain text reads best.",
    example: `<p style="text-align: center;">Centered. <strong>Bold</strong> needs tags here.</p>

<p style="text-align: right;">On the right</p>

<p style="margin-left: 32px;">Indented one step</p>

<h2 style="text-align: center; background-color: rgb(${RGB.yellow});">Centered heading with a highlight</h2>

<span style="font-family: Georgia, &quot;Times New Roman&quot;, serif;">Serif words</span> in a sentence.`,
    notes: `One line of HTML each; h1 to h3 take the same as a paragraph, and a highlight. Indent: 32px a step, up to 128px. Highlights: ${colors(RGB)}. Fonts: Georgia, &quot;Times New Roman&quot;, serif; &quot;Courier New&quot;, monospace; &quot;Trebuchet MS&quot;, Verdana, sans-serif. There is no text color on its own: use a color panel.`,
  },
  {
    id: "training",
    title: "Training pages",
    inserts: ["slideBreak", "compliance", "quiz"],
    pick: "A page that will be assigned as training",
    when: "the document will become a training deck (create_training_deck). Not in any other document.",
    example: `## Safe lifting

Bend your knees.

---

:::quiz
Q: What do you bend?
- [ ] Your back
- [x] Your knees
:::

:::compliance
I confirm that I have completed this training and understood the material.
:::`,
    notes:
      "--- starts a new slide. [x] marks the right answers of a quiz; a passing score is needed before the confirmation. The compliance block goes last and holds its wording. People edit a quiz and the confirmation in the Markdown tab.",
  },
];

/**
 * What the editor offers and the guide leaves out, each with the reason.
 * Insert entries by key; a key ending in ":" stands for all that start so.
 */
export const NOT_IN_GUIDE: Readonly<Record<string, string>> = {
  button: "newsletters only, and no tool writes a newsletter; in a document the editor turns it into a link",
  spacer: "newsletters only, and no tool writes a newsletter",
  "tag:": "placeholders of templates and newsletters: create_doc fills a template's by itself",
};

const list = (names: string[]) => `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Every block by name, for a tool description: some assistants never open the guide. */
export const BLOCK_NAMES = list(GUIDE_SECTIONS.flatMap((s) => (s.name ? [s.name] : [])));

/** The blocks in a few lines, for a prompt that writes a document without the guide (Write with AI). */
export const SHORT_GUIDE = GUIDE_SECTIONS.flatMap((s) => (s.short ? [`- ${s.short}`] : [])).join("\n");

/** What keeps a block a block when its words are rewritten. */
export const KEEP_BLOCKS =
  'Lines starting with ::: or ::, the opening and closing ``` of a fence, and HTML tags are the document\'s blocks: keep them as they are and change only the words inside. An ```email fence holds ordinary words, not code.';

export function writingGuide(): string {
  const picks = GUIDE_SECTIONS.flatMap((s) => (s.pick ? [`| ${s.pick} | ${s.title} |`] : []));
  const sections = GUIDE_SECTIONS.map((s) => [`## ${s.title}`, `Use it when ${s.when}`, s.example, s.notes].filter(Boolean).join("\n\n"));
  return `# CompassDocs writing guide

Documents are Markdown with the blocks below, the same ones people insert in
the editor. Copy an example exactly and change the words: a person can then
edit the block later. Most pages need only headings, lists and one or two
blocks.

| You have | Use |
| --- | --- |
${picks.join("\n")}

${sections.join("\n\n")}

## Rules

- Leave a blank line before and after every block.
- Lists, tables, pictures and \`\`\` blocks may go inside a callout, an accordion or a tab. So may another ::: block, if the one around it has more colons: ::::details[Title] around :::note, and :::::tabs around ::::tab around :::note.
- Any other ::: name is not a block, and scripts, styles and classes other than these are removed.
- Category, tags, publish dates, cover, In short and Applies to are fields of create_doc and update_doc, not text. On a policy or a procedure (type policy or sop), In short and Applies to fill the facts box at the top by themselves, so don't write those facts in the text; give them when you know them. A cover is for a page people are sent to, when the person wants one: it shows the title and the summary, so write a summary. To link two whole documents (related, procedure for, supersedes) use link_docs.
`;
}
