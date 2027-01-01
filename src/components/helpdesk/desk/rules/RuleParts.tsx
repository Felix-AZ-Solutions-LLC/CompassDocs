"use client";

// Small parts the Rules list and a rule's own page share (1.44.0): the
// notice that two rules disagree, the recipes, and a rule as chips nobody
// can press, for someone who may look but not change.

import Link from "next/link";
import { Button } from "@/components/Button";
import { CalendarClock, Hash, Hourglass, Info, Languages, ListFilter, Star, TriangleAlert, type LucideIcon } from "lucide-react";
import { ruleHref, type RuleDisagreement, type RulesAnswer } from "@/lib/helpdesk/rules-page-shared";
import { RECIPES, type Recipe } from "./rule-draft";

export function DisagreeNotes({ found, className = "" }: { found: RuleDisagreement[]; className?: string }) {
  if (!found.length) return null;
  return (
    <ul className={`space-y-1 ${className}`} data-testid="rule-disagrees" aria-label="Rules that disagree with this one">
      {found.map((d, i) => (
        <li key={i} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {d.text}{" "}
            <Link href={ruleHref(d.other.key)} className="font-medium underline">
              Open {d.other.name}
            </Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A rule that moves a new ticket whatever team was picked for it says so, with one press to stop that. */
export function MovesPickedTeam({ onLimit }: { onLimit?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-600" data-testid="rule-moves-picked">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-1.5">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        <span>This rule moves a new ticket even when someone already picked another team for it, or its form or mailbox did.</span>
      </p>
      {onLimit && (
        <Button size="sm" variant="secondary" onClick={onLimit}>
          Only when no team is set
        </Button>
      )}
    </div>
  );
}

const RECIPE_ICON: Record<string, LucideIcon> = { word: Hash, quiet: Hourglass, late: CalendarClock, vip: Star, sender: ListFilter, language: Languages };

/** The recipes this person may use. */
export const recipesFor = (may: RulesAnswer["may"]): Recipe[] => RECIPES.filter((r) => (r.kind === "assignment" ? may.assignment : may.automation));

const CARD = "flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-surface p-4 text-left shadow-xs transition hover:border-compass-300 hover:bg-compass-50/40";

/** Ready-made rules to start from: links from the list, buttons on the new rule's page. */
export function RecipeCards({ may, onPick }: { may: RulesAnswer["may"]; onPick?: (r: Recipe) => void }) {
  return (
    <ul role="list" aria-label="Ready-made rules" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="rule-recipes">
      {recipesFor(may).map((r) => {
        const Icon = RECIPE_ICON[r.key] ?? Hash;
        const inside = (
          <>
            <Icon className="mt-0.5 h-5 w-5 shrink-0 text-compass-600" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">{r.title}</span>
              <span className="mt-0.5 block text-xs text-slate-600">{r.body}</span>
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {onPick ? (
              <button type="button" className={CARD} onClick={() => onPick(r)}>
                {inside}
              </button>
            ) : (
              <Link href={`${ruleHref("new")}?recipe=${r.key}`} className={CARD}>
                {inside}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A rule to read: the same three rows, with nothing to press. */
export function RuleToRead({ words }: { words: { when: string; if: string[]; then: string[] } }) {
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  return (
    <div className="space-y-3" data-testid="rule-to-read">
      {(
        [
          ["When", [words.when]],
          ["If", words.if],
          ["Then", words.then],
        ] as const
      ).map(([word, parts]) => (
        <section key={word} aria-label={word} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-surface px-4 py-3 shadow-xs sm:flex-row sm:items-start sm:gap-3">
          <h2 className="w-12 shrink-0 text-sm font-semibold text-slate-900 sm:pt-1.5">{word}</h2>
          <ul role="list" className="flex min-w-0 flex-1 flex-wrap gap-2">
            {parts.map((p, i) => (
              <li key={i} className="max-w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 [overflow-wrap:anywhere]">
                {cap(p)}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
