# Lane m11-enemies-humanoid16-nachlauf

Anlass: repost-Urteil 9/16 (docs/lanes/m11-enemies-humanoid-16-repost-urteil.md) → 7 FAIL-Typen;
Rebind-Lane (docs/lanes/m11-render3d-humanoid16-rebind.md) hat die 15 PASS-Typen bereits neu
abgeleitet. Diese Lane: Re-Forge der 7 FAIL-Typen mit den neuen Schmiede-Hebeln (Vorder+Rück-Modus
automatisch an, `pin_colors`, QA-Messwerte `result.json → qa`; Claude-Freigabe 11:30Z in
~/games/.assetforge/requests.md) + Re-Derivation nur der neu PASS-Typen.

Karten: #20755 (K1 Rezepte) · #20756 (K2 Submits + QA) · #20757 (K3 Re-Derivation + Hartgate) ·
#20758 (K4 Kurzurteil + Abschluss). Belege nach `~/games/.evidence/m11-enemies-humanoid16-nachlauf/`.

FAIL-Liste (Urteil alt):

| Typ | Klasse | Note alt | Hebel neu |
|---|---|---|---|
| cultist | (a) | 2 | (a)-Wording am Rezeptanfang (Kapuzenöffnung weitet sich seitlich, Kapuze nie über Jochbein) |
| ghoul | (c) | 2 | Färbung ZUERST: „sickly swamp-green skin, olive green (#7C8A4C) all over the body, green skin, NOT grey" + „sickly grey hide"→„swamp-green hide", „darker grey patches"→„darker green patches"; `pin_colors [#7C8A4C,#5E6B3A]` zusätzlich |
| wraith | (a) | 2 | (a)-Wording am Rezeptanfang (Kapuze über Brauen zurück gezogen, Augenhöhle mit Glanz in allen Frames) |
| banshee | (a) | 2 | (a)-Wording am Rezeptanfang (Haarschleier hinter dem Ohr, keine Strähnen über dem Auge) |
| witchling | (a) | 3 | (a)-Wording am Rezeptanfang (Kapuzensaum endet über der Augenbraue, Auge an der Außenkante) |
| lich | (a) | 2 | (a)-Wording am Rezeptanfang (Krone hinter der Haarlinie, beide Augenhöhlen aus jedem Winkel) |
| voidcaller | (a)+(c) | 1 | Färbung ZUERST: „glowing ember-orange void sigil (#E8A33D) … stays ember orange after palette snapping, NOT white"; `pin_colors [#E8A33D,#C26E2A]` zusätzlich; (a)-Wording bleibt (bereits maximal explizit) |

Konzeptbild-Belege (K1-Pflicht, gesichtet):

- **ghoul** `done/20261129-051534-ghoul-d0a6/concept.png`: Konzept KOMPLETT GRAU — das alte Rezept
  sagte selbst „sickly grey hide", FLUX hat das korrekt befolgt. Belegt die Regel: Pin allein kann
  kein Grün erzeugen (Pin-Anteil d0a6 nur 0,36 %, Claude 11:30Z) → Rezeptfarbe ist der erste Hebel.
- **voidcaller** `done/20261129-081012-voidcaller-8c6b/concept.png`: Ember-Orange-Sigil im Konzept
  VORHANDEN und glühend — der Verlust passiert in der Palette-Adaption → hier greift `pin_colors`.
- (a)-Typen: Fehlbild ist Kapuzen-/Profil-Geometrie (3D), Haupt-Hebel ist der seit 11:20Z aktive
  Vorder+Rück-Modus (automatisch an, harpy-fbtest-Beleg); Wording ergänzt ihn.

Vorder+Rück-Modus: automatisch (kein Rezept-Feld, Claude 11:20Z). pin_colors: nur zusätzlich
(ghoul, voidcaller), nie statt der Rezeptfarbe.
