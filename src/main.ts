import "./style.css";
import {
  FACTIONS, MAX_CHARACTERS, NAME_POOL, validateName,
  type Character, type Faction,
} from "./data.ts";
import { drawCharacter } from "./sprites.ts";
import { addCharacter, lastSelected, loadCharacters, loadSave, removeCharacter, setCharacterLevel, setLastSelected, writeSave } from "./store.ts";
import { playIntro } from "./intro.ts";
import { startPlay, type PlayHandle } from "./play.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type Screen = "select" | "create" | "intro" | "play";

let characters = loadCharacters();
let selectedId: string | null = null;
let createFaction: Faction = "alliance";

// ---------------------------------------------------------------- 화면 전환

function show(screen: Screen) {
  for (const s of ["select", "create", "intro", "play"] as Screen[]) $(`screen-${s}`).hidden = s !== screen;
  $("app").hidden = screen === "intro" || screen === "play";
  document.body.classList.toggle("fs", screen === "intro" || screen === "play");
  current = screen;
  if (screen === "select") {
    const c = selected();
    setTheme(c ? c.faction : "neutral");
  }
  if (screen === "create") setTheme(createFaction);
}

let current: Screen = "select";

function setTheme(f: Faction | "neutral") {
  document.body.dataset.faction = f;
}

const selected = () => characters.find((c) => c.id === selectedId);

// ---------------------------------------------------------------- 캐릭터 선택

function renderSelect() {
  if (!characters.some((c) => c.id === selectedId)) {
    const last = lastSelected();
    selectedId = characters.find((c) => c.id === last)?.id ?? characters[0]?.id ?? null;
  }

  const list = $("slots");
  list.replaceChildren();
  for (const c of characters) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "slot";
    btn.setAttribute("aria-pressed", String(c.id === selectedId));

    const cv = document.createElement("canvas");
    cv.width = 56;
    cv.height = 74;
    drawCharacter(cv, c.race, 0, "rgba(0,0,0,0.12)");

    const info = document.createElement("div");
    const nm = document.createElement("div");
    nm.className = "nm";
    nm.textContent = c.name;
    const sub = document.createElement("div");
    sub.className = "sub";
    const tag = document.createElement("span");
    tag.className = `tag ${c.faction}`;
    tag.textContent = FACTIONS[c.faction].name;
    sub.append(tag, `${FACTIONS[c.faction].raceName} · 레벨 ${c.level}`);
    info.append(nm, sub);

    btn.append(cv, info);
    btn.addEventListener("click", () => {
      selectedId = c.id;
      setLastSelected(c.id);
      renderSelect();
    });
    li.append(btn);
    list.append(li);
  }

  $<HTMLButtonElement>("btn-new").disabled = characters.length >= MAX_CHARACTERS;
  $("btn-new").textContent =
    characters.length >= MAX_CHARACTERS ? `캐릭터는 최대 ${MAX_CHARACTERS}개까지예요` : "＋ 새 캐릭터 만들기";

  const c = selected();
  $<HTMLButtonElement>("btn-enter").disabled = !c;
  $<HTMLButtonElement>("btn-delete").disabled = !c;
  $("select-info").innerHTML = c
    ? `<b>${escapeHtml(c.name)}</b><br>${FACTIONS[c.faction].name} · ${FACTIONS[c.faction].raceName} · 레벨 ${c.level}`
    : "캐릭터를 선택하세요";
  setTheme(c ? c.faction : "neutral");
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

$("btn-new").addEventListener("click", () => openCreate());
$("btn-delete").addEventListener("click", () => {
  const c = selected();
  if (!c) return;
  if (!confirm(`'${c.name}' 캐릭터를 삭제할까요? 되돌릴 수 없어요.`)) return;
  characters = removeCharacter(characters, c.id);
  selectedId = null;
  if (characters.length === 0) openCreate();
  else {
    renderSelect();
    show("select");
  }
});
$("btn-enter").addEventListener("click", () => {
  const c = selected();
  if (!c) return;
  setLastSelected(c.id);
  enterWorld(c, !loadSave(c.id).introSeen);
});

// ---------------------------------------------------------------- 인트로 → 게임

let stopIntro: (() => void) | null = null;
let play: PlayHandle | null = null;

function enterWorld(c: Character, withIntro: boolean) {
  setTheme(c.faction);
  if (withIntro) runIntro(c);
  else runPlay(c);
}

