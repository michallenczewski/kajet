// Kajet — edytor: ProseMirror ze schematem Markdownu (prosemirror-markdown), rozszerzonym o to, czego pisma potrzebują,
// a Markdown nie ma: fragment w dwóch kolumnach, wyrównanie akapitu i nową stronę.
// Na ekranie widać sformatowany tekst, na dysku leży zwykły tekst:
//   ::: kolumny … :::            fragment w dwóch kolumnach, tekst sam się przelewa; z linią +++ w środku — ręczny podział
//   -> tekst      -> tekst <-    akapit do prawej, akapit do środka
//   ---                          linia pozioma Markdownu = nowa strona na wydruku
// Opcja „znaczniki formatowania” dorysowuje szare # ** - > jako ozdobniki (nie są częścią tekstu).
import { EditorState, Plugin, PluginKey, TextSelection, Selection } from 'prosemirror-state';
import { EditorView, Decoration, DecorationSet } from 'prosemirror-view';
import { Schema } from 'prosemirror-model';
import { schema as base, defaultMarkdownParser, defaultMarkdownSerializer, MarkdownSerializer, MarkdownParser } from 'prosemirror-markdown';
import MarkdownIt from 'markdown-it';
import { history, undo, redo, undoDepth, redoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { baseKeymap, toggleMark, setBlockType, wrapIn, lift, chainCommands, exitCode } from 'prosemirror-commands';
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule } from 'prosemirror-inputrules';
import { wrapInList, splitListItem, liftListItem, sinkListItem } from 'prosemirror-schema-list';

/* ---------- schemat ---------- */
const ALIGN = ['right', 'center'];
const alignOf = dom => ALIGN.find(a => dom.classList.contains('a-' + a)) || null;
const alignDom = a => (a ? { class: 'a-' + a } : {});
const pageLabel = () => (typeof _t === 'function' ? _t('nowa strona') : 'nowa strona');
const schema = new Schema({
  nodes: base.spec.nodes
    .update('doc', { content: '(block | columns)+' })
    .update('paragraph', { content: 'inline*', group: 'block', attrs: { align: { default: null } },
      parseDOM: [{ tag: 'p', getAttrs: d => ({ align: alignOf(d) }) }], toDOM: n => ['p', alignDom(n.attrs.align), 0] })
    .update('heading', { ...base.spec.nodes.get('heading'), attrs: { level: { default: 1 }, align: { default: null } },
      parseDOM: [1, 2, 3, 4, 5, 6].map(level => ({ tag: 'h' + level, getAttrs: d => ({ level, align: alignOf(d) }) })),
      toDOM: n => ['h' + n.attrs.level, alignDom(n.attrs.align), 0] })
    // linia pozioma Markdownu jest w Kajecie podziałem strony
    .update('horizontal_rule', { ...base.spec.nodes.get('horizontal_rule'), parseDOM: [{ tag: 'hr' }, { tag: 'div.pb' }],
      toDOM: () => ['div', { class: 'pb', contenteditable: 'false' }, ['span', pageLabel()]] })
    // fragment w dwóch kolumnach, tylko na najwyższym poziomie pisma (nie w liście ani w cytacie):
    // jedna część = tekst sam przelewa się z lewej do prawej; dwie części = ręczny podział (lewa i prawa)
    .addToEnd('columns', { content: 'column column?', defining: true, isolating: true, parseDOM: [{ tag: 'div.cols' }], toDOM: () => ['div', { class: 'cols' }, 0] })
    .addToEnd('column', { content: 'block+', isolating: true, parseDOM: [{ tag: 'div.col' }], toDOM: () => ['div', { class: 'col' }, 0] }),
  marks: base.spec.marks,
});
const N = schema.nodes, M = schema.marks;
export { schema };

