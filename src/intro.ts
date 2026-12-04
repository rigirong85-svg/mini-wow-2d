import type { Faction, Race } from "./data.ts";

/**
 * 약 10초짜리 폴리곤(로우폴리) 인트로.
 * 이미지 없이 삼각형·다각형만 그려서 만들고, 화면을 탭하면 건너뜁니다.
 */

type Pt = [number, number];

const W = 120; // 가상 화면 크기 (4:3)
const H = 90;
export const INTRO_SECONDS = 10.5;

export type IntroOpts = { name: string; faction: Faction; race: Race };

type Line = { at: number; dur: number; text: string };

const SPEAKER: Record<Faction, string> = {
  horde: "대족장 스랄",
  alliance: "국왕 아르투스",
};

function lines(f: Faction, name: string): Line[] {
  return f === "horde"
    ? [
        { at: 1.4, dur: 2.2, text: `${name}, 잘 왔다. 호드의 전사여.` },
        { at: 3.8, dur: 2.6, text: "저 너머에서 얼라이언스가 우리의 땅을 노리고 있다." },
        { at: 6.7, dur: 3.0, text: "이제 떠나라! 적을 물리치고 호드의 이름을 드높여라!" },
      ]
    : [
        { at: 1.4, dur: 2.2, text: `${name}, 잘 왔다. 왕국의 용사여.` },
        { at: 3.8, dur: 2.6, text: "저 너머에서 호드가 우리의 땅을 위협하고 있다." },
        { at: 6.7, dur: 3.0, text: "이제 떠나라! 적을 물리치고 왕국의 이름을 드높여라!" },
      ];
}

// ---------------------------------------------------------------- 그리기 도우미

function poly(g: CanvasRenderingContext2D, pts: Pt[], fill: string) {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  g.fill();
}

/** 원점 (ox, oy)을 기준으로 한 도형 좌표를 옮겨서 그립니다. flip이면 좌우 반전. */
function at(pts: Pt[], ox: number, oy: number, s = 1, flip = false): Pt[] {
  return pts.map(([x, y]) => [ox + (flip ? -x : x) * s, oy + y * s] as Pt);
}

/** 산: 실루엣 + 능선마다 밝은/어두운 면으로 입체감을 줍니다. */
function mountains(g: CanvasRenderingContext2D, ridge: Pt[], base: string, dark: string, bottom: number) {
  poly(g, [...ridge, [ridge[ridge.length - 1][0], bottom], [ridge[0][0], bottom]], base);
  for (let i = 1; i < ridge.length - 1; i++) {
    const p = ridge[i];
    if (p[1] < ridge[i - 1][1] && p[1] < ridge[i + 1][1]) {
      const low = Math.max(ridge[i - 1][1], ridge[i + 1][1]);
      poly(g, [p, ridge[i + 1], [p[0], low]], dark);
    }
  }
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (k: number) => k * k * (3 - 2 * k);

// ---------------------------------------------------------------- 장면 구성 요소

function sky(g: CanvasRenderingContext2D, f: Faction) {
  const bands =
    f === "horde"
      ? ["#3b2a52", "#6a3a62", "#a64a5a", "#d9694a", "#f0964f", "#f7bd6a"]
      : ["#6aa8e8", "#86bdf0", "#a6d0f5", "#c6e0f7", "#e4eefa", "#f7efd0"];
  const bh = 62 / bands.length;
  bands.forEach((c, i) => {
    g.fillStyle = c;
    g.fillRect(-20, i * bh - 2, W + 40, bh + 3);
  });
}

function sun(g: CanvasRenderingContext2D, f: Faction, t: number) {
  const cx = f === "horde" ? 24 : 96;
  const cy = 52 - Math.min(6, t * 0.5);
  const col = f === "horde" ? "#ffd98a" : "#fff6c8";
  const r = 9;
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) pts.push([cx + Math.cos((i / 10) * Math.PI * 2) * r, cy + Math.sin((i / 10) * Math.PI * 2) * r]);
  poly(g, pts, col);
}

