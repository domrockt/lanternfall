/**
 * Belohnungsnamen im Truhen-Slot vollständig auf max. 2 Zeilen verteilen.
 * Bevorzugt einen Wortumbruch, wenn beide Teile passen; sonst wird das Wort
 * ausbalanciert geteilt. Es gehen nie Zeichen verloren (nur bei >2·maxChars
 * läuft eine Zeile über, statt Inhalt zu verschlucken).
 */
export function slotNameLines(name: string, maxChars = 11): string[] {
  if (name.length <= maxChars) return [name];
  const space = name.lastIndexOf(" ", maxChars);
  const useSpace = space > 0 && name.length - space - 1 <= maxChars;
  const cut = useSpace ? space : Math.ceil(name.length / 2);
  return [name.slice(0, cut).trimEnd(), name.slice(cut).trimStart()];
}

const VOWELS = "AEIOUÄÖÜ";

function isVowel(ch: string): boolean {
  return VOWELS.includes(ch);
}

/**
 * Einzelwort, das nicht in die Spalte passt: mit Trennstrich umbrechen
 * ("SEELEN-" / "LEUCHTFEUER") statt mitten im Wort abzureissen
 * ("SEELENLEU" / "CHTFEUER"). `hints` nennt natuerliche Trennstellen
 * (Zeichenindex, hinter dem der Strich sitzt) je Wort; sonst wird die
 * letzte Vokal-Konsonant-Grenze genommen, die noch in die Spalte passt.
 */
function hyphenateWord(word: string, maxChars: number, hints: Record<string, number>): [string, string] {
  const limit = Math.max(1, maxChars - 1); // Platz fuer den Trennstrich
  const hint = hints[word];
  if (hint && hint >= 2 && hint <= limit && word.length - hint <= maxChars) {
    return [word.slice(0, hint) + "-", word.slice(hint)];
  }
  let cut = -1;
  for (let i = 2; i <= limit && i < word.length; i++) {
    if (isVowel(word[i - 1]) && !isVowel(word[i]) && word.length - i <= maxChars) cut = i;
  }
  if (cut < 0) {
    cut = Math.min(limit, Math.max(word.length - maxChars, Math.ceil(word.length / 2)));
    cut = Math.max(2, Math.min(limit, cut));
  }
  return [word.slice(0, cut) + "-", word.slice(cut)];
}

/**
 * Namensumbruch fuer den Ergebnis-Screen: Worte werden an Wortgrenzen
 * gepackt; ein einzelnes, zu langes Wort wird NUR mit Trennstrich geteilt
 * (kein Buchstabenabriss). Es gehen keine Zeichen verloren.
 * `maxLines` deckelt die Zeilenzahl des 16-px-Zeilenrasters; reicht der Rest
 * auch dann nicht, laeuft die letzte Zeile ueber, statt Inhalt zu verschlucken.
 */
export function wrapNameLines(
  name: string,
  maxChars: number,
  maxLines = 2,
  hints: Record<string, number> = {},
): string[] {
  if (name.length <= maxChars) return [name];
  const lines: string[] = [];
  let rest = name;
  while (rest.length > maxChars && lines.length < maxLines - 1) {
    const space = rest.lastIndexOf(" ", maxChars);
    if (space > 0) {
      lines.push(rest.slice(0, space));
      rest = rest.slice(space + 1);
      continue;
    }
    const [head, tail] = hyphenateWord(rest, maxChars, hints);
    lines.push(head);
    rest = tail;
  }
  if (rest.length > 0) lines.push(rest);
  return lines;
}
