// Draggable splitter between two panes. Persists size via onResize.
export function makeSplitter(splitter, target, { axis = 'x', min = 200, max = () => Infinity, onResize, invert = false } = {}) {
  splitter.classList.add('splitter', axis === 'x' ? 'v' : 'h');
  splitter.setAttribute('role', 'separator');
  splitter.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
  splitter.tabIndex = 0;
  const size = () => (axis === 'x' ? target.getBoundingClientRect().width : target.getBoundingClientRect().height);
  const set = (px) => {
    const v = Math.max(min, Math.min(max(), px));
    target.style[axis === 'x' ? 'width' : 'height'] = v + 'px';
    target.style.flex = 'none';
    onResize?.(v);
  };
  splitter.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    splitter.classList.add('dragging');
    const start = axis === 'x' ? e.clientX : e.clientY;
    const s0 = size();
    const move = (ev) => {
      const d = (axis === 'x' ? ev.clientX : ev.clientY) - start;
      set(s0 + (invert ? -d : d));
    };
    const up = () => {
      splitter.classList.remove('dragging');
      splitter.removeEventListener('pointermove', move);
      splitter.removeEventListener('pointerup', up);
    };
    splitter.addEventListener('pointermove', move);
    splitter.addEventListener('pointerup', up);
  });
  splitter.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 60 : 20;
    const dec = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
    const inc = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
    if (e.key === dec) { set(size() + (invert ? step : -step)); e.preventDefault(); }
    if (e.key === inc) { set(size() + (invert ? -step : step)); e.preventDefault(); }
  });
  return { set };
}
