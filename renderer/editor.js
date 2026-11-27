// Kajet — edytor: ProseMirror z gotowym schematem Markdownu (prosemirror-markdown).
// Na ekranie widać sformatowany tekst, na dysku leży zwykły Markdown. Opcja „znaczniki formatowania”
// dorysowuje szare # ** - > jako ozdobniki (nie są częścią tekstu, nie da się w nich postawić kursora).
import { EditorState, Plugin, TextSelection } from 'prosemirror-state';
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view';
import { schema, defaultMarkdownParser, defaultMarkdownSerializer, MarkdownSerializer } from 'prosemirror-markdown';
import { history, undo, redo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, toggleMark, setBlockType, wrapIn, lift, chainCommands, exitCode } from 'prosemirror-commands';
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule } from 'prosemirror-inputrules';
import { wrapInList, splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list';

const N = schema.nodes, M = schema.marks;

export const parse = md => { try { return defaultMarkdownParser.parse(String(md || '')) || schema.topNodeType.createAndFill(); } catch (e) { return schema.topNodeType.createAndFill(null, N.paragraph.create(null, md ? schema.text(String(md)) : null)); } };
// listy zapisujemy z myślnikiem („- ”), nie z gwiazdką — tak, jak pisze się je ręcznie
const serializer = new MarkdownSerializer({ ...defaultMarkdownSerializer.nodes, bullet_list(state, node) { state.renderList(node, '  ', () => '- '); } }, defaultMarkdownSerializer.marks);
export const serialize = doc => serializer.serialize(doc, { tightLists: true });
// sam tekst, bez znaczników — do listy, szukania i licznika słów
export const plainText = md => { const d = parse(md); return d.textBetween(0, d.content.size, '\n', ' '); };

// pisanie „**tekst**” i „*tekst*” od razu daje pogrubienie i kursywę
// Znacznik nakładamy na istniejący zakres (łamanie wiersza, link i inne formatowanie w środku zostają), a gwiazdki usuwamy.
const markRule = (re, type, n) => new InputRule(re, (state, m, start, end) => {
  const from = start + (m[1] || '').length, tr = state.tr;
  tr.delete(end - (n - 1), end).delete(from, from + n);   // gwiazdki zamykające (ostatnia jeszcze nie jest wpisana) i otwierające
  return tr.addMark(from, end - (n - 1) - n, type.create()).removeStoredMark(type);
}, { inCodeMark: false });
const rules = inputRules({ rules: [
  textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, m => ({ level: m[1].length })),
  wrappingInputRule(/^\s*>\s$/, N.blockquote),
  wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list),
  wrappingInputRule(/^(\d+)\.\s$/, N.ordered_list, m => ({ order: +m[1] }), (m, node) => node.childCount + node.attrs.order === +m[1]),
  markRule(/()\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, M.strong, 2),
  markRule(/(^|[^*])\*([^*\s](?:[^*]*[^*\s])?)\*$/, M.em, 1),
  new InputRule(/--$/, '–', { inCodeMark: false }),
  new InputRule(/\.\.\.$/, '…', { inCodeMark: false }),
] });

function markerDecos(doc) {
  const out = [];
  const w = (pos, text, side) => out.push(Decoration.widget(pos, () => { const s = document.createElement('span'); s.className = 'mk'; s.textContent = text; return s; }, { side, ignoreSelection: true }));
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const $p = doc.resolve(pos), parent = $p.parent;
    if (node.type === N.heading) w(pos + 1, '#'.repeat(node.attrs.level) + ' ', -1);
    else if (parent.type === N.blockquote) w(pos + 1, '> ', -1);
    else if (parent.type === N.list_item && $p.index() === 0) {
      const list = $p.node($p.depth - 1), i = $p.index($p.depth - 1);
      w(pos + 1, list.type === N.ordered_list ? (list.attrs.order + i) + '. ' : '- ', -1);
    }
    const syms = [[M.strong, '**'], [M.em, '*'], [M.code, '`']];
    let prev = [];
    node.forEach((child, off) => {
      const now = syms.filter(([t]) => t.isInSet(child.marks));
      for (const s of [...prev].reverse()) if (!now.includes(s)) w(pos + 1 + off, s[1], -1);
      for (const s of now) if (!prev.includes(s)) w(pos + 1 + off, s[1], off === 0 ? -1 : 1);
      prev = now;
    });
    for (const s of [...prev].reverse()) w(pos + 1 + node.content.size, s[1], 1);
  });
  return DecorationSet.create(doc, out);
}

