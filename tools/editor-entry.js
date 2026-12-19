// Bundled by esbuild into site/vendor/codemirror.js (see package.json "build:editor").
// Exposes a small, app-specific API over CodeMirror 6.
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection,
  dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars, Decoration, ViewPlugin,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, toggleComment } from '@codemirror/commands';
import {
  indentOnInput, bracketMatching, foldGutter, foldKeymap, syntaxHighlighting, StreamLanguage, indentUnit,
  LanguageSupport,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap, autocompletion, completionKeymap, completeFromList } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { lintGutter, setDiagnostics, lintKeymap } from '@codemirror/lint';
import { python, pythonLanguage } from '@codemirror/lang-python';
import { csharp } from '@codemirror/legacy-modes/mode/clike';
import { tags as t, tagHighlighter, highlightTree } from '@lezer/highlight';

// The C# legacy mode tags every keyword alike. Like VS Code's C# grammar, mark control-flow keywords and the
// using directive (keyword.control.* — purple in VS Code themes) and identifiers followed by "(" (function calls).
const CS_CONTROL = new Set(['if', 'else', 'switch', 'case', 'default', 'for', 'foreach', 'while', 'do', 'break', 'continue', 'return', 'goto', 'throw', 'try', 'catch', 'finally', 'yield', 'await', 'using', 'when', 'in']);
const csharpVsCode = {
  ...csharp,
  token(stream, state) {
    const style = csharp.token(stream, state);
    if (style === 'keyword' && CS_CONTROL.has(stream.current())) return 'controlKeyword';
    // Built-in type keywords (int, string, …) are keywords in VS Code (keyword.type.cs); named types stay teal.
    if (style === 'type' && /^[a-z]/.test(stream.current())) return 'keyword';
    if ((style === 'variable' || style === 'def') && stream.match(/^\s*(<[\w\s,<>?]*>)?\s*\(/, false)) return 'functionName';
    return style;
  },
  tokenTable: { controlKeyword: t.controlKeyword, functionName: t.function(t.variableName) },
};
const csharpLanguage = StreamLanguage.define(csharpVsCode);

// Maps syntax to classes styled with VS Code's theme scopes (see --tok-* variables in app.css).
const vsCodeHighlighter = tagHighlighter([
  { tag: [t.controlKeyword, t.moduleKeyword], class: 'tok-control' },
  { tag: [t.keyword, t.definitionKeyword, t.operatorKeyword, t.modifier], class: 'tok-keyword' },
  { tag: [t.bool, t.null, t.atom, t.self], class: 'tok-constant' },
  { tag: t.number, class: 'tok-number' },
  { tag: [t.string, t.character, t.special(t.string)], class: 'tok-string' },
  { tag: t.regexp, class: 'tok-regexp' },
  { tag: t.escape, class: 'tok-escape' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: 'tok-comment' },
  { tag: [t.typeName, t.className, t.namespace, t.standard(t.typeName)], class: 'tok-type' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.macroName], class: 'tok-function' },
  { tag: [t.variableName, t.propertyName, t.labelName, t.attributeName], class: 'tok-variable' },
  { tag: [t.operator, t.compareOperator, t.arithmeticOperator, t.logicOperator, t.bitwiseOperator, t.definitionOperator, t.updateOperator], class: 'tok-operator' },
  { tag: [t.meta, t.annotation], class: 'tok-meta' },
  { tag: t.invalid, class: 'tok-invalid' },
  { tag: t.heading, class: 'tok-heading' },
  { tag: t.emphasis, class: 'tok-emphasis' },
  { tag: t.strong, class: 'tok-strong' },
]);

