import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { resolve, relative, isAbsolute, join, dirname } from "node:path";
import { execSync } from "node:child_process";
import { DATA_DIR } from "./store.js";

/**
 * Workspace isolation.
 *
 * Every project gets its own directory under data/workspaces/<projectId>.
 * The agent runs with `cwd` set to that directory, so all file tools (Read,
 * Write, Edit, Glob, Grep) are rooted there.
 *
 * Two layers of isolation:
 *  1. OS sandbox: on Linux with `bwrap` available, the agent's Bash tool is
 *     wrapped so the process can only see its own project dir (mirrors the
 *     XingfuAgent platform shown in the reference screenshots).
 *  2. Path guard: `assertInside()` rejects any tool input whose resolved path
 *     escapes the project root. This is the portable fallback used on macOS
 *     for the MVP demo, and a defence-in-depth check everywhere.
 */

export const WORKSPACES_DIR = resolve(DATA_DIR, "workspaces");

let _bwrap: boolean | null = null;
export function bwrapAvailable(): boolean {
  if (_bwrap !== null) return _bwrap;
  try {
    execSync("command -v bwrap", { stdio: "ignore" });
    _bwrap = process.platform === "linux";
  } catch {
    _bwrap = false;
  }
  return _bwrap;
}

export function isolationMode(): "bwrap" | "path-guard" {
  return bwrapAvailable() ? "bwrap" : "path-guard";
}

export function projectDir(projectId: string): string {
  const dir = resolve(WORKSPACES_DIR, projectId);
  if (!dir.startsWith(WORKSPACES_DIR)) {
    throw new Error("invalid project id");
  }
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

/** Throw if `target` resolves outside the project root. */
export function assertInside(projectId: string, target: string): string {
  const root = projectDir(projectId);
  const abs = isAbsolute(target) ? resolve(target) : resolve(root, target);
  const rel = relative(root, abs);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`path escapes workspace: ${target}`);
  }
  return abs;
}

export interface FileEntry {
  name: string;
  path: string; // relative to project root
  size: number;
  isDir: boolean;
  updatedAt: number;
}

export function listFiles(projectId: string): FileEntry[] {
  const root = projectDir(projectId);
  const out: FileEntry[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(".")) continue;
      const abs = join(dir, name);
      const st = statSync(abs);
      out.push({
        name,
        path: relative(root, abs),
        size: st.size,
        isDir: st.isDirectory(),
        updatedAt: st.mtimeMs,
      });
      if (st.isDirectory()) walk(abs);
    }
  };
  walk(root);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const TEXT_EXT = /\.(md|txt|json|csv|ya?ml|js|ts|tsx|py|html|css|log|xml|sh)$/i;

export function readFileSafe(projectId: string, relPath: string): {
  type: "text" | "binary";
  content?: string;
  size: number;
} {
  const abs = assertInside(projectId, relPath);
  const st = statSync(abs);
  if (TEXT_EXT.test(relPath) && st.size < 1_000_000) {
    return { type: "text", content: readFileSync(abs, "utf8"), size: st.size };
  }
  return { type: "binary", size: st.size };
}

/** Save uploaded bytes into the project workspace (path-guarded). */
export function saveUpload(projectId: string, filename: string, data: Buffer): FileEntry {
  // strip any directory components from the client-supplied name for safety
  const safeName = filename.replace(/[/\\]/g, "_").replace(/^\.+/, "") || "file";
  const abs = assertInside(projectId, safeName);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, data);
  const st = statSync(abs);
  return { name: safeName, path: safeName, size: st.size, isDir: false, updatedAt: st.mtimeMs };
}

export function deleteFile(projectId: string, relPath: string): void {
  const abs = assertInside(projectId, relPath);
  rmSync(abs, { recursive: true, force: true });
}

export function renameFile(projectId: string, from: string, to: string): FileEntry {
  const absFrom = assertInside(projectId, from);
  const safeTo = to.replace(/[/\\]/g, "_").replace(/^\.+/, "") || "file";
  const absTo = assertInside(projectId, safeTo);
  renameSync(absFrom, absTo);
  const st = statSync(absTo);
  return { name: safeTo, path: safeTo, size: st.size, isDir: st.isDirectory(), updatedAt: st.mtimeMs };
}

/**
 * Build the bwrap argv that confines a command to the project dir.
 * Only used when `bwrapAvailable()`. Returned as a shell-prefix string the
 * Bash tool can wrap commands with.
 */
export function bwrapPrefix(projectId: string): string {
  const dir = projectDir(projectId);
  return [
    "bwrap",
    "--die-with-parent",
    "--unshare-all",
    "--share-net",
    "--ro-bind /usr /usr",
    "--ro-bind /bin /bin",
    "--ro-bind /lib /lib",
    "--ro-bind /lib64 /lib64",
    "--proc /proc",
    "--dev /dev",
    "--tmpfs /tmp",
    `--bind ${dir} ${dir}`,
    `--chdir ${dir}`,
  ].join(" ");
}
