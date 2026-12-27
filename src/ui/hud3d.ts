/**
 * DOM-HUD der 3D-Fassung (Richtung "Verwittertes Eisen & Pergament").
 * Liegt an den Bildraendern, bleibt klein und blitzt nur bei Aenderung kurz
 * auf. Der Frame-Pfad vergleicht nur Zahlen/Ids und schreibt DOM ausschliesslich
 * bei echten Aenderungen — keine Allokation, wenn sich nichts aendert.
 */
import { iconUrl } from "./icons";
import type { BossBannerViewModel, HudViewModelWithBoss } from "../render3d/hud";
import { getSettings } from "../audio/settings";

export interface Hud3d {
  readonly element: HTMLDivElement;
  /** Ein Frame: gibt die Zahl der tatsaechlich geaenderten DOM-Felder zurueck. */
  update(vm: HudViewModelWithBoss): number;
  setVisible(on: boolean): void;
  dispose(): void;
}

const MAX_SLOTS = 12;

/* K447 (MENUES): ruhige Rueckmeldung an der HUD-Leiste. Reine Zeitfunktionen,
 * damit sie ohne DOM testbar sind und auch auf dem Tablet (CSS-Animationen
 * aus) per Inline-Stil laufen. */
export const XP_FLASH_S = 0.25;
export const HP_JOLT_S = 0.22;
export const HP_JOLT_PX = 4;
export const LOW_HP_RATIO = 0.25;
export const LOW_HP_PULSE_S = 1.6;

/** Erfahrung eingesammelt: kurzes Aufleuchten 1 -> 0 in 0,25 s. */
export function xpFlashStrength(ageS: number): number {
  if (!(ageS >= 0) || ageS >= XP_FLASH_S) return 0;
  return 1 - ageS / XP_FLASH_S;
}

/** Lebensleiste zuckt kurz (gedaempfter Sinus, max. 4 px, 0,22 s). */
export function hpJoltPx(ageS: number): number {
  if (!(ageS >= 0) || ageS >= HP_JOLT_S) return 0;
  const k = 1 - ageS / HP_JOLT_S;
  return Math.sin((ageS / HP_JOLT_S) * Math.PI * 3) * HP_JOLT_PX * k;
}

/** Leben unter 30 %: ruhiger Puls 0..1 (Periode 1,6 s), sonst 0. */
export function lowHpPulse(timeS: number, hpRatio: number): number {
  if (!(hpRatio > 0) || hpRatio >= LOW_HP_RATIO) return 0;
  return 0.5 + 0.5 * Math.sin((timeS / LOW_HP_PULSE_S) * Math.PI * 2);
}

/** Restzeit bis zum Boss als m:ss (z. B. 270 -> "4:30"). */
export function formatBossCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}


/** Setzt einen Inline-Stil nur bei echter Aenderung (Tablet-Budget). */
function putStyle(el: HTMLElement, prop: string, val: string): void {
  const st = el.style as unknown as Record<string, string>;
  if (st[prop] !== val) st[prop] = val;
}