const PY_WORDS = {
  keyword: 'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'.split(' '),
  function: 'print input len range int float str bool list dict set tuple sorted reversed enumerate zip map filter sum min max abs round open type isinstance issubclass hasattr getattr setattr super iter next any all repr format id hash ord chr divmod pow vars dir help'.split(' '),
  class: 'Exception ValueError TypeError KeyError IndexError ZeroDivisionError AttributeError NameError FileNotFoundError RuntimeError StopIteration NotImplementedError object'.split(' '),
  method: 'append extend insert remove pop clear index count sort reverse copy keys values items get update setdefault upper lower strip lstrip rstrip split join replace find startswith endswith format isdigit isalpha title capitalize add discard union intersection difference read readline readlines write close'.split(' '),
};
const CS_WORDS = {
  keyword: 'abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly record ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using var virtual void volatile while async await get set init value when where yield nameof required'.split(' '),
  class: 'Console Math String List Dictionary HashSet Queue Stack Task Exception ArgumentException InvalidOperationException ArgumentNullException FormatException DateTime TimeSpan StringBuilder Enumerable File Path Random Convert JsonSerializer Func Action Predicate IEnumerable IComparable IDisposable Tuple KeyValuePair Thread CancellationToken'.split(' '),
  method: 'WriteLine Write ReadLine Parse TryParse ToString Add Remove Contains ContainsKey TryGetValue Count Length Where Select OrderBy OrderByDescending GroupBy First FirstOrDefault Any All Sum Average Min Max ToList ToArray ToDictionary Distinct Take Skip Aggregate Join Split Trim ToUpper ToLower Substring IndexOf Replace StartsWith EndsWith Format Sqrt Pow Abs Round Floor Ceiling Clamp Delay Run WhenAll ReadAllText WriteAllText ReadAllLines Serialize Deserialize Push Pop Peek Enqueue Dequeue Clear Insert Sort Reverse'.split(' '),
};

function wordCompletions(words) {
  const options = [];
  for (const [type, list] of Object.entries(words)) for (const label of list) options.push({ label, type });
  return options;
}

/** Completes from a fixed vocabulary plus identifiers already used in the document. */
function vocabularySource(words) {
  const fixed = wordCompletions(words);
  return (context) => {
    const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/);
    if (!word || (word.from === word.to && !context.explicit)) return null;
    const seen = new Set(fixed.map((o) => o.label));
    const docWords = [];
    const text = context.state.doc.toString();
    for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]{2,}/g)) {
      if (!seen.has(m[0]) && m.index !== word.from) { seen.add(m[0]); docWords.push({ label: m[0], type: 'variable', boost: -1 }); }
    }
    return { from: word.from, options: fixed.concat(docWords), validFor: /^[A-Za-z0-9_]*$/ };
  };
}

function languageExtension(lang) {
  if (lang === 'csharp') {
    return [new LanguageSupport(csharpLanguage), csharpLanguage.data.of({ autocomplete: vocabularySource(CS_WORDS) }), indentUnit.of('    ')];
  }
  return [python(), pythonLanguage.data.of({ autocomplete: vocabularySource(PY_WORDS) }), indentUnit.of('    ')];
}

// High-contrast themes draw selected text in a contrasting colour (VS Code: editor.selectionForeground). CodeMirror
// paints selections underneath the text, so mark the selected text itself; only the hc-dark theme styles it.
const selectedTextMark = Decoration.mark({ class: 'cm-selected-text' });
const selectedText = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.build(view); }
  update(u) { if (u.selectionSet || u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
  build(view) {
    const ranges = view.state.selection.ranges.filter((r) => !r.empty).map((r) => selectedTextMark.range(r.from, r.to));
    return Decoration.set(ranges, true);
  }
}, { decorations: (v) => v.decorations });

const baseTheme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--ed-bg)', color: 'var(--ed-fg)' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--ed-caret)', padding: '10px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ed-caret)', borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--ed-selection) !important' },
  '.cm-gutters': { backgroundColor: 'var(--ed-gutter-bg)', color: 'var(--ed-gutter-fg)', border: 'none', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'var(--ed-active-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--ed-active-line)', color: 'var(--ed-fg)' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--ed-bracket)', outline: '1px solid var(--accent)' },
  '.cm-tooltip': { backgroundColor: 'var(--surface-2)', border: '1px solid var(--line-strong)', color: 'var(--text)' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-dim)', color: 'var(--text)' },
  '.cm-panels': { backgroundColor: 'var(--surface-2)', color: 'var(--text)' },
  '.cm-searchMatch': { backgroundColor: 'var(--ed-search)' },
  '.cm-foldPlaceholder': { backgroundColor: 'transparent', border: '1px solid var(--line-strong)', color: 'var(--text-dim)' },
  '.cm-diagnostic-error': { borderLeftColor: 'var(--danger)' },
  '.cm-diagnostic-warning': { borderLeftColor: 'var(--warn)' },
  '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--danger)', textUnderlineOffset: '3px' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--warn)', textUnderlineOffset: '3px' },
});

