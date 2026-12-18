import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as S from '../store/state.js';
import { SHOP, MILESTONES, levelInfo } from '../store/catalog.js';
import { toast } from '../ui/overlays.js';
import { setCrumbs } from '../app.js';

export function render(root) {
  setCrumbs([{ label: 'Workshop' }]);
  const page = h('div.page');
  root.append(page);
  draw();
  function draw() {
    clear(page);
    const st = S.state;
    const lv = levelInfo(st.xp).level;
    const owned = (id) => st.cosmetics.owned.includes(id);
    const card = (item) => {
      const isOwned = item.kind !== 'consumable' && owned(item.id);
      const equipped = isOwned && st.cosmetics.equipped[item.kind] === item.value;
      const lockedByLevel = item.minLevel && lv < item.minLevel;
      let preview = null;
      if (item.kind === 'accent') preview = h('div.swatch', { style: { background: 'var(--surface-2)' } }, item.colors.map((c) => h('i', { style: { background: c } })));
      if (item.kind === 'frame') preview = h('div.row', { style: { justifyContent: 'center', padding: '6px' } }, h('div.avatar', { 'data-frame': item.value, style: { width: '52px', height: '52px', fontSize: '1rem' } }, 'CF'));
      if (item.kind === 'title') preview = h('div.swatch', { style: { alignItems: 'center', justifyContent: 'center', fontWeight: 600, color: 'var(--text-dim)' } }, item.value);
      if (item.kind === 'consumable') preview = h('div.swatch', { style: { alignItems: 'center', justifyContent: 'center', gap: '8px', color: 'var(--accent)' } }, icon('shield'), `Held: ${st.streak.shields}/3`);
      let action;
      if (equipped) action = h('button.btn.btn-sm', { type: 'button', onclick: () => { S.equip(item.kind, item.kind === 'accent' ? 'cyan' : null); draw(); } }, 'Unequip');
      else if (isOwned) action = h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => { S.equip(item.kind, item.value); draw(); } }, 'Equip');
      else action = h('button.btn.btn-sm', { type: 'button', class: st.flux >= item.price && !lockedByLevel ? 'btn-violet' : '', disabled: lockedByLevel || null, onclick: () => {
        const r = S.buy(item.id);
        if (!r.ok) return toast(r.reason, { iconName: 'alert' });
        toast(`${item.name} unlocked!`, { iconName: 'sparkle' });
        if (item.kind !== 'consumable') S.equip(item.kind, item.value);
        draw();
      } }, icon('flux'), lockedByLevel ? `Level ${item.minLevel}` : item.price);
      return h('div.card.shop-item', preview, h('div', h('div', { style: { fontWeight: 600 } }, item.name), h('div.faint', { style: { fontSize: '.82rem' } }, item.desc)), h('div.row.between', equipped ? h('span.badge.badge-success', 'Equipped') : isOwned ? h('span.badge', 'Owned') : h('span'), action));
    };
    const total = S.completedCount();
    page.append(
      h('div.page-head', h('div', h('span.eyebrow', 'Spend your Flux'), h('h1', 'Workshop'), h('p', 'Flux is earned only by learning: lessons, quests, achievements, milestones and level-ups. Everything here is cosmetic or protective — the courses are always 100% free and unlimited.')),
        h('span.chip.flux', { style: { height: '38px', fontSize: '1rem' } }, icon('flux'), `${st.flux.toLocaleString()} Flux`)),
      h('h2', 'Streak protection'), h('div.grid.grid-3', { style: { marginBottom: '22px' } }, SHOP.filter((i) => i.kind === 'consumable').map(card)),
      h('h2', 'Interface accents'), h('div.grid.grid-4', { style: { marginBottom: '22px' } }, SHOP.filter((i) => i.kind === 'accent').map(card)),
      h('h2', 'Avatar frames'), h('div.grid.grid-4', { style: { marginBottom: '22px' } }, SHOP.filter((i) => i.kind === 'frame').map(card)),
      h('h2', 'Profile titles'), h('div.grid.grid-3', { style: { marginBottom: '22px' } }, SHOP.filter((i) => i.kind === 'title').map(card)),
      h('h2', 'Milestone rewards'),
      h('div.card', h('p.muted', { style: { fontSize: '.88rem' } }, 'Bonus Flux is paid automatically when you reach these totals of completed lessons.'),
        h('div.row-wrap', MILESTONES.map((m) => h('span.badge', { class: st.milestones[m.id] ? 'badge-success' : total >= m.lessons ? 'badge-accent' : '' }, st.milestones[m.id] ? icon('check') : null, `${m.lessons} lessons · +${m.flux}`)))));
  }
}