function torch(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
  poly(g, [[x - 0.6, y], [x + 0.6, y], [x + 0.6, y + 9], [x - 0.6, y + 9]], "#4a3426");
  const fl = Math.sin(t * 14 + x) * 0.8;
  poly(g, [[x - 2, y], [x + fl, y - 6 - fl], [x + 2, y]], "#ff8a2b");
  poly(g, [[x - 1, y], [x + fl * 0.5, y - 3.2], [x + 1, y]], "#ffd54a");
}

function banner(g: CanvasRenderingContext2D, x: number, y: number, t: number, cloth: string, trim: string) {
  poly(g, [[x - 0.7, y], [x + 0.7, y], [x + 0.7, y + 26], [x - 0.7, y + 26]], "#3a2a22");
  const w1 = Math.sin(t * 3 + x) * 1.2;
  poly(g, [[x + 0.7, y + 1], [x + 11 + w1, y + 2], [x + 10 - w1, y + 10], [x + 11 + w1, y + 18], [x + 0.7, y + 17]], cloth);
  poly(g, [[x + 3, y + 5], [x + 8 + w1, y + 9], [x + 3, y + 13]], trim);
}

function tent(g: CanvasRenderingContext2D, x: number, y: number, s: number, cloth: string, dark: string) {
  poly(g, at([[-12, 0], [0, -16], [12, 0]], x, y, s), cloth);
  poly(g, at([[0, -16], [12, 0], [2, 0]], x, y, s), dark);
  poly(g, at([[-3, 0], [0, -7], [3, 0]], x, y, s), "#2a1e1a");
}

function castle(g: CanvasRenderingContext2D, x: number, y: number) {
  const wall = "#d8d4c8";
  const shade = "#b9b5aa";
  const roof = "#3f6fc4";
  poly(g, [[x - 26, y], [x - 26, y - 22], [x + 26, y - 22], [x + 26, y]], wall);
  poly(g, [[x + 4, y - 22], [x + 26, y - 22], [x + 26, y], [x + 4, y]], shade);
  for (const [tx, h] of [[-26, 36], [0, 46], [26, 36]] as const) {
    poly(g, [[x + tx - 7, y], [x + tx - 7, y - h], [x + tx + 7, y - h], [x + tx + 7, y]], wall);
    poly(g, [[x + tx, y - h], [x + tx + 7, y - h], [x + tx + 7, y], [x + tx, y]], shade);
    poly(g, [[x + tx - 9, y - h], [x + tx, y - h - 14], [x + tx + 9, y - h]], roof);
    poly(g, [[x + tx, y - h - 14], [x + tx + 9, y - h], [x + tx, y - h]], "#2f58a8");
  }
  poly(g, [[x - 5, y], [x - 5, y - 10], [x, y - 14], [x + 5, y - 10], [x + 5, y]], "#4a3a2c");
}

function ground(g: CanvasRenderingContext2D, f: Faction) {
  const base = f === "horde" ? "#6b3b34" : "#5f9a4b";
  const dark = f === "horde" ? "#54302c" : "#4c8540";
  poly(g, [[-20, 62], [W + 20, 60], [W + 20, H + 20], [-20, H + 20]], base);
  poly(g, [[-20, 70], [50, 66], [W + 20, 72], [W + 20, H + 20], [-20, H + 20]], dark);
  // 길
  poly(g, [[40, 90], [56, 66], [68, 66], [92, 90]], f === "horde" ? "#8a5a44" : "#c9b27a");
}

// ---------------------------------------------------------------- 인물