/**
 * Creates an editor.
 * @param {HTMLElement} parent
 * @param {{lang:string, doc:string, onChange?:(doc:string)=>void, readOnly?:boolean, fontSize?:number, onRun?:()=>void, onSubmit?:()=>void}} opts
 */
export function createEditor(parent, opts) {
  const langC = new Compartment();
  const fontC = new Compartment();
  const roC = new Compartment();
  const runKeys = keymap.of([
    { key: 'Mod-Enter', run: () => { opts.onRun?.(); return true; } },
    { key: 'Mod-Shift-Enter', run: () => { opts.onSubmit?.(); return true; } },
    { key: 'Mod-s', run: () => { opts.onSave?.(); return true; }, preventDefault: true },
  ]);
  const fontTheme = (px) => EditorView.theme({ '.cm-scroller': { fontSize: px + 'px' } });
  const state = EditorState.create({
    doc: opts.doc || '',
    extensions: [
      lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(),
      drawSelection(), dropCursor(), EditorState.allowMultipleSelections.of(true), indentOnInput(),
      syntaxHighlighting(vsCodeHighlighter), bracketMatching(), closeBrackets(),
      autocompletion({ activateOnTyping: true, icons: false }), rectangularSelection(), crosshairCursor(),
      highlightActiveLine(), highlightSelectionMatches(), selectedText, lintGutter(),
      runKeys,
      keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, ...lintKeymap, indentWithTab]),
      langC.of(languageExtension(opts.lang)),
      fontC.of(fontTheme(opts.fontSize || 14)),
      roC.of(EditorState.readOnly.of(!!opts.readOnly)),
      baseTheme,
      EditorView.updateListener.of((u) => { if (u.docChanged) opts.onChange?.(u.state.doc.toString()); }),
      EditorView.contentAttributes.of({ 'aria-label': 'Code editor', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
    ],
  });
  const view = new EditorView({ state, parent });
  return {
    view,
    getValue: () => view.state.doc.toString(),
    setValue(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    setLanguage(lang) { view.dispatch({ effects: langC.reconfigure(languageExtension(lang)) }); },
    setFontSize(px) { view.dispatch({ effects: fontC.reconfigure(fontTheme(px)) }); },
    setReadOnly(ro) { view.dispatch({ effects: roC.reconfigure(EditorState.readOnly.of(ro)) }); },
    /** diags: [{line, column, endLine, endColumn, severity, message}] (1-based) */
    setDiagnostics(diags) {
      const doc = view.state.doc;
      const out = [];
      for (const d of diags || []) {
        if (!d.line || d.line > doc.lines) continue;
        const line = doc.line(d.line);
        const from = Math.min(line.from + Math.max((d.column || 1) - 1, 0), line.to);
        let to = line.to;
        if (d.endLine && d.endLine <= doc.lines) {
          const el = doc.line(d.endLine);
          to = Math.min(el.from + Math.max((d.endColumn || 1) - 1, 0), el.to);
        }
        if (to <= from) to = Math.min(from + 1, doc.length);
        if (to <= from) continue;
        out.push({ from, to, severity: d.severity === 'warning' ? 'warning' : 'error', message: d.message });
      }
      view.dispatch(setDiagnostics(view.state, out));
    },
    undo: () => undo(view),
    redo: () => redo(view),
    toggleComment: () => toggleComment(view),
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}

/** Static syntax highlighting for code blocks in lesson text. Returns HTML. */
export function highlightCode(code, lang) {
  const language = lang === 'csharp' || lang === 'cs' ? csharpLanguage : (lang === 'python' || lang === 'py' ? pythonLanguage : null);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (!language) return esc(code);
  const tree = language.parser.parse(code);
  let html = '';
  let pos = 0;
  highlightTree(tree, vsCodeHighlighter, (from, to, classes) => {
    if (from > pos) html += esc(code.slice(pos, from));
    html += `<span class="${classes}">${esc(code.slice(from, to))}</span>`;
    pos = to;
  });
  if (pos < code.length) html += esc(code.slice(pos));
  return html;
}
