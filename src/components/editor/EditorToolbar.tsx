"use client";

// The rich editor's tools (1.29.4; STYLEGUIDE §The editor's tools): one row of
// everyday tools, the rest of the formatting in a named menu beside them,
// every block in Insert, and under it the tools for whatever the caret is in.

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Code,
  Columns3,
  Grid2x2X,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  PaintBucket,
  Paintbrush,
  Redo2,
  RemoveFormatting,
  Rows3,
  SquareX,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
} from "lucide-react";
import { promptDialog, formDialog } from "@/components/Dialog";
import { MenuItem, MenuSeparator, Popover } from "@/components/Popover";
import { Select, TextInput } from "@/components/form";
import { buttonClass } from "@/components/Button";
import { InsertMenu } from "./InsertMenu";
import type { InsertItem } from "./insert-items";

const TB_ICON = "h-4 w-4";

/** Steps a paragraph or heading may be indented; also the schema's limit. */
export const INDENT_MAX = 4;

/** Current display width (%) from the image's "w=NN%" title token. */
function imageWidthPct(title: unknown): number {
  const m = /^w=(\d{1,3})%$/.exec(String(title ?? ""));
  return m ? Math.min(100, Math.max(10, Number(m[1]))) : 100;
}

const SPACER_SIZES: { label: string; size: number }[] = [
  { label: "S", size: 16 },
  { label: "M", size: 32 },
  { label: "L", size: 48 },
];

