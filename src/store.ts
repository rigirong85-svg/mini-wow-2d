import { FACTIONS, type Character, type Faction } from "./data.ts";

const KEY = "mini-wow-2d:characters:v1";
const LAST_KEY = "mini-wow-2d:last:v1";

/** 저장된 값이 깨져 있어도 안전하게 읽습니다. */
export function loadCharacters(): Character[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (c): c is Character =>
        typeof c?.id === "string" &&
        typeof c?.name === "string" &&
        (c?.faction === "alliance" || c?.faction === "horde") &&
        typeof c?.level === "number",
    );
  } catch {
    return [];
  }
}

function write(list: Character[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 저장 실패는 무시합니다 (이번 접속에서만 유지).
  }
}

export function addCharacter(list: Character[], name: string, faction: Faction): Character[] {
  const c: Character = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    faction,
    race: FACTIONS[faction].race,
    level: 1,
    createdAt: Date.now(),
  };
  const next = [...list, c];
  write(next);
  return next;
}

export function removeCharacter(list: Character[], id: string): Character[] {
  try { localStorage.removeItem(saveKey(id)); } catch { /* ignore */ }
  const next = list.filter((c) => c.id !== id);
  write(next);
  return next;
}

export function lastSelected(): string | null {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

export function setLastSelected(id: string) {
  try {
    localStorage.setItem(LAST_KEY, id);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------- 캐릭터별 진행 저장

export type SaveData = {
  level: number;
  xp: number;
  gold: number;
  quest: number;
  progress: number;
  introSeen: boolean;
};

export const NEW_SAVE: SaveData = { level: 1, xp: 0, gold: 0, quest: 0, progress: 0, introSeen: false };
const saveKey = (id: string) => `mini-wow-2d:save:${id}`;

export function loadSave(id: string): SaveData {
  try {
    const raw = localStorage.getItem(saveKey(id));
    if (!raw) return { ...NEW_SAVE };
    const d = JSON.parse(raw) as Partial<SaveData>;
    const num = (v: unknown, def: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : def);
    return {
      level: Math.max(1, num(d.level, 1)),
      xp: num(d.xp, 0),
      gold: num(d.gold, 0),
      quest: num(d.quest, 0),
      progress: num(d.progress, 0),
      introSeen: d.introSeen === true,
    };
  } catch {
    return { ...NEW_SAVE };
  }
}

export function writeSave(id: string, data: SaveData) {
  try {
    localStorage.setItem(saveKey(id), JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** 캐릭터 선택 화면에 보일 레벨을 갱신합니다. */
export function setCharacterLevel(list: Character[], id: string, level: number): Character[] {
  const next = list.map((c) => (c.id === id ? { ...c, level } : c));
  write(next);
  return next;
}
