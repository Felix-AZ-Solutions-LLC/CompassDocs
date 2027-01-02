// The parts of an update check that need to be signed in, or to compare.
//
//   workspace.mjs backup  <address> <user> <password>           makes one; its name is the last line
//   workspace.mjs restore <address> <user> <password> <backup>
//   workspace.mjs work    <address> <user> <password>           reads, searches, writes, attaches
//   workspace.mjs same    <before.json> <after.json>            what test/sample/counts.ts said, twice

import { readFileSync } from "node:fs";
import { must, person } from "./client.mjs";

const [what, ...args] = process.argv.slice(2);

if (what === "same") {
  const [before, after] = args.map((f) => JSON.parse(readFileSync(f, "utf8")));
  const differ = [];
  const walk = (a, b, at) => {
    if (a && typeof a === "object") for (const k of new Set([...Object.keys(a), ...Object.keys(b ?? {})])) walk(a[k], b?.[k], at ? `${at}.${k}` : k);
    else if (a !== b) differ.push(`${at}: ${a} before, ${b} after`);
  };
  walk(before, after, "");
  if (differ.length) {
    console.log(`::error::Not everything is the same: ${differ.slice(0, 12).join("; ")}`);
    process.exit(1);
  }
  console.log("✓ Nothing was lost or changed: every count and every content check is the same");
} else {
  const [base, username, password, name] = args;
  const me = await person(base, username, password);
  if (what === "backup") {
    const r = await me.call("POST", "/api/backups");
    must(r.status === 200, "The backup is made", r);
    console.log(r.body.backup.name);
  } else if (what === "restore") {
    const r = await me.call("POST", `/api/backups/${encodeURIComponent(name)}/restore`);
    must(r.status === 200, "The backup is restored", r);
    must((await fetch(`${base}/readyz`)).status === 200, "The server is ready without a restart");
  } else if (what === "work") {
    const found = await me.call("GET", "/api/search?q=policy");
    must(found.status === 200 && found.body.hits?.length > 0, "Search finds documents", found);
    const made = await me.call("POST", "/api/documents", { title: "Written by the check", content: "Hello.", status: "draft" });
    must(made.status === 201, "A new document is saved", made);
    const id = made.body.doc.id;
    const form = new FormData();
    form.set("file", new File(["a,b\n1,2\n"], "numbers.csv"));
    const file = await me.call("POST", `/api/documents/${id}/attachments`, form);
    must(file.status === 200, "A file is attached", file);
    const back = await me.call("GET", file.body.attachment.url);
    must(back.status === 200 && String(back.body).startsWith("a,b"), "The file comes back as it went in", back);
    // Gone again, so the counts of the company stay what they were.
    must((await me.call("DELETE", `/api/documents/${id}`)).status === 200, "The document is deleted");
    await me.call("DELETE", `/api/trash/${id}`);
  }
}
