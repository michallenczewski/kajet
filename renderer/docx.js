// Kajet — przejmowanie treści z pliku Worda (.docx) przeciągniętego na okno.
// Plik .docx to archiwum ZIP z dokumentem w XML. Czytamy go sami (rozpakowanie daje przeglądarka, XML czyta DOMParser),
// bez dodatkowej biblioteki. Przechodzi treść i to, co Kajet umie pokazać: akapity, nagłówki, pogrubienie, kursywa, listy,
// wyrównanie do środka i prawej, łamanie wiersza, podział strony. Reszta wyglądu (kroje, kolory, tabele jako tabele, obrazki,
// nagłówki i stopki stron, komentarze) przepada; tekst z komórek tabel wchodzi jako zwykłe akapity.
import { schema, serialize } from './editor.js';

const N = schema.nodes, M = schema.marks;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/* ---------- ZIP ---------- */
async function unzip(buf, wanted) {
  const b = new Uint8Array(buf), v = new DataView(buf), out = {};
  let e = -1;   // koniec katalogu centralnego: szukamy od końca pliku
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('to nie jest plik .docx');
  let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true);
  for (let i = 0; i < n && p + 46 <= b.length; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!wanted.includes(name)) continue;
    if (full > 64 * 1048576) throw new Error('za duży dokument');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = b.subarray(start, start + size);
    if (method === 0) out[name] = data;
    else if (method === 8) out[name] = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    else throw new Error('nieznany sposób pakowania');
  }
  return out;
}
const xml = bytes => (bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null);
const kids = (el, name) => [...el.children].filter(c => c.namespaceURI === W && c.localName === name);
const kid = (el, name) => kids(el, name)[0] || null;
const val = el => (el ? el.getAttributeNS(W, 'val') || el.getAttribute('w:val') : null);
const on = el => !!el && !/^(0|false|off|none)$/i.test(val(el) || '1');   // <w:b/> włącza, <w:b w:val="0"/> wyłącza

