/**
 * M10 "menu-touch-targets": reine Geometrie fuer Touch-Hit-Zonen.
 * Jede Trefferflaeche ist mindestens 44x44 logische Pixel und bleibt
 * (wenn moeglich) vollstaendig innerhalb der View.
 */
export const MIN_TOUCH_SIZE = 44;

export interface TouchRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clampAxis(center: number, size: number, viewSize: number): number {
  if (size >= viewSize) return size / 2;
  const half = size / 2;
  return Math.min(viewSize - half, Math.max(half, center));
}

/** Zentriertes Treffer-Rechteck: mind. min x min, in der View gehalten. */
export function fitTouchRect(
  cx: number,
  cy: number,
  w: number,
  h: number,
  viewW: number,
  viewH: number,
  min = MIN_TOUCH_SIZE,
): TouchRect {
  const width = Math.max(min, w);
  const height = Math.max(min, h);
  const x = Math.round(clampAxis(cx, width, viewW));
  const y = Math.round(clampAxis(cy, height, viewH));
  return { x, y, w: Math.round(width), h: Math.round(height) };
}

/**
 * M11-ui-menu-touch K2: verbundene Treffer-Zone fuer eine Zeilenliste
 * (z. B. Optionsmenue, Pitch < Mindest-Touchgroesse). Eine Zeilenliste mit
 * Pitch < min kann niemals disjointe min-hohe Einzelzonen tragen — deshalb
 * EINE Zone ueber die ganze Liste (w x rowCount*pitch, auf min vergroeßert,
 * in der View gehalten). Der Tap wird per touchRowIndex der naechstgelegenen
 * Zeile zugeordnet. Rein, testbar.
 */
export function fitTouchListZone(
  cx: number,
  listTop: number,
  w: number,
  rowCount: number,
  pitch: number,
  viewW: number,
  viewH: number,
  min = MIN_TOUCH_SIZE,
  /** Abstand Zeilen-Anker → Band-Mitte (options-menu.ts: Zonen-Mitte y + 3). */
  bandOffset = 3,
): TouchRect {
  const height = rowCount * pitch;
  return fitTouchRect(cx, listTop + bandOffset + (height - pitch) / 2, w, height, viewW, viewH, min);
}

/**
 * M11-ui-menu-touch K2: Zeilen-Index fuer einen Tap/Hover in der verbundenen
 * Listen-Zone: naechstgelegene Zeile zum Band-Zentrum (listTop + i*pitch +
 * bandOffset), geklemmt auf [0, rowCount-1]. Rein, testbar.
 */
export function touchRowIndex(
  pointerY: number,
  listTop: number,
  rowCount: number,
  pitch: number,
  /** Abstand Zeilen-Anker → Band-Mitte (muss zu fitTouchListZone passen). */
  bandOffset = 3,
): number {
  const firstCenter = listTop + bandOffset;
  const index = Math.round((pointerY - firstCenter) / pitch);
  return Math.min(rowCount - 1, Math.max(0, index));
}
