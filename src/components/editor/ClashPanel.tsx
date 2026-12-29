"use client";

// Two people, one page (1.29.4; STYLEGUIDE §When two people changed the same
// thing). Someone saved while you were writing: every difference side by
// side, yours and theirs, and you say which stays. What only one of you
// changed is chosen already; what you both changed waits for you. Nothing is
// saved here: the text goes back into the editor, to read once more and save.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Copy, GitCompareArrows } from "lucide-react";
import { Button } from "@/components/Button";
import { MarkdownView } from "@/components/MarkdownView";
import { toast } from "@/components/Toasts";
import type { Side } from "@/lib/merge-text";
import { allOf, firstChoices, type Clash, type ClashPart } from "./clash";

function Choice({
  part,
  side,
  who,
  name,
  checked,
  onPick,
}: {
  part: ClashPart;
  side: Side;
  who: string;
  name: string;
  checked: boolean;
  onPick: () => void;
}) {
  const id = useId();
  const value = side === "mine" ? part.mine : part.theirs;
  const untouched = part.kind !== "both" && part.kind !== side;
  return (
    <div className={`flex min-w-0 flex-col rounded-lg border transition ${checked ? "border-compass-300 bg-compass-50/60" : "border-slate-200"}`}>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-slate-800">
        <input type="radio" id={id} name={name} checked={checked} onChange={onPick} className="h-4 w-4 shrink-0" />
        <span>
          {side === "mine" ? "Mine" : `Theirs (${who})`}
          {untouched && <span className="font-normal text-slate-500">, as it was</span>}
        </span>
      </label>
      <div className="max-h-72 min-w-0 overflow-auto border-t border-slate-100 px-3 py-2 text-sm text-slate-700">
        {!value.trim() ? (
          <p className="text-slate-500">{part.text ? "This part is not in it." : "Empty."}</p>
        ) : part.text ? (
          <MarkdownView content={value} />
        ) : (
          <p className="whitespace-pre-wrap break-words">{value}</p>
        )}
      </div>
    </div>
  );
}

export function ClashPanel({
  clash,
  who,
  onUse,
  onLater,
}: {
  clash: Clash;
  /** Who saved the other version. */
  who: string;
  onUse: (choice: Record<string, Side | undefined>) => void;
  /** Back to the text without choosing. */
  onLater: () => void;
}) {
  const [choice, setChoice] = useState(() => firstChoices(clash));
  const heading = useRef<HTMLHeadingElement>(null);
  const name = useId();
  useEffect(() => {
    setChoice(firstChoices(clash));
    heading.current?.scrollIntoView({ block: "center" });
    heading.current?.focus({ preventScroll: true });
  }, [clash]);
  const open = useMemo(() => clash.parts.filter((p) => !choice[p.key]).length, [clash, choice]);
  const both = clash.parts.filter((p) => p.kind === "both").length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(clash.mine.content);
      toast("ok", "Your text is copied.");
    } catch {
      toast("error", "Couldn't copy your text.");
    }
  }

  return (
    <section aria-labelledby={`${name}-h`} data-testid="clash" className="mb-4 rounded-xl border border-slate-200 bg-surface p-4 sm:p-5">
      <h2 id={`${name}-h`} ref={heading} tabIndex={-1} className="flex items-center gap-2 text-base font-semibold text-slate-900 outline-hidden">
        <GitCompareArrows className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        {who} saved this document while you were writing
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {both > 0
          ? `You both changed ${both === 1 ? "one part" : `${both} parts`}: choose which one stays. What only one of you changed is chosen already.`
          : "You changed different parts, so both can stay. Look it over."}{" "}
        Nothing is saved until you save.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => onUse(allOf(clash, "mine"))}>
          Keep all mine
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onUse(allOf(clash, "theirs"))}>
          Take all theirs
        </Button>
        <Button variant="ghost" size="sm" icon={<Copy />} onClick={() => void copy()}>
          Copy my text
        </Button>
      </div>
      <ol className="mt-4 space-y-4">
        {clash.parts.map((p) => (
          <li key={p.key}>
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-sm text-slate-600">
                <span className="font-medium text-slate-900">{p.label}</span>
                {" · "}
                {p.kind === "both" ? "you both changed it" : p.kind === "mine" ? "only you changed it" : `only ${who} changed it`}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["mine", "theirs"] as const).map((side) => (
                  <Choice
                    key={side}
                    part={p}
                    side={side}
                    who={who}
                    name={`${name}-${p.key}`}
                    checked={choice[p.key] === side}
                    onPick={() => setChoice((c) => ({ ...c, [p.key]: side }))}
                  />
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={open > 0} onClick={() => onUse(choice)}>
          Use these choices
        </Button>
        <Button variant="ghost" onClick={onLater}>
          Back to my text
        </Button>
        <span role="status" className="text-xs text-slate-500">
          {open > 0 ? `${open} ${open === 1 ? "part" : "parts"} still to choose.` : ""}
        </span>
      </div>
    </section>
  );
}
