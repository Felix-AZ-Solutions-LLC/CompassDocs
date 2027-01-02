// The release check's one answer, and what each line of RELEASE-TESTING.md was checked by.
//
//   node test/release/answer.mjs tested    true when this commit's code is exactly what its pull request tested
//   node test/release/answer.mjs answer    the summary; fails unless ready
//
// Runs in release-check.yml. The list says, in its last column, what checks a line:
//   "Every time"                      the tests of every pull request (e2e)
//   "Release check: Fresh install"    the jobs of this workflow with that name
//   "After publishing: Fresh install" the same, in the round on the published download
//   anything else                     nothing by machine; it is named, and doesn't hold a release up

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const gh = (path, ...more) => JSON.parse(execFileSync("gh", ["api", path, ...more], { encoding: "utf8" }));
const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = process.env;

/** The pull request this commit came from: its tests, and whether they ran on the same files. */
function pullRequest() {
  const pr = gh(`repos/${repo}/commits/${sha}/pulls`).find((p) => p.merge_commit_sha === sha);
  if (!pr) return { number: null, same: false, passed: false };
  const tree = (c) => gh(`repos/${repo}/git/commits/${c}`).tree.sha;
  const runs = gh(`repos/${repo}/commits/${pr.head.sha}/check-runs?check_name=e2e`).check_runs;
  return { number: pr.number, same: tree(sha) === tree(pr.head.sha), passed: runs[0]?.conclusion === "success" };
}

/** [{ id, what, by }] from the list's tables. */
export function lines(text = readFileSync("RELEASE-TESTING.md", "utf8")) {
  return [...text.matchAll(/^\| (\d+\.\d+) \| (.+?) \| (.+?) \|$/gm)].map(([, id, what, by]) => ({ id, what, by }));
}

/** ok, failed, unchecked, or checked in another round, for one line, from the run's jobs ([{ name, conclusion }]). */
export function verdict(by, { jobs, round, everyTime }) {
  if (by.startsWith("Every time")) return everyTime ? "ok" : "failed";
  const named = by.match(/^(Release check|After publishing): ([^.]+)/);
  if (!named) return "unchecked";
  if ((named[1] === "After publishing") !== (round === "published")) return round === "published" ? "before" : "after";
  const mine = jobs.filter((j) => j.name.split(" / ").some((part) => part.startsWith(named[2].trim())));
  const ran = mine.filter((j) => j.conclusion !== "skipped");
  // After publishing, the website is looked at once, with the standard edition.
  if (!ran.length && mine.length && round === "published") return "other";
  return ran.length && ran.every((j) => j.conclusion === "success") ? "ok" : "failed";
}

const [step] = process.argv.slice(2);
if (step === "tested") {
  const pr = pullRequest();
  console.log(pr.same && pr.passed);
} else if (step === "answer") {
  const { ROUND: round, EDITION: edition, RESULTS, GITHUB_RUN_ID: run, GITHUB_STEP_SUMMARY: summary } = process.env;
  const results = JSON.parse(RESULTS);
  const jobs = gh(`repos/${repo}/actions/runs/${run}/jobs?per_page=100`).jobs;
  const wrong = Object.entries(results).filter(([, r]) => !["success", "skipped"].includes(r.result)).map(([name]) => name);
  const everyTime = round !== "candidate" || results.everything?.result === "success" || results.plan.outputs.tested === "true";
  const judged = lines().map((l) => ({ ...l, verdict: verdict(l.by, { jobs, round, everyTime }) }));
  const of = (v) => judged.filter((l) => l.verdict === v);
  // A pull request changes the check itself: it runs part of the jobs, and only those count.
  const ready = !wrong.length && (round === "pull-request" || !of("failed").length);
  const what = round === "published" ? `the published ${edition} download` : round === "candidate" ? "this build" : "this pull request's build";
  const mark = { ok: "✅", failed: "❌", unchecked: "➖ not checked by machine", before: "checked before the release", after: "checked after publishing", other: "checked with the standard edition" };
  const text = [
    `# ${ready ? "Ready" : "Not ready"}: ${what}`,
    "",
    ready ? `${of("ok").length} lines of the list passed.` : `Failed: ${[...new Set([...wrong, ...of("failed").map((l) => `${l.id} ${l.what}`)])].join("; ")}.`,
    of("unchecked").length ? `${of("unchecked").length} lines are not checked by machine yet: ${of("unchecked").map((l) => l.id).join(", ")}.` : "",
    "",
    "| | Has to work | |",
    "|---|---|---|",
    ...judged.map((l) => `| ${l.id} | ${l.what} | ${mark[l.verdict]} |`),
  ].join("\n");
  console.log(text);
  if (summary) appendFileSync(summary, text + "\n");
  if (!ready) {
    console.log(`::error::Not ready: ${wrong.join(", ") || of("failed").map((l) => l.id).join(", ")}`);
    process.exit(1);
  }
}
