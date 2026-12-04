// A string as a regular expression that matches exactly it: every character
// with a meaning in a pattern is escaped, the backslash included (escaping
// only the dots leaves the rest live). No imports, so a file that sets its
// environment and stubs before requiring the app's modules can import it at
// the top.
export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
