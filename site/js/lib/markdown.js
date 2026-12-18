// Compact Markdown renderer for lesson text: headings, paragraphs, emphasis, inline code, links,
// fenced code (syntax highlighted lazily), lists, tables, blockquotes and rules.
import { esc } from './dom.js';

let vendorPromise = null;
export function loadVendor() {
  if (!vendorPromise) vendorPromise = import('../../vendor/codemirror.js');
  return vendorPromise;
}

function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_([^_\s][^_]*?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const safe = /^(https?:|#|mailto:)/.test(href) ? href : '#';
      const ext = /^https?:/.test(safe) ? ' target="_blank" rel="noopener"' : '';
      return `<a href="${safe}"${ext}>${t}</a>`;
    });
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
}

export function renderMarkdown(src, { lang } = {}) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isBlockStart = (l) => /^(#{1,4}\s|```|>\s?|\s*[-*]\s|\s*\d+[.)]\s|\|.*\||---\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = /^```\s*([\w#+-]*)\s*$/.exec(line))) {
      const code = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
      i++;
      const l = (m[1] || lang || '').toLowerCase();
      out.push(`<pre data-lang="${esc(l)}"><code>${esc(code.join('\n'))}</code></pre>`);
      continue;
    }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(line))) {
      const n = Math.min(m[1].length + 1, 4);
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
      i++;
      continue;
    }
    if (/^---\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${renderMarkdown(q.join('\n'), { lang })}</blockquote>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
        rows.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (/^\s*([-*]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        if (/^\s*([-*]|\d+[.)])\s+/.test(lines[i]) && !/^\s{2,}/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*]|\d+[.)])\s+/, ''));
        else items[items.length - 1] += '\n' + lines[i].trim();
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>` + items.map((it) => `<li>${inline(it).replace(/\n/g, '<br>')}</li>`).join('') + `</${tag}>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

/** Renders markdown into an element and upgrades code blocks with syntax highlighting + copy buttons. */
export function mdInto(el, src, opts = {}) {
  el.classList.add('md');
  el.innerHTML = renderMarkdown(src, opts);
  enhanceCode(el, opts.lang);
  return el;
}

export function md(src, opts = {}) {
  const el = document.createElement('div');
  return mdInto(el, src, opts);
}

export function enhanceCode(root, fallbackLang) {
  const pres = root.querySelectorAll('pre');
  if (!pres.length) return;
  for (const pre of pres) {
    if (pre.querySelector('.copy-btn')) continue;
    const btn = document.createElement('button');
    btn.className = 'btn btn-sm copy-btn';
    btn.type = 'button';
    btn.textContent = 'Copy';
    btn.addEventListener('click', () => {
      navigator.clipboard?.writeText(pre.querySelector('code').textContent).then(() => { btn.textContent = 'Copied'; setTimeout(() => (btn.textContent = 'Copy'), 1200); });
    });
    pre.appendChild(btn);
  }
  loadVendor().then(({ highlightCode }) => {
    for (const pre of pres) {
      const code = pre.querySelector('code');
      const lang = pre.dataset.lang || fallbackLang;
      if (!code || code.dataset.hl || !lang || lang === 'text' || lang === 'output') continue;
      code.innerHTML = highlightCode(code.textContent, lang === 'cs' || lang === 'c#' ? 'csharp' : lang);
      code.dataset.hl = '1';
    }
  }).catch(() => {});
}