/** 스랄 느낌의 오크 대족장 (발 위치가 원점). raise: 0~1로 망치를 치켜듦 */
function drawChief(g: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, raise: number) {
  const breathe = Math.sin(t * 2) * 0.4;
  y += breathe;
  const P = (pts: Pt[]) => at(pts, x, y, s);
  // 다리, 장화
  poly(g, P([[-9, -2], [-3, -2], [-3, -15], [-10, -15]]), "#3a2c24");
  poly(g, P([[3, -2], [9, -2], [10, -15], [3, -15]]), "#3a2c24");
  poly(g, P([[-11, 0], [-2, 0], [-2, -4], [-11, -4]]), "#231a15");
  poly(g, P([[2, 0], [11, 0], [11, -4], [2, -4]]), "#231a15");
  // 망토 (뒤)
  poly(g, P([[-13, -33], [13, -33], [17, -6], [-17, -6]]), "#6d1f23");
  // 몸통 갑옷
  poly(g, P([[-12, -15], [12, -15], [15, -34], [-15, -34]]), "#3e4352");
  poly(g, P([[0, -15], [12, -15], [15, -34], [0, -34]]), "#323746");
  poly(g, P([[-8, -34], [8, -34], [5, -22], [-5, -22]]), "#5a6173");
  poly(g, P([[-12, -15], [12, -15], [12, -18], [-12, -18]]), "#9a7a2c");
  // 팔
  poly(g, P([[-26, -30], [-20, -30], [-22, -17], [-29, -17]]), "#5f9a45");
  const hx = lerp(30, 40, raise);
  const hy = lerp(-22, -50, raise);
  poly(g, P([[18, -33], [25, -31], [hx + 3, hy], [hx - 3, hy + 2]]), "#5f9a45");
  // 망치 (손에서 위로)
  const ang = lerp(0.15, -0.35, raise);
  const hammer: Pt[] = [[-1, 0], [1, 0], [1.2, -22], [-1.2, -22]];
  const head: Pt[] = [[-8, -22], [8, -22], [8, -31], [-8, -31]];
  const rot = (p: Pt): Pt => [Math.cos(ang) * p[0] - Math.sin(ang) * p[1], Math.sin(ang) * p[0] + Math.cos(ang) * p[1]];
  const place = (pts: Pt[]) => pts.map((p) => { const r = rot(p); return [x + (hx + r[0]) * s, y + (hy + r[1]) * s] as Pt; });
  poly(g, place(hammer), "#5a3a22");
  poly(g, place(head), "#8f97a5");
  poly(g, place([[-8, -22], [0, -22], [0, -31], [-8, -31]]), "#aab3c0");
  poly(g, place([[-8, -25], [8, -25], [8, -27], [-8, -27]]), "#c9a24a");
  // 어깨 갑옷 + 가시
  poly(g, P([[-15, -34], [-27, -31], [-25, -41], [-14, -40]]), "#4a3d3a");
  poly(g, P([[15, -34], [27, -31], [25, -41], [14, -40]]), "#4a3d3a");
  poly(g, P([[-25, -41], [-23, -50], [-20, -40]]), "#d8d2c0");
  poly(g, P([[25, -41], [23, -50], [20, -40]]), "#d8d2c0");
  // 머리
  poly(g, P([[-4, -39], [4, -39], [4, -34], [-4, -34]]), "#5b9440");
  poly(g, P([[-8, -40], [8, -40], [10, -49], [5, -55], [-5, -55], [-10, -49]]), "#6fae4e");
  poly(g, P([[0, -40], [8, -40], [10, -49], [5, -55], [0, -55]]), "#5b9440");
  poly(g, P([[-9, -48], [9, -48], [9, -46], [-9, -46]]), "#3f6b2e");
  poly(g, P([[-6, -46], [-2, -46], [-2, -44.5], [-6, -44.5]]), "#9fe3ff");
  poly(g, P([[2, -46], [6, -46], [6, -44.5], [2, -44.5]]), "#9fe3ff");
  poly(g, P([[-6, -42], [-4.5, -38.5], [-3, -42]]), "#f4efdd");
  poly(g, P([[3, -42], [4.5, -38.5], [6, -42]]), "#f4efdd");
  // 머리카락 (검은 머리 + 땋은 꼬리)
  poly(g, P([[-6, -55], [6, -55], [7, -59], [-7, -59]]), "#1c1c22");
  poly(g, P([[5, -55], [13, -52], [15, -38], [10, -46]]), "#1c1c22");
}

