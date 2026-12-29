// The workspace's own everyday words (1.29.6): the setting behind Settings,
// Workspace, Content, "Words that mean the same". lib/everyday-words says
// what they do. Kept out of AppSettings on purpose: those travel to every
// browser, and this list is for the server.
import "server-only";
import { getSetting, setSetting } from "./db";
import { parseOwnWords, WORDS_LIMITS } from "./everyday-words";

const KEY = "search_words";
let parsed: { raw: string; groups: string[][] } | null = null;

/** As the admin typed it. */
export async function searchWordsText(): Promise<string> {
  return (await getSetting(KEY)) ?? "";
}

/** The groups, for a search by somebody signed in. A list that can't be read never stops a search. */
export async function ownWords(): Promise<string[][]> {
  try {
    const raw = await searchWordsText();
    if (!raw) return [];
    if (parsed?.raw !== raw) parsed = { raw, groups: parseOwnWords(raw) };
    return parsed.groups;
  } catch {
    return [];
  }
}

export async function saveSearchWords(raw: string): Promise<{ text: string; groups: number }> {
  const text = raw.slice(0, WORDS_LIMITS.text).replace(/\r\n/g, "\n").trim();
  await setSetting(KEY, text);
  return { text, groups: parseOwnWords(text).length };
}
