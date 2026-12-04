import type { Faction } from "./data.ts";

export const TILE = 16;
export const MW = 56;
export const MH = 40;

// 0 풀 1 길 2 물 3 나무 4 바위 5 진한 풀 6 진영 거점 바닥
export type TileKind = 0 | 1 | 2 | 3 | 4 | 5 | 6;
const SOLID = new Set<number>([2, 3, 4]);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Pos = { x: number; y: number };

export type World = {
  tiles: Uint8Array;
  spawn: Pos; // 내 진영 시작 위치
  camp: Pos; // 상대 진영 거점
  image: HTMLCanvasElement; // 미리 그려 둔 지형
  mini: HTMLCanvasElement; // 미니맵 배경
  solid(tx: number, ty: number): boolean;
  blocked(x: number, y: number): boolean;
};

const COLORS = {
  grass: ["#6fb352", "#68ab4c", "#74ba58"],
  dark: ["#5a9c43", "#549540", "#609f48"],
  path: ["#c9b27a", "#bfa66e", "#d1bb85"],
  water: ["#4a8fd0", "#5599d8", "#3f84c4"],
  hordeFloor: ["#9a6a52", "#8e5f48", "#a4745a"],
  allianceFloor: ["#b8b2a4", "#aca698", "#c2bcae"],
};

