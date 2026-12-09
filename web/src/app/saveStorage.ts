import { EndingId, Role } from '../core/contracts';
import { validateSetup, type MatchSetup } from '../core/state/matchSetup';
import type { PlayerIntent } from '../core/authority/types';

/** 本地模式。 */
export type PlayMode = 'solo_ai' | 'hotseat';

/** 游玩入口：单人剧情舞台 / 原工作台与热座。 */
export type ExperienceMode = 'story' | 'workbench';

/** 意图日志中的一条：advanceMs 单独出现表示推进权威时钟；否则为意图提交。 */
export interface IntentLogEntry {
  playerId: number | null;
  intent: PlayerIntent | null;
  advanceMs?: number;
}

/** 自动存档（种子 + 意图日志重放）。 */
export interface SaveData {
  schemaVersion: 1;
  savedAt: string;
  playMode: PlayMode;
  humanRoles: Role[];
  setup: MatchSetup;
  intentLog: IntentLogEntry[];
  /** 该局结局是否已计入图鉴（防止刷新后重复计数）。 */
  endingRecorded?: boolean;
  /** 游玩入口；旧存档缺省按 'workbench' 处理。 */
  experienceMode?: ExperienceMode;
}

/** 单个结局的收集记录。 */
export interface EndingRecord {
  count: number;
  firstUnlockedAt: string;
  bestScore: number;
}

export type EndingsBook = Record<string, EndingRecord>;

const AUTOSAVE_KEY = 'afyg_web_autosave_v1';
const ENDINGS_KEY = 'afyg_web_endings_v1';

export function loadAutosave(): SaveData | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw === null) {
      return null;
    }
    return parseSave(raw);
  } catch {
    return null;
  }
}

export function writeAutosave(data: SaveData): boolean {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    // 容量不足或隐私模式时静默降级。
    return false;
  }
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // 忽略。
  }
}

export function hasAutosave(): boolean {
  return loadAutosave() !== null;
}

export function loadEndings(): EndingsBook {
  try {
    const raw = localStorage.getItem(ENDINGS_KEY);
    if (raw === null) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') {
      return {};
    }
    const book: EndingsBook = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === null || typeof value !== 'object') {
        continue;
      }
      const record = value as Record<string, unknown>;
      if (typeof record.count !== 'number' || typeof record.firstUnlockedAt !== 'string') {
        continue;
      }
      book[key] = {
        count: record.count,
        firstUnlockedAt: record.firstUnlockedAt,
        bestScore: typeof record.bestScore === 'number' ? record.bestScore : 0,
      };
    }
    return book;
  } catch {
    return {};
  }
}

/** 记录一次达成；返回更新后的图鉴。 */
export function recordEnding(endingId: EndingId, score: number): EndingsBook {
  const book = loadEndings();
  const key = EndingId[endingId];
  const existing = book[key];
  const now = new Date().toISOString();
  book[key] = existing === undefined
    ? { count: 1, firstUnlockedAt: now, bestScore: score }
    : { count: existing.count + 1, firstUnlockedAt: existing.firstUnlockedAt, bestScore: Math.max(existing.bestScore, score) };
  try {
    localStorage.setItem(ENDINGS_KEY, JSON.stringify(book));
  } catch {
    // 忽略。
  }
  return book;
}

export function unlockedEndingCount(): number {
  return Object.keys(loadEndings()).length;
}

/** 导出存档为 JSON 文本。 */
export function exportSaveText(): string | null {
  const save = loadAutosave();
  return save === null ? null : JSON.stringify(save, null, 2);
}

/** 从 JSON 文本导入存档；格式或可恢复性校验失败返回 null 且不覆盖现有存档。 */
export function importSaveText(text: string): SaveData | null {
  const parsed = parseSave(text);
  if (parsed === null) {
    return null;
  }
  // 先确认能真正写入，再把旧存档替换掉；写失败时保留原存档并让界面知道导入失败。
  if (!writeAutosave(parsed)) {
    return null;
  }
  return parsed;
}

function parseSave(raw: string): SaveData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object') {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== 1) {
    return null;
  }
  if (record.playMode !== 'solo_ai' && record.playMode !== 'hotseat') {
    return null;
  }
  if (!Array.isArray(record.humanRoles) || !Array.isArray(record.intentLog)) {
    return null;
  }
  const humanRoles: Role[] = [];
  for (const item of record.humanRoles) {
    if (item === Role.Parent || item === Role.Child || item === Role.Teacher) {
      humanRoles.push(item);
    }
  }
  const setup = record.setup as MatchSetup | undefined;
  if (
    setup === undefined ||
    setup === null ||
    typeof setup.mode !== 'number' ||
    typeof setup.seed !== 'number' ||
    !Array.isArray(setup.players)
  ) {
    return null;
  }
  // 空玩家列表或家庭结构不完整时无法恢复，直接判为坏存档。
  try {
    validateSetup(setup);
  } catch {
    return null;
  }
  if (humanRoles.length === 0 || !humanRoles.every((role) => setup.players.some((player) => player.role === role))) {
    return null;
  }
  const intentLog: IntentLogEntry[] = [];
  for (const item of record.intentLog) {
    if (item === null || typeof item !== 'object') {
      continue;
    }
    const entry = item as Record<string, unknown>;
    const playerId = typeof entry.playerId === 'number' ? entry.playerId : null;
    const intent = entry.intent !== null && typeof entry.intent === 'object' ? (entry.intent as PlayerIntent) : null;
    const advanceMs = typeof entry.advanceMs === 'number' ? entry.advanceMs : undefined;
    if (intent === null && advanceMs === undefined) {
      continue;
    }
    intentLog.push({ playerId, intent, ...(advanceMs === undefined ? {} : { advanceMs }) });
  }
  return {
    schemaVersion: 1,
    savedAt: typeof record.savedAt === 'string' ? record.savedAt : new Date().toISOString(),
    playMode: record.playMode,
    humanRoles,
    setup,
    intentLog,
    endingRecorded: record.endingRecorded === true,
    experienceMode: record.experienceMode === 'story' ? 'story' : 'workbench',
  };
}