export function createEditor(mount, opts = {}) {
  let marks = false, quiet = false, locked = false;
  const li = N.list_item;
  const plugins = [
    rules,
    keymap({
      ...(opts.menuUndo ? {} : { 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo }),
      'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em),
      'Enter': splitListItem(li), 'Tab': sinkListItem(li), 'Shift-Tab': liftListItem(li),
      'Shift-Enter': chainCommands(exitCode, (state, dispatch) => { if (dispatch) dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; }),
    }),
    keymap(baseKeymap),
    history(),
    new Plugin({ props: { decorations(state) {
      const d = state.doc, empty = d.childCount === 1 && d.firstChild.isTextblock && d.firstChild.content.size === 0;
      if (empty && opts.placeholder) return DecorationSet.create(d, [Decoration.node(0, d.firstChild.nodeSize, { class: 'ph', 'data-ph': opts.placeholder() })]);
      return marks ? markerDecos(d) : null;
    } } }),
  ];
  const fresh = md => EditorState.create({ doc: parse(md), plugins });
  const view = new EditorView(mount, {
    state: fresh(''),
    attributes: { spellcheck: 'false' },
    editable: () => !locked,
    dispatchTransaction(tr) {
      view.updateState(view.state.apply(tr));
      if (tr.docChanged && !quiet && opts.onChange) opts.onChange();
      if (opts.onState) opts.onState();
    },
  });
  const run = c => { const ok = c(view.state, view.dispatch, view); view.focus(); return ok; };
  const inside = () => { const { $from } = view.state.selection; let list = false, quote = false;
    for (let d = $from.depth; d > 0; d--) { const t = $from.node(d).type; if (t === N.bullet_list || t === N.ordered_list) list = true; if (t === N.blockquote) quote = true; }
    return { list, quote, heading: $from.parent.type === N.heading ? $from.parent.attrs.level : 0, first: $from.depth === 1 && $from.index(0) === 0 }; };
  const hasMark = t => { const { from, to, empty, $from } = view.state.selection; return empty ? !!t.isInSet(view.state.storedMarks || $from.marks()) : view.state.doc.rangeHasMark(from, to, t); };
  return {
    view,
    // nowa treść = nowy stan: historia cofania zaczyna się od zera (cofnięcie nie przenosi treści między plikami)
    set(md) { quiet = true; view.updateState(fresh(md)); quiet = false; if (opts.onState) opts.onState(); },
    get: () => serialize(view.state.doc),
    text: () => view.state.doc.textBetween(0, view.state.doc.content.size, '\n', ' '),
    focus: () => view.focus(),
    hasFocus: () => view.hasFocus(),
    setMarks(v) { marks = !!v; mount.classList.toggle('marks', marks); view.dispatch(view.state.tr.setMeta('marks', marks)); },
    refresh() { view.dispatch(view.state.tr.setMeta('refresh', 1)); },
    active() { const i = inside(); return { bold: hasMark(M.strong), italic: hasMark(M.em), h: !!i.heading, list: i.list, quote: i.quote }; },
    cmd(name) {
      const i = inside();
      if (name === 'bold') return run(toggleMark(M.strong));
      if (name === 'italic') return run(toggleMark(M.em));
      if (name === 'h') return run(i.heading ? setBlockType(N.paragraph) : setBlockType(N.heading, { level: i.first ? 1 : 2 }));
      if (name === 'list') return run(i.list ? liftListItem(li) : wrapInList(N.bullet_list));
      if (name === 'quote') return run(i.quote ? lift : wrapIn(N.blockquote));
      if (name === 'undo') return run(undo);
      if (name === 'redo') return run(redo);
      return false;
    },
    // zaznacza pierwsze wystąpienie szukanego tekstu i przewija do niego
    find(q) {
      q = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (!q) return false;
      // tekst całego pisma jako jeden ciąg (tak jak szuka lista): formatowanie nie dzieli słów, między akapitami stoi spacja
      let text = ''; const at = [];
      view.state.doc.descendants((n, pos) => {
        if (n.isText) { for (let i = 0; i < n.text.length; i++) { const c = /\s/.test(n.text[i]) ? ' ' : n.text[i].toLowerCase(); if (c === ' ' && text.endsWith(' ')) continue; text += c.length === 1 ? c : n.text[i]; at.push(pos + i); } }
        else if ((n.isBlock || n.type === N.hard_break) && text && !text.endsWith(' ')) { text += ' '; at.push(-1); }
      });
      const i = text.indexOf(q); if (i < 0) return false;
      let a = i, b = i + q.length - 1; while (at[a] < 0 && a < b) a++; while (at[b] < 0 && b > a) b--;
      if (at[a] < 0) return false;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at[a], at[b] + 1)).scrollIntoView());
      return true;
    },
    insertText(t) { view.dispatch(view.state.tr.insertText(t)); },
    // na czas wczytywania innego pliku edytor nie przyjmuje pisania (znaki nie trafiają do nie tego pisma)
    lock(v) { locked = !!v; view.setProps({ editable: () => !locked }); },
    // pisanie znak po znaku tak, jak z klawiatury — z regułami wpisywania (do sprawdzianów)
    typeKeys(t) { for (const ch of t) { const { from, to } = view.state.selection; if (!view.someProp('handleTextInput', f => f(view, from, to, ch))) view.dispatch(view.state.tr.insertText(ch)); } },
    start() { view.dispatch(view.state.tr.setSelection(TextSelection.atStart(view.state.doc))); },
    selection: () => { const { from, to } = view.state.selection; return view.state.doc.textBetween(from, to, ' ', ' '); },
    end() { view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc))); },
    selectAll() { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 0, view.state.doc.content.size))); },
  };
}
