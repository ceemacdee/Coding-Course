// Static game catalog: levels, achievements, daily quests and cosmetic rewards.

export const LEVEL_TITLES = [
  [1, 'Initiate'], [3, 'Tinkerer'], [5, 'Apprentice'], [8, 'Builder'], [11, 'Engineer I'], [14, 'Engineer II'],
  [17, 'Systems Engineer'], [20, 'Senior Engineer'], [24, 'Architect'], [28, 'Principal Engineer'], [33, 'Distinguished Engineer'], [40, 'Forge Master'],
];

/** XP needed to go from level n to n+1. */
export const xpToNext = (n) => 100 + 25 * (n - 1);

export function levelInfo(xp) {
  let level = 1, floor = 0;
  while (xp >= floor + xpToNext(level)) { floor += xpToNext(level); level++; }
  const need = xpToNext(level);
  let title = LEVEL_TITLES[0][1];
  for (const [lv, t] of LEVEL_TITLES) if (level >= lv) title = t;
  return { level, title, into: xp - floor, need, pct: Math.round(((xp - floor) / need) * 100) };
}

// Achievement checks receive (state, ctx). ctx has helpers from state.js.
export const ACHIEVEMENTS = [
  { id: 'first-run', name: 'Hello, Runtime', desc: 'Run your first program', icon: 'play', tier: 1, check: (s) => s.stats.runs >= 1 },
  { id: 'first-pass', name: 'All Green', desc: 'Pass your first set of tests', icon: 'check', tier: 1, check: (s) => s.stats.passes >= 1 },
  { id: 'lessons-10', name: 'Warming Up', desc: 'Complete 10 lessons', icon: 'book', tier: 1, check: (s, c) => c.completedCount() >= 10 },
  { id: 'lessons-50', name: 'Momentum', desc: 'Complete 50 lessons', icon: 'book', tier: 2, check: (s, c) => c.completedCount() >= 50 },
  { id: 'lessons-100', name: 'Centurion', desc: 'Complete 100 lessons', icon: 'book', tier: 2, check: (s, c) => c.completedCount() >= 100 },
  { id: 'lessons-250', name: 'Relentless', desc: 'Complete 250 lessons', icon: 'book', tier: 3, check: (s, c) => c.completedCount() >= 250 },
  { id: 'lessons-500', name: 'Five Hundred Builds', desc: 'Complete 500 lessons', icon: 'layers', tier: 3, check: (s, c) => c.completedCount() >= 500 },
  { id: 'streak-3', name: 'Ignition', desc: 'Reach a 3-day streak', icon: 'flame', tier: 1, check: (s) => s.streak.best >= 3 },
  { id: 'streak-7', name: 'Full Week', desc: 'Reach a 7-day streak', icon: 'flame', tier: 2, check: (s) => s.streak.best >= 7 },
  { id: 'streak-30', name: 'Sustained Burn', desc: 'Reach a 30-day streak', icon: 'flame', tier: 3, check: (s) => s.streak.best >= 30 },
  { id: 'streak-100', name: 'Eternal Flame', desc: 'Reach a 100-day streak', icon: 'flame', tier: 3, check: (s) => s.streak.best >= 100 },
  { id: 'perfect-5', name: 'Clean Compile', desc: 'Pass 5 code lessons in a row on the first try', icon: 'target', tier: 1, check: (s) => s.perfect.best >= 5 },
  { id: 'perfect-15', name: 'Zero Defects', desc: 'Pass 15 code lessons in a row on the first try', icon: 'target', tier: 2, check: (s) => s.perfect.best >= 15 },
  { id: 'perfect-40', name: 'Flawless Pipeline', desc: 'Pass 40 code lessons in a row on the first try', icon: 'target', tier: 3, check: (s) => s.perfect.best >= 40 },
  { id: 'debugger-10', name: 'Bug Hunter', desc: 'Complete 10 debugging lessons', icon: 'bug', tier: 2, check: (s, c) => c.completedOfType('debug') >= 10 },
  { id: 'quiz-50', name: 'Sharp Reader', desc: 'Answer 50 questions correctly on the first try', icon: 'eye', tier: 2, check: (s) => s.stats.quizFirstTry >= 50 },
  { id: 'exam-perfect', name: 'Top Marks', desc: 'Score 100% on a chapter exam', icon: 'award', tier: 2, check: (s) => s.stats.perfectExams >= 1 },
  { id: 'boss-1', name: 'Boss Breaker', desc: 'Defeat your first boss challenge', icon: 'shield', tier: 2, check: (s, c) => c.completedOfType('boss') >= 1 },
  { id: 'boss-5', name: 'Boss Rush', desc: 'Defeat 5 boss challenges', icon: 'shield', tier: 3, check: (s, c) => c.completedOfType('boss') >= 5 },
  { id: 'project-1', name: 'Shipped It', desc: 'Complete a project step', icon: 'projects', tier: 1, check: (s, c) => c.completedOfType('project') >= 1 },
  { id: 'project-15', name: 'Portfolio', desc: 'Complete 15 project steps', icon: 'projects', tier: 3, check: (s, c) => c.completedOfType('project') >= 15 },
  { id: 'chapter-1', name: 'Chapter One', desc: 'Complete an entire chapter', icon: 'roadmap', tier: 1, check: (s, c) => c.completedChapters() >= 1 },
  { id: 'chapter-10', name: 'Ten Chapters Deep', desc: 'Complete 10 chapters', icon: 'roadmap', tier: 3, check: (s, c) => c.completedChapters() >= 10 },
  { id: 'polyglot', name: 'Polyglot', desc: 'Complete lessons in both Python and C#', icon: 'grid', tier: 2, check: (s, c) => c.completedIn('python') > 0 && c.completedIn('csharp') > 0 },
  { id: 'practice-10', name: 'Drill Sergeant', desc: 'Finish 10 practice challenges', icon: 'practice', tier: 1, check: (s) => s.stats.practiceDone >= 10 },
  { id: 'practice-50', name: 'Muscle Memory', desc: 'Finish 50 practice challenges', icon: 'practice', tier: 3, check: (s) => s.stats.practiceDone >= 50 },
  { id: 'review-10', name: 'Long-Term Storage', desc: 'Complete 10 spaced-repetition reviews', icon: 'repeat', tier: 2, check: (s) => s.stats.reviews >= 10 },
  { id: 'daily-1', name: 'Daily Driver', desc: 'Complete a daily challenge', icon: 'calendar', tier: 1, check: (s) => s.stats.dailyChallenges >= 1 },
  { id: 'daily-7', name: 'Routine Maintenance', desc: 'Complete 7 daily challenges', icon: 'calendar', tier: 2, check: (s) => s.stats.dailyChallenges >= 7 },
  { id: 'quests-10', name: 'Questline', desc: 'Complete 10 daily quests', icon: 'star', tier: 2, check: (s) => s.stats.questsDone >= 10 },
  { id: 'playground-25', name: 'Tinkerer', desc: 'Run 25 programs in the playground', icon: 'playground', tier: 1, check: (s) => s.stats.playgroundRuns >= 25 },
  { id: 'comeback', name: 'Persistence', desc: 'Pass a lesson after 5 or more failed submissions', icon: 'repeat', tier: 1, check: (s) => s.stats.comebacks >= 1 },
  { id: 'night-owl', name: 'Night Shift', desc: 'Complete a lesson after 10 pm', icon: 'moon', tier: 1, check: (s) => s.stats.nightLessons >= 1 },
  { id: 'early-bird', name: 'First Light', desc: 'Complete a lesson before 7 am', icon: 'sun', tier: 1, check: (s) => s.stats.earlyLessons >= 1 },
  { id: 'level-5', name: 'Level 5', desc: 'Reach level 5', icon: 'gauge', tier: 1, check: (s, c) => c.level() >= 5 },
  { id: 'level-10', name: 'Level 10', desc: 'Reach level 10', icon: 'gauge', tier: 2, check: (s, c) => c.level() >= 10 },
  { id: 'level-20', name: 'Level 20', desc: 'Reach level 20', icon: 'gauge', tier: 3, check: (s, c) => c.level() >= 20 },
  { id: 'shopper', name: 'Customised', desc: 'Unlock a cosmetic reward', icon: 'shop', tier: 1, check: (s) => s.cosmetics.owned.length > 0 },
  { id: 'certified', name: 'Certified', desc: 'Earn a CodeForge certificate', icon: 'award', tier: 3, check: (s) => Object.keys(s.certificates).length > 0 },
];