// A small, deliberate set of email-safe fonts (web-safe stacks so newsletters
// look the same in inboxes).
const FONTS: { label: string; value: string | null }[] = [
  { label: "Default", value: null },
  { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Typewriter", value: "'Courier New', monospace" },
  { label: "Rounded", value: "'Trebuchet MS', Verdana, sans-serif" },
];

// Heading highlight palette (light pastels — headings force dark text when
// highlighted, so they read in both themes and in email).
const HEADING_COLORS: { label: string; value: string | null; swatch: string }[] = [
  { label: "None", value: null, swatch: "transparent" },
  { label: "Gray", value: "#f1f5f9", swatch: "#f1f5f9" },
  { label: "Yellow", value: "#fef3c7", swatch: "#fef3c7" },
  { label: "Green", value: "#dcfce7", swatch: "#dcfce7" },
  { label: "Blue", value: "#dbeafe", swatch: "#dbeafe" },
  { label: "Purple", value: "#f3e8ff", swatch: "#f3e8ff" },
  { label: "Pink", value: "#fce7f3", swatch: "#fce7f3" },
];

const PANEL_COLORS: { label: string; value: string }[] = [
  { label: "Gray", value: "#f1f5f9" },
  { label: "Yellow", value: "#fef3c7" },
  { label: "Green", value: "#dcfce7" },
  { label: "Blue", value: "#dbeafe" },
  { label: "Purple", value: "#f3e8ff" },
  { label: "Pink", value: "#fce7f3" },
  { label: "Navy", value: "#1e3a5f" },
  { label: "Forest", value: "#14532d" },
  { label: "Slate", value: "#0f172a" },
];

// Formatting captured by the format painter: the marks (with attrs) plus the
// block's alignment.
interface PaintedFormat {
  marks: { type: string; attrs: Record<string, any> }[];
  align: string | null;
}

/**
 * How much of the row fits, from the row's own width (beside the properties a
 * wide window still leaves a narrow editor): 2 everything, 1 without what is
 * also in Insert, 0 a phone.
 */
function useRoom(ref: React.RefObject<HTMLElement | null>): 0 | 1 | 2 {
  const [room, setRoom] = useState<0 | 1 | 2>(2);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const w = el.getBoundingClientRect().width / rem;
      setRoom(w >= 39 ? 2 : w >= 30 ? 1 : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return room;
}

export function EditorToolbar({
  editor,
  items,
  onInsert,
  onPickFiles,
  slashHint = false,
  className = "",
}: {
  editor: Editor;
  /** What Insert offers (insert-items.ts). */
  items: InsertItem[];
  onInsert: (item: InsertItem) => void;
  onPickFiles?: () => void;
  slashHint?: boolean;
  /** Its edges, by what it stands on. */
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const room = useRoom(row);
  const [painted, setPainted] = useState<PaintedFormat | null>(null);
  // Image-size drag in progress: the live percentage, plus the image's
  // document position so it can be re-selected when the drag ends. Keeps the
  // controls mounted and the pointer capture intact for the whole gesture.
  const [imgDrag, setImgDrag] = useState<number | null>(null);
  const imgPosRef = useRef<number | null>(null);

  // Format painter: after copying, the next text selection receives the
  // copied formatting and the painter switches itself off. Debounced so a
  // drag- or shift-selection applies once it settles, not on the first
  // selectionUpdate of the gesture.
  useEffect(() => {
    if (!painted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = editor.state.selection;
        if (sel.empty) return;
        const chain = editor.chain().focus().unsetAllMarks();
        for (const m of painted.marks) chain.setMark(m.type, m.attrs);
        if (painted.align) chain.setTextAlign(painted.align);
        chain.run();
        setPainted(null);
      }, 300);
    };
    editor.on("selectionUpdate", apply);
    return () => {
      if (timer) clearTimeout(timer);
      editor.off("selectionUpdate", apply);
    };
  }, [editor, painted]);

  // Link popover: anchored under the toolbar's Link button. Btn renders a
  // bare <button> without forwarding refs, so a `relative` wrapper span is
  // the anchor and the trigger for outside-click and focus-return.
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const linkBtn = useRef<HTMLElement>(null);

  const openLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    setLinkUrl(prev || "https://");
    setLinkOpen(true);
  };
  const closeLink = () => setLinkOpen(false);
  const removeLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };
  const applyLink = () => {
    const href = linkUrl.trim();
    if (!href) {
      removeLink();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  };

  function copyFormat() {
    if (painted) {
      setPainted(null); // second click cancels
      editor.commands.focus();
      return;
    }
    // Marks to copy: pending input marks first, then the caret position, then
    // (for a range selection) the first character inside the range.
    const { state } = editor;
    const { empty, from } = state.selection;
    let copied = state.storedMarks ?? state.selection.$head.marks();
    if (copied.length === 0 && !empty) {
      copied = state.doc.resolve(Math.min(from + 1, state.doc.content.size)).marks();
    }
    const marks = copied.map((m) => ({ type: m.type.name, attrs: { ...m.attrs } }));
    const align =
      (editor.getAttributes("paragraph").textAlign as string | undefined) ||
      (editor.getAttributes("heading").textAlign as string | undefined) ||
      null;
    setPainted({ marks, align: align && align !== "left" ? align : null });
    // Hand focus straight back so the user can select the target text.
    editor.commands.focus();
  }

  function changeIndent(dir: 1 | -1) {
    if (editor.isActive("listItem")) {
      if (dir === 1) editor.chain().focus().sinkListItem("listItem").run();
      else editor.chain().focus().liftListItem("listItem").run();
      return;
    }
    const type = editor.isActive("heading") ? "heading" : "paragraph";
    const cur = Number(editor.getAttributes(type).indent) || 0;
    const next = Math.max(0, Math.min(INDENT_MAX, cur + dir));
    editor.chain().focus().updateAttributes(type, { indent: next }).run();
  }

  function clearFormatting() {
    editor
      .chain()
      .focus()
      .clearNodes()
      .unsetAllMarks()
      .unsetTextAlign()
      .updateAttributes("paragraph", { indent: 0 })
      .run();
  }

  const hasContext =
    editor.isActive("heading") ||
    editor.isActive("colorPanel") ||
    editor.isActive("table") ||
    editor.isActive("image") ||
    imgDrag !== null ||
    editor.isActive("emailButton") ||
    editor.isActive("spacerBlock");
  const align = (editor.getAttributes("paragraph").textAlign ||
    editor.getAttributes("heading").textAlign ||
    "left") as string;

  const level = [1, 2, 3, 4, 5, 6].find((l) => editor.isActive("heading", { level: l })) ?? 0;
  const setLevel = (l: number) => {
    const chain = editor.chain().focus();
    if (l === 0) chain.setParagraph().run();
    else chain.setHeading({ level: l as 1 | 2 | 3 | 4 | 5 | 6 }).run();
  };

  return (
    // Sticky: the toolbar rides along while scrolling long content, pinned to
    // the top of the app's scroll container — or just below whatever the host
    // has pinned above it (the document editor's sticky Cancel/Save row sets
    // --rte-sticky-top to its own height). Defaults to 0 for every other host.
    <div
      style={{ top: "var(--rte-sticky-top, 0px)" }}
      className={`sticky z-20 bg-surface ${className}`}
    >
      {/* One row (1.29.4). What doesn't fit is in Insert or More formatting
          too; wrapping is only the last resort of a very narrow box. */}
      <div ref={row} role="group" aria-label="Formatting" className={`flex flex-wrap items-center py-1.5 ${room > 0 ? "gap-0.5 px-2" : "px-1"}`}>
        <Btn onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} label="Undo">
          <Undo2 className={TB_ICON} />
        </Btn>
        <Btn onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} label="Redo">
          <Redo2 className={TB_ICON} />
        </Btn>
        <Divider />
        {room > 0 && (
          <Select
            value={level}
            onChange={(e) => setLevel(Number(e.target.value))}
            data-tt="Text style"
            data-tt-pos="bottom"
            aria-label="Text style"
            dense
            className="mx-0.5 h-8 w-28 rounded-md py-0 pl-2 text-xs"
          >
            <option value={0}>Normal text</option>
            <option value={1}>Heading 1</option>
            <option value={2}>Heading 2</option>
            <option value={3}>Heading 3</option>
            {level > 3 && <option value={level}>Heading {level}</option>}
          </Select>
        )}
        <Btn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")} label="Bold">
          <Bold className={TB_ICON} />
        </Btn>
        <Btn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} label="Italic">
          <Italic className={TB_ICON} />
        </Btn>
        {room > 0 && <Divider />}
        {room > 0 && (
          <Btn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive("bulletList")} label="Bulleted list">
            <List className={TB_ICON} />
          </Btn>
        )}
        {room > 1 && (
          <>
            <Btn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")} label="Numbered list">
              <ListOrdered className={TB_ICON} />
            </Btn>
            <Btn onClick={() => editor.chain().focus().toggleTaskList().run()} active={editor.isActive("taskList")} label="Checklist">
              <ListChecks className={TB_ICON} />
            </Btn>
            <Divider />
          </>
        )}
        <span ref={linkBtn} className="relative inline-flex">
          <Btn onClick={openLink} active={editor.isActive("link")} expanded={linkOpen} label="Link">
            <LinkIcon className={TB_ICON} />
          </Btn>
          <Popover open={linkOpen} onClose={closeLink} triggerRef={linkBtn} label="Link" align="end" width="w-80" padding="p-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                applyLink();
              }}
              className="space-y-2"
            >
              <TextInput
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                aria-label="Link URL"
                placeholder="https://"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                data-autofocus=""
              />
              <div className="flex items-center justify-end gap-1.5">
                <button type="button" onClick={closeLink} className={buttonClass("ghost", "sm")}>
                  Cancel
                </button>
                {editor.isActive("link") && (
                  <button type="button" onClick={removeLink} className={buttonClass("ghost", "sm")}>
                    Remove
                  </button>
                )}
                <button type="submit" className={buttonClass("primary", "sm")}>
                  Apply
                </button>
              </div>
            </form>
          </Popover>
        </span>
        {room > 1 && onPickFiles && (
          <Btn onClick={onPickFiles} label="Picture or file (or paste or drop them into the text)">
            <ImagePlus className={TB_ICON} />
          </Btn>
        )}
        {painted ? (
          <Btn onClick={copyFormat} active label="Select text to give it the copied formatting (click to cancel)">
            <Paintbrush className={TB_ICON} />
          </Btn>
        ) : (
          <FormattingMenu editor={editor} align={align} onIndent={changeIndent} onCopy={copyFormat} onClear={clearFormatting} />
        )}
        <span className="ml-auto">
          <InsertMenu items={items} onPick={onInsert} tight={room === 0} hint={slashHint ? "Or type / where you want it." : undefined} />
        </span>
      </div>
      {/* Row two (1.9.1): the tools for whatever the caret is in — a
          heading, a panel, a table, an image. Always present at one height,
          so the text under the toolbar never shifts as the caret moves;
          when nothing has tools it says what would. Dividers separate the
          groups when two apply at once (a heading inside a table). */}
      <div
        aria-label="Tools for the current block"
        className="flex h-9 items-center gap-0.5 overflow-x-auto border-t border-slate-100 px-2 [&>[data-divider]:first-child]:hidden"
      >
      {!hasContext && (
        <span className="truncate text-xs text-slate-500">
          {slashHint ? "Type / to insert anything. " : ""}Heading, table, picture and panel tools appear here.
        </span>
      )}
      {editor.isActive("heading") && (
        <>
          <Divider />
          <span className="inline-flex items-center gap-0.5 px-1 text-xs font-medium text-slate-500">
            <Highlighter className="h-3.5 w-3.5" /> Highlight
          </span>
          {HEADING_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() =>
                editor.chain().focus().updateAttributes("heading", { bgColor: c.value }).run()
              }
              data-tt={c.value ? `${c.label} heading highlight` : "No highlight"}
              aria-label={c.value ? `${c.label} heading highlight` : "Remove heading highlight"}
              className={`mx-0.5 h-5 w-5 rounded-md border ${
                (editor.getAttributes("heading").bgColor ?? null) === c.value
                  ? "border-compass-500 ring-2 ring-compass-200"
                  : "border-slate-300"
              }`}
              style={
                c.value
                  ? { backgroundColor: c.swatch }
                  : {
                      background:
                        "linear-gradient(to top right, transparent 45%, #ef4444 47%, #ef4444 53%, transparent 55%)",
                    }
              }
            />
          ))}
        </>
      )}
      {editor.isActive("colorPanel") && (
        <>
          <Divider />
          <span className="inline-flex items-center gap-0.5 px-1 text-xs font-medium text-slate-500">
            <PaintBucket className="h-3.5 w-3.5" /> Panel
          </span>
          {PANEL_COLORS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() =>
                editor.chain().focus().updateAttributes("colorPanel", { bg: c.value }).run()
              }
              data-tt={`${c.label} panel background`}
              aria-label={`${c.label} panel background`}
              className={`mx-0.5 h-5 w-5 rounded-md border ${
                editor.getAttributes("colorPanel").bg === c.value
                  ? "border-compass-500 ring-2 ring-compass-200"
                  : "border-slate-300"
              }`}
              style={{ backgroundColor: c.value }}
            />
          ))}
          <span className="px-1 text-xs font-medium text-slate-500">Text</span>
          {[
            { label: "Auto", value: null },
            { label: "Dark", value: "#0f172a" },
            { label: "White", value: "#ffffff" },
          ].map((t) => (
            <Btn
              key={t.label}
              onClick={() =>
                editor.chain().focus().updateAttributes("colorPanel", { textColor: t.value }).run()
              }
              active={(editor.getAttributes("colorPanel").textColor ?? null) === t.value}
              label={
                t.value
                  ? `${t.label} text on this panel`
                  : "Automatic text color (picked to stay readable on the background)"
              }
            >
              <span className="text-xs">{t.label}</span>
            </Btn>
          ))}
          <Btn
            onClick={() => editor.chain().focus().lift("colorPanel").run()}
            label="Remove the panel (keep its content)"
          >
            <SquareX className={TB_ICON} />
          </Btn>
        </>
      )}
      {editor.isActive("table") && (
        <>
          <Divider />
          <Btn onClick={() => editor.chain().focus().addRowAfter().run()} label="Add a row below">
            <Rows3 className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteRow().run()} label="Delete this row">
            <span className="text-xs font-semibold">−R</span>
          </Btn>
          <Btn onClick={() => editor.chain().focus().addColumnAfter().run()} label="Add a column to the right">
            <Columns3 className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteColumn().run()} label="Delete this column">
            <span className="text-xs font-semibold">−C</span>
          </Btn>
          <Btn
            onClick={() =>
              editor
                .chain()
                .focus()
                .updateAttributes("table", { transparent: !editor.getAttributes("table").transparent })
                .run()
            }
            active={Boolean(editor.getAttributes("table").transparent)}
            label="Transparent table — no borders or shading, for side-by-side layouts"
          >
            <Grid2x2X className={TB_ICON} />
          </Btn>
          <Btn onClick={() => editor.chain().focus().deleteTable().run()} label="Delete the whole table">
            <Trash2 className={TB_ICON} />
          </Btn>
        </>
      )}
      {(editor.isActive("image") || imgDrag !== null) && (
        <>
          <Divider />
          <Btn
            onClick={async () => {
              const prev = (editor.getAttributes("image").alt as string) ?? "";
              const alt = await promptDialog({
                title: "Describe this image",
                body: "Alt text is read aloud by screen readers and shown if the image can't load.",
                label: "Alt text",
                initial: prev,
                required: false,
                confirmLabel: "Save",
              });
              if (alt === null) return;
              editor.chain().focus().updateAttributes("image", { alt: alt.trim() }).run();
            }}
            active={Boolean(editor.getAttributes("image").alt)}
            label="Alt text — describe the image for accessibility"
          >
            Alt
          </Btn>
          <span className="px-1 text-xs font-medium text-slate-500">Size</span>
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={imgDrag ?? imageWidthPct(editor.getAttributes("image").title)}
            onPointerDown={() => {
              // Remember which image node the drag belongs to.
              imgPosRef.current =
                (editor.state.selection as any).node?.type?.name === "image"
                  ? editor.state.selection.from
                  : null;
              setImgDrag(imageWidthPct(editor.getAttributes("image").title));
            }}
            onFocus={() => {
              // Keyboard adjustments need the position too.
              if (imgPosRef.current === null) {
                imgPosRef.current =
                  (editor.state.selection as any).node?.type?.name === "image"
                    ? editor.state.selection.from
                    : null;
              }
            }}
            onChange={(e) => {
              // Live preview WITHOUT stealing focus from the slider (a focus()
              // here breaks the drag), addressed by document position — the
              // node selection doesn't survive the first attrs update.
              const pct = Number(e.target.value);
              setImgDrag(pct);
              const title = pct >= 100 ? null : `w=${pct}%`;
              const pos = imgPosRef.current;
              const node = pos !== null ? editor.state.doc.nodeAt(pos) : null;
              if (node?.type.name === "image") {
                editor.view.dispatch(
                  editor.state.tr.setNodeMarkup(pos!, undefined, { ...node.attrs, title })
                );
              } else {
                editor.chain().updateAttributes("image", { title }).run();
              }
            }}
            onPointerUp={() => {
              const pos = imgPosRef.current;
              const chain = editor.chain().focus();
              if (pos !== null) chain.setNodeSelection(pos);
              chain.run();
              setImgDrag(null);
              imgPosRef.current = null;
            }}
            data-tt="Image display width — drag to resize"
            aria-label="Image display width"
            className="h-1.5 w-28 cursor-pointer accent-compass-600"
          />
          <span className="w-10 px-1 text-xs tabular-nums text-slate-500">
            {imgDrag ?? imageWidthPct(editor.getAttributes("image").title)}%
          </span>
        </>
      )}
      {editor.isActive("emailButton") && (
        <>
          <Divider />
          <Btn
            onClick={async () => {
              const attrs = editor.getAttributes("emailButton");
              const r = await formDialog({
                title: "Edit button",
                fields: [
                  { key: "label", label: "Button label", initial: String(attrs.label ?? "") },
                  { key: "href", label: "Link URL", type: "url", initial: String(attrs.href ?? "https://") },
                ],
                confirmLabel: "Save",
              });
              if (r === null) return;
              editor
                .chain()
                .focus()
                .updateAttributes("emailButton", { label: r.label.trim() || "Open", href: r.href.trim() })
                .run();
            }}
            label="Edit the button's label and link"
          >
            Edit button
          </Btn>
        </>
      )}
      {editor.isActive("spacerBlock") && (
        <>
          <Divider />
          <span className="px-1 text-xs font-medium text-slate-500">Spacer size</span>
          {SPACER_SIZES.map((s) => (
            <Btn
              key={s.label}
              onClick={() => editor.chain().focus().updateAttributes("spacerBlock", { size: s.size }).run()}
              active={Number(editor.getAttributes("spacerBlock").size) === s.size}
              label={`${s.size}px tall`}
            >
              {s.label}
            </Btn>
          ))}
        </>
      )}
      </div>
    </div>
  );
}

