/**
 * Themen-Datei der 3D-Menues: "Verwittertes Eisen & Pergament" (Richtung A
 * aus docs/v3/menue-entwuerfe.png). Farben, Rahmen, Schrift und Materialien
 * stehen hier zentral, damit Vorgabe die Richtung spaeter umschalten kann.
 *
 * Schrift: Cinzel (Ueberschriften) + Alegreya (Fliesstext), beide SIL OFL 1.1,
 * lokal unter src/ui/fonts/ (Lizenzen in docs/v3/LIZENZEN.md).
 */
// Woff2-Latin-Subset (SIL OFL, enthaelt Umlaute) als Data-URL eingebettet:
// keine Font-Requests, kein FOUT, unabhaengig vom Server-MIME.
import cinzelUrl from "./fonts/Cinzel-latin.woff2?inline";
import alegreyaUrl from "./fonts/Alegreya-latin.woff2?inline";
import ironUrl from "./tex/iron.jpg?url";
import paperUrl from "./tex/paper.jpg?url";
import stoneUrl from "./tex/stone.jpg?url";

export const THEME_ID = "eisen-pergament";
export const THEME_NAME = "Verwittertes Eisen & Pergament";

export const THEME_CSS = `
:root{
  --lf-font-size:16px;
  --lf-font-display:"Cinzel","Trajan Pro",Georgia,serif;
  --lf-font-body:"Alegreya",Georgia,"Times New Roman",serif;
  --lf-ink:#14100c;
  --lf-ink-2:#0b0907;
  --lf-iron-1:#333940;
  --lf-iron-2:#1d2126;
  --lf-iron-3:#14171a;
  --lf-iron-edge:#0c0e10;
  --lf-steel:#9aa1a6;
  --lf-rust:#7a4a2a;
  --lf-parch-1:#d6c4a0;
  --lf-parch-2:#b29c76;
  --lf-parch-3:#947e5a;
  --lf-parch-ink:#2b1e12;
  --lf-parch-ink-soft:#4a3520;
  --lf-bone:#efe4cc;
  --lf-bone-dim:#c9b48c;
  --lf-candle:#f4e3c4;
  --lf-amber:#ffc66f;
  --lf-amber-deep:#c07a2c;
  --lf-ember:#ffb45c;
  --lf-blood:#d8563c;
  --lf-blood-deep:#8f241b;
  --lf-safe-t:env(safe-area-inset-top,0px);
  --lf-safe-r:env(safe-area-inset-right,0px);
  --lf-safe-b:env(safe-area-inset-bottom,0px);
  --lf-safe-l:env(safe-area-inset-left,0px);
  --lf-tex-iron:none;
  --lf-tex-paper:none;
  --lf-tex-stone:none;
}
#lf-ui-root,#lf-ui-root *{box-sizing:border-box;}
#lf-ui-root{position:fixed;inset:0;z-index:30;pointer-events:none;color:var(--lf-bone);
  font-family:var(--lf-font-body);font-size:var(--lf-font-size);line-height:1.4;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;}
#lf-ui-root button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;}
#lf-ui-root button:focus-visible{outline:2px solid var(--lf-amber);outline-offset:3px;}
#lf-flow.is-on{pointer-events:auto;}
/* K518: Szene bleibt sichtbar - 38 % abgedunkelt, durch den neutralen
   Dunkelschleier leicht entsaettigt, 0,2 s ein/aus. Kein Wechselwirkungs-
   Filter/Weichzeichner (Tablet-tauglich, auch in Videoaufnahmen sauber). */
#lf-backdrop{position:fixed;inset:0;z-index:29;pointer-events:none;opacity:0;visibility:hidden;
  background:rgba(5,7,10,.38);
  transition:opacity .2s ease,visibility 0s linear .2s;}
#lf-backdrop.is-on{opacity:1;visibility:visible;transition:opacity .2s ease,visibility 0s;}

/* ---------- gemeinsame Bausteine ---------- */
.lf-plate{position:relative;color:var(--lf-bone);
  background-image:var(--lf-tex-iron),linear-gradient(180deg,#333940,#1d2126 55%,#14171a);
  background-size:auto,auto;background-blend-mode:overlay;
  border:2px solid var(--lf-iron-edge);border-radius:6px;
  box-shadow:0 3px 0 #090a0c,0 10px 24px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.18),inset 0 -2px 4px rgba(0,0,0,.6);}
.lf-rivet{position:absolute;width:9px;height:9px;border-radius:50%;
  background:radial-gradient(circle at 35% 30%,#9aa1a6,#3b4045 55%,#16181a 100%);box-shadow:0 1px 2px #000;}
.lf-parch{position:relative;color:var(--lf-parch-ink);
  background-color:#d8c39b;background-image:var(--lf-tex-paper),linear-gradient(165deg,#efe0bd,#d8c39b 58%,#bfa67c);
  background-size:auto,auto;background-blend-mode:soft-light;
  box-shadow:0 4px 0 #0a0806,0 16px 30px rgba(0,0,0,.62),inset 0 0 42px rgba(95,62,24,.55),inset 0 1px 0 rgba(255,245,220,.5);}
.lf-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:56px;min-width:200px;
  padding:12px 34px;border-radius:5px;border:2px solid #0b0c0e;position:relative;
  font-family:var(--lf-font-display);font-weight:700;font-size:calc(var(--lf-font-size)*1.2);letter-spacing:.1em;text-transform:uppercase;
  color:#ead9b8;background:linear-gradient(180deg,#3a4046,#20242a 55%,#15181b);
  box-shadow:0 4px 0 #08090a,0 12px 22px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.2),inset 0 -3px 6px rgba(0,0,0,.55);
  text-shadow:0 2px 2px #000;transition:transform .08s ease,filter .15s ease,box-shadow .15s ease;}
.lf-btn:before,.lf-btn:after{content:"";position:absolute;top:50%;width:8px;height:8px;margin-top:-4px;border-radius:50%;
  background:radial-gradient(circle at 35% 30%,#a9afb4,#3c4247 60%,#141618);box-shadow:0 1px 2px #000;}
.lf-btn:before{left:8px}.lf-btn:after{right:8px}
.lf-btn:hover,.lf-btn.is-focus{filter:brightness(1.16);}
.lf-btn.is-focus{outline:2px solid var(--lf-amber);outline-offset:3px;}
.lf-btn:active{transform:translateY(2px);box-shadow:0 2px 0 #08090a,0 6px 12px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.16);}
.lf-btn.lf-primary{color:#ffe4b4;border-color:#3a2a14;
  background:linear-gradient(180deg,#6a4a24,#3b2712 55%,#2a1b0c);
  box-shadow:0 4px 0 #120b05,0 0 34px rgba(255,165,75,.34),inset 0 1px 0 rgba(255,225,170,.34),inset 0 -3px 7px rgba(0,0,0,.6);}
.lf-btn.lf-ghost{background:linear-gradient(180deg,rgba(30,34,39,.85),rgba(14,16,19,.9));}
.lf-btn[disabled]{opacity:.45;cursor:default;}
.lf-hint{margin-top:16px;text-align:center;font-size:var(--lf-font-size);color:var(--lf-bone-dim);text-shadow:0 1px 3px #000;letter-spacing:.02em;}
#lf-ui-root .lf-hint:empty{display:none;}
.lf-hint b{color:var(--lf-candle);font-weight:600;}
.lf-eyebrow{font-family:var(--lf-font-display);font-size:max(16px,calc(var(--lf-font-size)*.72));letter-spacing:.24em;text-transform:uppercase;color:var(--lf-amber);}
.lf-screen-title{font-family:var(--lf-font-display);font-weight:700;font-size:clamp(26px,4.2vh,42px);letter-spacing:.14em;text-transform:uppercase;color:var(--lf-candle);
  text-shadow:0 2px 0 #000,0 0 22px rgba(255,170,90,.28);margin:0;}
.lf-kicker{font-family:var(--lf-font-display);font-size:max(16px,calc(var(--lf-font-size)*.75));letter-spacing:.22em;text-transform:uppercase;color:var(--lf-amber);}

/* ---------- HUD ---------- */
#lf-hud{position:fixed;inset:0;z-index:15;pointer-events:none;opacity:0;transition:opacity .25s ease;
  font-family:var(--lf-font-body);color:var(--lf-bone);}
body.lf-in-run #lf-hud{opacity:1;}
#lf-hud.is-hidden{display:none;}
.lf-hud-left{position:absolute;left:calc(var(--lf-safe-l) + 18px);top:calc(var(--lf-safe-t) + 14px);
  box-sizing:border-box;width:265px;display:grid;grid-template-columns:48px 1fr;grid-template-areas:"lvl xp" "hp hp" "slots slots";
  align-items:center;gap:4px 6px;padding:4px 3px 4px 4px;
  background-image:var(--lf-tex-iron),linear-gradient(180deg,rgba(51,57,64,.94),rgba(29,33,38,.95) 55%,rgba(20,23,26,.96));
  background-size:auto,auto;background-blend-mode:overlay;
  border:2px solid var(--lf-iron-edge);border-radius:6px;
  box-shadow:0 3px 0 #090a0c,0 10px 24px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.18),inset 0 -2px 4px rgba(0,0,0,.6);
  transition:filter .25s ease,box-shadow .25s ease;}
.lf-hud-left.is-flash{filter:brightness(1.32);box-shadow:0 0 0 1px rgba(255,190,110,.55),0 0 26px rgba(255,160,70,.35),inset 0 1px 0 rgba(255,255,255,.25);}
.lf-hud-left .lf-rivet{left:5px;}
.lf-hud-left .lf-rivet.r1{top:5px}.lf-hud-left .lf-rivet.r2{bottom:5px}
.lf-hud-level{grid-area:lvl;width:48px;height:48px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;
  background:radial-gradient(circle at 40% 32%,#4a3a26,#231a11 70%);border:2px solid #6f5836;
  box-shadow:inset 0 0 12px rgba(0,0,0,.8),0 0 16px rgba(255,170,80,.22);line-height:1;}
.lf-hud-level span{font-family:var(--lf-font-display);font-size:16px;letter-spacing:0;text-transform:uppercase;color:#c9b48c;line-height:1.05;}
.lf-hud-level b{font-family:var(--lf-font-display);font-weight:700;font-size:22px;color:#ffd79a;text-shadow:0 2px 3px #000;}
.lf-hud-vitals{display:contents;}
.lf-hud-hp{grid-area:hp;display:flex;align-items:center;gap:4px;}
.lf-hud-hp-label,.lf-hud-xp-label{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.08em;text-transform:uppercase;color:#d9c8a6;text-shadow:0 1px 2px #000;}
.lf-hud-hp-track{position:relative;flex:1;height:11px;border-radius:2px;background:#0d0b09;border:1px solid #050505;
  box-shadow:inset 0 2px 4px #000,0 1px 0 rgba(255,255,255,.08);overflow:hidden;}
.lf-hud-hp-fill{position:absolute;inset:0 auto 0 0;width:100%;background:linear-gradient(180deg,#d8563c,#8f241b 55%,#5e130e);
  box-shadow:inset 0 1px 0 rgba(255,200,160,.35),0 0 10px rgba(220,70,40,.45);transition:width .18s ease-out;}
.lf-hud-hp-num{font-family:var(--lf-font-display);font-size:16px;font-weight:700;color:#f4e3c4;text-shadow:0 1px 2px #000;min-width:32px;text-align:right;}
.lf-hud-xp{grid-area:xp;display:flex;align-items:center;gap:6px;}
.lf-hud-xp-track{position:relative;flex:1;height:5px;border-radius:2px;background:#0c0a08;border:1px solid #050505;overflow:hidden;box-shadow:inset 0 1px 3px #000;}
.lf-hud-xp-fill{position:absolute;inset:0 auto 0 0;width:0%;background:linear-gradient(90deg,#c07a2c,#ffc66f);box-shadow:0 0 8px rgba(255,180,90,.6);transition:width .2s ease-out;}
.lf-hud-slots{grid-area:slots;display:flex;gap:4px;margin-top:1px;}
.lf-hud-slot{width:36px;height:36px;position:relative;border-radius:4px;display:flex;align-items:center;justify-content:center;
  background:linear-gradient(160deg,#2c3238,#171a1e);border:1px solid #0b0c0e;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 2px 6px rgba(0,0,0,.5);}
.lf-hud-slot img{width:28px;height:28px;object-fit:contain;display:block;filter:drop-shadow(0 1px 1px #000);}
.lf-hud-slot b{position:absolute;right:-4px;bottom:-5px;width:20px;height:20px;border-radius:50%;background:#1a140d;border:1px solid #8a6a3a;
  color:#ffd28c;font-family:var(--lf-font-display);font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;line-height:1;}
.lf-hud-slot.is-passive{border-radius:50%;opacity:.92;}
.lf-hud-slot.is-new{animation:lf-pop .35s ease-out;}
@keyframes lf-pop{0%{transform:scale(.6);filter:brightness(2)}100%{transform:scale(1);filter:brightness(1)}}
.lf-hud-right{position:absolute;right:calc(var(--lf-safe-r) + 18px);top:calc(var(--lf-safe-t) + 14px);
  display:flex;flex-direction:column;align-items:flex-end;gap:2px;padding:8px 16px 10px;color:#2a1e12;
  background-color:#d2be98;background-image:var(--lf-tex-paper),linear-gradient(180deg,#e8d8b4,#c4b088);
  background-size:auto,auto;background-blend-mode:soft-light;border-radius:3px 3px 8px 8px;
  box-shadow:0 3px 0 #090a0c,0 10px 22px rgba(0,0,0,.55),inset 0 0 22px rgba(90,60,25,.45);
  clip-path:polygon(0 0,100% 0,100% 88%,94% 100%,88% 92%,82% 100%,12% 100%,6% 93%,0 100%);
  transition:filter .25s ease;}
.lf-hud-right.is-flash{filter:brightness(1.22);}
.lf-hud-time{font-family:var(--lf-font-display);font-weight:700;font-size:21px;letter-spacing:.06em;line-height:1;color:#2a1e12;}
.lf-hud-kills{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.08em;text-transform:uppercase;color:#4a3520;}
.lf-hud-boss-next{display:none;font-family:var(--lf-font-display);font-size:16px;letter-spacing:.06em;line-height:1.15;color:#4a3520;}
.lf-hud-boss-next.is-on{display:block;}
.lf-hud-boss{position:absolute;left:50%;top:calc(var(--lf-safe-t) + 16px);transform:translateX(-50%);width:min(380px,40vw);text-align:center;
  padding:6px 16px 10px;display:none;
  background-image:var(--lf-tex-iron),linear-gradient(180deg,#2a2e33,#15181b);
  background-size:auto,auto;background-blend-mode:overlay;
  border:2px solid #0a0b0c;border-radius:5px;box-shadow:0 6px 18px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.12);}
.lf-hud-boss.is-on{display:block;}
.lf-hud-boss-name{font-family:var(--lf-font-display);font-size:16px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#f0d7ad;text-shadow:0 2px 3px #000;margin-bottom:5px;}
.lf-hud-boss-track{height:9px;background:#0a0807;border:1px solid #000;box-shadow:inset 0 2px 4px #000;overflow:hidden;}
.lf-hud-boss-fill{height:100%;width:100%;background:linear-gradient(180deg,#b8452f,#6d1a13);box-shadow:0 0 12px rgba(200,60,40,.5);transition:width .15s linear;}
.lf-hud-boss-count{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:#e8c896;text-shadow:0 1px 2px #000;margin-top:4px;}
.lf-hud-evo{position:absolute;right:calc(var(--lf-safe-r) + 18px);top:calc(var(--lf-safe-t) + 112px);max-width:340px;
  padding:6px 12px;border-radius:4px;border:1px solid rgba(255,190,110,.5);background:rgba(12,10,8,.82);
  color:#ffd79c;font-family:var(--lf-font-display);font-size:16px;letter-spacing:.06em;line-height:1.35;text-align:right;
  box-shadow:0 4px 14px rgba(0,0,0,.5);display:none;}
.lf-hud-evo.is-on{display:block;}
.lf-hud-evo b{display:block;color:var(--lf-amber);font-weight:700;}

/* ---------- Titel ---------- */
.lf-screen{position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:
  calc(var(--lf-safe-t) + 18px) calc(var(--lf-safe-r) + 24px) calc(var(--lf-safe-b) + 18px) calc(var(--lf-safe-l) + 24px);}
.lf-screen.is-on{display:flex;}
.lf-screen.is-modal{background:radial-gradient(ellipse at 50% 45%,rgba(8,8,10,.78),rgba(5,6,8,.92) 75%),
  linear-gradient(180deg,rgba(6,7,10,.65),rgba(4,5,7,.88));}
.lf-title-screen{justify-content:flex-start;align-items:flex-end;background:
  radial-gradient(1200px 720px at 58% 42%,rgba(5,7,10,0) 36%,rgba(4,6,9,.42) 100%),
  linear-gradient(180deg,rgba(5,7,10,.26),rgba(5,7,10,0) 20%,rgba(5,7,10,0) 58%,rgba(5,7,10,.52));}
.lf-title-fog{position:absolute;inset:0;pointer-events:none;overflow:hidden;}
.lf-title-fog:before,.lf-title-fog:after{content:"";position:absolute;left:-25%;right:-25%;height:55%;bottom:-12%;
  background:radial-gradient(ellipse at 30% 60%,rgba(170,185,195,.18),transparent 60%),
             radial-gradient(ellipse at 70% 55%,rgba(170,185,195,.14),transparent 58%);
  filter:blur(10px);animation:lf-fog-drift 26s ease-in-out infinite alternate;}
.lf-title-fog:after{bottom:auto;top:24%;opacity:.55;animation-duration:34s;animation-direction:alternate-reverse;}
@keyframes lf-fog-drift{0%{transform:translateX(-3%)}100%{transform:translateX(4%)}}
.lf-title-vignette{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 190px 46px rgba(0,0,0,.55);}
.lf-title-panel{position:relative;margin-left:clamp(18px,3.6vw,56px);margin-bottom:clamp(10px,2.4vh,28px);width:min(520px,36vw);padding:clamp(8px,1.4vh,16px) 0;text-align:left;
  background:none;border:none;box-shadow:none;}
.lf-wordmark{display:block;width:100%;height:auto;max-height:22vh;margin:0;filter:drop-shadow(0 4px 10px rgba(0,0,0,.85)) drop-shadow(0 0 18px rgba(0,0,0,.65));}
.lf-title-tag{font-style:italic;font-size:clamp(16px,2.1vh,22px);color:#e3d2ac;margin-top:6px;letter-spacing:.04em;text-shadow:0 2px 4px #000,0 0 14px rgba(0,0,0,.9);}
.lf-title-best{display:flex;flex-direction:column;gap:2px;margin-top:8px;font-family:var(--lf-font-display);font-size:var(--lf-font-size);letter-spacing:.04em;color:#e6d4ae;text-shadow:0 2px 4px #000,0 0 12px rgba(0,0,0,.9);}
.lf-title-btns{margin-top:clamp(12px,2.4vh,26px);display:flex;justify-content:flex-start;gap:clamp(10px,1.4vw,18px);flex-wrap:wrap;}
.lf-title-btns .lf-btn{min-width:min(200px,17vw);}
.lf-title-foot{position:absolute;left:0;right:0;bottom:calc(var(--lf-safe-b) + 14px);text-align:center;padding:0 20px;}
.lf-title-foot .lf-hint{display:inline-block;margin-top:0;padding:6px 16px;border-radius:4px;background:rgba(8,9,11,.74);border:1px solid rgba(255,255,255,.08);}

/* ---------- Charakterwahl ---------- */
.lf-char-screen{flex-direction:column;gap:clamp(8px,1.6vh,18px);}
.lf-char-head{text-align:center;}
.lf-char-head .lf-kicker{display:block;margin-bottom:4px;}
.lf-char-cards{display:flex;gap:clamp(12px,2vw,28px);align-items:stretch;justify-content:center;width:min(1080px,100%);}
.lf-char-card{position:relative;flex:1 1 0;max-width:500px;min-width:0;padding:0;border-radius:10px;overflow:hidden;text-align:left;
  background:linear-gradient(180deg,rgba(28,31,35,.94),rgba(12,14,17,.96));
  border:2px solid #0c0e10;box-shadow:0 6px 0 #08090a,0 18px 36px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.12);
  transition:border-color .18s ease,box-shadow .18s ease,transform .12s ease,filter .18s ease;filter:saturate(.86) brightness(.94);}
.lf-char-card:hover{filter:saturate(.9) brightness(.96);}
.lf-char-card.is-sel{filter:none;border-color:rgba(255,190,110,.8);
  box-shadow:0 0 0 2px rgba(255,180,95,.35),0 6px 0 #08090a,0 18px 44px rgba(0,0,0,.65),0 0 46px rgba(255,155,65,.28),inset 0 1px 0 rgba(255,225,180,.25);}
.lf-char-art{position:relative;aspect-ratio:16/10;max-height:34vh;width:100%;overflow:hidden;background:#0c0e11;}
.lf-char-art img{width:100%;height:100%;object-fit:cover;object-position:50% 22%;display:block;}
.lf-char-card:not(.is-sel) .lf-char-art:after{content:"";position:absolute;inset:0;background:rgba(6,8,12,.45);}
.lf-char-card.is-sel .lf-char-art:after{content:"";position:absolute;inset:0;
  background:radial-gradient(ellipse at 50% 68%,rgba(255,165,70,.32),transparent 58%),linear-gradient(180deg,transparent 55%,rgba(16,14,11,.85) 100%);}
.lf-char-body{padding:clamp(10px,1.8vh,18px) clamp(14px,2vw,22px) clamp(12px,2vh,18px);}
.lf-char-name{font-family:var(--lf-font-display);font-weight:800;font-size:clamp(20px,2.9vh,30px);letter-spacing:.05em;color:var(--lf-candle);line-height:1.1;}
.lf-char-title{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.14em;text-transform:uppercase;color:var(--lf-amber);margin-top:4px;}
.lf-char-lead{font-size:var(--lf-font-size);color:var(--lf-bone);margin-top:8px;line-height:1.32;}
.lf-char-traits{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;}
.lf-char-traits span{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.05em;text-transform:uppercase;color:#e8d6b4;
  padding:4px 9px;border-radius:3px;background:rgba(255,190,110,.1);border:1px solid rgba(255,190,110,.3);}
.lf-char-start{font-size:var(--lf-font-size);color:var(--lf-bone-dim);margin-top:8px;}
.lf-char-best{font-family:var(--lf-font-display);font-size:var(--lf-font-size);letter-spacing:.03em;color:#e6d4ae;margin-top:6px;}
.lf-char-start b{color:var(--lf-candle);font-weight:600;}
.lf-char-pick{position:absolute;right:12px;top:12px;z-index:2;padding:5px 12px;border-radius:3px;font-family:var(--lf-font-display);font-size:16px;
  letter-spacing:.14em;text-transform:uppercase;color:#ffe2b0;background:linear-gradient(180deg,#6a4a24,#2a1b0c);
  border:1px solid #1a0f06;box-shadow:0 0 18px rgba(255,150,60,.4);display:none;}
.lf-char-card.is-sel .lf-char-pick{display:block;}
.lf-char-actions{display:flex;gap:16px;justify-content:center;flex-wrap:wrap;}

/* ---------- Pause ---------- */
.lf-pause-screen{background:transparent;}
.lf-pause-box{width:min(720px,94vw);max-height:calc(100% - 8px);overflow:auto;padding:clamp(18px,3vh,34px) clamp(20px,3vw,40px);text-align:center;
  background-image:var(--lf-tex-iron),linear-gradient(180deg,rgba(38,42,47,.97),rgba(18,21,25,.98));
  background-size:auto,auto;background-blend-mode:overlay;border:2px solid var(--lf-iron-edge);border-radius:8px;
  box-shadow:0 6px 0 #08090a,0 24px 54px rgba(0,0,0,.7),inset 0 2px 0 rgba(255,255,255,.14);}
.lf-pause-stats{display:flex;justify-content:center;gap:clamp(10px,2.4vw,28px);flex-wrap:wrap;margin:12px 0 10px;font-size:var(--lf-font-size);color:var(--lf-bone);}
.lf-pause-stats b{font-family:var(--lf-font-display);color:var(--lf-amber);font-size:1.15em;margin-left:4px;}
.lf-build{margin:10px auto 0;max-width:640px;text-align:left;font-size:var(--lf-font-size);line-height:1.55;color:var(--lf-bone);}
.lf-build-row{display:flex;gap:10px;align-items:baseline;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.08);}
.lf-build-row b{font-family:var(--lf-font-display);color:var(--lf-amber);min-width:112px;font-weight:600;letter-spacing:.06em;}
.lf-actions{margin-top:clamp(14px,2.4vh,26px);display:flex;gap:12px;justify-content:center;flex-wrap:wrap;}

/* ---------- Einstellungen ---------- */
.lf-settings-box{width:min(760px,95vw);max-height:calc(100% - 4px);overflow:auto;padding:clamp(14px,2.4vh,26px) clamp(16px,2.6vw,34px);
  background-image:var(--lf-tex-iron),linear-gradient(180deg,rgba(36,40,45,.98),rgba(16,19,22,.99));
  background-size:auto,auto;background-blend-mode:overlay;border:2px solid var(--lf-iron-edge);border-radius:8px;
  box-shadow:0 6px 0 #08090a,0 24px 54px rgba(0,0,0,.72),inset 0 2px 0 rgba(255,255,255,.14);}
.lf-settings-head{text-align:center;margin-bottom:8px;}
.lf-settings-list{display:flex;flex-direction:column;gap:6px;margin-top:8px;}
.lf-set-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:48px;padding:5px 10px 5px 14px;border-radius:5px;
  background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);}
.lf-set-row.is-focus{background:rgba(255,190,110,.1);border-color:rgba(255,190,110,.45);box-shadow:0 0 0 1px rgba(255,190,110,.18);outline:2px solid var(--lf-amber);outline-offset:1px;}
.lf-set-label{font-family:var(--lf-font-display);font-size:max(16px,calc(var(--lf-font-size)*.95));letter-spacing:.08em;text-transform:uppercase;color:var(--lf-bone);}
.lf-set-ctl{display:flex;align-items:center;gap:8px;}
.lf-set-val{min-width:64px;text-align:center;font-family:var(--lf-font-display);font-size:max(16px,calc(var(--lf-font-size)*.95));color:var(--lf-amber);}
.lf-step{width:48px;height:48px;border-radius:5px;border:2px solid #0b0c0e;background:linear-gradient(180deg,#3a4046,#181b1f);
  color:var(--lf-candle);font-family:var(--lf-font-display);font-size:22px;font-weight:700;line-height:1;
  box-shadow:0 3px 0 #08090a,inset 0 1px 0 rgba(255,255,255,.16);}
.lf-step:active{transform:translateY(2px);box-shadow:0 1px 0 #08090a;}
.lf-range{-webkit-appearance:none;appearance:none;width:clamp(120px,18vw,190px);height:48px;background:transparent;cursor:pointer;touch-action:none;}
.lf-range::-webkit-slider-runnable-track{height:8px;border-radius:4px;background:linear-gradient(90deg,#c07a2c var(--lf-fill,50%),#0c0a08 var(--lf-fill,50%));
  border:1px solid #050505;box-shadow:inset 0 2px 4px #000;}
.lf-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:26px;height:26px;margin-top:-10px;border-radius:50%;
  background:radial-gradient(circle at 38% 32%,#ffd9a0,#a56428 65%,#3a2410);border:2px solid #120b05;box-shadow:0 2px 6px #000,0 0 12px rgba(255,170,80,.4);}
.lf-range::-moz-range-track{height:8px;border-radius:4px;background:#0c0a08;border:1px solid #050505;}
.lf-range::-moz-range-progress{height:8px;border-radius:4px;background:#c07a2c;}
.lf-range::-moz-range-thumb{width:24px;height:24px;border-radius:50%;background:#e0a860;border:2px solid #120b05;}
.lf-seg{display:flex;gap:6px;}
.lf-seg button{min-height:48px;min-width:56px;padding:0 12px;border-radius:5px;border:2px solid #0b0c0e;
  font-family:var(--lf-font-display);font-size:16px;letter-spacing:.06em;text-transform:uppercase;color:#c9bda6;
  background:linear-gradient(180deg,#2c3137,#14171a);box-shadow:0 2px 0 #08090a;}
#lf-ui-root .lf-seg button{color:#c9bda6;}
#lf-ui-root .lf-seg button.is-on{color:#140c06;background:linear-gradient(180deg,#ecd2a0,#b8945c);border-color:#3a2a14;box-shadow:inset 0 1px 0 rgba(255,250,230,.5),0 0 14px rgba(255,180,90,.25);}

/* ---------- Level-up ---------- */
.lf-levelup{position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:
  calc(var(--lf-safe-t) + 14px) calc(var(--lf-safe-r) + 18px) calc(var(--lf-safe-b) + 12px) calc(var(--lf-safe-l) + 18px);
  background:transparent;pointer-events:auto;}
.lf-levelup.is-on{display:flex;animation:lf-fade-in .22s ease-out;}
@keyframes lf-fade-in{from{opacity:0}to{opacity:1}}
.lf-lu-wrap{width:min(1080px,100%);text-align:center;}
.lf-lu-head{display:flex;align-items:baseline;justify-content:center;gap:12px;flex-wrap:wrap;margin-bottom:clamp(8px,1.8vh,18px);}
.lf-lu-head h2{font-family:var(--lf-font-display);font-weight:700;font-size:clamp(22px,3.4vh,34px);letter-spacing:.12em;text-transform:uppercase;color:var(--lf-candle);
  text-shadow:0 2px 6px #000,0 0 22px rgba(255,170,90,.3);margin:0;}
.lf-lu-head .lf-lu-level{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:#e6b678;
  padding:3px 10px;border:1px solid rgba(200,160,90,.5);border-radius:3px;background:rgba(10,8,6,.55);}
.lf-lu-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(8px,1.5vw,18px);align-items:stretch;}
.lf-lu-card{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;padding:clamp(12px,2.4vh,26px) clamp(10px,1.6vw,22px) clamp(10px,1.8vh,18px);
  min-height:0;color:var(--lf-parch-ink);cursor:pointer;border:0;font-family:var(--lf-font-body);
  background-color:#d8c39b;background-image:var(--lf-tex-paper),linear-gradient(165deg,#efe0bd,#d8c39b 58%,#bfa67c);
  background-size:auto,auto;background-blend-mode:soft-light;
  box-shadow:0 4px 0 #0a0806,0 16px 30px rgba(0,0,0,.62),inset 0 0 42px rgba(95,62,24,.55),inset 0 1px 0 rgba(255,245,220,.5);
  clip-path:polygon(2% 0,98% 0,100% 3%,100% 97%,98% 100%,2% 100%,0 97%,0 3%);
  transition:transform .1s ease,filter .15s ease,box-shadow .15s ease;}
.lf-lu-card:before,.lf-lu-card:after{content:"";position:absolute;width:24px;height:24px;border:3px solid #5b4a33;opacity:.8;pointer-events:none;}
.lf-lu-card:before{left:8px;top:8px;border-right:0;border-bottom:0;}
.lf-lu-card:after{right:8px;bottom:8px;border-left:0;border-top:0;}
.lf-lu-card:hover,.lf-lu-card:focus-visible{filter:brightness(1.06);transform:translateY(-3px);outline:none;}
.lf-lu-card:not(.is-focus){filter:brightness(.9) saturate(.92);}
.lf-lu-card.is-focus{filter:brightness(1.04) saturate(1.05);transform:translateY(-8px) scale(1.03);z-index:2;box-shadow:inset 0 0 0 5px #ffb347,inset 0 0 0 9px #2a1608,0 6px 0 #0a0806,0 22px 40px rgba(0,0,0,.72),0 0 46px rgba(255,165,70,.38),inset 0 0 46px rgba(95,62,24,.55);}
.lf-lu-card.is-evo{background-color:#e0ca9e;background-image:var(--lf-tex-paper),linear-gradient(165deg,#f8e8c2,#e0caa0 58%,#c6ac80);background-size:auto,auto;background-blend-mode:soft-light;}
.lf-lu-card.is-picked{animation:lf-card-pick .28s ease-out forwards;}
@keyframes lf-card-pick{0%{filter:brightness(1.5);transform:scale(1.03)}100%{filter:brightness(1.5);transform:scale(1.06)}}
.lf-lu-icon{width:clamp(54px,10vh,86px);height:clamp(54px,10vh,86px);margin:0 auto 8px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none;
  background:radial-gradient(circle at 42% 34%,#4a3420,#1b120a 72%);border:3px solid #6b5332;
  box-shadow:inset 0 0 18px #000,0 0 24px rgba(255,165,70,.32),0 2px 0 #0a0806;}
.lf-lu-icon img{width:76%;height:76%;object-fit:contain;display:block;filter:drop-shadow(0 1px 2px #000);}
.lf-lu-name{font-family:var(--lf-font-display);font-weight:800;font-size:clamp(18px,2.5vh,26px);letter-spacing:.04em;color:#23160b;line-height:1.12;}
.lf-lu-sub{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:#6b4a24;margin-top:4px;}
.lf-lu-desc{font-family:var(--lf-font-body);font-size:var(--lf-font-size);line-height:1.32;color:#332315;margin-top:clamp(6px,1.2vh,12px);}
.lf-lu-evo{margin-top:auto;padding-top:10px;width:100%;}
.lf-lu-evo span{display:block;font-family:var(--lf-font-display);font-size:16px;letter-spacing:.05em;text-transform:uppercase;padding:6px 6px;color:#ffe2b0;
  background:linear-gradient(180deg,#5a3a1c,#2c1b0b);border:1px solid #1a0f06;border-radius:3px;box-shadow:inset 0 1px 0 rgba(255,220,160,.25);}
.lf-lu-evo.is-dim span{color:#5a4630;background:none;border:0;box-shadow:none;}
.lf-lu-card.is-evo .lf-lu-evo span{color:#ffe2b0;background:linear-gradient(180deg,#6b451f,#2c1b0b);border:1px solid #1a0f06;}
.lf-lu-hint{margin-top:clamp(6px,1.4vh,14px);font-size:var(--lf-font-size);color:#d8c6a2;text-shadow:0 1px 3px #000;}
.lf-lu-timer{margin-top:4px;font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:#c9a56a;}

/* ---------- Ergebnis / Tod / Sieg ---------- */
.lf-result-screen{overflow:hidden;}
.lf-result-screen.is-on{animation:lf-result-fade .55s ease-out;}
@keyframes lf-result-fade{from{opacity:0}to{opacity:1}}
.lf-result-screen.lf-death{background:radial-gradient(ellipse at 50% 42%,rgba(60,10,8,.5),rgba(4,4,6,.93) 72%),linear-gradient(180deg,rgba(4,4,6,.82),rgba(10,4,4,.94));}
.lf-result-screen.lf-victory{background:radial-gradient(ellipse at 50% 34%,rgba(255,150,70,.22),rgba(12,10,8,.9) 66%),linear-gradient(180deg,rgba(6,6,8,.78),rgba(18,12,8,.92));}
.lf-result-embers{position:absolute;inset:0;pointer-events:none;overflow:hidden;}
.lf-result-embers i{position:absolute;bottom:-10px;width:3px;height:3px;border-radius:50%;background:#ffb45c;box-shadow:0 0 8px #ff9a3c;
  animation:lf-ember-rise 5s linear infinite;opacity:0;}
@keyframes lf-ember-rise{0%{transform:translateY(0) translateX(0);opacity:0}12%{opacity:.9}100%{transform:translateY(-110vh) translateX(40px);opacity:0}}
.lf-result-box{position:relative;width:min(860px,95vw);max-height:calc(100% - 4px);overflow:auto;text-align:center;
  padding:clamp(14px,2.6vh,30px) clamp(16px,2.6vw,36px);
  background-image:var(--lf-tex-iron),linear-gradient(180deg,rgba(32,35,39,.95),rgba(14,16,19,.97));
  background-size:auto,auto;background-blend-mode:overlay;border:2px solid var(--lf-iron-edge);border-radius:8px;
  box-shadow:0 6px 0 #08090a,0 24px 54px rgba(0,0,0,.72),inset 0 2px 0 rgba(255,255,255,.14);}
.lf-result-screen.lf-death .lf-result-box{animation:lf-death-in 1.1s ease-out;}
.lf-result-screen.lf-victory .lf-result-box{animation:lf-victory-in 1.2s ease-out;}
@keyframes lf-death-in{0%{opacity:0;filter:brightness(.2) saturate(.2);transform:scale(.96)}100%{opacity:1;filter:none;transform:none}}
@keyframes lf-victory-in{0%{opacity:0;filter:brightness(2.2) sepia(.6);transform:scale(1.02)}100%{opacity:1;filter:none;transform:none}}
.lf-result-title{font-family:var(--lf-font-display);font-weight:800;font-size:clamp(26px,4.6vh,44px);letter-spacing:.1em;text-transform:uppercase;margin:0;
  text-shadow:0 2px 0 #000,0 0 26px rgba(255,170,90,.3);}
.lf-result-screen.lf-death .lf-result-title{color:#f0b09a;text-shadow:0 2px 0 #000,0 0 26px rgba(220,80,50,.35);}
.lf-result-screen.lf-victory .lf-result-title{color:#ffe2b0;}
.lf-result-sub{margin-top:4px;font-style:italic;font-size:var(--lf-font-size);color:var(--lf-bone-dim);}
.lf-result-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:clamp(10px,1.8vh,18px) 0 10px;}
.lf-result-stat{padding:8px 6px;border-radius:5px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);}
.lf-result-stat .k{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:var(--lf-amber);}
.lf-result-stat .v{font-family:var(--lf-font-display);font-weight:700;font-size:clamp(18px,2.8vh,26px);color:var(--lf-candle);margin-top:2px;}
.lf-dmg-table{width:100%;border-collapse:collapse;font-size:var(--lf-font-size);margin:0 auto 8px;}
.lf-dmg-table th{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:var(--lf-bone-dim);text-align:left;padding:3px 6px;border-bottom:1px solid rgba(255,255,255,.12);}
.lf-dmg-table th.num,.lf-dmg-table td.num{text-align:right;}
.lf-dmg-table td{padding:4px 6px;border-bottom:1px solid rgba(255,255,255,.07);vertical-align:middle;}
.lf-dmg-row{display:flex;align-items:center;gap:8px;}
.lf-dmg-row img{width:26px;height:26px;object-fit:contain;flex:none;}
.lf-dmg-row .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px;}
.lf-dmg-row .nm em{font-style:normal;color:var(--lf-amber);font-size:16px;margin-left:4px;}
.lf-dmg-bar{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden;min-width:40px;}
.lf-dmg-bar i{display:block;height:100%;background:linear-gradient(90deg,#c07a2c,#ffc66f);}
.lf-result-tip{margin:8px auto 0;max-width:680px;text-align:left;font-size:var(--lf-font-size);line-height:1.38;color:var(--lf-bone);
  padding:8px 12px;border-left:2px solid var(--lf-amber);background:rgba(255,190,110,.07);border-radius:0 4px 4px 0;}
.lf-result-tip b{font-family:var(--lf-font-display);font-size:16px;letter-spacing:.1em;text-transform:uppercase;color:var(--lf-amber);display:block;margin-bottom:2px;}

/* ---------- Truhe ---------- */
.lf-chest{position:absolute;left:50%;top:calc(var(--lf-safe-t) + 8px);transform:translateX(-50%);z-index:32;pointer-events:none;display:none;
  width:min(340px,62vw);padding:10px 14px 12px;text-align:center;
  background-color:#d8c39b;background-color:#d8c39b;background-image:var(--lf-tex-paper),linear-gradient(165deg,#efe0bd,#d8c39b 58%,#bfa67c);
  background-size:auto,auto;background-blend-mode:soft-light;color:#2b1e12;border-radius:5px;
  box-shadow:0 6px 0 #0a0806,0 20px 44px rgba(0,0,0,.7),0 0 60px rgba(255,160,70,.3),inset 0 0 34px rgba(95,62,24,.5);
  clip-path:polygon(2% 0,98% 0,100% 5%,100% 95%,98% 100%,2% 100%,0 95%,0 5%);}
.lf-chest.is-on{display:block;animation:lf-chest-in .2s cubic-bezier(.2,.9,.3,1.2);}
@keyframes lf-chest-in{0%{opacity:0;transform:translateX(-50%) scale(.8)}100%{opacity:1;transform:translateX(-50%) scale(1)}}
.lf-chest .lf-kicker{color:#7a4a1c;}
.lf-chest-title{font-family:var(--lf-font-display);font-weight:800;font-size:24px;letter-spacing:.08em;text-transform:uppercase;margin-top:2px;}
.lf-chest-reward{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:8px;}
.lf-chest-reward img{width:56px;height:56px;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.4));}
.lf-chest-reward .nm{font-family:var(--lf-font-display);font-weight:700;font-size:19px;color:#23160b;text-align:left;}
.lf-chest-reward .ef{font-size:var(--lf-font-size);color:#4a3520;text-align:left;line-height:1.3;}

/* ---------- K78: schwebender Touch-Stick (links, unter HUD/Bosszeile) ---------- */
#lf-touch-stick{position:fixed;left:0;top:0;z-index:22;display:none;width:0;height:0;pointer-events:none;}
#lf-touch-stick.is-on{display:block;}
.lf-stick-ring{position:absolute;left:-56px;top:-56px;width:112px;height:112px;border-radius:50%;box-sizing:border-box;
  border:3px solid rgba(239,228,204,.94);background:radial-gradient(circle,rgba(20,23,26,.20),rgba(12,14,16,.48));
  box-shadow:0 0 0 2px rgba(8,9,11,.9),0 6px 16px rgba(0,0,0,.55),inset 0 0 0 2px rgba(8,9,11,.5);}
.lf-stick-knob{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;box-sizing:border-box;
  border:3px solid #14100c;background:radial-gradient(circle at 38% 32%,#fff3d4,#e7c188 45%,#8a5a2a 100%);
  box-shadow:0 3px 8px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.5);will-change:transform;}
.lf-pause-btn{display:none;position:fixed;right:calc(var(--lf-safe-r) + 18px);bottom:calc(var(--lf-safe-b) + 16px);z-index:31;
  width:56px;height:56px;border-radius:50%;align-items:center;justify-content:center;gap:6px;padding:0;
  background-color:#1d2126;background-image:var(--lf-tex-iron),linear-gradient(180deg,#3a4046,#181b1f);background-size:auto,auto;background-blend-mode:overlay;
  border:2px solid #0b0c0e;box-shadow:0 4px 0 #08090a,0 10px 20px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.18);
  pointer-events:auto;touch-action:manipulation;}
body.lf-in-run .lf-pause-btn:not(.is-off){display:flex;}
.lf-pause-btn span{display:block;width:5px;height:20px;border-radius:1px;background:#f0d7ad;box-shadow:0 1px 2px #000;}
.lf-pause-btn:active{transform:translateY(2px);box-shadow:0 2px 0 #08090a;}
@media (max-height:520px),(max-width:980px){
  .lf-pause-btn{width:48px;height:48px;right:calc(var(--lf-safe-r) + 8px);bottom:calc(var(--lf-safe-b) + 8px);}
  .lf-pause-btn span{width:4px;height:17px;}
}

/* ---------- Banner / Steuerhinweis / Treffer / Schadenszahlen ---------- */
#lf-banner{position:fixed;left:50%;top:calc(var(--lf-safe-t) + 84px);transform:translateX(-50%);z-index:19;pointer-events:none;
  max-width:min(620px,70vw);text-align:center;padding:7px 18px;border-radius:4px;
  background-image:var(--lf-tex-iron),linear-gradient(180deg,rgba(43,48,54,.94),rgba(16,18,21,.95));
  background-size:auto,auto;background-blend-mode:overlay;
  border:1px solid #0b0c0e;box-shadow:0 6px 18px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.14);
  color:#ffe0ae;font-family:var(--lf-font-display);font-weight:600;font-size:clamp(16px,2.2vh,18px);letter-spacing:.1em;text-transform:uppercase;
  text-shadow:0 1px 2px #000;opacity:0;transition:opacity .18s linear;}
#lf-control-hint{position:fixed;left:calc(var(--lf-safe-l) + 18px);bottom:calc(var(--lf-safe-b) + 16px);z-index:18;pointer-events:none;
  max-width:min(480px,70vw);padding:8px 14px;border-radius:5px;font-size:var(--lf-font-size);line-height:1.3;color:var(--lf-bone);
  background:rgba(10,11,13,.78);border:1px solid rgba(255,200,130,.22);box-shadow:0 6px 18px rgba(0,0,0,.45);
  opacity:0;transition:opacity .35s ease;}
#lf-control-hint.is-on{opacity:1;}
#lf-control-hint:empty{display:none;}
#lf-control-hint b{color:var(--lf-amber);font-weight:600;}
#lf-hurt{position:fixed;inset:0;z-index:14;pointer-events:none;opacity:0;
  background:radial-gradient(ellipse at center,rgba(138,18,14,0) 87%,rgba(138,18,14,.25) 100%);}
.lf-pop{position:fixed;z-index:21;pointer-events:none;font-family:var(--lf-font-display);font-weight:700;font-size:16px;
  letter-spacing:.04em;text-shadow:0 1px 0 #06070c,0 0 6px rgba(0,0,0,.85);transform:translate(-50%,-50%);}

/* ---------- schmale / niedrige Bildschirme (Tablet quer 844x390) ---------- */
@media (max-height:520px),(max-width:980px){
  .lf-kicker{font-size:12px;}
  .lf-eyebrow{font-size:12px;}
  .lf-char-title{font-size:12px;}
  .lf-char-pick{font-size:11px;}
  .lf-btn{min-height:50px;min-width:160px;padding:8px 24px;font-size:calc(var(--lf-font-size)*1.05);}
  .lf-title-panel{width:min(430px,48vw);padding:6px 0;}
  .lf-title-tag{font-size:16px;margin-top:4px;}
  .lf-title-btns{margin-top:10px;gap:8px;}
  .lf-title-btns .lf-btn{min-width:min(150px,21vw);padding:8px 14px;}
  .lf-char-art{aspect-ratio:16/7;max-height:26vh;}
  .lf-char-body{padding:8px 12px 10px;}
  .lf-char-lead{margin-top:4px;line-height:1.24;}
  .lf-char-traits{margin-top:5px;}
  .lf-char-traits span{font-size:10px;padding:2px 6px;}
  .lf-char-start{margin-top:4px;}
  .lf-hud-left{left:calc(var(--lf-safe-l) + 8px);top:calc(var(--lf-safe-t) + 8px);padding:5px 10px 5px 7px;gap:7px;}
  .lf-hud-level{width:34px;height:34px;}
  .lf-hud-level b{font-size:16px;}
  .lf-hud-level span{font-size:6px;}
  .lf-hud-vitals{min-width:170px;gap:3px;}
  .lf-hud-hp-track{height:9px;}
  .lf-hud-hp-label{font-size:10px;letter-spacing:.08em;}
  .lf-hud-hp-num{font-size:12px;min-width:28px;}
  .lf-hud-xp-label{display:none;}
  .lf-hud-slot{width:26px;height:26px;}
  .lf-hud-slot img{width:20px;height:20px;}
  .lf-hud-slot b{width:14px;height:14px;font-size:8px;}
  .lf-hud-right{right:calc(var(--lf-safe-r) + 8px);top:calc(var(--lf-safe-t) + 8px);padding:5px 10px 7px;}
  .lf-hud-time{font-size:17px;}
  .lf-hud-kills{font-size:8px;}
  .lf-hud-boss-next{font-size:8px;}
  .lf-hud-boss{top:calc(var(--lf-safe-t) + 8px);width:min(320px,38vw);padding:4px 10px 7px;}
  .lf-hud-boss-name{font-size:11px;margin-bottom:3px;}
  .lf-hud-boss-count{font-size:9px;}
  .lf-hud-boss-track{height:7px;}
  .lf-hud-evo{top:calc(var(--lf-safe-t) + 64px);font-size:9px;padding:4px 8px;}
  .lf-lu-head{margin-bottom:6px;}
  .lf-lu-head h2{font-size:20px;}
  .lf-lu-head .lf-lu-level{font-size:12px;}
  .lf-lu-card{padding:10px 8px 8px;}
  .lf-lu-icon{width:48px;height:48px;margin-bottom:4px;border-width:2px;}
  .lf-lu-name{font-size:17px;}
  .lf-lu-sub{font-size:10px;margin-top:2px;}
  .lf-lu-desc{margin-top:5px;line-height:1.24;}
  .lf-lu-evo{padding-top:6px;}
  .lf-lu-evo span{font-size:10px;padding:4px 3px;letter-spacing:.05em;}
  .lf-lu-hint{margin-top:6px;}
  .lf-lu-timer{margin-top:2px;font-size:9px;}
  .lf-settings-box{padding:3px 12px;}
  .lf-settings-box .lf-hint{margin-top:2px;}
  .lf-settings-head{margin-bottom:2px;}
  .lf-settings-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;margin-top:2px;}
  .lf-set-row{min-height:48px;padding:1px 5px 1px 8px;gap:5px;}
  .lf-set-label{font-size:11px;letter-spacing:.05em;}
  .lf-set-val{min-width:38px;font-size:12px;}
  .lf-set-ctl{gap:4px;}
  .lf-range{width:84px;height:48px;}
  .lf-step{width:48px;height:48px;font-size:18px;}
  .lf-seg button{min-width:48px;padding:0 8px;font-size:10px;}
  .lf-result-box{padding:10px 12px;}
  .lf-result-stats{gap:5px;margin:6px 0;}
  .lf-result-stat{padding:4px 3px;}
  .lf-result-stat .k{font-size:8px;}
  .lf-result-stat .v{font-size:17px;}
  .lf-dmg-table th{font-size:10px;}
  .lf-dmg-table td{padding:2px 4px;}
  .lf-dmg-row img{width:22px;height:22px;}
  .lf-dmg-row .nm em{font-size:10px;}
  .lf-result-tip{padding:5px 8px;line-height:1.28;}
  .lf-result-tip b{font-size:11px;}
  .lf-chest{top:calc(var(--lf-safe-t) + 6px);padding:8px 10px 9px;width:min(300px,58vw);}
  .lf-chest-title{font-size:19px;}
  .lf-chest-reward img{width:44px;height:44px;}
  #lf-banner{top:calc(var(--lf-safe-t) + 58px);padding:5px 12px;font-size:13px;}
  .lf-pop{font-size:12px;}
  #lf-control-hint{padding:6px 10px;bottom:calc(var(--lf-safe-b) + 8px);left:calc(var(--lf-safe-l) + 8px);}
}
@media (max-height:400px){
  .lf-char-art{max-height:20vh;}
  .lf-char-lead{font-size:16px;}
  .lf-result-box{padding:8px 12px;}
  .lf-result-stats{margin:4px 0 4px;}
  .lf-result-tip{padding:4px 8px;margin-top:4px;line-height:1.22;}
  .lf-actions{margin-top:8px;}
  .lf-result-sub{margin-top:1px;}
  .lf-lu-evo span{font-size:10px;}
}
/* K518: Fuer Daumen - Tasten im Menue rechts und links erreichbar. */
#lf-ui-root.lf-touch .lf-actions,
#lf-ui-root.lf-touch .lf-char-actions,
#lf-ui-root.lf-touch .lf-title-btns{justify-content:space-between;width:100%;gap:12px;}
#lf-ui-root.lf-touch .lf-title-btns .lf-btn{flex:1 1 0;}
#lf-ui-root.lf-touch .lf-actions .lf-btn,
#lf-ui-root.lf-touch .lf-char-actions .lf-btn{flex:1 1 0;min-width:0;}
#lf-ui-root.lf-touch .lf-char-actions{max-width:min(720px,100%);}
`;

let injected = false;

/** Injiziert Schrift und Theme-CSS einmalig in den Dokumentkopf. */
export function injectTheme(): void {
  if (injected || typeof document === "undefined") return;
  injected = true;
  const style = document.createElement("style");
  style.id = "lf-ui-theme";
  style.textContent = `
@font-face{font-family:"Cinzel";src:url("${cinzelUrl}") format("woff2");font-weight:400 900;font-display:swap;}
@font-face{font-family:"Alegreya";src:url("${alegreyaUrl}") format("woff2");font-weight:400 900;font-display:swap;}
${THEME_CSS}
`;
  document.head.appendChild(style);
  // Schmiede-Materialien (Modus "bild"): verwittertes Eisen, Pergament, Stein.
  document.documentElement.style.setProperty("--lf-tex-iron", `url("${ironUrl}")`);
  document.documentElement.style.setProperty("--lf-tex-paper", `url("${paperUrl}")`);
  document.documentElement.style.setProperty("--lf-tex-stone", `url("${stoneUrl}")`);
}
