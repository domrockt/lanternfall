/** Eingabe: Tasten/Zeiger-Drag fuer den Spielermodus und Panel-Guards. */
import type { AppContext } from "./context";
import { playerAxesFromKeysInto, isPlayerMoveKey, pointerAxesFromTouchDrag } from "./shared";

export function createInput(ctx: AppContext) {
  const { bindSource, playerCombat, canvas2, lowRes } = ctx;
  const pressedKeys = new Set<string>();
  const pointerDrag = { active: false, pointerId: -1, x: 0, z: 0, startX: 0, startY: 0 };
  const keyAxes = { x: 0, z: 0 };
  const flow = () => ctx.hud?.flow;
  const levelupFeed = () => ctx.hud?.levelupFeed;

  if (playerCombat && bindSource) {
    window.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isPlayerMoveKey(e.key)) return;
      if (levelupFeed()?.open) return;
      if (flow()?.paused) return;
      pressedKeys.add(e.key.toLowerCase());
      e.preventDefault();
    });
    window.addEventListener("keyup", (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    });
    const releaseAll = (): void => {
      pressedKeys.clear();
      pointerDrag.active = false;
      pointerDrag.pointerId = -1;
      pointerDrag.x = 0;
      pointerDrag.z = 0;
      pointerDrag.startX = 0;
      pointerDrag.startY = 0;
      bindSource.setPlayerInput(0, 0);
    };
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") releaseAll();
    });
    const updatePointer = (e: PointerEvent): void => {
      const rect = canvas2.getBoundingClientRect();
      const a = pointerAxesFromTouchDrag(
        pointerDrag.startX, pointerDrag.startY, e.clientX, e.clientY,
        rect, lowRes.w, lowRes.h,
      );
      pointerDrag.x = a.x;
      pointerDrag.z = a.z;
    };
    window.addEventListener("pointerdown", (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest("button, #lf-flow, #lf-pause-btn")) return;
      if (e.defaultPrevented) return;
      if (levelupFeed()?.open) return;
      if (flow()?.paused) return;
      const rect = canvas2.getBoundingClientRect();
      if (
        e.clientX < rect.left || e.clientX > rect.right ||
        e.clientY < rect.top || e.clientY > rect.bottom
      ) return;
      pointerDrag.active = true;
      pointerDrag.pointerId = e.pointerId;
      pointerDrag.startX = e.clientX;
      pointerDrag.startY = e.clientY;
      try { canvas2.setPointerCapture(e.pointerId); } catch { /* optional */ }
      updatePointer(e);
      e.preventDefault();
    });
    window.addEventListener("pointermove", (e: PointerEvent) => {
      if (!pointerDrag.active || e.pointerId !== pointerDrag.pointerId) return;
      updatePointer(e);
    });
    const endDrag = (e: PointerEvent): void => {
      if (!pointerDrag.active || e.pointerId !== pointerDrag.pointerId) return;
      pointerDrag.active = false;
      pointerDrag.pointerId = -1;
      pointerDrag.x = 0;
      pointerDrag.z = 0;
      pointerDrag.startX = 0;
      pointerDrag.startY = 0;
      bindSource.setPlayerInput(0, 0);
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  }

  function update(_dt: number): void {
    if (!(playerCombat && bindSource)) return;
    if (flow()?.paused) bindSource.setPlayerInput(0, 0);
    const levelupPaused = ctx.frame?.levelupPaused ?? levelupFeed()?.open;
    if (levelupPaused) {
      bindSource.setPlayerInput(0, 0);
    } else if (!flow()?.paused) {
      const k = playerAxesFromKeysInto(pressedKeys, keyAxes);
      const px = pointerDrag.active ? pointerDrag.x : 0;
      const pz = pointerDrag.active ? pointerDrag.z : 0;
      bindSource.setPlayerInput(k.x + px, k.z + pz);
    }
  }

  const handle = { pressedKeys, pointerDrag, keyAxes, update };
  ctx.input = handle;
  return handle;
}

export const name = "input";
export const create = createInput;