/** 인간 국왕: 왕관, 붉은 망토, 치켜든 검 */
function drawKing(g: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, raise: number) {
  y += Math.sin(t * 2) * 0.4;
  const P = (pts: Pt[]) => at(pts, x, y, s);
  poly(g, P([[-9, -2], [-3, -2], [-3, -15], [-10, -15]]), "#2f4a86");
  poly(g, P([[3, -2], [9, -2], [10, -15], [3, -15]]), "#2f4a86");
  poly(g, P([[-11, 0], [-2, 0], [-2, -4], [-11, -4]]), "#3a2a22");
  poly(g, P([[2, 0], [11, 0], [11, -4], [2, -4]]), "#3a2a22");
  poly(g, P([[-13, -34], [13, -34], [19, -4], [-19, -4]]), "#b3322b");
  poly(g, P([[-11, -15], [11, -15], [13, -34], [-13, -34]]), "#3b6fd0");
  poly(g, P([[0, -15], [11, -15], [13, -34], [0, -34]]), "#2f58a8");
  poly(g, P([[-11, -15], [11, -15], [11, -18], [-11, -18]]), "#d8b24a");
  poly(g, P([[-4, -34], [4, -34], [0, -26]]), "#e8c85a");
  poly(g, P([[-24, -32], [-19, -32], [-21, -17], [-27, -17]]), "#3b6fd0");
  const hx = lerp(27, 36, raise);
  const hy = lerp(-22, -50, raise);
  poly(g, P([[17, -33], [23, -31], [hx + 3, hy], [hx - 2, hy + 2]]), "#3b6fd0");
  poly(g, [[x + (hx - 1) * s, y + (hy + 4) * s], [x + (hx + 1) * s, y + (hy + 4) * s], [x + (hx + 1.4) * s, y + (hy - 26) * s], [x + (hx - 1.4) * s, y + (hy - 26) * s]], "#dfe5ee");
  poly(g, [[x + (hx - 4) * s, y + (hy + 1) * s], [x + (hx + 4) * s, y + (hy + 1) * s], [x + (hx + 4) * s, y + (hy + 3) * s], [x + (hx - 4) * s, y + (hy + 3) * s]], "#d8b24a");
  poly(g, P([[-14, -34], [-24, -31], [-22, -39], [-13, -38]]), "#d8b24a");
  poly(g, P([[14, -34], [24, -31], [22, -39], [13, -38]]), "#d8b24a");
  poly(g, P([[-3.5, -38], [3.5, -38], [3.5, -34], [-3.5, -34]]), "#e0b185");
  poly(g, P([[-7, -39], [7, -39], [8, -49], [4, -53], [-4, -53], [-8, -49]]), "#f0c9a0");
  poly(g, P([[0, -39], [7, -39], [8, -49], [4, -53], [0, -53]]), "#e0b185");
  poly(g, P([[-5, -45], [-2, -45], [-2, -43.6], [-5, -43.6]]), "#23324a");
  poly(g, P([[2, -45], [5, -45], [5, -43.6], [2, -43.6]]), "#23324a");
  poly(g, P([[-6, -40], [6, -40], [3, -33], [-3, -33]]), "#c9ccd2");
  poly(g, P([[-7, -53], [-7, -59], [-3.5, -55.5], [0, -61], [3.5, -55.5], [7, -59], [7, -53]]), "#e8c85a");
  poly(g, P([[-8, -50], [-6, -54], [-5, -46]]), "#7a4a2a");
  poly(g, P([[8, -50], [6, -54], [5, -46]]), "#7a4a2a");
}