// Daily quests: three are chosen per day (deterministically from the date).
export const QUEST_POOL = [
  { id: 'lessons-3', title: 'Complete 3 lessons', type: 'lesson', target: 3, flux: 25, xp: 20, icon: 'book' },
  { id: 'lessons-5', title: 'Complete 5 lessons', type: 'lesson', target: 5, flux: 40, xp: 30, icon: 'book' },
  { id: 'xp-100', title: 'Earn 100 XP', type: 'xp', target: 100, flux: 30, xp: 20, icon: 'bolt' },
  { id: 'firsttry-2', title: 'Pass 2 code lessons on the first try', type: 'firsttry', target: 2, flux: 35, xp: 25, icon: 'target' },
  { id: 'practice-1', title: 'Finish a practice challenge', type: 'practice', target: 1, flux: 25, xp: 15, icon: 'practice' },
  { id: 'runs-10', title: 'Run your code 10 times', type: 'run', target: 10, flux: 15, xp: 10, icon: 'play' },
  { id: 'quiz-perfect', title: 'Finish a quiz with every answer right first time', type: 'quizperfect', target: 1, flux: 30, xp: 20, icon: 'eye' },
  { id: 'daily', title: "Complete today's daily challenge", type: 'daily', target: 1, flux: 40, xp: 25, icon: 'calendar' },
  { id: 'review-2', title: 'Complete 2 reviews', type: 'review', target: 2, flux: 30, xp: 20, icon: 'repeat' },
  { id: 'debug-1', title: 'Fix a bug in a debugging lesson', type: 'debug', target: 1, flux: 25, xp: 15, icon: 'bug' },
];