export function createHud3d(): Hud3d {
  const el = document.createElement("div");
  el.id = "lf-hud";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `
    <div class="lf-hud-left">
      <span class="lf-rivet r1"></span><span class="lf-rivet r2"></span>
      <div class="lf-hud-level"><span>Stufe</span><b>1</b></div>
      <div class="lf-hud-vitals">
        <div class="lf-hud-hp">
          <span class="lf-hud-hp-label">Leben</span>
          <div class="lf-hud-hp-track"><div class="lf-hud-hp-fill"></div></div>
          <span class="lf-hud-hp-num">0</span>
        </div>
        <div class="lf-hud-xp">
          <div class="lf-hud-xp-track"><div class="lf-hud-xp-fill"></div></div>
          <span class="lf-hud-xp-label">Erfahrung</span>
        </div>
        <div class="lf-hud-slots"></div>
      </div>
    </div>
    <div class="lf-hud-boss">
      <div class="lf-hud-boss-name"></div>
      <div class="lf-hud-boss-track"><div class="lf-hud-boss-fill"></div></div>
      <div class="lf-hud-boss-count"></div>
    </div>
    <div class="lf-hud-right">
      <div class="lf-hud-time">00:00</div>
      <div class="lf-hud-boss-next"></div>
      <div class="lf-hud-kills">0 Gegner</div>
    </div>
    <div class="lf-hud-evo"></div>`;
  document.body.appendChild(el);

  const left = el.querySelector<HTMLDivElement>(".lf-hud-left")!;
  const levelNum = el.querySelector<HTMLDivElement>(".lf-hud-level b")!;
  const hpWrap = el.querySelector<HTMLDivElement>(".lf-hud-hp")!;
  const hpTrack = el.querySelector<HTMLDivElement>(".lf-hud-hp-track")!;
  const hpFill = el.querySelector<HTMLDivElement>(".lf-hud-hp-fill")!;
  const hpNum = el.querySelector<HTMLSpanElement>(".lf-hud-hp-num")!;
  const xpTrack = el.querySelector<HTMLDivElement>(".lf-hud-xp-track")!;
  const xpFill = el.querySelector<HTMLDivElement>(".lf-hud-xp-fill")!;
  const slotsEl = el.querySelector<HTMLDivElement>(".lf-hud-slots")!;
  const right = el.querySelector<HTMLDivElement>(".lf-hud-right")!;
  const timeEl = el.querySelector<HTMLDivElement>(".lf-hud-time")!;
  const bossNextEl = el.querySelector<HTMLDivElement>(".lf-hud-boss-next")!;
  const killsEl = el.querySelector<HTMLDivElement>(".lf-hud-kills")!;
  const bossEl = el.querySelector<HTMLDivElement>(".lf-hud-boss")!;
  const bossNameEl = el.querySelector<HTMLDivElement>(".lf-hud-boss-name")!;
  const bossFill = el.querySelector<HTMLDivElement>(".lf-hud-boss-fill")!;
  const bossCountEl = el.querySelector<HTMLDivElement>(".lf-hud-boss-count")!;
  const evoEl = el.querySelector<HTMLDivElement>(".lf-hud-evo")!;

  // Vergleichszustand (Primitive, kein Objekt je Frame)
  let lastLevel = -1;
  let lastHp = -1;
  let lastMaxHp = -1;
  let lastHpPct = -1;
  let lastXpPct = -1;
  let lastXpRatioRaw = -1;
  let hpJoltStart = -100;
  let xpFlashStart = -100;
  let lastTime = "";
  let lastKills = -1;
  let lastSlotCount = -1;
  let lastBossPhase = "";
  let lastBossName = "";
  let lastBossRatio = -1;
  let lastBossCount = -2;
  let lastBossNextSec = -2;
  let lastBossNextText = "";
  let lastEvoText = "";
  const slotIds: string[] = new Array(MAX_SLOTS).fill("");
  const slotKinds: string[] = new Array(MAX_SLOTS).fill("");
  const slotLevels: number[] = new Array(MAX_SLOTS).fill(-1);

  let flashLeftTimer = 0;
  let flashRightTimer = 0;

  function flashLeft(): void {
    left.classList.add("is-flash");
    if (flashLeftTimer) clearTimeout(flashLeftTimer);
    flashLeftTimer = window.setTimeout(() => {
      left.classList.remove("is-flash");
      flashLeftTimer = 0;
    }, 420);
  }
  function flashRight(): void {
    right.classList.add("is-flash");
    if (flashRightTimer) clearTimeout(flashRightTimer);
    flashRightTimer = window.setTimeout(() => {
      right.classList.remove("is-flash");
      flashRightTimer = 0;
    }, 420);
  }

  function rebuildSlots(vm: HudViewModelWithBoss): void {
    const n = Math.min(MAX_SLOTS, vm.slots.length);
    let html = "";
    for (let i = 0; i < n; i++) {
      const s = vm.slots[i];
      slotIds[i] = s.id;
      slotKinds[i] = s.kind;
      slotLevels[i] = s.level;
      const cls = s.kind === "passive" ? "lf-hud-slot is-passive" : "lf-hud-slot";
      html += `<div class="${cls}" title="${s.id}"><img src="${iconUrl(s.id)}" alt="" draggable="false"><b>${s.level}</b></div>`;
    }
    lastSlotCount = n;
    slotsEl.innerHTML = html;
  }

  function update(vm: HudViewModelWithBoss): number {
    let changed = 0;
    const st = vm.stats;

    if (st.level !== lastLevel) {
      lastLevel = st.level;
      levelNum.textContent = String(st.level);
      changed++;
      flashLeft();
    }
    const nowS = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    if (st.hp !== lastHp || st.maxHp !== lastMaxHp) {
      const drop = lastHp >= 0 && st.hp < lastHp;
      lastHp = st.hp;
      lastMaxHp = st.maxHp;
      const shown = Math.max(0, Math.round(st.hp));
      hpNum.textContent = String(shown);
      changed++;
      if (drop) {
        flashLeft();
        hpJoltStart = nowS;
      }
    }
    const pct = st.maxHp > 0 ? Math.max(0, Math.min(100, (st.hp / st.maxHp) * 100)) : 0;
    const pctInt = Math.round(pct);
    if (pctInt !== lastHpPct) {
      lastHpPct = pctInt;
      hpFill.style.width = `${pctInt}%`;
      changed++;
    }
    const xpPct = Math.max(0, Math.min(100, st.xpRatio * 100));
    const xpInt = Math.round(xpPct);
    if (lastXpRatioRaw >= 0 && st.xpRatio > lastXpRatioRaw + 1e-5) {
      xpFlashStart = nowS;
    }
    lastXpRatioRaw = st.xpRatio;
    if (xpInt !== lastXpPct) {
      lastXpPct = xpInt;
      xpFill.style.width = `${xpInt}%`;
      changed++;
    }
    // K447: Bild-Feedback nur mit Schalter "Bildwackeln" an (alles abschaltbar).
    const feedbackOn = getSettings().shake !== false;
    const ratioNow = st.maxHp > 0 ? st.hp / st.maxHp : 0;
    if (feedbackOn) {
      const jolt = hpJoltPx(nowS - hpJoltStart);
      putStyle(hpTrack, "transform", jolt !== 0 ? `translateX(${jolt.toFixed(2)}px)` : "");
      const pulse = lowHpPulse(nowS, ratioNow);
      if (ratioNow > 0 && ratioNow < LOW_HP_RATIO) {
        putStyle(hpTrack, "boxShadow", `0 0 0 1px rgba(255,96,74,${(0.20 + 0.16 * pulse).toFixed(3)}),0 0 ${(6 + 5 * pulse).toFixed(1)}px rgba(190,42,28,${(0.16 + 0.14 * pulse).toFixed(3)})`);
        putStyle(hpFill, "opacity", (0.80 + 0.16 * pulse).toFixed(3));
      } else {
        putStyle(hpTrack, "boxShadow", "");
        putStyle(hpFill, "opacity", "");
      }
      const xf = xpFlashStrength(nowS - xpFlashStart);
      if (xf > 0) {
        putStyle(xpFill, "boxShadow", `0 0 ${(6 + 10 * xf).toFixed(1)}px rgba(255,206,130,${(0.45 + 0.5 * xf).toFixed(3)}),0 0 0 1px rgba(255,236,196,${(0.35 + 0.55 * xf).toFixed(3)})`);
        putStyle(xpTrack, "boxShadow", `0 0 ${(4 + 7 * xf).toFixed(1)}px rgba(255,180,90,${(0.25 + 0.45 * xf).toFixed(3)})`);
      } else {
        putStyle(xpFill, "boxShadow", "");
        putStyle(xpTrack, "boxShadow", "");
      }
    } else {
      putStyle(hpWrap, "transform", "");
      putStyle(hpTrack, "transform", "");
      putStyle(hpTrack, "boxShadow", "");
      putStyle(hpFill, "opacity", "");
      putStyle(xpFill, "boxShadow", "");
      putStyle(xpTrack, "boxShadow", "");
    }
    const timeText = vm.top.timer.text;
    if (timeText !== lastTime) {
      lastTime = timeText;
      timeEl.textContent = timeText;
      changed++;
    }
    if (st.kills !== lastKills) {
      const up = lastKills >= 0 && st.kills > lastKills;
      lastKills = st.kills;
      killsEl.textContent = `${st.kills} Gegner`;
      changed++;
      if (up) flashRight();
    }

    // Slots: nur neu bauen, wenn Anzahl/Id/Art/Stufe abweichen
    const n = Math.min(MAX_SLOTS, vm.slots.length);
    let slotsDiffer = n !== lastSlotCount;
    if (!slotsDiffer) {
      for (let i = 0; i < n; i++) {
        const s = vm.slots[i];
        if (s.id !== slotIds[i] || s.kind !== slotKinds[i] || s.level !== slotLevels[i]) {
          slotsDiffer = true;
          break;
        }
      }
    }
    if (slotsDiffer) {
      rebuildSlots(vm);
      changed++;
      flashLeft();
    }

    // Bossleiste erst, wenn der Boss erscheint (announce/active).
    // Ohne Boss nur die kleine Zeile "Boss in m:ss" unter der Zeit.
    const boss: BossBannerViewModel | null = vm.boss;
    const showBossBar = !!boss && boss.phase !== "none";
    if (!showBossBar) {
      if (lastBossPhase !== "") {
        lastBossPhase = "";
        bossEl.classList.remove("is-on");
        changed++;
      }
    } else {
      if (lastBossPhase !== boss.phase) {
        lastBossPhase = boss.phase;
        bossEl.classList.add("is-on");
        changed++;
      }
      if (boss.bossName !== lastBossName) {
        lastBossName = boss.bossName;
        bossNameEl.textContent = boss.phase === "active"
          ? boss.bossName
          : `Ein Wächter erwacht: ${boss.bossName}`;
        changed++;
      }
      const ratio = boss.phase === "active" ? Math.round(boss.bossRatio * 100) : 0;
      if (ratio !== lastBossRatio) {
        lastBossRatio = ratio;
        bossFill.style.width = `${ratio}%`;
        changed++;
      }
      const count = boss.bossCountdown_s === null ? -1 : boss.bossCountdown_s;
      if (count !== lastBossCount) {
        lastBossCount = count;
        bossCountEl.textContent = count >= 0 ? `Noch ${count} s` : "";
        changed++;
      }
    }
    const nextSec = boss && boss.phase === "none" && boss.bossCountdown_s !== null
      ? boss.bossCountdown_s
      : -1;
    if (nextSec !== lastBossNextSec) {
      lastBossNextSec = nextSec;
      const nextText = nextSec >= 0 ? `Wächter in ${formatBossCountdown(nextSec)}` : "";
      if (nextText !== lastBossNextText) {
        lastBossNextText = nextText;
        bossNextEl.textContent = nextText;
        bossNextEl.classList.toggle("is-on", nextText !== "");
        changed++;
      }
    }

    // Evolutions-Hinweis (kleiner Chip, nie quer ueber dem Bild)
    const lines = vm.evoHint.lines;
    let evoText = "";
    if (lines.length > 0) {
      evoText = lines.length === 1 ? lines[0] : `${lines[0]}|${lines[1]}`;
    }
    if (evoText !== lastEvoText) {
      lastEvoText = evoText;
      if (!evoText) {
        evoEl.classList.remove("is-on");
        evoEl.textContent = "";
      } else {
        const parts = evoText.split("|");
        evoEl.innerHTML = `<b>${parts[0]}</b>${parts[1] ?? ""}`;
        evoEl.classList.add("is-on");
      }
      changed++;
    }
    return changed;
  }

  return {
    element: el,
    update,
    setVisible(on: boolean): void {
      el.classList.toggle("is-hidden", !on);
    },
    dispose(): void {
      if (flashLeftTimer) clearTimeout(flashLeftTimer);
      if (flashRightTimer) clearTimeout(flashRightTimer);
      el.remove();
    },
  };
}
