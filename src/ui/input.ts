// Input sulla mappa: trascinamento, pizzico, rotella, tocco.
import { cam, clampCam, flags, zoomAt } from '../render/camera';
import { ui } from './state';
import { tap, hover, closeMenu } from './actions';

export function initInput(cv: HTMLCanvasElement) {
  const ptrs = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  let pinch: { d: number; z: number } | null = null;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); closeMenu();
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false };
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: cam.z }; if (drag) drag.moved = true; }
  });
  cv.addEventListener('pointermove', e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d); return; }
    if (drag && ptrs.size === 1) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 7) drag.moved = true;
      if (drag.moved) { cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; clampCam(); flags.dirty = true; cv.style.cursor = 'grabbing'; }
      return;
    }
    if (e.pointerType === 'mouse') hover(e.clientX, e.clientY);
  });
  const end = (e: PointerEvent) => {
    const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); cv.style.cursor = 'default';
    if (pinch && ptrs.size < 2) { pinch = null; const rest = [...ptrs.values()][0]; drag = rest ? { x: rest.x, y: rest.y, cx: cam.x, cy: cam.y, moved: true } : null; return; }
    if (had && drag && !drag.moved && ptrs.size === 0 && e.type === 'pointerup') tap(e.clientX, e.clientY);
    if (ptrs.size === 0) drag = null;
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', () => { ui.hoverTile = null; ui.hoverPath = null; flags.dirty = true; });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, cam.z * Math.exp(-e.deltaY * .0015)); }, { passive: false });
}
