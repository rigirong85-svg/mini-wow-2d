import { Game, MAX_LEVEL, MOB_DEF, SKILLS, QUESTS, maxHpOf, xpNeed, type GameEvent, type Mob } from "./logic2d.ts";
import { mobSprite, sprite, SPRITE_H, SPRITE_W } from "./sprites.ts";
import { TILE, MH, MW } from "./world.ts";
import type { Character } from "./data.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Float = { x: number; y: number; text: string; color: string; born: number };
type Fx = { type: string; x: number; y: number; tx: number; ty: number; born: number };

const HUMAN_DRAW = { w: 24, h: 32 };

export type PlayHandle = { stop(): void; resume(): void; pause(): void };

/** 2D 게임 화면을 시작합니다. 돌려준 핸들로 멈출 수 있어요. */
export function startPlay(ch: Character, onCharacterChanged: (level: number) => void): PlayHandle {
  const game = new Game(ch.id, ch.name, ch.faction, ch.race);
  const canvas = $<HTMLCanvasElement>("play-canvas");
  const g = canvas.getContext("2d")!;
  const mini = $<HTMLCanvasElement>("minimap");
  const mg = mini.getContext("2d")!;
  const floats: Float[] = [];
  const fxs: Fx[] = [];
  let scale = 2; // 월드 1px → 화면 px
  let camX = 0, camY = 0;
  let last = performance.now();
  let raf = 0;
  let running = true;
  let menuPaused = false;
  let paused = false;
  const portrait = matchMedia("(max-aspect-ratio: 0.749)") // 세로가 4:3보다 길 때만 (폴드 등 4:3 이하는 허용);
  const syncPause = () => {
    paused = menuPaused || portrait.matches;
    if (paused) { game.input.x = 0; game.input.y = 0; $("joy").hidden = true; joyId = null; }
    else last = performance.now();
  };
  portrait.addEventListener("change", syncPause);
  let lastLevel = game.level;
  let hintStep = 0;

  // ---------------------------------------------------------------- HUD 세팅
  $("hud-name").textContent = ch.name;
  const bar = (id: string, v: number, max: number) => {
    ($(id).firstElementChild as HTMLElement).style.width = `${Math.max(0, Math.min(1, v / max)) * 100}%`;
  };

  const skillbar = $("skillbar");
  skillbar.replaceChildren();
  const skillBtns: { btn: HTMLButtonElement; cd: HTMLElement; num: HTMLElement }[] = [];
  SKILLS.forEach((s, i) => {
    const b = document.createElement("button");
    b.className = "skill";
    b.innerHTML = `<span class="ic">${s.icon}</span><span class="nm">${s.name}</span><span class="key">${i + 1}</span><span class="cdm"></span><span class="cdn"></span>`;
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); if (!paused) doCast(i); });
    skillbar.append(b);
    skillBtns.push({ btn: b, cd: b.querySelector(".cdm")!, num: b.querySelector(".cdn")! });
  });
  const tb = document.createElement("button");
  tb.className = "skill target";
  tb.innerHTML = `<span class="ic">🎯</span><span class="nm">대상</span><span class="key">Tab</span>`;
  tb.addEventListener("pointerdown", (e) => { e.preventDefault(); if (!paused) { game.cycleTarget(); hint(1); } });
  skillbar.append(tb);

  function doCast(i: number) {
    if (game.cast(i)) hint(2);
  }

  function renderQuest() {
    const q = game.quest;
    if (!q) { $("quest-text").textContent = "모든 퀘스트 완료!"; $("quest-prog").textContent = "자유롭게 사냥하세요"; return; }
    const idx = game.save.quest + 1;
    $("quest-text").textContent = `퀘스트 ${idx}/${QUESTS.length} · ${game.mobName(q.kind)} 처치`;
    $("quest-prog").textContent = `${game.save.progress} / ${q.n}`;
  }
  renderQuest();

  // ---------------------------------------------------------------- 힌트 (처음 한 번 알려주기)
  const hintEl = $("hint");
  const HINTS = [
    "화면을 손가락으로 드래그하면 이동해요 🕹️",
    "몬스터를 탭하거나 🎯 로 대상을 고르세요",
    "아래 스킬 버튼을 눌러 공격! (대상이 없으면 가까운 적을 자동 선택)",
    "퀘스트를 깨며 상대 진영 거점까지 진격하세요!",
  ];
  function hint(done: number) {
    if (done !== hintStep) return;
    hintStep++;
    if (hintStep < HINTS.length) showHint();
    else hintEl.hidden = true;
  }
  function showHint() {
    hintEl.textContent = HINTS[hintStep];
    hintEl.hidden = false;
    hintEl.classList.remove("pop");
    void hintEl.offsetWidth;
    hintEl.classList.add("pop");
    if (hintStep === HINTS.length - 1) setTimeout(() => { if (hintStep === HINTS.length - 1) hintEl.hidden = true; }, 7000);
  }
  if (game.level === 1 && game.save.quest === 0 && game.save.progress === 0) showHint();
  else hintEl.hidden = true;

  // ---------------------------------------------------------------- 입력: 화면 드래그 = 가상 조이스틱, 짧은 탭 = 대상 선택
  const joy = $("joy"), knob = $("joy-knob");
  let joyId: number | null = null;
  let ox = 0, oy = 0, downAt = 0, moved = false;
  const R = 56;

  const onDown = (e: PointerEvent) => {
    if (joyId !== null || paused) return;
    joyId = e.pointerId;
    ox = e.clientX; oy = e.clientY; downAt = performance.now(); moved = false;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 캡처 실패해도 조작은 가능 */ }
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== joyId) return;
    const dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (!moved && d > 10) {
      moved = true;
      joy.hidden = false;
      joy.style.left = `${ox}px`;
      joy.style.top = `${oy}px`;
    }
    if (moved) {
      const k = Math.min(1, d / R);
      game.input.x = (dx / (d || 1)) * k;
      game.input.y = (dy / (d || 1)) * k;
      knob.style.transform = `translate(${game.input.x * R * 0.6}px, ${game.input.y * R * 0.6}px)`;
      hint(0);
    }
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    joy.hidden = true;
    game.input.x = 0; game.input.y = 0;
    if (!moved && performance.now() - downAt < 400) {
      const wx = (e.clientX / scale) + camX, wy = (e.clientY / scale) + camY;
      if (game.selectAt(wx / TILE, wy / TILE)) hint(1);
    }
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // 데스크톱: 키보드
  const keys = new Set<string>();
  const onKey = (e: KeyboardEvent) => {
    if (paused) return;
    const k = e.key.toLowerCase();
    if (e.type === "keydown") {
      if (k >= "1" && k <= "4") doCast(Number(k) - 1);
      else if (k === "tab") { e.preventDefault(); game.cycleTarget(); }
      else if (k === " ") { e.preventDefault(); doCast(0); }
      else keys.add(k);
    } else keys.delete(k);
    const x = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
    const y = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
    if (joyId === null) { game.input.x = x; game.input.y = y; }
  };
  addEventListener("keydown", onKey);
  addEventListener("keyup", onKey);

  // ---------------------------------------------------------------- 이벤트 → 화면 효과
  function toast(text: string, ms = 2200) {
    const t = $("toast");
    t.textContent = text;
    t.hidden = false;
    t.classList.remove("pop");
    void t.offsetWidth;
    t.classList.add("pop");
    clearTimeout((toast as unknown as { h?: number }).h);
    (toast as unknown as { h?: number }).h = window.setTimeout(() => (t.hidden = true), ms);
  }
  const logEl = $("hud-log");
  function pushLog(text: string) {
    const li = document.createElement("li");
    li.textContent = text;
    logEl.append(li);
    while (logEl.children.length > 3) logEl.firstElementChild!.remove();
    setTimeout(() => li.remove(), 6000);
  }
  function handle(ev: GameEvent) {
    const now = performance.now();
    if (ev.k === "float") floats.push({ x: ev.x, y: ev.y, text: ev.text, color: ev.color, born: now });
    else if (ev.k === "fx") fxs.push({ ...ev, born: now });
    else if (ev.k === "log") pushLog(ev.text);
    else if (ev.k === "quest") { renderQuest(); hint(3); }
    else if (ev.k === "levelup") toast(`레벨 업! Lv.${game.level}`);
    else if (ev.k === "die") toast("쓰러졌어요…", 3000);
    else if (ev.k === "victory") toast(ch.faction === "horde" ? "🎉 호드의 승리! 모든 퀘스트 완료" : "🎉 얼라이언스의 승리! 모든 퀘스트 완료", 5000);
  }

  // ---------------------------------------------------------------- 그리기
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(canvas.clientWidth * dpr), h = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return dpr;
  }

  function drawMob(m: Mob, t: number, targeted: boolean) {
    const def = MOB_DEF[m.kind];
    const x = m.x * TILE, y = m.y * TILE;
    let img: HTMLCanvasElement, w: number, h: number;
    if (m.kind === "scout") {
      img = sprite(ch.faction === "alliance" ? "orc" : "human");
      w = HUMAN_DRAW.w; h = HUMAN_DRAW.h;
    } else {
      img = mobSprite(m.kind);
      const s = m.kind === "slime" ? 0.6 : 0.62;
      w = img.width * s; h = img.height * s;
    }
    const bob = m.kind === "slime" ? Math.abs(Math.sin(t * 5 + m.id)) * 3 : Math.sin(t * 6 + m.id) * 0.6 * (m.aggro ? 1 : 0.4);
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.beginPath(); g.ellipse(x, y + 1, w * 0.4, 3, 0, 0, Math.PI * 2); g.fill();
    if (targeted) {
      g.strokeStyle = "#ffeb6a"; g.lineWidth = 1.4;
      g.beginPath(); g.ellipse(x, y + 1, w * 0.55 + Math.sin(t * 8) * 0.8, 4.4, 0, 0, Math.PI * 2); g.stroke();
    }
    g.save();
    g.translate(x, y - bob);
    if (m.face === -1 && m.kind !== "scout") g.scale(-1, 1);
    g.drawImage(img, -w / 2, -h, w, h);
    g.restore();
    // 이름표 + 체력
    const hpw = Math.max(18, def.size * 18);
    const bx = x - hpw / 2, by = y - h - 6 - bob;
    g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(bx - 1, by - 1, hpw + 2, 4);
    g.fillStyle = m.kind === "scout" ? "#e0534a" : "#e07a4a"; g.fillRect(bx, by, hpw * (m.hp / m.maxHp), 2);
    if (targeted || m.aggro) {
      g.font = "bold 6px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "bottom";
      g.lineWidth = 2; g.strokeStyle = "rgba(0,0,0,0.7)";
      const label = `${game.mobName(m.kind)} Lv.${def.level}`;
      g.strokeText(label, x, by - 2); g.fillStyle = "#fff"; g.fillText(label, x, by - 2);
    }
  }

  function drawPlayer(t: number) {
    const p = game.p;
    const x = p.x * TILE, y = p.y * TILE;
    const img = sprite(ch.race);
    const w = HUMAN_DRAW.w, h = HUMAN_DRAW.h;
    const dead = game.dead;
    const bob = p.walking ? Math.abs(Math.sin(t * 12)) * 2 : Math.sin(t * 2) * 0.5;
    g.fillStyle = "rgba(0,0,0,0.28)";
    g.beginPath(); g.ellipse(x, y + 1, w * 0.38, 3, 0, 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(x, y - bob);
    if (dead) { g.rotate(Math.PI / 2 * p.face); g.globalAlpha = 0.55; }
    if (game.time < p.hitUntil) g.globalAlpha = 0.5;
    if (p.face === -1) g.scale(-1, 1);
    g.drawImage(img, -w / 2, -h, w, h);
    g.restore();
    g.font = "bold 7px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "bottom";
    g.lineWidth = 2; g.strokeStyle = "rgba(0,0,0,0.7)";
    g.strokeText(ch.name, x, y - h - 3 - bob);
    g.fillStyle = ch.faction === "horde" ? "#ff9b8f" : "#9fcbff";
    g.fillText(ch.name, x, y - h - 3 - bob);
    // 기본 크기 참고: sprite 원본은 SPRITE_W x SPRITE_H
    void SPRITE_W; void SPRITE_H;
  }

  function drawFx(now: number) {
    for (let i = fxs.length - 1; i >= 0; i--) {
      const f = fxs[i];
      const age = (now - f.born) / 1000;
      const life = f.type === "whirl" ? 0.4 : f.type === "heal" ? 0.7 : 0.3;
      if (age > life) { fxs.splice(i, 1); continue; }
      const k = age / life;
      const px = f.x * TILE, py = f.y * TILE - 10, qx = f.tx * TILE, qy = f.ty * TILE - 10;
      g.save();
      if (f.type === "slash") {
        g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 2.5;
        g.beginPath(); g.arc(qx, qy, 9 + k * 4, -1.2 + k, 0.6 + k); g.stroke();
      } else if (f.type === "fire") {
        const x = px + (qx - px) * Math.min(1, k * 1.6), y = py + (qy - py) * Math.min(1, k * 1.6);
        g.fillStyle = `rgba(255,140,40,${1 - k * 0.6})`; g.beginPath(); g.arc(x, y, 5 - k * 2, 0, Math.PI * 2); g.fill();
        g.fillStyle = "rgba(255,230,120,0.9)"; g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
        if (k > 0.5) { g.strokeStyle = `rgba(255,170,60,${1 - k})`; g.lineWidth = 2; g.beginPath(); g.arc(qx, qy, (k - 0.5) * 26, 0, Math.PI * 2); g.stroke(); }
      } else if (f.type === "whirl") {
        g.strokeStyle = `rgba(190,230,255,${1 - k})`; g.lineWidth = 3;
        g.beginPath(); g.arc(px, py + 8, 2.4 * TILE * Math.min(1, k * 1.5), 0, Math.PI * 2); g.stroke();
      } else if (f.type === "heal") {
        g.fillStyle = `rgba(125,255,154,${1 - k})`;
        for (let j = 0; j < 6; j++) { const a = j + k * 4; g.fillRect(px + Math.cos(a) * 9 - 1, py + 8 - k * 18 + Math.sin(a) * 3, 2, 2); }
      } else if (f.type === "hit") {
        g.fillStyle = `rgba(255,90,70,${0.6 * (1 - k)})`; g.beginPath(); g.arc(qx, qy, 7 + k * 3, 0, Math.PI * 2); g.fill();
      }
      g.restore();
    }
  }

  function drawFloats(now: number) {
    g.font = "bold 9px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      const age = (now - f.born) / 1000;
      if (age > 1.1) { floats.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, (1.1 - age) * 2);
      const x = f.x * TILE, y = f.y * TILE - 16 - age * 14;
      g.lineWidth = 2.5; g.strokeStyle = "rgba(0,0,0,0.75)"; g.strokeText(f.text, x, y);
      g.fillStyle = f.color; g.fillText(f.text, x, y);
    }
    g.globalAlpha = 1;
  }

  function drawMini() {
    const w = mini.width, h = mini.height;
    mg.imageSmoothingEnabled = false;
    mg.drawImage(game.world.mini, 0, 0, w, h);
    const sx = w / MW, sy = h / MH;
    for (const m of game.mobs) {
      if (m.dead) continue;
      mg.fillStyle = m.kind === "scout" ? "#ff3b3b" : "#ffb24a";
      mg.fillRect(m.x * sx - 1, m.y * sy - 1, m.kind === "scout" ? 3 : 2, m.kind === "scout" ? 3 : 2);
    }
    const c = game.world.camp;
    mg.strokeStyle = "#ff3b3b"; mg.lineWidth = 1; mg.strokeRect(c.x * sx - 4, c.y * sy - 4, 8, 8);
    // 현재 보이는 범위
    mg.strokeStyle = "rgba(255,255,255,0.7)";
    mg.strokeRect((camX / TILE) * sx, (camY / TILE) * sy, (canvas.clientWidth / scale / TILE) * sx, (canvas.clientHeight / scale / TILE) * sy);
    mg.fillStyle = "#ffffff"; mg.beginPath(); mg.arc(game.p.x * sx, game.p.y * sy, 2.6, 0, Math.PI * 2); mg.fill();
    mg.fillStyle = ch.faction === "horde" ? "#c4493f" : "#3f78c4"; mg.beginPath(); mg.arc(game.p.x * sx, game.p.y * sy, 1.6, 0, Math.PI * 2); mg.fill();
  }

  let miniAt = 0;
  function updateHud(now: number) {
    const p = game.p;
    bar("hp-bar", p.hp, game.maxHp); bar("mp-bar", p.mp, game.maxMp);
    $("hp-txt").textContent = `${Math.ceil(p.hp)}/${game.maxHp}`;
    $("mp-txt").textContent = `${Math.floor(p.mp)}/${game.maxMp}`;
    const lv = game.level;
    $("hud-lv").textContent = `Lv.${lv}`;
    bar("xp-bar", lv >= MAX_LEVEL ? 1 : game.save.xp, lv >= MAX_LEVEL ? 1 : xpNeed(lv));
    $("gold").textContent = String(game.save.gold);
    const t = game.target;
    $("tframe").hidden = !t || t.dead;
    if (t && !t.dead) {
      $("t-name").textContent = `${game.mobName(t.kind)} Lv.${MOB_DEF[t.kind].level}`;
      bar("t-bar", t.hp, t.maxHp);
    }
    skillBtns.forEach((s, i) => {
      const left = Math.max(0, game.skillReady[i] - game.time);
      const cd = SKILLS[i].cd;
      s.cd.style.transform = `scaleY(${left / cd})`;
      s.num.textContent = left > 0.05 ? (left >= 1 ? String(Math.ceil(left)) : left.toFixed(1)) : "";
      s.btn.classList.toggle("nomp", p.mp < SKILLS[i].cost);
    });
    if (now - miniAt > 100) { miniAt = now; drawMini(); }
    $("hp-frame").classList.toggle("low", p.hp / game.maxHp < 0.3);
    if (lv !== lastLevel) { lastLevel = lv; onCharacterChanged(lv); }
    void maxHpOf;
  }

  function frame(now: number) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    last = now;
    if (!paused) game.update(dt);
    for (const ev of game.events.splice(0)) handle(ev);

    const dpr = resize();
    const cw = canvas.clientWidth, ch2 = canvas.clientHeight;
    // 세로 폰: 가로 약 15타일이 보이도록 (너무 작게/크게 안 되게 제한)
    scale = Math.max(1.6, Math.min(3.4, cw / (TILE * 15), ch2 / (TILE * 9)));
    const vw = cw / scale, vh = ch2 / scale;
    const worldW = MW * TILE, worldH = MH * TILE;
    camX = Math.max(0, Math.min(worldW - vw, game.p.x * TILE - vw / 2));
    camY = Math.max(0, Math.min(worldH - vh, game.p.y * TILE - vh / 2));
    if (vw > worldW) camX = (worldW - vw) / 2;
    if (vh > worldH) camY = (worldH - vh) / 2;
    camX = Math.round(camX * scale) / scale;
    camY = Math.round(camY * scale) / scale;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#1b2a1e";
    g.fillRect(0, 0, cw, ch2);
    g.save();
    g.scale(scale, scale);
    g.translate(-camX, -camY);
    g.drawImage(game.world.image, 0, 0);

    const t = now / 1000;
    // y 순서대로 그려 앞뒤가 자연스럽게
    const draws: { y: number; f: () => void }[] = [{ y: game.p.y, f: () => drawPlayer(t) }];
    for (const m of game.mobs) if (!m.dead) draws.push({ y: m.y, f: () => drawMob(m, t, m === game.target) });
    draws.sort((a, b) => a.y - b.y).forEach((d) => d.f());
    drawFx(now);
    drawFloats(now);
    g.restore();

    // 죽었을 때 화면 어둡게
    if (game.dead) { g.fillStyle = "rgba(120,0,0,0.35)"; g.fillRect(0, 0, cw, ch2); }
    updateHud(now);
  }
  syncPause();
  raf = requestAnimationFrame(frame);

  // ---------------------------------------------------------------- 일시정지/정리
  const onHide = () => { if (document.hidden) game.persist(); };
  document.addEventListener("visibilitychange", onHide);
  addEventListener("pagehide", () => game.persist());

  return {
    pause() { menuPaused = true; syncPause(); game.persist(); },
    resume() { menuPaused = false; syncPause(); },
    stop() {
      running = false;
      portrait.removeEventListener("change", syncPause);
      cancelAnimationFrame(raf);
      game.persist();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      document.removeEventListener("visibilitychange", onHide);
    },
  };
}
