/**
 * Lane m11-render3d-levelup-wahl-echt — Testvertrag (K4).
 *
 * (a) `grantLevelUp(offers, 1)` wendet GENAU Index 1 an (Waffe UND Passiv),
 * (b) Out-of-Bounds/leer = No-op ohne Build-Änderung,
 * (c) `levelupCardIndexAt` trifft je Viewport (640x360, 1280x720) die 3
 *     Kartenmitten und liefert außerhalb -1 — gegen DIESELBE Geometrie, die
 *     `levelupPanelViewModel` rendert (SSOT),
 * (d) Spielermodus: Panel offen ⇒ die Sim wird nicht vorgespielt (Tick-Delta 0),
 *     nach Pick/Timeout läuft sie weiter — Pin am Entry-Rohtext + Feed-Semantik
 *     (die Messung am laufenden Entry liefert
 *     `scripts/m11-levelup-wahl-echt-probe.mjs`, Gate `worldPausedWhileOpen`),
 * (e) Bot-Pfad: Sofort-Grant von Angebot 0 wie heute (bitgleich zum
 *     `applyOneLevelUp`-Direktpfad, eigener RNG-Strom unverändert).
 */
import { describe, expect, it } from "vitest";
// @ts-ignore — Node-Typen (Muster tests/render3d-levelup-anschluss.test.ts)
import { readFileSync } from "node:fs";
// @ts-ignore
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { POWERUP_OFFER_SEED, PowerupsLayer } from "../src/render3d/powerups";
import {
  LEVELUP_PANEL_TIMEOUT_S,
  LevelupPanelFeed,
  levelupCardIndexAt,
  levelupCardIndexAtClient,
  levelupCardRects,
  levelupPanelViewModel,
  type LevelupPanelFields,
} from "../src/render3d/hud";
import { generateOffers, type Offer } from "../src/logic/levelup";
import { SeededRng } from "../src/logic/rng";
import { applyOneLevelUp, type ProgressionBuild } from "../src/sim/systems-progression";
import { SIM_EVENT } from "../src/sim/events";

const MAIN_SOURCE = readFileSync(
  fileURLToPath(new URL("../src/render3d/main.ts", import.meta.url)),
  "utf8",
);

function newLayer(): PowerupsLayer {
  return new PowerupsLayer(new THREE.Scene(), {
    texture: new THREE.Texture(), heightAt: () => 0, offerSeed: POWERUP_OFFER_SEED,
  });
}

const weaponOffer = (id: string, level: number, isNew = false): Offer => ({
  kind: "weapon", id, name: id, description: `${id} ${level}`, level, isNew, iconColor: 0,
});
const passiveOffer = (id: string, level: number, isNew = false): Offer => ({
  kind: "passive", id, name: id, description: `${id} ${level}`, level, isNew, iconColor: 0,
});

describe("(a) grantLevelUp wendet GENAU das gewählte Angebot an", () => {
  it("Waffe: Index 1 (flail 2→3) statt Index 0 (ember NEU)", () => {
    const layer = newLayer();
    layer.build = { weapons: [{ id: "flail", level: 2, timer: 0 } as never], passives: [] };
    const offers = [weaponOffer("ember", 1, true), weaponOffer("flail", 3)];

    // Rückgabe = "Powerup-Pop stand" (Vertrag von applyOffer): Waffen-Angebote
    // ändern nur den Build → false, der Build-Beweis steht unten.
    expect(layer.grantLevelUp(offers, 1)).toBe(false);

    const flail = layer.build.weapons.find((w) => w.id === "flail");
    expect(flail?.level).toBe(3);
    // Gegenprobe: Angebot 0 ist NICHT angewendet worden.
    expect(layer.build.weapons.some((w) => w.id === "ember")).toBe(false);
    expect(layer.build.weapons).toHaveLength(1);
  });

  it("Passiv: Index 1 (boots 1→2) statt Index 0 (tome NEU), Grant zählt + Pop", () => {
    const layer = newLayer();
    layer.build = { weapons: [], passives: [{ id: "boots", level: 1 } as never] };
    const offers = [passiveOffer("tome", 1, true), passiveOffer("boots", 2)];

    expect(layer.grantLevelUp(offers, 1)).toBe(true);

    expect(layer.build.passives.find((p) => p.id === "boots")?.level).toBe(2);
    expect(layer.build.passives.some((p) => p.id === "tome")).toBe(false);
    expect(layer.grantsTotal).toBe(1);
    expect(layer.pops).toHaveLength(1);
  });

  it("jeder gültige Index landet im Build (0/1/2, drei verschiedene Angebote)", () => {
    for (const index of [0, 1, 2]) {
      const layer = newLayer();
      const ids = ["ember", "frost", "thorn"];
      const offers = ids.map((id) => weaponOffer(id, 1, true));
      layer.grantLevelUp(offers, index);
      expect(layer.build.weapons.map((w) => w.id)).toEqual([ids[index]]);
    }
  });
});