/* ---------- Markdown → dokument ---------- */
const md = MarkdownIt('commonmark', { html: false });
// ::: kolumny … :::  — tekst sam przelewa się między kolumnami;  ::: kolumny … +++ … :::  — ręczny podział na lewą i prawą
md.block.ruler.before('fence', 'kolumny', (state, startLine, endLine, silent) => {
  if (state.level !== 0 || state.sCount[startLine] - state.blkIndent >= 4) return false;
  const line = n => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trim();
  if (!/^:::\s*(kolumny|columns)$/i.test(line(startLine))) return false;
  let end = -1, sep = -1, fence = null;
  for (let n = startLine + 1; n < endLine; n++) {
    const l = line(n), f = /^(`{3,}|~{3,})/.exec(l);
    if (state.sCount[n] - state.blkIndent >= 4) continue;   // wcięty kod
    if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
    if (fence) continue;   // wiersze w bloku kodu nie są znacznikami
    if (l === ':::') { end = n; break; } if (l === '+++' && sep < 0) sep = n;
  }
  if (end < 0) return false;
  if (silent) return true;
  const oldMax = state.lineMax, oldParent = state.parentType;
  state.parentType = 'kolumny';
  state.push('columns_open', 'div', 1).map = [startLine, end + 1];
  const part = (a, b) => { state.push('column_open', 'div', 1); if (a < b) { state.lineMax = b; state.md.block.tokenize(state, a, b); state.lineMax = oldMax; } state.push('column_close', 'div', -1); };
  if (sep < 0) part(startLine + 1, end); else { part(startLine + 1, sep); part(sep + 1, end); }
  state.push('columns_close', 'div', -1);
  state.parentType = oldParent; state.line = end + 1;
  return true;
}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
// „-> tekst” (do prawej) i „-> tekst <-” (do środka) na początku akapitu albo nagłówka
md.core.ruler.before('inline', 'wyrownanie', state => {
  const t = state.tokens;
  for (let i = 1; i < t.length; i++) {
    if (t[i].type !== 'inline' || !/^(paragraph|heading)_open$/.test(t[i - 1].type)) continue;
    const m = /^->[ \t]+(?=\S)/.exec(t[i].content); if (!m) continue;
    let c = t[i].content.slice(m[0].length), a = 'right';
    if (/\S[ \t]+<-$/.test(c)) { c = c.replace(/[ \t]+<-$/, ''); a = 'center'; }
    t[i].content = c; t[i - 1].attrSet('align', a);
  }
});
// Pusty wiersz (pusty akapit) to w pliku akapit z samym „&nbsp;” — zwykły Markdown; w edytorze jest naprawdę pusty.
// Kilka takich wierszy w jednym akapicie (Shift+Enter) to „&nbsp;” w każdym wierszu. Dotyczy pisma i kolumn, nie list i cytatów.
md.core.ruler.before('wyrownanie', 'pusty_wiersz', state => {
  const t = state.tokens; let inner = 0;
  for (let i = 0; i < t.length; i++) {
    if (/^(list_item|blockquote)_open$/.test(t[i].type)) inner++; else if (/^(list_item|blockquote)_close$/.test(t[i].type)) inner--;
    else if (!inner && t[i].type === 'inline' && t[i - 1].type === 'paragraph_open' && /^&nbsp;(?:\\\n&nbsp;)*$/.test(t[i].content)) t[i].content = t[i].content.replace(/&nbsp;/g, '');
  }
});
const parser = new MarkdownParser(schema, md, { ...defaultMarkdownParser.tokens,
  paragraph: { block: 'paragraph', getAttrs: tok => ({ align: tok.attrGet('align') }) },
  heading: { block: 'heading', getAttrs: tok => ({ level: +tok.tag.slice(1), align: tok.attrGet('align') }) },
  columns: { block: 'columns' }, column: { block: 'column' },
});
const para = (text, attrs) => N.paragraph.create(attrs || null, text ? schema.text(text) : null);
export const parse = text => { try { return parser.parse(String(text || '')) || schema.topNodeType.createAndFill(); } catch (e) { return schema.topNodeType.create(null, para(String(text || ''))); } };

/* ---------- dokument → Markdown ---------- */
// Zwykły tekst, który wygląda jak nasz znacznik („->” na początku, „<-” na końcu, wiersz „:::” albo „+++”), dostaje ukośnik,
// żeby po ponownym wczytaniu został tekstem.
const MARK_LINE = /^(:::|\+\+\+)/;
// akapit bez treści: nic, zwykłe spacje albo same łamania wiersza; link, kod i twarda spacja (U+00A0) to już treść
const isBlank = n => { if (n.type !== N.paragraph) return false; let ok = true; n.forEach(c => { if (!(c.type === N.hard_break || (c.isText && !c.marks.length && /^[ \t]*$/.test(c.text)))) ok = false; }); return ok; };
const breaksIn = n => { let k = 0; n.forEach(c => { if (c.type === N.hard_break) k++; }); return k; };
// pusty wiersz zapisujemy w piśmie i w kolumnach; nie na samym końcu pisma i nie wtedy, gdy kolumna jest po prostu pusta
const keepBlank = (parent, index) => {
  if (parent.type === N.column) return parent.childCount > 1;
  if (parent.type !== schema.topNodeType) return false;
  for (let i = index + 1; i < parent.childCount; i++) if (!isBlank(parent.child(i))) return true;
  return false;
};
const arrows = (state, node, inline, heading) => {
  const a = node.content.size ? node.attrs.align : null, t = node.textContent;   // pusty akapit nie niesie wyrównania (i tak się nie zapisuje)
  if (a) state.write('-> ');
  else if (heading ? /^->/.test(t) : MARK_LINE.test(t)) state.write('\\');   // w akapicie „->” na początku zabezpiecza sam zapis Markdownu
  inline();
  if (a === 'center') state.write(' <-');
  else if (a === 'right' && /[ \t]<-$/.test(state.out)) state.out = state.out.slice(0, -2) + '\\<-';
  state.closeBlock(node);
};
const serializer = new MarkdownSerializer({ ...defaultMarkdownSerializer.nodes,
  // listy zapisujemy z myślnikiem („- ”), nie z gwiazdką — tak, jak pisze się je ręcznie
  bullet_list(state, node) { state.renderList(node, '  ', () => '- '); },
  paragraph(state, node, parent, index) {
    if (isBlank(node) && keepBlank(parent, index)) { state.write('&nbsp;'); for (let k = breaksIn(node); k > 0; k--) state.write('\\\n&nbsp;'); state.closeBlock(node); return; }
    // sam napis „&nbsp;” wpisany ręcznie zostaje napisem (tylko zwykły tekst: przed linkiem czy pogrubieniem ukośnik by je zepsuł)
    if (node.childCount === 1 && node.firstChild.isText && !node.firstChild.marks.length && !node.attrs.align && node.textContent.trim() === '&nbsp;') { state.write('\\&nbsp;'); state.closeBlock(node); return; }
    arrows(state, node, () => state.renderInline(node));
  },
  heading(state, node) { state.write(state.repeat('#', node.attrs.level) + ' '); arrows(state, node, () => state.renderInline(node, false), true); },
  hard_break(state, node, parent, index) {
    defaultMarkdownSerializer.nodes.hard_break(state, node, parent, index);
    const next = index + 1 < parent.childCount ? parent.child(index + 1) : null;
    if (next && next.isText && MARK_LINE.test(next.text)) state.write('\\');
  },
  columns(state, node) {
    state.write('::: kolumny\n'); state.renderContent(node.child(0));
    if (node.childCount > 1) { state.write('+++\n'); state.renderContent(node.child(1)); }
    state.write(':::'); state.closeBlock(node);
  },
}, defaultMarkdownSerializer.marks);
export const serialize = doc => serializer.serialize(doc, { tightLists: true });
// sam tekst, bez znaczników — do listy, szukania i licznika słów
export const plainText = text => { const d = parse(text); return d.textBetween(0, d.content.size, '\n', ' '); };
// Zwykły plik tekstowy (.txt) → Markdown: pusty wiersz dzieli akapity, pojedynczy koniec wiersza zostaje łamaniem wiersza,
// a znaki takie jak # czy * zostają zwykłymi znakami (tekst nie jest czytany jako Markdown).
export const textToMd = text => {
  const blocks = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/).map(b => b.replace(/^\n+|\s+$/g, '')).filter(b => b.trim());
  const nodes = blocks.map(b => { const parts = []; b.split('\n').forEach((l, i) => { if (i) parts.push(N.hard_break.create()); if (l) parts.push(schema.text(l)); }); return N.paragraph.create(null, parts); });
  return serialize(schema.topNodeType.create(null, nodes.length ? nodes : [para()]));
};
// za fragmentem w kolumnach i za podziałem strony zawsze jest akapit, żeby dało się postawić kursor poniżej
const needsTail = d => d.lastChild && (d.lastChild.type === N.columns || d.lastChild.type === N.horizontal_rule);
const withTail = d => (needsTail(d) ? d.copy(d.content.addToEnd(para())) : d);

/* ---------- polecenia ---------- */
const colDepth = $pos => { for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type === N.column) return d; return 0; };
const isEmptyCol = c => c.childCount === 1 && c.firstChild.isTextblock && c.firstChild.content.size === 0;
// włącza i wyłącza dwie kolumny: zaznaczone akapity trafiają do lewej, prawa czeka pusta; wyłączenie zostawia całą treść
function toggleCols(state, dispatch) {
  const { $from, $to } = state.selection, d = colDepth($from);
  if (d) {
    const pos = $from.before(d - 1), node = $from.node(d - 1);
    let content = null; node.forEach(c => { if (!isEmptyCol(c) || node.childCount === 1) content = content ? content.append(c.content) : c.content; });
    if (!content) content = node.child(0).content;
    if (dispatch) { const tr = state.tr.replaceWith(pos, pos + node.nodeSize, content); dispatch(tr.setSelection(Selection.near(tr.doc.resolve(pos + 1))).scrollIntoView()); }
    return true;
  }
  const start = $from.depth ? $from.before(1) : $from.pos, end = $to.depth ? $to.after(1) : $to.pos;
  if (start >= end) return false;
  let content = state.doc.slice(start, end).content;
  while (content.childCount > 1 && content.lastChild.isTextblock && !content.lastChild.content.size) content = content.cut(0, content.size - content.lastChild.nodeSize);   // pusty akapit z końca zostaje pod kolumnami
  let bad = false; content.forEach(n => { if (n.type === N.columns || n.type === N.horizontal_rule) bad = true; }); if (bad) return false;
  if (dispatch) {
    // jedna „kolumna” = tekst sam przelewa się z lewej do prawej; ręczny podział (colBreak) robi z niej dwie
    let tr = state.tr.replaceWith(start, start + content.size, N.columns.create(null, [N.column.create(null, content)]));
    if (needsTail(tr.doc)) tr = tr.insert(tr.doc.content.size, para());
    const keep = $from.depth && $from.pos + 2 <= start + content.size + 2;   // kursor zostaje tam, gdzie był (treść przesunęła się o dwa miejsca w głąb)
    dispatch(tr.setSelection(keep ? Selection.near(tr.doc.resolve($from.pos + 2)) : Selection.near(tr.doc.resolve(start + content.size + 1), -1)).scrollIntoView());
  }
  return true;
}
// Dzieli kolumnę w miejscu pos. Na brzegu akapitu dzieli między akapitami — przecięcie samego akapitu zostawiałoby po jednej
// stronie pusty wiersz, a puste wiersze zapisują się w pliku i drukują.
function splitColumn(tr, pos) {
  const $p = tr.doc.resolve(pos), d = colDepth($p), i = $p.index(d), more = i + 1 < $p.node(d).childCount;
  if ($p.depth === d + 1) {
    let at = -1;
    if (!$p.parent.content.size && i > 0 && more) { at = $p.before(); tr.delete(at, $p.after()); }   // pusty wiersz z kursorem staje się miejscem podziału
    else if ($p.parentOffset === 0 && i > 0) at = $p.before();
    else if ($p.parentOffset === $p.parent.content.size && more) at = $p.after();
    if (at >= 0) { tr.split(at, 1); const $at = tr.doc.resolve(at + 2); return tr.setSelection(Selection.findFrom($at, 1, true) || Selection.near($at, 1)); }
  }
  return tr.split(pos, $p.depth - d + 1);
}
// Skleja dwie kolumny w jedną. Pustej kolumny nie dokleja (jej jedyny akapit zostałby w tekście jako pusty wiersz), tylko ją usuwa.
function joinColumns(tr, colsPos, cols) {
  const a = cols.child(0), b = cols.child(1), mid = colsPos + 1 + a.nodeSize;
  if (isEmptyCol(b)) { const inB = tr.selection.from > mid; tr.delete(mid, mid + b.nodeSize); return inB ? tr.setSelection(Selection.near(tr.doc.resolve(mid - 1), -1)) : tr; }
  if (isEmptyCol(a)) { const inA = tr.selection.from < mid; tr.delete(colsPos + 1, mid); return inA ? tr.setSelection(Selection.near(tr.doc.resolve(colsPos + 2), 1)) : tr; }
  return tr.join(mid);
}
// Ręczny podział: wszystko od kursora idzie do prawej kolumny (jak „podział kolumny” w Wordzie).
function colBreak(state, dispatch) {
  const { $from } = state.selection, d = colDepth($from); if (!d) return false;
  if ($from.node(d - 1).childCount > 1) return colJump(1)(state, dispatch) || true;   // podział już jest: przejście do prawej kolumny
  if (dispatch) dispatch(splitColumn(state.tr, $from.pos).scrollIntoView());
  return true;
}
// „Tekst przelewa się sam”: poza kolumnami zakłada je, przy ręcznym podziale skleja kolumny (z dowolnego miejsca).
function colFlow(state, dispatch) {
  const { $from } = state.selection, d = colDepth($from); if (!d) return toggleCols(state, dispatch);
  const cols = $from.node(d - 1); if (cols.childCount < 2) return true;
  if (dispatch) dispatch(joinColumns(state.tr, $from.before(d - 1), cols).scrollIntoView());
  return true;
}
// „Podziel w miejscu kursora”: w kolumnach z ręcznym podziałem przenosi podział tam, gdzie stoi kursor.
function colSplitHere(state, dispatch) {
  const { $from } = state.selection, d = colDepth($from); if (!d) return false;
  const cols = $from.node(d - 1); if (cols.childCount < 2) return colBreak(state, dispatch);
  if (isEmptyCol($from.node(d))) return true;   // w pustej kolumnie nie ma czego dzielić
  if (dispatch) { const tr = joinColumns(state.tr, $from.before(d - 1), cols), pos = tr.mapping.map($from.pos); dispatch(splitColumn(tr, pos).scrollIntoView()); }
  return true;
}
// Backspace na samym początku prawej kolumny zdejmuje ręczny podział: tekst znowu płynie sam.
function colMerge(state, dispatch) {
  const { $from, empty } = state.selection, d = colDepth($from);
  if (!d || !empty || $from.index(d - 1) !== 1 || $from.pos !== $from.start(d) + ($from.depth - d)) return false;
  if (dispatch) dispatch(joinColumns(state.tr, $from.before(d - 1), $from.node(d - 1)).scrollIntoView());
  return true;
}
// Tab i Shift+Tab przechodzą między lewą a prawą kolumną
const colJump = dir => (state, dispatch) => {
  const { $from } = state.selection, d = colDepth($from); if (!d) return false;
  const i = $from.index(d - 1) + dir; if (i < 0 || i > 1) return false;
  const cols = $from.node(d - 1), pos = $from.before(d - 1) + 1 + (i ? cols.child(0).nodeSize : 0);
  if (dispatch) dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(pos + 1))).scrollIntoView());
  return true;
};
// Backspace w pustym wierszu, nad którym nie ma już nic (początek pisma albo kolumny): zwykłe sklejanie z poprzednim blokiem
// nie ma tu czego skleić, więc usuwamy sam pusty wiersz. Bez tego nie dało się cofnąć Entera wciśniętego przed tytułem.
function dropEmptyFirst(state, dispatch) {
  const { $from, empty } = state.selection, d = $from.depth;
  if (!empty || d < 1 || !$from.parent.isTextblock || $from.parent.content.size) return false;
  const holder = $from.node(d - 1);
  if ($from.index(d - 1) !== 0 || holder.childCount < 2 || !(d === 1 || holder.type === N.column)) return false;
  if (dispatch) { const pos = $from.before(d), tr = state.tr.delete(pos, $from.after(d)); dispatch(tr.setSelection(Selection.near(tr.doc.resolve(pos), 1)).scrollIntoView()); }
  return true;
}
function pageBreak(state, dispatch) {
  const { $from } = state.selection; if ($from.depth !== 1 || !$from.parent.isTextblock) return false;   // tylko w zwykłym akapicie pisma
  if (dispatch) {
    let tr = state.tr.replaceSelectionWith(N.horizontal_rule.create());
    if (needsTail(tr.doc)) tr = tr.insert(tr.doc.content.size, para());
    dispatch(tr.setSelection(Selection.near(tr.doc.resolve(tr.selection.to), 1)).scrollIntoView());
  }
  return true;
}
const setAlign = a => (state, dispatch) => {
  const { from, to } = state.selection, tr = state.tr; let n = 0;
  state.doc.nodesBetween(from, to, (node, pos) => { if (node.type === N.paragraph || node.type === N.heading) { n++; if ((node.attrs.align || null) !== a) tr.setNodeMarkup(pos, null, { ...node.attrs, align: a }); } });
  if (!n) return false;
  if (dispatch) dispatch(tr);
  return true;
};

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
    if (node.attrs.align) { w(pos + 1, '-> ', -1); if (node.attrs.align === 'center') w(pos + 1 + node.content.size, ' <-', 1); }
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

// Odstępy między kartkami w widoku stron: ozdobniki w miejscach, gdzie na wydruku zaczyna się następna strona. Miejsca wylicza
// app.js (z tego samego układu kartki co wydruk) i podaje przez setBreaks; do czasu następnego przeliczenia przesuwają się z tekstem.
const pagesKey = new PluginKey('strony');
const gapDeco = (b, k) => Decoration.widget(b.pos, () => {
  const e = document.createElement(b.inline ? 'span' : 'div'); e.className = 'pgap' + (b.forced ? ' forced' : ''); e.contentEditable = 'false'; e.dataset.skip = b.skip || 0; return e;
}, { side: -1, ignoreSelection: true, key: 'pg' + k + (b.inline ? 'i' : 'b') + (b.forced ? 'f' : '') + (b.skip || 0) });

// Kursor tuż za odstępem między kartkami w środku akapitu: przeglądarka nie umie skasować znaku „przez” odstęp, więc kasujemy sami
// (zwykły Backspace — jeden znak, z Alt albo Ctrl — całe słowo).
const gapBack = word => (state, dispatch) => {
  const { $from, empty } = state.selection; if (!empty || !$from.parentOffset || !$from.parent.isTextblock) return false;
  if (!pagesKey.getState(state).find($from.pos, $from.pos).length) return false;
  const before = $from.parent.textBetween(0, $from.parentOffset, null, '\ufffc');
  const n = word ? (/(?:[^\s\ufffc]+|\ufffc)?\s*$/.exec(before)[0].length || 1) : /[\ud800-\udbff][\udc00-\udfff]$/.test(before) ? 2 : 1;
  if (dispatch) dispatch(state.tr.delete($from.pos - n, $from.pos).scrollIntoView());
  return true;
};

const always = c => (state, dispatch) => { c(state, dispatch); return true; };

export function createEditor(mount, opts = {}) {
  let marks = false, quiet = false, locked = false;
  const li = N.list_item;
  const plugins = [
    rules,
    keymap({
      // cofanie zawsze w edytorze; „true” także wtedy, gdy nie ma czego cofnąć — inaczej przeglądarka cofnęłaby coś po swojemu
      'Mod-z': always(undo), 'Shift-Mod-z': always(redo), 'Mod-y': always(redo),
      'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em),
      'Enter': splitListItem(li), 'Tab': chainCommands(sinkListItem(li), colJump(1)), 'Shift-Tab': chainCommands(liftListItem(li), colJump(-1)),
      'Mod-Enter': chainCommands(colBreak, pageBreak), 'Backspace': chainCommands(dropEmptyFirst, colMerge, gapBack(false)), 'Alt-Backspace': gapBack(true), 'Ctrl-Backspace': gapBack(true),
      'Shift-Enter': chainCommands(exitCode, (state, dispatch) => { if (dispatch) dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true; }),
    }),
    keymap(baseKeymap),
    history(),
    // za fragmentem w kolumnach i za nową stroną na końcu pisma zawsze jest akapit — inaczej nie dałoby się nic dopisać poniżej
    new Plugin({ appendTransaction(trs, oldState, state) { return trs.some(t => t.docChanged) && needsTail(state.doc) ? state.tr.insert(state.doc.content.size, para()) : null; } }),
    new Plugin({ props: { decorations(state) {
      const d = state.doc, empty = d.childCount === 1 && d.firstChild.isTextblock && d.firstChild.content.size === 0;
      if (empty && opts.placeholder) return DecorationSet.create(d, [Decoration.node(0, d.firstChild.nodeSize, { class: 'ph', 'data-ph': opts.placeholder() })]);
      return marks ? markerDecos(d) : null;
    } } }),
    new Plugin({ key: pagesKey,
      state: { init: () => DecorationSet.empty, apply(tr, set) { const b = tr.getMeta(pagesKey); return b ? DecorationSet.create(tr.doc, b.map(gapDeco)) : set.map(tr.mapping, tr.doc); } },
      props: { decorations(state) { return pagesKey.getState(state); } } }),
  ];
  const fresh = text => EditorState.create({ doc: withTail(parse(text)), plugins });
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
  const inside = () => { const { $from } = view.state.selection; let list = false, quote = false, listDepth = 0;
    for (let d = $from.depth; d > 0; d--) { const t = $from.node(d).type; if ((t === N.bullet_list || t === N.ordered_list) && !listDepth) { list = t; listDepth = d; } if (t === N.blockquote) quote = true; }
    const cd = colDepth($from);
    return { list, listDepth, quote, cols: !!cd, colsMode: !cd ? 'none' : $from.node(cd - 1).childCount > 1 ? 'split' : 'flow', align: ($from.parent.attrs && $from.parent.attrs.align) || 'left', heading: $from.parent.type === N.heading ? $from.parent.attrs.level : 0, first: $from.depth === 1 && $from.index(0) === 0 }; };
  const hasMark = t => { const { from, to, empty, $from } = view.state.selection; return empty ? !!t.isInSet(view.state.storedMarks || $from.marks()) : view.state.doc.rangeHasMark(from, to, t); };
  return {
    view,
    // nowa treść = nowy stan: historia cofania zaczyna się od zera (cofnięcie nie przenosi treści między plikami)
    set(text) { quiet = true; view.updateState(fresh(text)); quiet = false; if (opts.onState) opts.onState(); },
    get: () => serialize(view.state.doc),
    text: () => view.state.doc.textBetween(0, view.state.doc.content.size, '\n', ' '),
    focus: () => view.focus(),
    hasFocus: () => view.hasFocus(),
    setMarks(v) { marks = !!v; mount.classList.toggle('marks', marks); view.dispatch(view.state.tr.setMeta('marks', marks)); },
    refresh() { view.dispatch(view.state.tr.setMeta('refresh', 1)); },
    active() { const i = inside(); return { bold: hasMark(M.strong), italic: hasMark(M.em), h: !!i.heading, list: i.list === N.bullet_list, olist: i.list === N.ordered_list, quote: i.quote, cols: i.cols, colsMode: i.colsMode, align: i.align }; },
    cmd(name) {
      const i = inside();
      if (name === 'bold') return run(toggleMark(M.strong));
      if (name === 'italic') return run(toggleMark(M.em));
      if (name === 'h') { const align = i.align === 'left' ? null : i.align; return run(i.heading ? setBlockType(N.paragraph, { align }) : setBlockType(N.heading, { level: i.first ? 1 : 2, align })); }
      if (name === 'list' || name === 'olist') {
        const want = name === 'list' ? N.bullet_list : N.ordered_list;
        if (!i.list) return run(wrapInList(want));
        if (i.list === want) return run(liftListItem(li));
        // inny rodzaj listy: zamieniamy kropki na numery (albo odwrotnie), punkty zostają
        return run((state, dispatch) => { const $f = state.selection.$from; if (dispatch) dispatch(state.tr.setNodeMarkup($f.before(i.listDepth), want, want === N.ordered_list ? { order: 1, tight: true } : { tight: true })); return true; });
      }
      if (name === 'quote') return run(i.quote ? lift : wrapIn(N.blockquote));
      if (name === 'cols') return run(toggleCols);
      if (name === 'cols:flow') return run(colFlow);
      if (name === 'cols:none') return i.cols ? run(toggleCols) : true;
      if (name === 'cols:split') { if (!i.cols && !run(toggleCols)) return false; return run(colSplitHere); }
      if (name === 'pagebreak') return run(pageBreak);
      if (name === 'colbreak') return run(colBreak);
      if (name === 'colmerge') return run(colMerge);
      if (name.startsWith('align:')) { const a = name.slice(6); return run(setAlign(ALIGN.includes(a) ? a : null)); }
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
    // treść pisma jako HTML do podglądu wydruku i druku — bez ozdobników edytora
    html() { const c = view.dom.cloneNode(true); for (const x of c.querySelectorAll('.mk, .ProseMirror-widget, .ProseMirror-separator')) x.remove();
      for (const x of c.querySelectorAll('[contenteditable]')) x.removeAttribute('contenteditable'); for (const x of c.querySelectorAll('.ph')) { x.classList.remove('ph'); x.removeAttribute('data-ph'); }
      return c.innerHTML; },
    // widok stron: miejsca, w których zaczyna się następna strona ({ pos, inline, skip, forced })
    setBreaks(list) { const size = view.state.doc.content.size; view.dispatch(view.state.tr.setMeta(pagesKey, list.filter(b => b.pos >= 0 && b.pos <= size)).setMeta('addToHistory', false)); },
    breaks: () => pagesKey.getState(view.state).find().map(d => d.from),
    canUndo: () => undoDepth(view.state) > 0, canRedo: () => redoDepth(view.state) > 0,
    // miejsce w piśmie: i-ty blok od góry, znak numer „off” jego tekstu (0 = przed całym blokiem; kolumn nie dzielimy w środku)
    posAt(i, off) {
      const d = view.state.doc; let pos = 0; if (i > d.childCount) return null;
      for (let k = 0; k < i; k++) pos += d.child(k).nodeSize;
      if (i === d.childCount) return { pos, inline: false };
      const node = d.child(i); if (off <= 0 || node.type === N.columns) return { pos, inline: false };
      let acc = 0, res = null;
      node.descendants((n, p) => { if (res !== null) return false; if (n.isText) { if (off < acc + n.text.length) { res = pos + 1 + p + (off - acc); return false; } acc += n.text.length; } });
      return res === null ? { pos: pos + node.nodeSize, inline: false } : { pos: res, inline: true };
    },
    insertText(t) { view.dispatch(view.state.tr.insertText(t)); },
    // na czas wczytywania innego pliku edytor nie przyjmuje pisania (znaki nie trafiają do nie tego pisma)
    lock(v) { locked = !!v; view.setProps({ editable: () => !locked }); },
    // pisanie znak po znaku tak, jak z klawiatury — z regułami wpisywania (do sprawdzianów)
    press(key, mods) { return !!view.someProp('handleKeyDown', f => f(view, new KeyboardEvent('keydown', { key, ...(mods || {}) }))); },   // naciśnięcie klawisza tak, jak z klawiatury (do sprawdzianów)
    typeKeys(t) { for (const ch of t) { const { from, to } = view.state.selection; if (!view.someProp('handleTextInput', f => f(view, from, to, ch))) view.dispatch(view.state.tr.insertText(ch)); } },
    start() { view.dispatch(view.state.tr.setSelection(TextSelection.atStart(view.state.doc))); },
    selection: () => { const { from, to } = view.state.selection; return view.state.doc.textBetween(from, to, ' ', ' '); },
    collapse() { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.from))); },
    end() { view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc))); },
    selectAll() { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 0, view.state.doc.content.size))); },
  };
}
