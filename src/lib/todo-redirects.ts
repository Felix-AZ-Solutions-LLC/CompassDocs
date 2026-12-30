// Where the addresses from before My to-dos (1.29.10) lead. Pure.

export type SearchParams = Record<string, string | string[] | undefined>;

/** The tabs of the old Training page, and what each kept in the address. */
const TABS: Record<string, { page: string; keep: string[] }> = {
  overview: { page: "/training/overview", keep: [] },
  matrix: { page: "/training/people", keep: ["q"] },
  decks: { page: "/training/decks", keep: ["q", "tag", "sort", "deck", "show", "person"] },
};

export function oldTrainingAddress(params: SearchParams, runsTraining: boolean): string {
  const tab = typeof params.tab === "string" ? TABS[params.tab] : undefined;
  if (!tab || !runsTraining) return "/todo?kind=training";
  const kept = new URLSearchParams();
  for (const k of tab.keep) if (typeof params[k] === "string") kept.set(k, params[k]);
  const q = kept.toString();
  return q ? `${tab.page}?${q}` : tab.page;
}