describe("(b) Out-of-Bounds / leer = No-op ohne Build-Änderung", () => {
  const cases: { name: string; offers: Offer[]; index: number }[] = [
    { name: "leere Liste, Index 0", offers: [], index: 0 },
    { name: "Index = Länge", offers: [weaponOffer("ember", 1, true)], index: 1 },
    { name: "negativer Index", offers: [weaponOffer("ember", 1, true)], index: -1 },
    { name: "fraktionaler Index", offers: [weaponOffer("ember", 1, true)], index: 0.5 },
    { name: "NaN", offers: [weaponOffer("ember", 1, true)], index: Number.NaN },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const layer = newLayer();
      layer.build = { weapons: [{ id: "flail", level: 2, timer: 0 } as never], passives: [] };
      const before = layer.build;
      expect(layer.grantLevelUp(c.offers, c.index)).toBe(false);
      expect(layer.build).toBe(before);
      expect(layer.levelUpsConsumed).toBe(0);
      expect(layer.grantsTotal).toBe(0);
    });
  }
});

describe("(c) levelupCardIndexAt trifft die gerenderten Karten", () => {
  const fields: LevelupPanelFields = {
    level: 4,
    offers: [weaponOffer("ember", 2), weaponOffer("flail", 3), passiveOffer("heart", 1)],
    elapsed_s: 0.5,
  };
  for (const [w, h] of [[640, 360], [1280, 720]] as const) {
    it(`${w}x${h}: 3 Kartenmitten → 0/1/2, außerhalb → -1`, () => {
      const vm = levelupPanelViewModel(w, h, fields);
      const rects = levelupCardRects(w, h);
      expect(rects).toHaveLength(3);
      // SSOT: die Eingabe-Geometrie IST die gerenderte Geometrie.
      vm.cards.forEach((card, i) => {
        expect({ x: card.card.x, y: card.card.y, w: card.card.w, h: card.card.h })
          .toEqual({ x: rects[i].x, y: rects[i].y, w: rects[i].w, h: rects[i].h });
      });
      for (const r of rects) {
        const cx = r.x + Math.floor(r.w / 2);
        const cy = r.y + Math.floor(r.h / 2);
        expect(levelupCardIndexAt(cx, cy, w, h)).toBe(r.index);
      }
      // Randfälle: oberhalb des Bandes, im Gap zwischen Karte 1 und 2, ganz außen.
      expect(levelupCardIndexAt(rects[0].x + 1, rects[0].y - 1, w, h)).toBe(-1);
      expect(levelupCardIndexAt(rects[1].x - 1, rects[1].y + 5, w, h)).toBe(-1);
      expect(levelupCardIndexAt(-5, -5, w, h)).toBe(-1);
      expect(levelupCardIndexAt(w + 5, h + 5, w, h)).toBe(-1);
      expect(levelupCardIndexAt(Number.NaN, 10, w, h)).toBe(-1);
      // Kartenkanten sind halboffen: rechte Kante gehört nicht mehr zur Karte.
      expect(levelupCardIndexAt(rects[0].x + rects[0].w, rects[0].y + 1, w, h)).toBe(-1);
    });
  }

  it("2 Angebote: nur 2 Trefferflächen (Index 2 existiert nicht)", () => {
    const two = levelupCardRects(640, 360, 2);
    expect(two).toHaveLength(2);
    expect(levelupCardIndexAt(two[1].x + 2, two[1].y + 2, 640, 360, 2)).toBe(1);
    const three = levelupCardRects(640, 360, 3);
    expect(levelupCardIndexAt(three[2].x + 2, three[2].y + 2, 640, 360, 2)).toBe(-1);
  });

  // K3c (Reviewer-Befund): Client-Pointer → Content. Der Fall k=2 war der Fehler:
  // Backing-Pixel wurden gegen Content-Rechtecke geprüft (Klick traf daneben).
  describe("levelupCardIndexAtClient: Client → Backing → Content (/k)", () => {
    const cases = [
      // backdrop = 1:1 (kein CSS-Zoom), k=1 (1280x720)
      { name: "1280x720, CSS == Backing", canvas: [1280, 720], rect: { left: 0, top: 0, width: 1280, height: 720 }, k: 1 },
      // Gerätestandard: ?res=native (2560x1600), k=2, CSS 1:1
      { name: "2560x1600 (k=2), CSS == Backing", canvas: [2560, 1600], rect: { left: 0, top: 0, width: 2560, height: 1600 }, k: 2 },
      // k=2 UND zusätzlich CSS-halbiert (Canvas passt in ein 1280er Fenster)
      { name: "2560x1600 (k=2), CSS halbiert", canvas: [2560, 1600], rect: { left: 0, top: 0, width: 1280, height: 800 }, k: 2 },
      // k=2 mit versetztem Rahmen (Canvas zentriert, links/rechts Rand)
      { name: "2560x1600 (k=2), Rahmen versetzt", canvas: [2560, 1600], rect: { left: -480, top: -300, width: 2560, height: 1600 }, k: 2 },
    ];
    for (const c of cases) {
      it(c.name, () => {
        const [cw, ch] = c.canvas;
        const contentW = Math.floor(cw / c.k);
        const contentH = Math.floor(ch / c.k);
        const rects = levelupCardRects(contentW, contentH);
        const sx = c.rect.width / cw;
        const sy = c.rect.height / ch;
        rects.forEach((r, i) => {
          // Sichtbare Kartenmitte: Content-Pixel → CSS-Client-Pixel.
          const clientX = c.rect.left + (r.x + r.w / 2) * c.k * sx;
          const clientY = c.rect.top + (r.y + r.h / 2) * c.k * sy;
          expect(levelupCardIndexAtClient(clientX, clientY, c.rect, cw, ch)).toBe(i);
        });
        // Gegenprobe (der Reviewer-Befund): Punkt links der ersten Karte (Dim)
        // darf NICHT als Karte 0/1 gelten.
        const outsideX = c.rect.left + (rects[0].x - 20) * c.k * sx;
        expect(levelupCardIndexAtClient(outsideX, c.rect.top + (rects[0].y + 20) * c.k * sy, c.rect, cw, ch)).toBe(-1);
        // Oberhalb des Bandes ebenfalls -1; kaputter Rahmen (0x0) = -1.
        expect(levelupCardIndexAtClient(c.rect.left, c.rect.top, c.rect, cw, ch)).toBe(-1);
        expect(levelupCardIndexAtClient(10, 10, { ...c.rect, width: 0, height: 0 }, cw, ch)).toBe(-1);
      });
    }
  });
});