/** Formatting people reach for now and then, by name. */
function FormattingMenu({
  editor,
  align,
  onIndent,
  onCopy,
  onClear,
}: {
  editor: Editor;
  align: string;
  onIndent: (dir: 1 | -1) => void;
  onCopy: () => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const font = (editor.getAttributes("textStyle").fontFamily as string) || null;
  const item = (label: string, icon: React.ReactNode, run: () => void, on?: boolean, one = false) => (
    <MenuItem
      icon={icon}
      role={on === undefined ? "menuitem" : one ? "menuitemradio" : "menuitemcheckbox"}
      aria-checked={on}
      onClick={() => {
        setOpen(false);
        run();
      }}
    >
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {on && <Check className="h-4 w-4 shrink-0 text-compass-600" aria-hidden />}
      </span>
    </MenuItem>
  );
  const mark = editor.isActive("underline") || editor.isActive("strike") || editor.isActive("code") || !!font || align !== "left";
  return (
    <span className="relative inline-flex">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More formatting"
        data-tt="More formatting"
        data-tt-pos="bottom"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-8 items-center gap-0.5 rounded-md px-1 transition ${mark ? "bg-compass-100 text-compass-700" : "text-slate-500 hover:bg-slate-100"}`}
      >
        <Type className={TB_ICON} aria-hidden />
        <ChevronDown className="h-3 w-3" aria-hidden />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} triggerRef={btn} role="menu" label="More formatting" align="end" width="w-56" className="max-h-[70vh] overflow-y-auto">
        {item("Underline", <Underline />, () => editor.chain().focus().toggleUnderline().run(), editor.isActive("underline"))}
        {item("Strikethrough", <Strikethrough />, () => editor.chain().focus().toggleStrike().run(), editor.isActive("strike"))}
        {item("Inline code", <Code />, () => editor.chain().focus().toggleCode().run(), editor.isActive("code"))}
        <MenuSeparator />
        {item("Align left", <AlignLeft />, () => editor.chain().focus().setTextAlign("left").run(), align === "left", true)}
        {item("Align center", <AlignCenter />, () => editor.chain().focus().setTextAlign("center").run(), align === "center", true)}
        {item("Align right", <AlignRight />, () => editor.chain().focus().setTextAlign("right").run(), align === "right", true)}
        {item("Increase indent", <IndentIncrease />, () => onIndent(1))}
        {item("Decrease indent", <IndentDecrease />, () => onIndent(-1))}
        <MenuSeparator />
        <div role="group" aria-label="Font">
          <div aria-hidden className="px-2 pb-0.5 pt-1 text-2xs font-semibold uppercase tracking-wider text-slate-500">
            Font
          </div>
          {FONTS.map((f) => (
            <div key={f.label} role="none" style={f.value ? { fontFamily: f.value } : undefined}>
              {item(
                f.label,
                null,
                () => (f.value ? editor.chain().focus().setFontFamily(f.value).run() : editor.chain().focus().unsetFontFamily().run()),
                font === f.value,
                true
              )}
            </div>
          ))}
        </div>
        <MenuSeparator />
        {item("Copy this formatting", <Paintbrush />, onCopy)}
        {item("Clear formatting", <RemoveFormatting />, onClear)}
      </Popover>
    </span>
  );
}

function Btn({
  onClick,
  active,
  expanded,
  label,
  disabled,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  /** Set when the button opens a popover; drives aria-expanded. */
  expanded?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-expanded={expanded}
      data-tt={label}
      // Below the control, like the font select beside it, so no bubble lands
      // on the sticky Save row; long labels wrap instead of becoming a 450px
      // pill. One tooltip — the hand-rolled span this used to carry made two.
      data-tt-pos="bottom"
      data-tt-wrap={label.length > 32 ? "" : undefined}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? "bg-compass-100 text-compass-700" : "text-slate-500 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span data-divider className="mx-1 h-5 w-px bg-slate-200" aria-hidden />;
}
