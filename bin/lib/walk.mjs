/**
 * Shared filesystem + path helpers for the ai-team kit.
 * Pure Node stdlib; no dependencies required so the kit runs on any project.
 */
import fs from "node:fs";
import path from "node:path";

/** Directories that never contain first-party source worth indexing. */
export const DEFAULT_SKIP_DIRS = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  ".venv",
  "venv",
  "env",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  ".mypy_cache",
  ".idea",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".turbo",
  ".cache",
  ".gradle",
  ".tox",
  "target",
  "vendor",
  "obj",
  "logs",
  ".ai-team",
]);

/** Lockfiles / generated dumps: present on disk, useless as knowledge evidence. */
export const DEFAULT_SKIP_FILE_RE =
  /^(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|uv\.lock|poetry\.lock|Pipfile\.lock|Cargo\.lock|composer\.lock|go\.sum|repomix-output\.xml|\.secrets\.baseline)$/;

/** Normalize to posix separators so generated docs stay portable across OSes. */
export function toPosix(p) {
  return p.split(path.sep).join("/");
}

/**
 * Recursively list files under `root`.
 * Skips symlinks (avoids cycles) and generated directories.
 * @returns {{ files: Array<{path: string, size: number}>, truncated: boolean, skipped: string[] }}
 */
export function walk(root, options = {}) {
  const maxFiles = options.maxFiles ?? 400_000;
  const skipDirs = options.skipDirs ?? DEFAULT_SKIP_DIRS;
  const skipFileRe = options.skipFileRe ?? DEFAULT_SKIP_FILE_RE;

  const files = [];
  const skipped = [];
  const stack = [root];
  let truncated = false;

  while (stack.length) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) {
          skipped.push(toPosix(path.relative(root, abs)));
          continue;
        }
        stack.push(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      if (skipFileRe.test(entry.name)) continue;
      if (files.length >= maxFiles) {
        truncated = true;
        break;
      }
      let size = 0;
      try {
        size = fs.statSync(abs).size;
      } catch {
        continue;
      }
      files.push({ path: toPosix(path.relative(root, abs)), size });
    }
    if (truncated) break;
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, truncated, skipped };
}

const BINARY_EXT_RE =
  /\.(png|jpe?g|gif|webp|ico|svgz|pdf|zip|gz|7z|tar|woff2?|ttf|otf|eot|mp4|mp3|wav|so|dll|exe|pyd|pyc|bin|class|jar)$/i;

/** True when the file is small enough and looks like text. */
export function isReadableText(file, maxBytes = 512_000) {
  if (file.size > maxBytes) return false;
  return !BINARY_EXT_RE.test(file.path);
}

/** Read a file, returning "" instead of throwing. */
export function readText(absPath) {
  try {
    return fs.readFileSync(absPath, "utf8");
  } catch {
    return "";
  }
}

/** Count lines without duplicating the string. */
export function countLines(text) {
  if (!text) return 0;
  let n = 1;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) n += 1;
  }
  return n;
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function writeJson(absPath, value) {
  ensureDir(path.dirname(absPath));
  fs.writeFileSync(absPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

/** Minimal argv parser: supports `--key value`, `--flag`, and `--key=value`. */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      out._.push(arg);
      continue;
    }
    const body = arg.slice(2);
    const eq = body.indexOf("=");
    if (eq !== -1) {
      out[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[body] = next;
      i += 1;
    } else {
      out[body] = true;
    }
  }
  return out;
}
