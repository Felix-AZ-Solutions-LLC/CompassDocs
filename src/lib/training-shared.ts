// Training's rules that a page and the server both read (1.29.10). Pure.

/** A person is reminded of one training at most every this many days: the hourly sweep, a lead's Remind and "Remind everyone overdue" alike. */
export const TRAINING_REMIND_EVERY_DAYS = 3;

/** The longest note that goes with an assignment. */
export const TRAINING_NOTE_MAX = 500;

/**
 * An assigner's note, as it is kept and sent: plain text on a few lines, no
 * control characters, at most TRAINING_NOTE_MAX. Null when it is longer (the
 * route says so; nothing is cut behind anyone's back).
 */
export function cleanNote(raw: unknown): string | null {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") return null;
  const note = raw
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return note.length > TRAINING_NOTE_MAX ? null : note;
}

/** One question as the person taking the quiz sees it: no answers. */
export interface AskedQuestion {
  text: string;
  options: string[];
  multi: boolean;
}

/**
 * Ticked answers, made to fit the questions: one list per question, only
 * options it has, one for a question with one right answer. What came from a
 * browser or an older save can be anything.
 */
export function fitAnswers(raw: unknown, questions: AskedQuestion[]): number[][] {
  const given = Array.isArray(raw) ? raw : [];
  return questions.map((q, i) => {
    const picked = Array.isArray(given[i]) ? (given[i] as unknown[]) : [];
    const ok = [...new Set(picked.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < q.options.length))];
    return q.multi ? ok.sort((a, b) => a - b) : ok.slice(0, 1);
  });
}

/** Which slide each question is on, in deck order. */
export function questionSlides(quizzes: { length: number }[]): number[] {
  return quizzes.flatMap((qs, slide) => Array.from({ length: qs.length }, () => slide));
}

/** The questions nothing is ticked for. */
export function blankQuestions(answers: number[][]): number[] {
  return answers.flatMap((a, i) => (a.length ? [] : [i]));
}
