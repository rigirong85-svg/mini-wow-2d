export type Faction = "alliance" | "horde";
export type Race = "human" | "orc";

export const FACTIONS: Record<Faction, { name: string; race: Race; raceName: string }> = {
  alliance: { name: "얼라이언스", race: "human", raceName: "인간" },
  horde: { name: "호드", race: "orc", raceName: "오크" },
};

export const MAX_CHARACTERS = 5;

export type Character = {
  id: string;
  name: string;
  faction: Faction;
  race: Race;
  level: number;
  createdAt: number;
};

/** 이름 추천용 (직접 지은 이름들) */
export const NAME_POOL: Record<Race, string[]> = {
  human: ["아서", "엘리아", "로이드", "세린", "카이엘", "리안", "이본", "테오", "미렌", "알브레드"],
  orc: ["그롬", "투르칸", "바르가", "크락", "드로크", "우르사", "고르쉬", "무그라", "자르크", "헬가"],
};

const NAME_RE = /^[가-힣a-zA-Z0-9]+$/;

/** 이름이 올바르면 null, 아니면 이유를 돌려줍니다. */
export function validateName(raw: string, existing: Character[]): string | null {
  const name = raw.trim();
  if (name.length === 0) return "이름을 입력해 주세요.";
  if (name.length < 2) return "이름은 2글자 이상이어야 해요.";
  if (name.length > 10) return "이름은 10글자까지예요.";
  if (!NAME_RE.test(name)) return "한글, 영문, 숫자만 쓸 수 있어요 (공백·특수문자 불가).";
  if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) return "이미 있는 이름이에요.";
  return null;
}
