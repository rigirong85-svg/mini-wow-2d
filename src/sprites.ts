import type { Race } from "./data.ts";

/** 48x64 도트 캐릭터. 이미지 파일 없이 사각형만으로 그립니다. */
export const SPRITE_W = 48;
export const SPRITE_H = 64;

type Rect = [number, number, number, number, string];

const HUMAN: Rect[] = [
  // 방패(왼손)
  [2, 28, 10, 15, "#8a6a2a"], [3, 29, 8, 13, "#d4b25a"], [5, 32, 4, 7, "#3b6fd0"],
  // 다리, 장화
  [16, 41, 7, 15, "#4a3a2c"], [25, 41, 7, 15, "#4a3a2c"], [15, 56, 9, 5, "#2e2118"], [24, 56, 9, 5, "#2e2118"],
  // 몸통
  [14, 24, 20, 18, "#3b6fd0"], [14, 24, 20, 3, "#2f58a8"], [20, 24, 8, 3, "#e9eef8"],
  [14, 38, 20, 3, "#8a5a2b"], [22, 38, 4, 3, "#e5c15a"],
  // 팔, 손
  [8, 25, 6, 14, "#3b6fd0"], [8, 39, 6, 4, "#f2c9a0"], [34, 25, 6, 14, "#3b6fd0"], [34, 39, 6, 4, "#f2c9a0"],
  // 검
  [41, 12, 3, 27, "#d7dde6"], [42, 12, 1, 27, "#f3f6fa"], [39, 38, 7, 2, "#e5c15a"], [41, 40, 3, 5, "#6b4a2b"],
  // 목, 머리
  [22, 22, 4, 3, "#e0b185"], [17, 10, 14, 13, "#f2c9a0"],
  // 머리카락
  [16, 6, 16, 6, "#5a3a22"], [15, 10, 3, 7, "#5a3a22"], [30, 10, 3, 7, "#5a3a22"], [18, 11, 12, 2, "#5a3a22"],
  // 얼굴
  [20, 15, 3, 2, "#23324a"], [26, 15, 3, 2, "#23324a"], [22, 19, 5, 1, "#b5654a"], [17, 17, 2, 2, "#f0a98c"], [30, 17, 2, 2, "#f0a98c"],
];

const ORC: Rect[] = [
  // 도끼(오른손)
  [44, 18, 2, 36, "#6b4a2b"], [40, 14, 8, 9, "#cfd6e0"], [38, 16, 3, 5, "#aab3c0"], [47, 16, 1, 5, "#f3f6fa"],
  // 다리, 장화
  [15, 43, 8, 13, "#4a3a2c"], [25, 43, 8, 13, "#4a3a2c"], [14, 56, 10, 5, "#2e2118"], [24, 56, 10, 5, "#2e2118"],
  // 몸통
  [13, 26, 22, 17, "#6b4a2b"], [16, 27, 16, 10, "#a8362e"], [16, 27, 16, 2, "#c24a40"], [13, 40, 22, 3, "#3a2a1c"], [22, 40, 4, 3, "#e8e0c8"],
  // 팔, 주먹
  [6, 31, 7, 12, "#6fa24a"], [6, 43, 7, 5, "#5f9040"], [35, 31, 7, 12, "#6fa24a"], [35, 43, 7, 5, "#5f9040"],
  // 어깨 갑옷 + 가시
  [5, 24, 12, 8, "#7a2d27"], [31, 24, 12, 8, "#7a2d27"],
  [7, 20, 2, 4, "#d9d3c0"], [12, 21, 2, 3, "#d9d3c0"], [34, 21, 2, 3, "#d9d3c0"], [39, 20, 2, 4, "#d9d3c0"],
  // 목, 머리
  [20, 23, 8, 4, "#5f9040"], [14, 9, 20, 15, "#6fa24a"], [14, 12, 20, 2, "#4f7a33"],
  // 머리카락(검은 벼슬)
  [18, 5, 12, 5, "#1f1f24"], [22, 3, 4, 3, "#1f1f24"],
  // 얼굴
  [19, 15, 4, 2, "#ffd24a"], [26, 15, 4, 2, "#ffd24a"], [21, 15, 1, 2, "#1f1f24"], [27, 15, 1, 2, "#1f1f24"],
  [23, 17, 3, 2, "#5f9040"], [19, 21, 10, 2, "#4f7a33"], [18, 19, 2, 5, "#f4efdd"], [28, 19, 2, 5, "#f4efdd"],
];

