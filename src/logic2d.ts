import type { Faction, Race } from "./data.ts";
import { loadSave, writeSave, type SaveData } from "./store.ts";
import { buildWorld, MH, MW, type Pos, type World } from "./world.ts";

export type MobKind = "slime" | "wolf" | "scout";

export const MOB_DEF: Record<MobKind, { hp: number; dmg: number; speed: number; aggro: number; cd: number; xp: number; gold: number; level: number; size: number }> = {
  slime: { hp: 30, dmg: 4, speed: 1.4, aggro: 2.5, cd: 1.6, xp: 12, gold: 2, level: 1, size: 0.9 },
  wolf: { hp: 55, dmg: 7, speed: 3.0, aggro: 5, cd: 1.3, xp: 22, gold: 5, level: 3, size: 1.1 },
  scout: { hp: 90, dmg: 11, speed: 2.4, aggro: 5.5, cd: 1.5, xp: 40, gold: 12, level: 5, size: 1.4 },
};

export type Mob = {
  id: number;
  kind: MobKind;
  x: number; y: number;
  homeX: number; homeY: number;
  hp: number; maxHp: number;
  dead: boolean; respawnAt: number;
  atkAt: number;
  aggro: boolean;
  wanderAt: number; wx: number; wy: number;
  face: 1 | -1;
};

export const SKILLS = [
  { id: "strike", name: "강타", icon: "⚔️", cd: 2.2, cost: 0 },
  { id: "fire", name: "화염구", icon: "🔥", cd: 3.5, cost: 12 },
  { id: "whirl", name: "회전베기", icon: "🌀", cd: 7, cost: 20 },
  { id: "heal", name: "치유", icon: "💚", cd: 10, cost: 25 },
] as const;

export const QUESTS: { kind: MobKind; n: number; xp: number; gold: number }[] = [
  { kind: "slime", n: 5, xp: 45, gold: 20 },
  { kind: "wolf", n: 4, xp: 90, gold: 45 },
  { kind: "scout", n: 3, xp: 180, gold: 120 },
];

export type GameEvent =
  | { k: "float"; x: number; y: number; text: string; color: string }
  | { k: "log"; text: string }
  | { k: "fx"; type: "slash" | "fire" | "whirl" | "heal" | "hit"; x: number; y: number; tx: number; ty: number }
  | { k: "levelup" }
  | { k: "quest" }
  | { k: "victory" }
  | { k: "die" };

export const MAX_LEVEL = 10;
export const xpNeed = (lv: number) => 40 + lv * 25;
export const maxHpOf = (lv: number) => 80 + lv * 20;
export const maxMpOf = (lv: number) => 40 + lv * 8;
const SPEED = 4.6; // 타일/초
const RESPAWN = 14;

export class Game {
  world: World;
  mobs: Mob[] = [];
  events: GameEvent[] = [];
  time = 0;
  p = { x: 0, y: 0, hp: 0, mp: 0, face: 1 as 1 | -1, walking: false, hitUntil: 0, deadUntil: 0 };
  save: SaveData;
  target: Mob | null = null;
  input = { x: 0, y: 0 };
  skillReady: number[] = [0, 0, 0, 0];
  private atkReady = 0;
  private saveAt = 0;
  private nextId = 1;
  private rng = Math.random;
  victoryShown = false;

  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly race: Race;

  constructor(id: string, name: string, faction: Faction, race: Race) {
    this.id = id;
    this.name = name;
    this.faction = faction;
    this.race = race;
    this.world = buildWorld(faction);
    this.save = loadSave(id);
    this.p.x = this.world.spawn.x;
    this.p.y = this.world.spawn.y;
    this.p.hp = this.maxHp;
    this.p.mp = this.maxMp;
    this.spawnMobs();
  }

  get level() { return this.save.level; }
  get maxHp() { return maxHpOf(this.save.level); }
  get maxMp() { return maxMpOf(this.save.level); }
  get quest() { return QUESTS[this.save.quest] ?? null; }
  get dead() { return this.time < this.p.deadUntil; }

  enemyName() { return this.faction === "alliance" ? "호드 정찰병" : "얼라이언스 정찰병"; }
  mobName(k: MobKind) { return k === "slime" ? "슬라임" : k === "wolf" ? "늑대" : this.enemyName(); }