describe("(d) Spielermodus: Panel offen ⇒ Sim steht, danach läuft sie weiter", () => {
  it("Entry-Pin: advance nur ohne offenes Spieler-Panel (panelClockS trägt den Timeout)", () => {
    expect(MAIN_SOURCE).toContain("const levelupPaused = playerCombat && levelupFeed.open;");
    expect(MAIN_SOURCE).toContain("if (!levelupPaused) source.advance(dt);");
    expect(MAIN_SOURCE).toContain("panelClockS += dt;");
    expect(MAIN_SOURCE).toContain(
      "levelupFeed.fields(panelClockS, powerupsLayer.build.weapons, powerupsLayer.build.passives)",
    );
    // Grant erst NACH der Wahl, über die Panel-Angebote (kein zweiter RNG-Zug).
    expect(MAIN_SOURCE).toContain("const res = levelupFeed.takeResolution();");
    expect(MAIN_SOURCE).toContain("powerupsLayer.grantLevelUp(res.offers, res.index);");
    // Spielermodus-Zweig im Fan-out: Panel beginnt, Layer grantet NICHT sofort.
    expect(MAIN_SOURCE).toContain(
      "levelupFeed.begin(event.aux, powerupsLayer.build.weapons, powerupsLayer.build.passives);",
    );
    // Maus/Touch: pointerdown → dieselben Kartenrechtecke wie das Rendering.
    expect(MAIN_SOURCE).toContain('window.addEventListener("pointerdown"');
    expect(MAIN_SOURCE).toContain("levelupCardIndexAtClient(");
    expect(MAIN_SOURCE).toContain("if (e.button !== 0 || !e.isPrimary) return;");
  });

  it("Feed: pick liefert die Angebote + Index genau EINMAL (kein Doppel-Grant)", () => {
    const feed = new LevelupPanelFeed();
    feed.begin(3, [{ id: "flail", level: 2 }], [{ id: "boots", level: 1 }]);
    const fields = feed.fields(0, [{ id: "flail", level: 2 }], [{ id: "boots", level: 1 }]);
    expect(fields?.offers).toHaveLength(3);

    const res = feed.pick(1);
    expect(res).not.toBeNull();
    expect(res!.index).toBe(1);
    expect(res!.timeout).toBe(false);
    // Dieselbe Liste, die angezeigt wurde (Angebots-SSOT).
    expect(res!.offers).toEqual(fields!.offers);

    expect(feed.open).toBe(false);
    expect(feed.takeResolution()).toEqual(res);
    expect(feed.takeResolution()).toBeNull(); // genau ein Verbrauch
  });

  it("Feed: 20-s-Timeout gibt die Wahl mit Angebot 0 frei (dokumentierter Fallback)", () => {
    const feed = new LevelupPanelFeed();
    feed.begin(5, [], []);
    const first = feed.fields(10, [], []);
    expect(first).not.toBeNull();
    expect(feed.fields(10 + LEVELUP_PANEL_TIMEOUT_S - 0.1, [], [])).not.toBeNull();
    expect(feed.fields(10 + LEVELUP_PANEL_TIMEOUT_S, [], [])).toBeNull();
    expect(feed.open).toBe(false);
    const res = feed.takeResolution();
    expect(res?.index).toBe(0);
    expect(res?.timeout).toBe(true);
    expect(res?.offers).toEqual(first!.offers);
    expect(feed.takeResolution()).toBeNull();
  });

  it("Feed: leere Angebotsmenge (alles gemaxt) öffnet KEIN Panel (kein 20-s-Stillstand)", () => {
    // K3c (Reviewer-Befund 3): Endgame — alle Waffen/Passives gemaxt UND alle
    // Evolutionen angenommen → generateOffers liefert []. Vorher öffnete das ein
    // Panel mit 0 Karten: Welt stand 20 s, ohne dass man hätte wählen können.
    const weapons: { id: string; level: number }[] = [
      { id: "ember", level: 8 }, { id: "frost", level: 8 }, { id: "thorn", level: 8 },
      { id: "storm", level: 8 }, { id: "lantern", level: 8 }, { id: "flail", level: 8 },
    ];
    const passives = [
      { id: "boots", level: 5 }, { id: "tome", level: 5 }, { id: "heart", level: 5 },
      { id: "charm", level: 5 }, { id: "hourglass", level: 5 }, { id: "whetstone", level: 5 },
    ];
    // Offene Evolutionen annehmen, bis wirklich nichts mehr angeboten wird.
    const rng = new SeededRng(7);
    for (let i = 0; i < 30; i++) {
      const offers = generateOffers(weapons, passives, rng);
      if (offers.length === 0) break;
      const evo = offers.filter((o) => o.kind === "weapon" && o.level >= 8 && !weapons.some((w) => w.id === o.id));
      if (evo.length === 0) break;
      for (const e of evo) weapons.push({ id: e.id, level: 8 });
    }
    expect(generateOffers(weapons, passives, new SeededRng(7))).toHaveLength(0);

    const feed = new LevelupPanelFeed();
    feed.begin(30, weapons, passives);
    expect(feed.open).toBe(false); // KEIN Panel, keine Pause
    expect(feed.fields(0, weapons, passives)).toBeNull();
    expect(feed.takeResolution()).toBeNull();
    expect(feed.queued).toBe(0);
  });

  it("Feed: pick klemmt einen Index außerhalb der Liste auf ein gültiges Angebot", () => {
    const feed = new LevelupPanelFeed();
    feed.begin(2, [], []);
    feed.fields(0, [], []);
    const res = feed.pick(7);
    expect(res?.index).toBe(Math.min(2, res!.offers.length - 1));
    expect(res!.index).toBeLessThan(res!.offers.length);
  });

  it("Feed: mehrere Stufen in EINEM Tick (Truhen-XP) gehen nicht verloren", () => {
    const feed = new LevelupPanelFeed();
    feed.begin(3, [], []);
    feed.begin(4, [], []); // zweites LEVEL_UP im selben Frame
    expect(feed.queued).toBe(1);
    expect(feed.fields(0, [], [])?.level).toBe(3);

    expect(feed.pick(0)?.level).toBe(3);
    expect(feed.open).toBe(false);
    feed.resume([], []);          // Entry ruft das nach dem Grant
    expect(feed.queued).toBe(0);
    expect(feed.open).toBe(true); // zweites Panel steht sofort
    expect(feed.fields(1, [], [])?.level).toBe(4);
    expect(feed.pick(1)?.level).toBe(4);
    expect(feed.takeResolution()?.index).toBe(1);
    feed.resume([], []);          // nichts mehr gestaut
    expect(feed.open).toBe(false);
    expect(MAIN_SOURCE).toContain(
      "levelupFeed.resume(powerupsLayer.build.weapons, powerupsLayer.build.passives);",
    );
  });

  it("Feed: Bot-Pfad (onSimEvent ohne begin) hält den alten Vertrag", () => {
    const feed = new LevelupPanelFeed();
    feed.onSimEvent({ kind: SIM_EVENT.LEVEL_UP, tick: 7, aux: 2 } as never);
    const f = feed.fields(0, [], []);
    expect(f?.level).toBe(2);
    expect(f?.offers.length).toBeGreaterThan(0);
    // pick() schließt wie bisher (v1 pickLevelUp); die anfallende Resolution
    // verbraucht im Bot-Modus NIE der Entry (Sofort-Grant ist dort schon
    // gelaufen) — Pin: der Verbrauch hängt am playerCombat-Zweig.
    expect(feed.pick()).not.toBeNull();
    expect(feed.open).toBe(false);
    expect(MAIN_SOURCE).toContain("if (playerCombat) {\n      const res = levelupFeed.takeResolution();");
  });
});