function runIntro(c: Character) {
  show("intro");
  const skip = $("btn-skip");
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    stopIntro = null;
    const sv = loadSave(c.id);
    writeSave(c.id, { ...sv, introSeen: true });
    runPlay(c);
  };
  stopIntro = playIntro(
    $<HTMLCanvasElement>("intro-canvas"),
    { speaker: $("intro-speaker"), text: $("intro-text"), title: $("intro-title") },
    { name: c.name, faction: c.faction, race: c.race },
    done,
  );
  const doSkip = () => stopIntro?.();
  skip.onclick = doSkip;
  $("screen-intro").onpointerdown = (e) => { if (e.target === skip) return; doSkip(); };
}

function runPlay(c: Character) {
  play?.stop();
  show("play");
  $("pause").hidden = true;
  play = startPlay(c, (level) => {
    characters = setCharacterLevel(characters, c.id, level);
  });
}

function leavePlay() {
  play?.stop();
  play = null;
  $("pause").hidden = true;
  renderSelect();
  show("select");
}

$("btn-menu").addEventListener("click", () => { play?.pause(); $("pause").hidden = false; });
$("btn-resume").addEventListener("click", () => { $("pause").hidden = true; play?.resume(); });
$("btn-exit").addEventListener("click", leavePlay);
$("btn-replay").addEventListener("click", () => {
  const c = selected();
  if (!c) return;
  play?.stop();
  play = null;
  $("pause").hidden = true;
  runIntro(c);
});

// ---------------------------------------------------------------- 캐릭터 생성

const nameInput = $<HTMLInputElement>("name");
const createBtn = $<HTMLButtonElement>("btn-create");

function openCreate() {
  nameInput.value = "";
  createFaction = "alliance";
  updateFactionUi();
  validate();
  $<HTMLButtonElement>("btn-back").hidden = characters.length === 0;
  show("create");
  // 폰에서는 키보드가 화면을 가리지 않도록 자동 포커스하지 않습니다.
  if (matchMedia("(hover: hover)").matches) nameInput.focus();
}

function updateFactionUi() {
  document.querySelectorAll<HTMLButtonElement>(".faction-card").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.faction === createFaction));
  });
  const f = FACTIONS[createFaction];
  $("create-info").innerHTML = `<b>${f.name}</b><br>종족: ${f.raceName}`;
  setTheme(createFaction);
}

function validate(): boolean {
  const raw = nameInput.value;
  const msg = $("name-msg");
  if (raw.length === 0) {
    msg.textContent = "";
    msg.classList.remove("ok");
    createBtn.disabled = true;
    return false;
  }
  const err = validateName(raw, characters);
  msg.textContent = err ?? "사용할 수 있는 이름이에요.";
  msg.classList.toggle("ok", err === null);
  createBtn.disabled = err !== null;
  return err === null;
}

document.querySelectorAll<HTMLButtonElement>(".faction-card").forEach((b) => {
  b.addEventListener("click", () => {
    createFaction = b.dataset.faction as Faction;
    updateFactionUi();
    validate();
  });
});
nameInput.addEventListener("input", validate);
nameInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitCreate();
});

$("btn-random").addEventListener("click", () => {
  const pool = NAME_POOL[FACTIONS[createFaction].race].filter((n) => validateName(n, characters) === null);
  if (pool.length === 0) return;
  nameInput.value = pool[Math.floor(Math.random() * pool.length)];
  validate();
});

function submitCreate() {
  if (!validate()) return;
  characters = addCharacter(characters, nameInput.value, createFaction);
  const created = characters[characters.length - 1];
  selectedId = created.id;
  setLastSelected(created.id);
  renderSelect();
  show("select");
}
createBtn.addEventListener("click", submitCreate);
$("btn-back").addEventListener("click", () => {
  renderSelect();
  show("select");
});

// ---------------------------------------------------------------- 도트 캐릭터 애니메이션

const selectCanvas = $<HTMLCanvasElement>("select-canvas");
const createCanvas = $<HTMLCanvasElement>("create-canvas");

function loop(ms: number) {
  const t = ms / 1000;
  if (current === "select") {
    const c = selected();
    if (c) drawCharacter(selectCanvas, c.race, t);
    else selectCanvas.getContext("2d")!.clearRect(0, 0, selectCanvas.width, selectCanvas.height);
  } else if (current === "create") {
    drawCharacter(createCanvas, FACTIONS[createFaction].race, t);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------- 시작

if (characters.length === 0) openCreate();
else {
  renderSelect();
  show("select");
}

// 개발 서버에서만: 자동 테스트용
if (import.meta.env.DEV) {
  Object.defineProperty(window, "__w2", { get: () => ({ characters, selectedId, createFaction }) });
}

