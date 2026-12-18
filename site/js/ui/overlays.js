// Toasts, modal dialogs and the lesson-complete celebration.
import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

export function toast(message, { type = 'info', iconName = 'info', timeout = 3800 } = {}) {
  const root = document.getElementById('toast-root');
  const t = h('div.toast', { class: type, role: 'status' }, icon(iconName), h('div', message));
  root.appendChild(t);
  setTimeout(() => { t.classList.add('leave'); setTimeout(() => t.remove(), 300); }, timeout);
}

/** Generic modal. content: Node or string. buttons: [{label, kind, value}] → resolves with value. */
export function modal({ title, content, buttons = [{ label: 'OK', kind: 'primary', value: true }], wide = false, dismissValue = null }) {
  return new Promise((resolve) => {
    const root = document.getElementById('overlay-root');
    const prevFocus = document.activeElement;
    const close = (v) => {
      backdrop.remove();
      document.removeEventListener('keydown', onKey, true);
      prevFocus?.focus?.();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(dismissValue); }
      if (e.key === 'Tab') {
        const f = [...dialog.querySelectorAll('button, input, select, textarea, a[href]')].filter((x) => !x.disabled);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { f[f.length - 1].focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
      }
    };
    const btns = buttons.map((b) => h('button.btn', { class: b.kind ? 'btn-' + b.kind : '', type: 'button', onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label));
    const dialog = h('div.modal', { class: wide ? 'wide' : '', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', title), typeof content === 'string' ? h('p.muted', content) : content, h('div.modal-actions', btns));
    const backdrop = h('div.modal-backdrop', { onclick: (e) => { if (e.target === backdrop) close(dismissValue); } }, dialog);
    root.appendChild(backdrop);
    document.addEventListener('keydown', onKey, true);
    (dialog.querySelector('input, textarea') || btns[btns.length - 1])?.focus();
  });
}

export const confirmDialog = (title, text, okLabel = 'Confirm', kind = 'primary') =>
  modal({ title, content: text, buttons: [{ label: 'Cancel', kind: 'ghost', value: false }, { label: okLabel, kind, value: true }], dismissValue: false });

export async function promptDialog(title, label, value = '') {
  const input = h('input.input', { value, 'aria-label': label });
  const content = h('label.field', label, input);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') content.closest('.modal').querySelector('.btn-primary').click(); });
  const ok = await modal({ title, content, buttons: [{ label: 'Cancel', kind: 'ghost', value: false }, { label: 'OK', kind: 'primary', value: true }], dismissValue: false });
  return ok ? input.value.trim() : null;
}

function burst(reducedMotion) {
  if (reducedMotion) return;
  const canvas = h('canvas.particles');
  document.body.appendChild(canvas);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = [css.getPropertyValue('--accent').trim(), css.getPropertyValue('--violet').trim(), css.getPropertyValue('--success').trim()];
  const parts = Array.from({ length: 90 }, () => {
    const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 7;
    return { x: innerWidth / 2, y: innerHeight / 2 - 40, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, life: 1, size: 2 + Math.random() * 4, color: colors[(Math.random() * 3) | 0], rot: Math.random() * 6 };
  });
  let frame = 0;
  const step = () => {
    c.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.vx *= 0.985; p.life -= 0.012; p.rot += 0.1;
      if (p.life <= 0) continue;
      c.globalAlpha = Math.max(p.life, 0);
      c.fillStyle = p.color;
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6); c.restore();
    }
    if (++frame < 110) requestAnimationFrame(step); else canvas.remove();
  };
  requestAnimationFrame(step);
}

/** Shows the success overlay. reward: {xp, flux, bonuses:[string], levelUp, title, subtitle}. */
export function celebrate(reward, { reducedMotion = false, nextLabel = 'Continue', onNext, onStay } = {}) {
  const root = document.getElementById('overlay-root');
  const xpEl = h('div.xp-gain', '+0 XP');
  const lines = h('div.reward-lines',
    reward.flux ? h('div', `+${reward.flux} Flux earned`) : null,
    (reward.bonuses || []).map((b) => h('div.bonus', b)),
    reward.levelUp ? h('div.bonus', `Level up! You reached level ${reward.levelUp}`) : null);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const nextBtn = h('button.btn.btn-primary.btn-lg', { type: 'button', onclick: () => { close(); onNext?.(); } }, nextLabel, icon('arrowRight'));
  const stayBtn = h('button.btn.btn-ghost', { type: 'button', onclick: () => { close(); onStay?.(); } }, 'Stay here');
  const onKey = (e) => { if (e.key === 'Escape') { close(); onStay?.(); } if (e.key === 'Enter') { e.preventDefault(); nextBtn.click(); } };
  const wrap = h('div.celebrate', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lesson complete' },
    h('div.celebrate-card',
      h('div.check', icon('check')),
      h('h2', reward.title || 'Lesson complete'),
      h('div.muted', reward.subtitle || 'All tests passed.'),
      xpEl, lines,
      h('div.row', { style: { justifyContent: 'center' } }, stayBtn, onNext ? nextBtn : null)));
  root.appendChild(wrap);
  document.addEventListener('keydown', onKey, true);
  (onNext ? nextBtn : stayBtn).focus();
  burst(reducedMotion);
  const target = reward.xp || 0;
  if (reducedMotion) { xpEl.textContent = `+${target} XP`; return; }
  const t0 = performance.now();
  const tick = (t) => {
    const p = Math.min((t - t0) / 900, 1);
    xpEl.textContent = `+${Math.round(target * (1 - Math.pow(1 - p, 3)))} XP`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
