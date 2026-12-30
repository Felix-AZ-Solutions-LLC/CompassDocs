// Chrome 140 on Windows, from what a browser says of itself (1.31.0): in reports, for the person's own page too.

/** A browser and its system, from what it says of itself. */
export function browserOf(ua: string): string {
  const browser = /Edg(?:e|A|iOS)?\/(\d+)/.exec(ua) ?? /(?:Firefox|FxiOS)\/(\d+)/.exec(ua) ?? /(?:Chrome|CriOS)\/(\d+)/.exec(ua) ?? /Version\/(\d+)[.\d]* (?:Mobile\/\w+ )?Safari/.exec(ua);
  const name = /Edg/.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Other";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "other";
  return `${name}${browser ? ` ${browser[1]}` : ""} on ${os}`;
}