/** 플레이어(뒤돌아 선 용사): 종족과 진영 색으로 */
function drawHero(g: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, race: Race) {
  y += Math.sin(t * 2 + 1) * 0.3;
  const P = (pts: Pt[]) => at(pts, x, y, s);
  const skin = race === "orc" ? "#6fae4e" : "#f0c9a0";
  const skinD = race === "orc" ? "#5b9440" : "#e0b185";
  const cloth = race === "orc" ? "#a8362e" : "#3b6fd0";
  const clothD = race === "orc" ? "#8a2c26" : "#2f58a8";
  poly(g, P([[-8, -2], [-2, -2], [-2, -14], [-9, -14]]), "#4a3a2c");
  poly(g, P([[2, -2], [8, -2], [9, -14], [2, -14]]), "#4a3a2c");
  poly(g, P([[-10, 0], [-1, 0], [-1, -4], [-10, -4]]), "#2e2118");
  poly(g, P([[1, 0], [10, 0], [10, -4], [1, -4]]), "#2e2118");
  poly(g, P([[-11, -14], [11, -14], [13, -33], [-13, -33]]), cloth);
  poly(g, P([[0, -14], [11, -14], [13, -33], [0, -33]]), clothD);
  poly(g, P([[-13, -32], [-19, -16], [-14, -15], [-10, -28]]), cloth);
  poly(g, P([[13, -32], [19, -16], [14, -15], [10, -28]]), clothD);
  poly(g, P([[-4, -37], [4, -37], [4, -33], [-4, -33]]), skinD);
  poly(g, P([[-7, -38], [7, -38], [8, -47], [4, -52], [-4, -52], [-8, -47]]), skin);
  poly(g, P([[0, -38], [7, -38], [8, -47], [4, -52], [0, -52]]), skinD);
  const hair = race === "orc" ? "#1c1c22" : "#5a3a22";
  poly(g, P([[-8, -46], [-8, -53], [0, -56], [8, -53], [8, -46], [4, -50], [-4, -50]]), hair);
}

// ---------------------------------------------------------------- 한 프레임

function draw(g: CanvasRenderingContext2D, w: number, h: number, t: number, o: IntroOpts) {
  g.fillStyle = "#0a0d14";
  g.fillRect(0, 0, w, h);

  // 가상 화면(4:3)을 위쪽 80% 영역에 맞춰 놓습니다 (아래는 자막 자리).
  // 세로 화면에서는 좌우를 조금 잘라내 더 크게 보여줍니다.
  const s = Math.max(w / W, Math.min((h * 0.8) / H, w / 84));
  const ox = (w - W * s) / 2;
  const oy = (h * 0.8 - H * s) / 2;
  const cx0 = Math.max(0, ox), cx1 = Math.min(w, ox + W * s);
  g.save();
  g.beginPath();
  g.rect(cx0, oy, cx1 - cx0, H * s);
  g.clip();
  g.translate(ox, oy);
  g.scale(s, s);

  // 카메라: 천천히 다가가며 대족장 쪽으로 이동
  const k = ease(clamp01(t / INTRO_SECONDS));
  const zoom = 1 + 0.32 * k;
  const fx = Math.max(W / 2 / zoom, Math.min(W - W / 2 / zoom, lerp(58, 66, k)));
  const fy = Math.max(H / 2 / zoom, Math.min(H - H / 2 / zoom, lerp(45, 52, k)));
  // 마지막 대사에서 살짝 흔들림
  const shake = t > 7.2 && t < 7.6 ? Math.sin(t * 90) * 0.8 : 0;
  g.translate(W / 2 + shake, H / 2);
  g.scale(zoom, zoom);
  g.translate(-fx, -fy);

  const f = o.faction;
  sky(g, f);
  sun(g, f, t);

  // 먼 산/중간 산: 시차를 두고 움직임
  const par = (kk: number) => -(fx - 60) * kk;
  g.save();
  g.translate(par(0.25), 0);
  mountains(g, [[-30, 58], [-8, 34], [8, 50], [24, 30], [42, 52], [58, 36], [76, 54], [94, 28], [112, 50], [130, 34], [150, 56]], f === "horde" ? "#6b3d62" : "#9dbbe0", f === "horde" ? "#55304f" : "#86a6d2", 70);
  g.restore();
  g.save();
  g.translate(par(0.5), 0);
  mountains(g, [[-30, 64], [-6, 46], [14, 60], [34, 42], [54, 62], [74, 44], [96, 62], [118, 44], [150, 64]], f === "horde" ? "#4a2a48" : "#7ea2d2", f === "horde" ? "#3a2038" : "#6a8fc2", 74);
  g.restore();

  if (f === "horde") {
    tent(g, 16, 72, 1.1, "#7a3f34", "#5a2c26");
    tent(g, 102, 70, 1.0, "#7a3f34", "#5a2c26");
    banner(g, 34, 42, t, "#b32a2a", "#1c1c22");
    banner(g, 90, 42, t, "#b32a2a", "#1c1c22");
  } else {
    castle(g, 60, 68);
    banner(g, 22, 42, t, "#3b6fd0", "#e8c85a");
    banner(g, 102, 42, t, "#3b6fd0", "#e8c85a");
  }
  ground(g, f);
  if (f === "horde") {
    torch(g, 46, 60, t);
    torch(g, 78, 60, t);
  }

  // 인물: 대사 중 마지막 줄에서 무기를 치켜듦
  const raise = ease(clamp01((t - 6.5) / 0.7)) * (1 - ease(clamp01((t - 10.0) / 0.5)));
  if (f === "horde") drawChief(g, 78, 82, 0.85, t, raise);
  else drawKing(g, 78, 82, 0.85, t, raise);
  drawHero(g, 44, 88, 0.72, t, o.race);

  // 떠다니는 불씨/먼지
  for (let i = 0; i < 14; i++) {
    const px = ((i * 37 + t * (6 + (i % 4))) % (W + 20)) - 10;
    const py = 90 - ((i * 23 + t * (8 + (i % 3) * 3)) % 70);
    poly(g, [[px, py], [px + 1.2, py + 0.6], [px, py + 1.2]], f === "horde" ? "#ffb35a" : "#ffffff");
  }
  g.restore();

  // 흰 번쩍임("떠나라!") + 페이드
  const flash = clamp01(1 - Math.abs(t - 7.25) / 0.18) * 0.35;
  if (flash > 0) {
    g.fillStyle = `rgba(255,255,255,${flash})`;
    g.fillRect(cx0, oy, cx1 - cx0, H * s);
  }
  const fade = Math.max(1 - clamp01(t / 1.1), clamp01((t - (INTRO_SECONDS - 0.7)) / 0.7));
  if (fade > 0) {
    g.fillStyle = `rgba(10,13,20,${fade})`;
    g.fillRect(0, 0, w, h);
  }
}