export const SHOP = [
  { id: 'shield', kind: 'consumable', name: 'Streak Shield', desc: 'Protects your streak for one missed day. Used automatically. Hold up to 3.', price: 60, icon: 'shield' },
  { id: 'accent-phosphor', kind: 'accent', value: 'phosphor', name: 'Oscilloscope Green', desc: 'Phosphor-green accent colour across the interface.', price: 150, colors: ['#4ade80', '#86efac', '#a78bfa'] },
  { id: 'accent-solar', kind: 'accent', value: 'solar', name: 'Solar Amber', desc: 'Warm amber accent inspired by indicator LEDs.', price: 150, colors: ['#fbbf24', '#fcd34d', '#a78bfa'] },
  { id: 'accent-plasma', kind: 'accent', value: 'plasma', name: 'Plasma Magenta', desc: 'High-energy magenta accent.', price: 200, colors: ['#f472b6', '#f9a8d4', '#a78bfa'] },
  { id: 'accent-arctic', kind: 'accent', value: 'arctic', name: 'Arctic Blue', desc: 'Cool, calm ice-blue accent.', price: 200, colors: ['#93c5fd', '#bfdbfe', '#a78bfa'] },
  { id: 'frame-circuit', kind: 'frame', value: 'circuit', name: 'Circuit Frame', desc: 'Glowing accent frame for your profile avatar.', price: 120 },
  { id: 'frame-hex', kind: 'frame', value: 'hex', name: 'Hex Cell Frame', desc: 'Hexagonal avatar frame.', price: 180 },
  { id: 'frame-orbit', kind: 'frame', value: 'orbit', name: 'Orbit Frame', desc: 'Double-ring orbital avatar frame.', price: 240 },
  { id: 'frame-forge', kind: 'frame', value: 'forge', name: 'Forge Glow Frame', desc: 'Molten glow — unlocks at level 15.', price: 300, minLevel: 15 },
  { id: 'title-debugger', kind: 'title', value: 'Debugger', name: 'Title: Debugger', desc: 'Show "Debugger" under your name.', price: 100 },
  { id: 'title-compiler', kind: 'title', value: 'Human Compiler', name: 'Title: Human Compiler', desc: 'Show "Human Compiler" under your name.', price: 220 },
  { id: 'title-architect', kind: 'title', value: 'Code Architect', name: 'Title: Code Architect', desc: 'Show "Code Architect" — unlocks at level 20.', price: 350, minLevel: 20 },
];

// Milestone rewards for total completed lessons.
export const MILESTONES = [5, 25, 50, 100, 200, 300, 400, 500, 750, 1000].map((n) => ({ id: 'm' + n, lessons: n, flux: Math.round(20 + n * 0.6) }));

const BADGE_COLORS = { 1: ['#22d3ee', '#0e7490'], 2: ['#a78bfa', '#6d28d9'], 3: ['#fbbf24', '#b45309'] };
export function badgeSvg(ach, iconPaths) {
  const [a, b] = BADGE_COLORS[ach.tier] || BADGE_COLORS[1];
  const gid = 'bg-' + ach.id;
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <path d="M32 3l25 14.5v29L32 61 7 46.5v-29z" fill="${a}22" stroke="url(#${gid})" stroke-width="2.5"/>
  <path d="M32 10l19 11v22L32 54 13 43V21z" fill="none" stroke="${a}55" stroke-width="1"/>
  <g transform="translate(20 20)" stroke="${a}" fill="none" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${iconPaths}</g></svg>`;
}
