import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  User,
  Project,
  Conversation,
  Message,
  Skill,
  ModelOption,
} from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = resolve(__dirname, "../data");
const DB_FILE = resolve(DATA_DIR, "db.json");

export const MODELS: ModelOption[] = [
  { id: "claude-opus-4-7", label: "Opus", description: "最强能力，复杂分析任务" },
  { id: "claude-sonnet-4-6", label: "Sonnet", description: "速度与质量平衡，默认推荐" },
  { id: "claude-haiku-4-5-20251001", label: "Haiku", description: "轻量快速，简单问答" },
];

interface DB {
  users: User[];
  projects: Project[];
  conversations: Conversation[];
  messages: Message[];
  skills: Skill[];
}

const empty: DB = {
  users: [],
  projects: [],
  conversations: [],
  messages: [],
  skills: [],
};

let db: DB = empty;

export function loadDB(): DB {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  if (existsSync(DB_FILE)) {
    db = JSON.parse(readFileSync(DB_FILE, "utf8"));
  } else {
    db = structuredClone(empty);
    persist();
  }
  return db;
}

export function persist(): void {
  if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

export function getDB(): DB {
  return db;
}

// load on import
loadDB();
