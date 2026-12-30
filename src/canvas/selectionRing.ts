import type { GpuCanvas } from './adapter';

const ZOOM_VAR = 'var(--gpucanvas-zoom)';

// --gpucanvas-zoom は継承させずに登録している（styles/app.css）。gpucanvas は
// outline 幅をこの変数で割るため、outline を付けた要素だけに現在の zoom を戻す。
export function syncSelectionRingZoom(canvas: GpuCanvas): () => void {
  const outlined = new Set<HTMLElement>();
  let zoom = canvas.getCamera().zoom;

  const scan = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return;
    const style = target.getAttribute('style');
    if (style?.includes(ZOOM_VAR)) {
      if (!outlined.has(target)) {
        outlined.add(target);
        target.style.setProperty('--gpucanvas-zoom', String(zoom));
      }
    } else if (outlined.delete(target)) {
      target.style.removeProperty('--gpucanvas-zoom');
    }
  };

  const prune = () => {
    for (const el of outlined) if (!el.isConnected) outlined.delete(el);
  };

  const observer = new MutationObserver((records) => {
    let removed = false;
    for (const record of records) {
      if (record.type === 'attributes') scan(record.target);
      else if (record.removedNodes.length) removed = true;
    }
    if (removed) prune();
  });
  observer.observe(canvas.surface, { attributes: true, attributeFilter: ['style'], childList: true, subtree: true });

  for (const el of canvas.surface.querySelectorAll<HTMLElement>(`[style*="${ZOOM_VAR}"]`)) scan(el);

  const unsubscribe = canvas.addCameraListener((camera) => {
    if (camera.zoom === zoom) return;
    zoom = camera.zoom;
    const value = String(zoom);
    for (const el of outlined) {
      if (!el.isConnected) outlined.delete(el);
      else el.style.setProperty('--gpucanvas-zoom', value);
    }
  });

  return () => {
    unsubscribe();
    observer.disconnect();
    for (const el of outlined) el.style.removeProperty('--gpucanvas-zoom');
    outlined.clear();
  };
}