  private walkable(x: number, y: number) { return !this.world.blocked(x, y); }

  private findSpot(c: Pos, r: number): Pos {
    for (let i = 0; i < 60; i++) {
      const a = this.rng() * Math.PI * 2, d = 1 + this.rng() * r;
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      const sp = this.world.spawn;
      if (x > 2 && y > 2 && x < MW - 2 && y < MH - 2 && this.walkable(x, y) && Math.hypot(x - sp.x, y - sp.y) > 6) return { x, y };
    }
    return { x: c.x, y: c.y };
  }

  private spawnMobs() {
    const { spawn, camp } = this.world;
    const lerp = (k: number): Pos => ({ x: spawn.x + (camp.x - spawn.x) * k, y: spawn.y + (camp.y - spawn.y) * k });
    const add = (kind: MobKind, c: Pos, r: number) => {
      const s = this.findSpot(c, r);
      this.mobs.push({
        id: this.nextId++, kind, x: s.x, y: s.y, homeX: s.x, homeY: s.y,
        hp: MOB_DEF[kind].hp, maxHp: MOB_DEF[kind].hp, dead: false, respawnAt: 0, atkAt: 0,
        aggro: false, wanderAt: 0, wx: s.x, wy: s.y, face: 1,
      });
    };
    for (let i = 0; i < 9; i++) add("slime", lerp(0.17), 7);
    for (let i = 0; i < 8; i++) add("wolf", lerp(0.45), 9);
    for (let i = 0; i < 6; i++) add("scout", camp, 5);
  }

  // ---------------------------------------------------------------- 매 프레임

  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const p = this.p;

    if (this.dead) {
      p.walking = false;
    } else if (p.deadUntil > 0 && this.time >= p.deadUntil) {
      p.deadUntil = 0;
      p.hp = this.maxHp;
      p.mp = this.maxMp;
      p.x = this.world.spawn.x;
      p.y = this.world.spawn.y;
      this.target = null;
      this.log("거점에서 되살아났어요.");
    }

    if (!this.dead) {
      let { x: ix, y: iy } = this.input;
      const len = Math.hypot(ix, iy);
      if (len > 1) { ix /= len; iy /= len; }
      p.walking = len > 0.08;
      if (p.walking) {
        const nx = p.x + ix * SPEED * dt, ny = p.y + iy * SPEED * dt;
        if (this.walkable(nx, p.y)) p.x = nx;
        if (this.walkable(p.x, ny)) p.y = ny;
        if (Math.abs(ix) > 0.15) p.face = ix > 0 ? 1 : -1;
      }
      // 자동 공격
      const t = this.target;
      if (t && !t.dead && this.time >= this.atkReady && this.dist(t) <= 1.7) {
        this.atkReady = this.time + 1.0;
        this.hurtMob(t, 5 + this.level * 2 + Math.floor(this.rng() * 4), "slash");
      }
      // 기력 회복
      p.mp = Math.min(this.maxMp, p.mp + (1.6 + this.level * 0.15) * dt);
      if (!this.mobs.some((m) => m.aggro && !m.dead)) p.hp = Math.min(this.maxHp, p.hp + 0.9 * dt);
    }

    for (const m of this.mobs) this.updateMob(m, dt);
    if (this.target && (this.target.dead || this.dist(this.target) > 12)) this.target = null;