const SPRITES: Record<Race, Rect[]> = { human: HUMAN, orc: ORC };
const cache = new Map<Race, HTMLCanvasElement>();

/** 종족별 도트 그림을 한 번만 그려서 재사용합니다. */
export function sprite(race: Race): HTMLCanvasElement {
  let c = cache.get(race);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const g = c.getContext("2d")!;
  for (const [x, y, w, h, color] of SPRITES[race]) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  cache.set(race, c);
  return c;
}

/** 캔버스에 캐릭터를 크게(도트 느낌 그대로) 그립니다. t는 초 단위 시간 — 숨쉬듯 살짝 움직입니다. */
export function drawCharacter(canvas: HTMLCanvasElement, race: Race, t = 0, tint = "rgba(0,0,0,0.15)") {
  const g = canvas.getContext("2d")!;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingEnabled = false;
  const scale = Math.floor(Math.min(canvas.width / SPRITE_W, (canvas.height * 0.9) / SPRITE_H));
  const w = SPRITE_W * scale;
  const h = SPRITE_H * scale;
  const x = Math.floor((canvas.width - w) / 2);
  const baseY = Math.floor(canvas.height - h - canvas.height * 0.05);
  const bob = Math.round(Math.sin(t * 2.2) * scale * 0.5);

  // 바닥 그림자
  g.fillStyle = tint;
  g.beginPath();
  g.ellipse(canvas.width / 2, baseY + h + scale, w * 0.36, scale * 2.2, 0, 0, Math.PI * 2);
  g.fill();

  g.drawImage(sprite(race), x, baseY + bob, w, h);
}

// ---------------------------------------------------------------- 몬스터 (월드용 작은 도트)

const SLIME: Rect[] = [
  [4, 14, 24, 10, "#4fbf6a"], [6, 8, 20, 8, "#4fbf6a"], [10, 4, 12, 6, "#6fd887"],
  [4, 20, 24, 4, "#3a9a52"], [10, 11, 3, 4, "#ffffff"], [19, 11, 3, 4, "#ffffff"],
  [11, 12, 2, 3, "#1f2a3d"], [20, 12, 2, 3, "#1f2a3d"], [14, 18, 5, 1, "#2a7a40"], [8, 7, 4, 2, "#a8f0b8"],
];

const WOLF: Rect[] = [
  // 꼬리, 몸통
  [2, 8, 7, 4, "#7d8590"], [0, 6, 4, 4, "#9aa2ac"], [6, 10, 22, 11, "#8b939d"], [6, 10, 22, 3, "#a3abb5"],
  [8, 19, 22, 3, "#6f7781"],
  // 다리
  [8, 21, 4, 7, "#6f7781"], [14, 21, 4, 7, "#7d8590"], [22, 21, 4, 7, "#6f7781"], [28, 21, 4, 7, "#7d8590"],
  // 머리, 귀, 주둥이
  [28, 6, 11, 11, "#8b939d"], [30, 2, 3, 5, "#6f7781"], [35, 2, 3, 5, "#6f7781"], [37, 11, 5, 5, "#c8ced6"],
  [41, 12, 2, 3, "#1f2a3d"], [32, 9, 3, 2, "#ffd24a"], [33, 9, 1, 2, "#1f2a3d"], [37, 15, 4, 2, "#ffffff"],
];

const MOB_SPRITES: Record<"slime" | "wolf", { rects: Rect[]; w: number; h: number }> = {
  slime: { rects: SLIME, w: 32, h: 26 },
  wolf: { rects: WOLF, w: 44, h: 30 },
};
const mobCache = new Map<string, HTMLCanvasElement>();

export function mobSprite(kind: "slime" | "wolf"): HTMLCanvasElement {
  let c = mobCache.get(kind);
  if (c) return c;
  const d = MOB_SPRITES[kind];
  c = document.createElement("canvas");
  c.width = d.w;
  c.height = d.h;
  const g = c.getContext("2d")!;
  for (const [x, y, w, h, color] of d.rects) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  }
  mobCache.set(kind, c);
  return c;
}