describe("(e) Bot-Pfad bitgleich: Sofort-Grant von Angebot 0", () => {
  it("consumeLevelUp == applyOffer(offers[0] des eigenen RNG-Stroms)", () => {
    const layer = newLayer();
    const reference = newLayer();
    const rng = new SeededRng(POWERUP_OFFER_SEED);

    for (let i = 0; i < 6; i++) {
      // Bot-Pfad: ereignis-getriebener Grant (unveränderte Signatur).
      layer.consumeLevelUp();
      // Referenz: derselbe RNG-Strom, explizit Angebot 0 (v1 applyOneLevelUp).
      const offers = generateOffers(reference.build.weapons, reference.build.passives, rng, 3);
      reference.grantLevelUp(offers, 0);
    }
    expect(layer.build.weapons).toEqual(reference.build.weapons);
    expect(layer.build.passives).toEqual(reference.build.passives);
    expect(layer.levelUpsConsumed).toBe(6);
  });

  it("Bitgleich-Pin der Build-Signatur über 3 Seeds (Bot == applyOneLevelUp-Direktpfad)", () => {
    const signatures: string[] = [];
    for (const seed of [90210, 1, 777]) {
      const layer = newLayer();
      const rngDirect = new SeededRng(POWERUP_OFFER_SEED);
      let direct: ProgressionBuild = { weapons: [], passives: [] };
      for (let i = 0; i < 8; i++) {
        layer.consumeLevelUp();
        direct = applyOneLevelUp(direct, 1, rngDirect);
      }
      const sig = (b: ProgressionBuild): string => [
        ...b.weapons.map((w) => `w:${w.id}:${w.level}`),
        ...b.passives.map((p) => `p:${p.id}:${p.level}`),
      ].join("|");
      expect(sig(layer.build)).toBe(sig(direct));
      expect(layer.build.passives).toEqual(direct.passives);
      signatures.push(`${seed}:${sig(layer.build)}`);
    }
    // Der Bot-Pfad ist seed-unabhängig (POWERUP_OFFER_SEED fest) — Pin der IDs.
    expect(new Set(signatures.map((s) => s.split(":")[1])).size).toBe(1);
  });

  it("Bot-Fan-out im Entry enthält unverändert powerupsLayer.onSimEvent (Sofort-Grant)", () => {
    expect(MAIN_SOURCE).toContain("powerupsLayer.onSimEvent(event);");
    expect(MAIN_SOURCE).toContain("const playerCombat = bindSource?.combatMode === \"player\";");
  });
});
