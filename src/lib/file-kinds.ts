// What a file is, from its name (1.29.1, lib/file-intake): which names are
// text the connector may write itself, the language of a code block made from
// one, and the type its attachment row records. Pure, client-safe.
//
// The recorded type never decides whether a browser runs a file: only the
// four picture types (by their bytes) and four video types are ever served
// inline (lib/uploads); everything else, HTML and SVG included, is sent as a
// download of type application/octet-stream.

/** Extension → code block language. "" is a plain block. */
const LANGUAGE: Readonly<Record<string, string>> = {
  ".sh": "bash", ".bash": "bash", ".zsh": "zsh", ".fish": "bash", ".command": "bash",
  ".ps1": "powershell", ".psm1": "powershell", ".psd1": "powershell", ".bat": "cmd", ".cmd": "cmd", ".vbs": "vbscript", ".reg": "ini",
  ".py": "python", ".rb": "ruby", ".pl": "perl", ".php": "php", ".lua": "lua", ".r": "r", ".go": "go", ".rs": "rust",
  ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".jsx": "jsx", ".ts": "typescript", ".tsx": "tsx",
  ".java": "java", ".kt": "kotlin", ".kts": "kotlin", ".scala": "scala", ".swift": "swift", ".dart": "dart", ".gradle": "groovy", ".groovy": "groovy",
  ".c": "c", ".h": "c", ".cc": "cpp", ".cpp": "cpp", ".hpp": "cpp", ".cs": "csharp", ".fs": "fsharp", ".vb": "vbnet",
  ".sql": "sql", ".graphql": "graphql", ".gql": "graphql", ".proto": "protobuf",
  ".json": "json", ".jsonl": "json", ".jsonc": "json", ".ipynb": "json", ".har": "json", ".geojson": "json",
  ".yaml": "yaml", ".yml": "yaml", ".toml": "toml", ".ini": "ini", ".cfg": "ini", ".conf": "ini", ".properties": "ini", ".env": "ini", ".editorconfig": "ini",
  ".xml": "xml", ".xsd": "xml", ".xsl": "xml", ".plist": "xml", ".config": "xml", ".csproj": "xml", ".drawio": "xml", ".svg": "xml",
  ".html": "html", ".htm": "html", ".vue": "html", ".css": "css", ".scss": "css", ".less": "css",
  ".md": "md", ".markdown": "md", ".mdx": "md", ".rst": "", ".tex": "latex",
  ".tf": "hcl", ".tfvars": "hcl", ".hcl": "hcl", ".bicep": "bicep", ".nix": "nix", ".dockerfile": "dockerfile",
  ".diff": "diff", ".patch": "diff",
  ".mmd": "mermaid", ".mermaid": "mermaid", ".puml": "plantuml", ".plantuml": "plantuml",
  ".csv": "csv", ".tsv": "tsv", ".txt": "", ".log": "", ".text": "", ".ics": "", ".vcf": "", ".srt": "", ".vtt": "", ".pem": "", ".crt": "", ".pub": "",
};

/** Whole names that say what they are without an extension. */
const NAMED: Readonly<Record<string, string>> = {
  dockerfile: "dockerfile", containerfile: "dockerfile", makefile: "makefile", caddyfile: "", jenkinsfile: "groovy", vagrantfile: "ruby", gemfile: "ruby",
  procfile: "", license: "", readme: "", changelog: "", ".env": "ini", ".gitignore": "", ".dockerignore": "", ".npmrc": "ini", ".bashrc": "bash", ".zshrc": "zsh", ".profile": "bash",
};

/** Files that are never text: refused when their content arrives as text (it could only be made up). */
const BINARY = new Set(
  (".pdf .doc .docx .xls .xlsx .xlsm .ppt .pptx .odt .ods .odp .msg .one .vsdx .pages .numbers .key .epub " +
    ".zip .gz .tgz .tar .7z .rar .bz2 .xz .jar .war .iso .dmg .pkg .deb .rpm .apk .msi .exe .dll .so .dylib .bin .class .wasm .pyc " +
    ".png .jpg .jpeg .jfif .gif .webp .heic .heif .bmp .tif .tiff .ico .avif .psd .ai .sketch .fig " +
    ".mp4 .mov .webm .mkv .avi .mp3 .m4a .wav .ogg .flac .woff .woff2 .ttf .otf .eot .sqlite .db .parquet .pfx .p12 .der").split(" ")
);

/** Recorded types beyond the desk's own list (lib/helpdesk/attachments HD_FILE_TYPES). */
const MIME: Readonly<Record<string, string>> = {
  ".pdf": "application/pdf", ".doc": "application/msword", ".xls": "application/vnd.ms-excel", ".ppt": "application/vnd.ms-powerpoint",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".odt": "application/vnd.oasis.opendocument.text", ".ods": "application/vnd.oasis.opendocument.spreadsheet", ".odp": "application/vnd.oasis.opendocument.presentation",
  ".zip": "application/zip", ".gz": "application/gzip", ".tgz": "application/gzip", ".tar": "application/x-tar", ".7z": "application/x-7z-compressed",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav",
  ".json": "application/json", ".csv": "text/csv", ".html": "text/html", ".htm": "text/html", ".svg": "image/svg+xml", ".xml": "application/xml",
};

/** The four picture types a page shows; a file with one of these names must be one. */
const PICTURE = new Set([".png", ".jpg", ".jpeg", ".jfif", ".gif", ".webp"]);

export function extOf(filename: string): string {
  const m = /[^./\\](\.[a-z0-9]{1,12})$/i.exec(filename);
  return m ? m[1].toLowerCase() : "";
}

export const isBinaryName = (filename: string) => BINARY.has(extOf(filename));
export const isPictureName = (filename: string) => PICTURE.has(extOf(filename));

/** The code block language for a file; "" when a plain block is right, null when its name doesn't say it is text. */
export function codeLanguage(filename: string): string | null {
  const base = (filename.split(/[\\/]/).pop() ?? "").toLowerCase();
  if (Object.hasOwn(NAMED, base)) return NAMED[base];
  const ext = extOf(base);
  return Object.hasOwn(LANGUAGE, ext) ? LANGUAGE[ext] : null;
}

/** What an attachment row records as the type of a file that isn't one of the four pictures. */
export function recordedType(filename: string): string {
  const known = MIME[extOf(filename)];
  if (known) return known;
  return codeLanguage(filename) !== null ? "text/plain" : "application/octet-stream";
}

export const isVideoName = (filename: string) => recordedType(filename).startsWith("video/");

/** The text of a file, or null when it isn't text (not UTF-8, or it holds NUL bytes). */
export function asText(buf: Buffer): string | null {
  if (buf.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}

/** A fenced code block that its own content can't close: the fence is longer than any run of backticks inside. */
export function fenced(text: string, language: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n${fence}`;
}

/**
 * A curl command that uploads `filename` from the folder it is run in. The
 * name came from an assistant, so it goes into the command only when it is
 * plain letters, digits, spaces, dots, dashes and underscores; anything else
 * becomes a placeholder to fill in, never something a shell could run.
 */
export function uploadCommand(url: string, token: string, filename: string): string {
  const safe = /^[A-Za-z0-9_][A-Za-z0-9_ .-]*$/.test(filename) ? filename : "PATH_TO_THE_FILE";
  return `curl -sS --fail-with-body -T "${safe}" -H "Authorization: Bearer ${token}" "${url}"`;
}