/* ---------- dokument ---------- */
export async function docxToMd(buf) {
  const files = await unzip(buf, ['word/document.xml', 'word/styles.xml', 'word/numbering.xml']);
  const doc = xml(files['word/document.xml']);
  if (!doc || doc.getElementsByTagName('parsererror').length) throw new Error('nie da się odczytać dokumentu');
  const body = doc.getElementsByTagNameNS(W, 'body')[0]; if (!body) throw new Error('pusty dokument');

  // nazwy stylów: w pliku z polskiego Worda styl ma identyfikator „Nagwek1”, ale nazwę zawsze „heading 1”
  const styleNames = new Map(), sx = xml(files['word/styles.xml']);
  if (sx) for (const s of sx.getElementsByTagNameNS(W, 'style')) styleNames.set(s.getAttributeNS(W, 'styleId') || s.getAttribute('w:styleId'), val(kid(s, 'name')) || '');
  const headingOf = id => {
    if (!id) return 0; const name = styleNames.get(id) || id;
    const m = /^(?:heading|nag[łl]?[óo]?wek)\s*(\d)/i.exec(name) || /^(?:heading|nag[łl]?[óo]?wek)\s*(\d)/i.exec(id);
    if (m) return Math.max(1, Math.min(6, +m[1]));
    return /^(title|tytu[łl])$/i.test(name) || /^(title|tytu[łl])$/i.test(id) ? 1 : 0;
  };
  // rodzaj listy: numId → abstractNum → poziom → numFmt („bullet” albo numeracja)
  const ordered = new Map(), nx = xml(files['word/numbering.xml']);
  if (nx) {
    const abs = new Map();
    for (const a of nx.getElementsByTagNameNS(W, 'abstractNum')) abs.set(a.getAttributeNS(W, 'abstractNumId') || a.getAttribute('w:abstractNumId'), val(kid(kid(a, 'lvl') || a, 'numFmt')) || 'bullet');
    for (const x of nx.getElementsByTagNameNS(W, 'num')) ordered.set(x.getAttributeNS(W, 'numId') || x.getAttribute('w:numId'), (abs.get(val(kid(x, 'abstractNumId'))) || 'bullet') !== 'bullet');
  }

  const out = [];   // gotowe bloki: { node } albo { item, ordered } (punkt listy do zgrupowania)
  function paragraph(p) {
    const pPr = kid(p, 'pPr'), level = headingOf(val(pPr && kid(pPr, 'pStyle'))), jc = val(pPr && kid(pPr, 'jc'));
    const align = /^(center)$/i.test(jc || '') ? 'center' : /^(right|end)$/i.test(jc || '') ? 'right' : null;
    const numPr = pPr && kid(pPr, 'numPr'), numId = numPr ? val(kid(numPr, 'numId')) : null, list = !!numId && numId !== '0' && !level;
    let parts = [];
    const flush = () => {
      // łamania wiersza z początku i końca akapitu niczego nie wnoszą; pusty akapit pomijamy
      while (parts.length && parts[0].type === N.hard_break) parts.shift();
      while (parts.length && parts[parts.length - 1].type === N.hard_break) parts.pop();
      if (!parts.some(x => x.isText && x.text.trim())) { parts = []; return; }
      if (level) out.push({ node: N.heading.create({ level, align }, parts.map(x => (x.type === N.hard_break ? schema.text(' ') : x))) });
      else if (list) out.push({ item: N.list_item.create(null, N.paragraph.create(null, parts)), ordered: !!ordered.get(numId) });
      else out.push({ node: N.paragraph.create({ align }, parts) });
      parts = [];
    };
    const run = r => {
      const rPr = kid(r, 'rPr'), marks = [];
      if (rPr && on(kid(rPr, 'b'))) marks.push(M.strong.create());
      if (rPr && on(kid(rPr, 'i'))) marks.push(M.em.create());
      for (const c of r.children) {
        if (c.namespaceURI !== W) continue;
        if (c.localName === 't') { if (c.textContent) parts.push(schema.text(c.textContent.replace(/[\r\n]+/g, ' '), marks)); }
        else if (c.localName === 'tab') parts.push(schema.text(' ', marks));
        else if (c.localName === 'noBreakHyphen') parts.push(schema.text('-', marks));
        else if (c.localName === 'cr') parts.push(N.hard_break.create());
        else if (c.localName === 'br') {
          if ((c.getAttributeNS(W, 'type') || c.getAttribute('w:type')) === 'page') { flush(); out.push({ node: N.horizontal_rule.create() }); }
          else parts.push(N.hard_break.create());
        }
      }
    };
    const walk = el => { for (const c of el.children) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === 'r') run(c);
      else if (/^(hyperlink|ins|smartTag|fldSimple|sdtContent|sdt)$/.test(c.localName)) walk(c);   // usunięte fragmenty śledzenia zmian (w:del) pomijamy
    } };
    if (pPr && on(kid(pPr, 'pageBreakBefore')) && out.length) out.push({ node: N.horizontal_rule.create() });
    walk(p); flush();
  }
  function blocks(parent) { for (const el of parent.children) {
    if (el.namespaceURI !== W) continue;
    if (el.localName === 'p') paragraph(el);
    else if (el.localName === 'tbl') { for (const tr of kids(el, 'tr')) for (const tc of kids(tr, 'tc')) blocks(tc); }
    else if (el.localName === 'sdt') { const c = kid(el, 'sdtContent'); if (c) blocks(c); }
  } }
  blocks(body);

  // sąsiednie punkty tego samego rodzaju składamy w jedną listę; podział strony na samym końcu nic nie znaczy
  const nodes = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i].node) { nodes.push(out[i].node); continue; }
    const items = [out[i].item], ord = out[i].ordered;
    while (i + 1 < out.length && out[i + 1].item && out[i + 1].ordered === ord) items.push(out[++i].item);
    nodes.push((ord ? N.ordered_list : N.bullet_list).create(ord ? { order: 1, tight: true } : { tight: true }, items));
  }
  while (nodes.length && nodes[nodes.length - 1].type === N.horizontal_rule) nodes.pop();
  const result = schema.topNodeType.create(null, nodes.length ? nodes : [N.paragraph.create()]);
  result.check();
  return serialize(result);
}