    if (this.time >= this.saveAt) { this.saveAt = this.time + 5; this.persist(); }
  }

  dist(m: { x: number; y: number }) { return Math.hypot(m.x - this.p.x, m.y - this.p.y); }

  private updateMob(m: Mob, dt: number) {
    const def = MOB_DEF[m.kind];
    if (m.dead) {
      if (this.time >= m.respawnAt) { m.dead = false; m.hp = m.maxHp; m.x = m.homeX; m.y = m.homeY; m.aggro = false; }
      return;
    }
    const d = this.dist(m);
    if (!this.dead && (m.kind !== "slime" ? d < def.aggro : d < def.aggro && m.hp < m.maxHp) && d < def.aggro) m.aggro = true;
    if (m.kind === "slime" && !m.aggro && d < 1.6 && !this.dead) m.aggro = true;
    if (this.dead || Math.hypot(m.x - m.homeX, m.y - m.homeY) > 14) m.aggro = false;

    let tx = m.wx, ty = m.wy, sp = def.speed * 0.4;
    if (m.aggro) {
      tx = this.p.x; ty = this.p.y; sp = def.speed;
      if (d <= 1.2) {
        sp = 0;
        if (this.time >= m.atkAt) {
          m.atkAt = this.time + def.cd;
          this.hurtPlayer(def.dmg + Math.floor(this.rng() * 3), m);
        }
      }
    } else if (Math.hypot(m.x - m.homeX, m.y - m.homeY) > 0.5 && m.hp < m.maxHp) {
      tx = m.homeX; ty = m.homeY; sp = def.speed;
      m.hp = Math.min(m.maxHp, m.hp + 8 * dt);
    } else if (this.time >= m.wanderAt) {
      m.wanderAt = this.time + 2 + this.rng() * 3;
      const s = this.findSpot({ x: m.homeX, y: m.homeY }, 2.5);
      m.wx = s.x; m.wy = s.y;
    }
    const dx = tx - m.x, dy = ty - m.y, dd = Math.hypot(dx, dy);
    if (dd > 0.15 && sp > 0) {
      const sx = (dx / dd) * sp * dt, sy = (dy / dd) * sp * dt;
      if (this.walkable(m.x + sx, m.y)) m.x += sx;
      if (this.walkable(m.x, m.y + sy)) m.y += sy;
      if (Math.abs(dx) > 0.1) m.face = dx > 0 ? 1 : -1;
    }
  }

  // ---------------------------------------------------------------- 전투

  private log(text: string) { this.events.push({ k: "log", text }); }
  private float(x: number, y: number, text: string, color: string) { this.events.push({ k: "float", x, y, text, color }); }

  private hurtPlayer(n: number, from: Mob) {
    const p = this.p;
    p.hp -= n;
    p.hitUntil = this.time + 0.25;
    this.float(p.x, p.y - 1.2, `-${n}`, "#ff6b5e");
    this.events.push({ k: "fx", type: "hit", x: from.x, y: from.y, tx: p.x, ty: p.y });
    if (p.hp <= 0) {
      p.hp = 0;
      p.deadUntil = this.time + 3;
      this.events.push({ k: "die" });
      this.log("쓰러졌어요… 잠시 후 거점에서 되살아나요.");
      for (const m of this.mobs) m.aggro = false;
    }
  }

  private hurtMob(m: Mob, n: number, fx: "slash" | "fire" | "whirl") {
    if (m.dead) return;
    m.hp -= n;
    m.aggro = true;
    this.float(m.x, m.y - 1, String(n), fx === "fire" ? "#ffb04a" : "#fff3b0");
    this.events.push({ k: "fx", type: fx, x: this.p.x, y: this.p.y, tx: m.x, ty: m.y });
    if (m.hp <= 0) this.killMob(m);
  }

  private killMob(m: Mob) {
    const def = MOB_DEF[m.kind];
    m.dead = true;
    m.hp = 0;
    m.aggro = false;
    m.respawnAt = this.time + RESPAWN;
    this.log(`${this.mobName(m.kind)} 처치! 경험치 +${def.xp}, 골드 +${def.gold}`);
    this.float(m.x, m.y - 1.6, `+${def.xp}xp`, "#9fe3ff");
    this.save.gold += def.gold;
    this.gainXp(def.xp);
    const q = this.quest;
    if (q && q.kind === m.kind) {
      this.save.progress++;
      if (this.save.progress >= q.n) {
        this.save.gold += q.gold;
        this.log(`퀘스트 완료! 경험치 +${q.xp}, 골드 +${q.gold}`);
        this.save.quest++;
        this.save.progress = 0;
        this.gainXp(q.xp);
        if (!this.quest && !this.victoryShown) { this.victoryShown = true; this.events.push({ k: "victory" }); }
      }
      this.events.push({ k: "quest" });
    }
    this.persist();
  }

  private gainXp(n: number) {
    const s = this.save;
    if (s.level >= MAX_LEVEL) return;
    s.xp += n;
    while (s.level < MAX_LEVEL && s.xp >= xpNeed(s.level)) {
      s.xp -= xpNeed(s.level);
      s.level++;
      this.p.hp = this.maxHp;
      this.p.mp = this.maxMp;
      this.events.push({ k: "levelup" });
      this.log(`레벨 업! 레벨 ${s.level}`);
      this.float(this.p.x, this.p.y - 1.8, "LEVEL UP!", "#ffe14a");
    }
    if (s.level >= MAX_LEVEL) s.xp = 0;
  }

  // ---------------------------------------------------------------- 조작

  /** 가장 가까운 살아 있는 몬스터 (반경 안) */
  nearest(range: number): Mob | null {
    let best: Mob | null = null, bd = range;
    for (const m of this.mobs) {
      if (m.dead) continue;
      const d = this.dist(m);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  cycleTarget() {
    const near = this.mobs.filter((m) => !m.dead && this.dist(m) < 9).sort((a, b) => this.dist(a) - this.dist(b));
    if (near.length === 0) { this.target = null; return; }
    const i = this.target ? near.indexOf(this.target) : -1;
    this.target = near[(i + 1) % near.length];
  }

  /** 화면을 탭한 월드 좌표에서 몬스터 고르기 */
  selectAt(x: number, y: number): boolean {
    let best: Mob | null = null, bd = 1.6;
    for (const m of this.mobs) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - x, m.y - 0.4 - y);
      if (d < bd) { bd = d; best = m; }
    }
    if (best) this.target = best;
    return !!best;
  }

  /** 스킬 사용. 대상이 없으면 가까운 적을 자동으로 고릅니다(폰에서 편하게). */
  cast(i: number): boolean {
    if (this.dead) return false;
    const sk = SKILLS[i];
    if (this.time < this.skillReady[i]) return false;
    if (this.p.mp < sk.cost) { this.float(this.p.x, this.p.y - 1.3, "기력 부족", "#9fb6ff"); return false; }
    const lv = this.level;
    const base = 8 + lv * 3;
    const needsTarget = sk.id === "strike" || sk.id === "fire";
    if (needsTarget) {
      if (!this.target || this.target.dead) this.target = this.nearest(sk.id === "fire" ? 7 : 4);
      const t = this.target;
      if (!t) { this.float(this.p.x, this.p.y - 1.3, "대상이 없어요", "#ffffff"); return false; }
      const range = sk.id === "fire" ? 7 : 2.0;
      if (this.dist(t) > range) { this.float(this.p.x, this.p.y - 1.3, "너무 멀어요", "#ffffff"); return false; }
      this.p.face = t.x >= this.p.x ? 1 : -1;
      this.pay(i);
      if (sk.id === "strike") this.hurtMob(t, Math.round(base * 1.6) + Math.floor(this.rng() * 5), "slash");
      else this.hurtMob(t, Math.round(base * 1.9) + Math.floor(this.rng() * 6), "fire");
      return true;
    }
    this.pay(i);
    if (sk.id === "whirl") {
      this.events.push({ k: "fx", type: "whirl", x: this.p.x, y: this.p.y, tx: this.p.x, ty: this.p.y });
      let hit = 0;
      for (const m of this.mobs) if (!m.dead && this.dist(m) <= 2.4) { hit++; this.hurtMob(m, Math.round(base * 1.2) + Math.floor(this.rng() * 4), "whirl"); }
      if (hit === 0) this.float(this.p.x, this.p.y - 1.3, "빗나감", "#ffffff");
    } else {
      const n = Math.round(this.maxHp * 0.35);
      this.p.hp = Math.min(this.maxHp, this.p.hp + n);
      this.float(this.p.x, this.p.y - 1.3, `+${n}`, "#7dff9a");
      this.events.push({ k: "fx", type: "heal", x: this.p.x, y: this.p.y, tx: this.p.x, ty: this.p.y });
    }
    return true;
  }

  private pay(i: number) {
    this.p.mp -= SKILLS[i].cost;
    this.skillReady[i] = this.time + SKILLS[i].cd;
  }

  persist() { writeSave(this.id, this.save); }
}