// ---------------------------------------------------------------- 재생

export type IntroUi = { speaker: HTMLElement; text: HTMLElement; title: HTMLElement };

/** 인트로를 재생하고, 끝나거나 건너뛰면 onDone을 한 번 부릅니다. 돌려준 함수로 건너뛸 수 있어요. */
export function playIntro(canvas: HTMLCanvasElement, ui: IntroUi, opts: IntroOpts, onDone: () => void): () => void {
  const g = canvas.getContext("2d")!;
  const script = lines(opts.faction, opts.name);
  ui.speaker.textContent = SPEAKER[opts.faction];
  ui.title.textContent = opts.faction === "horde" ? "대족장의 막사" : "왕국의 성";
  ui.text.textContent = "";

  let start = performance.now();
  let raf = 0;
  let done = false;
  let skipAt: number | null = null;

  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    onDone();
  };

  const frame = (now: number) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(canvas.clientWidth * dpr);
    const h = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    let t = (now - start) / 1000;
    if (skipAt !== null) {
      // 건너뛰기: 0.35초 동안 어두워지며 끝냄
      const k = (now - skipAt) / 350;
      if (k >= 1) return finish();
      draw(g, w, h, t, opts);
      g.fillStyle = `rgba(10,13,20,${clamp01(k)})`;
      g.fillRect(0, 0, w, h);
      raf = requestAnimationFrame(frame);
      return;
    }
    if (t >= INTRO_SECONDS) return finish();
    t = Math.max(0, t);
    draw(g, w, h, t, opts);

    // 자막: 글자가 하나씩 나타납니다.
    const line = script.find((l) => t >= l.at && t < l.at + l.dur + 0.6);
    if (line) {
      const n = Math.floor(clamp01((t - line.at) / (line.dur * 0.75)) * line.text.length);
      ui.text.textContent = line.text.slice(0, Math.max(1, n));
      ui.speaker.style.opacity = "1";
    } else {
      ui.text.textContent = "";
      ui.speaker.style.opacity = t > 1.2 ? "1" : "0";
    }
    ui.title.style.opacity = String(clamp01(1 - Math.abs(t - 0.9) / 0.9));
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    if (skipAt === null && !done) skipAt = performance.now();
  };
}