export function buildWorld(faction: Faction): World {
  const rnd = rng(20260412);
  const tiles = new Uint8Array(MW * MH);
  const at = (x: number, y: number) => y * MW + x;
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < MW && y < MH;

  // 진한 풀 얼룩
  for (let i = 0; i < 26; i++) {
    const cx = rnd() * MW, cy = rnd() * MH, r = 2 + rnd() * 4;
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) tiles[at(x, y)] = 5;
  }
  // 연못
  for (const [cx, cy, rx, ry] of [[20, 14, 4.5, 3], [38, 26, 5, 3.4], [12, 28, 3, 2.4]] as const) {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) tiles[at(x, y)] = 2;
  }
  // 나무 군락 / 바위
  for (let i = 0; i < 34; i++) {
    const cx = rnd() * MW, cy = rnd() * MH, n = 3 + Math.floor(rnd() * 6);
    for (let k = 0; k < n; k++) {
      const x = Math.round(cx + (rnd() - 0.5) * 5), y = Math.round(cy + (rnd() - 0.5) * 4);
      if (inb(x, y) && tiles[at(x, y)] !== 2) tiles[at(x, y)] = rnd() < 0.12 ? 4 : 3;
    }
  }
  // 가장자리는 나무 울타리
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (x < 1 || y < 1 || x >= MW - 1 || y >= MH - 1) tiles[at(x, y)] = 3;

  const west = faction === "alliance";
  const spawn: Pos = west ? { x: 7.5, y: 33.5 } : { x: 48.5, y: 33.5 };
  const camp: Pos = west ? { x: 47.5, y: 7.5 } : { x: 8.5, y: 7.5 };

  // 길: 시작 지점 → 상대 거점 (구불구불)
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const x = spawn.x + (camp.x - spawn.x) * k + Math.sin(k * Math.PI * 3) * 4;
    const y = spawn.y + (camp.y - spawn.y) * k + Math.cos(k * Math.PI * 2) * 2;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const tx = Math.round(x) + dx, ty = Math.round(y) + dy;
      if (inb(tx, ty) && tx > 0 && ty > 0 && tx < MW - 1 && ty < MH - 1 && Math.abs(dx) + Math.abs(dy) < 2) tiles[at(tx, ty)] = 1;
    }
  }
  // 거점 바닥: 시작 지점은 내 진영, 상대 거점은 상대 진영 느낌
  const plaza = (c: Pos, r: number) => {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if ((x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2 < r * r) tiles[at(x, y)] = 6;
  };
  plaza(spawn, 4.5);
  plaza(camp, 5.5);

  const solid = (tx: number, ty: number) => !inb(tx, ty) || SOLID.has(tiles[at(tx, ty)]);
  const blocked = (x: number, y: number) => {
    const m = 0.28;
    return solid(Math.floor(x - m), Math.floor(y - m)) || solid(Math.floor(x + m), Math.floor(y - m)) ||
      solid(Math.floor(x - m), Math.floor(y + m)) || solid(Math.floor(x + m), Math.floor(y + m));
  };

  const hash = (x: number, y: number, s = 0) => {
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // ---- 지형 그림 (한 번만)
  const image = document.createElement("canvas");
  image.width = MW * TILE;
  image.height = MH * TILE;
  const g = image.getContext("2d")!;
  const pick = (a: string[], x: number, y: number) => a[Math.floor(hash(x, y) * a.length)];
  const floorOf = (x: number, y: number) => {
    const d = (a: Pos) => (x + 0.5 - a.x) ** 2 + (y + 0.5 - a.y) ** 2;
    const mine = d(spawn) < d(camp);
    const myFaction = faction;
    const faction2: Faction = mine ? myFaction : myFaction === "alliance" ? "horde" : "alliance";
    return faction2 === "horde" ? COLORS.hordeFloor : COLORS.allianceFloor;
  };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = tiles[at(x, y)];
    const base = t === 1 ? COLORS.path : t === 2 ? COLORS.water : t === 5 ? COLORS.dark : t === 6 ? floorOf(x, y) : COLORS.grass;
    g.fillStyle = pick(base, x, y);
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
    // 점 무늬
    for (let k = 0; k < 4; k++) {
      const px = x * TILE + Math.floor(hash(x, y, k + 1) * 14) + 1;
      const py = y * TILE + Math.floor(hash(x, y, k + 9) * 14) + 1;
      g.fillStyle = t === 2 ? "rgba(255,255,255,0.22)" : t === 1 || t === 6 ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.09)";
      g.fillRect(px, py, t === 2 ? 3 : 1, 1);
    }
    if ((t === 0 || t === 5) && hash(x, y, 40) < 0.07) {
      const px = x * TILE + 4 + Math.floor(hash(x, y, 41) * 8), py = y * TILE + 4 + Math.floor(hash(x, y, 42) * 8);
      g.fillStyle = ["#ffe66a", "#ff9ec4", "#ffffff"][Math.floor(hash(x, y, 43) * 3)];
      g.fillRect(px, py, 2, 2);
    }
  }
  // 물가
  g.fillStyle = "rgba(255,255,255,0.35)";
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (tiles[at(x, y)] !== 2) continue;
    if (inb(x, y - 1) && tiles[at(x, y - 1)] !== 2) g.fillRect(x * TILE, y * TILE, TILE, 2);
  }
  // 나무와 바위는 위쪽 줄부터 겹쳐 그립니다.
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const t = tiles[at(x, y)];
    const px = x * TILE, py = y * TILE;
    if (t === 3) {
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(px + 2, py + 12, 12, 3);
      g.fillStyle = "#6b4a2b";
      g.fillRect(px + 6, py + 8, 4, 7);
      const c1 = hash(x, y, 7) < 0.5 ? "#2f7d3a" : "#2a7035";
      g.fillStyle = c1;
      g.fillRect(px + 1, py - 2, 14, 11);
      g.fillRect(px + 3, py - 5, 10, 4);
      g.fillStyle = "#3f9a4a";
      g.fillRect(px + 3, py - 3, 6, 4);
      g.fillStyle = "#235c2c";
      g.fillRect(px + 9, py + 3, 6, 5);
    } else if (t === 4) {
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(px + 1, py + 12, 14, 3);
      g.fillStyle = "#8d939c";
      g.fillRect(px + 2, py + 3, 12, 10);
      g.fillStyle = "#a9afb8";
      g.fillRect(px + 3, py + 3, 7, 4);
      g.fillStyle = "#6f757e";
      g.fillRect(px + 9, py + 8, 5, 5);
    }
  }
  // 진영 상징물: 시작 지점(내 진영) / 상대 거점
  const drawCamp = (c: Pos, f: Faction) => {
    const cx = c.x * TILE, cy = c.y * TILE;
    const cloth = f === "horde" ? "#a8362e" : "#3b6fd0";
    const dark = f === "horde" ? "#7a2620" : "#2f58a8";
    for (const [dx, dy] of [[-34, -26], [34, -22], [-6, -40]]) {
      const x = cx + dx, y = cy + dy;
      g.fillStyle = "rgba(0,0,0,0.2)";
      g.fillRect(x - 14, y + 10, 28, 4);
      g.fillStyle = cloth;
      g.beginPath(); g.moveTo(x - 14, y + 12); g.lineTo(x, y - 14); g.lineTo(x + 14, y + 12); g.closePath(); g.fill();
      g.fillStyle = dark;
      g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 14, y + 12); g.lineTo(x + 3, y + 12); g.closePath(); g.fill();
      g.fillStyle = "#2a1e1a";
      g.fillRect(x - 3, y + 3, 6, 9);
    }
    g.fillStyle = "#4a3426";
    g.fillRect(cx - 1, cy - 30, 2, 30);
    g.fillStyle = cloth;
    g.fillRect(cx + 1, cy - 30, 12, 9);
    g.fillStyle = f === "horde" ? "#1c1c22" : "#e8c85a";
    g.fillRect(cx + 4, cy - 27, 5, 3);
  };
  drawCamp(spawn, faction);
  drawCamp(camp, faction === "alliance" ? "horde" : "alliance");

  // ---- 미니맵 배경 (타일 하나 = 2px)
  const mini = document.createElement("canvas");
  mini.width = MW * 2;
  mini.height = MH * 2;
  const m = mini.getContext("2d")!;
  const mc = ["#6fb352", "#c9b27a", "#4a8fd0", "#2f7d3a", "#8d939c", "#5a9c43", "#9a8a78"];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    m.fillStyle = mc[tiles[at(x, y)]];
    m.fillRect(x * 2, y * 2, 2, 2);
  }

  return { tiles, spawn, camp, image, mini, solid, blocked };
}
