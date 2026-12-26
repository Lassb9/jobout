// Lecture d'un ancien CV, création des fichiers Word et PDF, contrôle de lecture. Tout se passe dans le navigateur.
const load = src => new Promise((ok, ko) => { const s = document.createElement("script"); s.src = new URL(src, import.meta.url); s.onload = ok; s.onerror = () => ko(new Error("load")); document.head.append(s) });
let pdfjs, pdfkit;
const getPdfjs = () => pdfjs ||= (async () => {
  globalThis.pdfjsWorker = await import("./pdf.worker.min.js"); // sans Web Worker : fonctionne partout
  const m = await import("./pdf.min.js"); m.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.js", import.meta.url).href; return m })();
const getPdfkit = () => pdfkit ||= Promise.all([load("./pdf-lib.min.js"), load("./fontkit.umd.min.js"), load("./fonts.js")]);
export const openPdf = async bytes => (await getPdfjs()).getDocument({ data: bytes.slice(), isEvalSupported: false, verbosity: 0 }).promise;

export async function pdfText(bytes) {
  const doc = await openPdf(bytes); let out = "";
  for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
    const { items } = await (await doc.getPage(n)).getTextContent(); let y = null;
    for (const it of items) {
      if (it.str === undefined) continue;
      const ny = it.transform[5];
      if (y !== null && it.str && Math.abs(ny - y) > 2 && !out.endsWith("\n")) out += "\n";
      out += it.str + (it.hasEOL ? "\n" : ""); if (it.str) y = ny;
    }
    out += "\n";
  }
  doc.destroy(); return out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

/* ---------- Word ---------- */
async function unzip(buf, want) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.length), out = {}; let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("zip");
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    const m = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
    if (want.test(name) && full < 2e7) {
      const s = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = b.subarray(s, s + size);
      out[name] = m ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : new TextDecoder().decode(raw);
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}
export async function docxText(buf) {
  const f = await unzip(buf, /^word\/(document|header\d*|footer\d*)\.xml$/), rank = n => n.includes("header") ? 0 : n.includes("document") ? 1 : 2, seen = new Set();
  const text = xml => { const d = new DOMParser().parseFromString(xml, "application/xml"); let o = "";
    const walk = n => { for (const c of n.childNodes) { const t = c.localName; if (t === "Fallback" || t === "instrText") continue;
      if (t === "t") o += c.textContent; else if (t === "tab") o += " "; else if (t === "br" || t === "cr") o += "\n"; else { walk(c); if (t === "p") o += "\n" } } };
    walk(d); return o };
  return Object.keys(f).sort((a, b) => rank(a) - rank(b)).map(n => text(f[n])).filter(t => t.trim() && !seen.has(t) && seen.add(t)).join("\n").replace(/[ \t\u00a0]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
export async function readFile(file) {
  if (file.size > 8e6) throw new Error("big");
  const buf = await file.arrayBuffer(), h = new Uint8Array(buf.slice(0, 4)), sig = String.fromCharCode(...h);
  let t;
  if (sig === "%PDF") t = await pdfText(new Uint8Array(buf));
  else if (sig.startsWith("PK")) t = await docxText(buf);
  else if (/\.txt$/i.test(file.name)) t = new TextDecoder().decode(buf).trim();
  else throw new Error("type");
  if (t.length < 80) throw new Error("scan");
  return t.slice(0, 20000);
}

/* ---------- contenu commun aux deux formats ---------- */
const HEAD = { fr: { summary: "Profil", exp: "Expérience professionnelle", edu: "Formation", skills: "Compétences", langs: "Langues", certs: "Certifications", extra: "Informations complémentaires", hi: "Madame, Monsieur,", bye: "Cordialement," },
  en: { summary: "Profile", exp: "Work experience", edu: "Education", skills: "Skills", langs: "Languages", certs: "Certifications", extra: "Additional information", hi: "Dear Hiring Manager,", bye: "Kind regards," } };
const MF = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"], ME = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const flat = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const AB = [["jan"], ["fev", "feb"], ["mar"], ["avr", "apr"], ["mai", "may"], ["juin", "jun"], ["juil", "jul"], ["aou", "aug"], ["sep"], ["oct"], ["nov"], ["dec"]];
export function date(s, lang) {
  s = String(s || "").trim(); const f = flat(s); let m;
  if (/^(present|aujourd'?.?hui|actuel|current|now|en cours|en poste|today|ce jour)/.test(f)) return lang === "en" ? "present" : "aujourd'hui";
  if ((m = f.match(/^(?:\d{1,2}[\/.-])?(\d{1,2})[\/.-](\d{4})$/)) && +m[1] >= 1 && +m[1] <= 12) return (lang === "en" ? ME : MF)[m[1] - 1] + " " + m[2];
  if ((m = f.match(/^([a-z]{3,})\.? (\d{4})$/))) { const k = AB.findIndex(a => a.some(x => m[1].startsWith(x))); if (k >= 0) return (lang === "en" ? ME : MF)[k] + " " + m[2] }
  return s;
}
const span = (a, b, l) => [date(a, l), date(b, l)].filter(Boolean).join(l === "en" ? " to " : " à ");
const join = (a, b, c) => [a, b, flat(b).includes(flat(c)) ? "" : c].filter(Boolean).join(", ");
// Suite de blocs { t: type, x: texte }, dans l'ordre de lecture. Les dates ont leur propre ligne : alignées à droite, certains lecteurs les renvoient en fin de page.
export function blocks(p, o, lang) {
  const H = HEAD[lang], b = [{ t: "name", x: p.name }, { t: "title", x: o.title }, { t: "contact", x: [p.city, p.phone, p.email, p.link].filter(Boolean).join("  |  ") }];
  const sec = (k, body) => { body = body.filter(x => x.x); if (body.length) b.push({ t: "h", x: H[k] }, ...body) };
  sec("summary", [{ t: "p", x: o.summary }]);
  sec("exp", o.exp.flatMap(e => { const s = p.exp[e.i]; return [{ t: "job", x: join(e.role, s.company, s.place) }, { t: "when", x: span(s.start, s.end, lang) }, ...e.bullets.map(x => ({ t: "li", x }))] }));
  sec("edu", o.edu.flatMap(e => { const s = p.edu[e.i]; return [{ t: "job", x: join(e.degree, s.school, s.place) }, { t: "when", x: date(s.year, lang) }, { t: "p", x: e.detail }] }));
  sec("skills", [{ t: "p", x: o.skills.join(", ") }]);
  sec("langs", [{ t: "p", x: o.langs.map(l => l.level ? `${l.lang}${lang === "fr" ? " " : ""}: ${l.level}` : l.lang).join("; ") }]);
  sec("certs", [{ t: "p", x: o.certs }]); sec("extra", [{ t: "p", x: o.extra }]);
  return b.filter(x => x.x);
}
export const letterBlocks = (p, text, lang) => [{ t: "name", x: p.name }, { t: "contact", x: [p.city, p.phone, p.email].filter(Boolean).join("  |  ") }, { t: "lp", x: HEAD[lang].hi }, ...text.split(/\n\s*\n/).map(x => ({ t: "lp", x: x.replace(/\s+/g, " ").trim() })).filter(x => x.x), { t: "lp", x: HEAD[lang].bye }, { t: "lp", x: p.name }];

/* ---------- PDF ---------- */
const ST = { name: [22, 1, 0, 4], title: [13, 0, 0, 4], contact: [9.5, 0, 0, 6], h: [12, 1, 12, 5], job: [10.5, 1, 7, 0], when: [9.5, 0, 0, 3], li: [10.5, 0, 0, 2], p: [10.5, 0, 0, 3], lp: [11, 0, 12, 0] };
export async function makePdf(bl, meta) {
  await getPdfkit(); const { PDFDocument, rgb } = self.PDFLib, doc = await PDFDocument.create(); doc.registerFontkit(self.fontkit);
  const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), opt = { subset: true, features: { liga: false } };
  const F = [await doc.embedFont(bin(self.CVFONTS.r), opt), await doc.embedFont(bin(self.CVFONTS.b), opt)], cs = new Set(F[0].getCharacterSet());
  const clean = s => [...String(s).normalize("NFC").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\u2011/g, "-").replace(/\s+/g, " ")].filter(c => cs.has(c.codePointAt(0))).join("").trim();
  doc.setTitle(meta.title); doc.setAuthor(meta.author); doc.setLanguage(meta.lang); doc.setCreator("Job out"); doc.setProducer("Job out");
  const W = 595.28, HT = 841.89, M = 50, ink = rgb(.07, .07, .07), blue = rgb(.08, .28, .47), grey = rgb(.33, .36, .4);
  let pg = doc.addPage([W, HT]), y = HT - M;
  const wrap = (s, f, z, w) => { const L = []; let c = ""; for (let word of clean(s).split(" ")) { while (f.widthOfTextAtSize(word, z) > w) { let k = word.length - 1; while (k > 1 && f.widthOfTextAtSize(word.slice(0, k), z) > w) k--; if (c) { L.push(c); c = "" } L.push(word.slice(0, k)); word = word.slice(k) } const n = c ? c + " " + word : word; if (f.widthOfTextAtSize(n, z) > w) { L.push(c); c = word } else c = n } if (c) L.push(c); return L };
  bl.forEach((b, i) => {
    const [z, bold, before, after] = ST[b.t], f = F[bold], lh = z * 1.32, x = b.t === "li" ? M + 13 : M, lines = wrap(b.x, f, z, W - M - x);
    let need = before + lines.length * lh; const nx = bl[i + 1]; // un titre reste avec la ligne suivante
    if (b.t === "h") need += 46; if (b.t === "job" && nx?.t !== "job") need += 34;
    if (y - Math.min(need, 300) < M) { pg = doc.addPage([W, HT]); y = HT - M } else if (y < HT - M) y -= before;
    lines.forEach((l, n) => {
      if (y - lh < M - 4) { pg = doc.addPage([W, HT]); y = HT - M }
      y -= lh; const by = y + lh * .26;
      if (b.t === "li" && !n) pg.drawText("•", { x: M + 2, y: by, size: z, font: F[0], color: blue });
      pg.drawText(l, { x, y: by, size: z, font: f, color: b.t === "h" || b.t === "title" ? blue : b.t === "contact" || b.t === "when" ? grey : ink });
    });
    if (b.t === "h") pg.drawLine({ start: { x: M, y: y - 1 }, end: { x: W - M, y: y - 1 }, thickness: .7, color: rgb(.72, .79, .86) });
    y -= after;
  });
  return doc.save();
}

/* ---------- Word : styles de titres réels, une colonne, ni tableau ni zone de texte ---------- */
const X = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n >>> 0 }), crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0 };
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, s] of Object.entries(files)) {
    const n = new TextEncoder().encode(name), d = new TextEncoder().encode(s), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), k = crc(d);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, k, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, k, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    parts.push(h, n, d); dir.push(c, n); off += 30 + n.length + d.length;
  }
  const size = dir.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)), n = Object.keys(files).length;
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
export function makeDocx(bl, meta) {
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', HD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', lg = meta.lang === "en" ? "en-GB" : "fr-FR";
  const st = (id, name, ppr, rpr, extra = "") => `<w:style w:type="paragraph" w:styleId="${id}"${id === "Normal" ? ' w:default="1"' : ""}><w:name w:val="${name}"/>${id === "Normal" ? "" : '<w:basedOn w:val="Normal"/>'}${extra}<w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const run = (z, c, b) => `${b ? "<w:b/>" : ""}<w:color w:val="${c}"/><w:sz w:val="${z}"/>`, sp = (a, b) => `<w:spacing w:before="${a}" w:after="${b}"/>`;
  const styles = `${HD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="21"/><w:lang w:val="${lg}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + st("Normal", "Normal", "", "") + st("Title", "Title", sp(0, 40), run(44, "121212", 1)) + st("Subtitle", "Subtitle", sp(0, 60), run(26, "14477A"))
    + st("Contact", "Contact", sp(0, 120), run(19, "545C66")) + st("Heading1", "heading 1", `<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="B8C9DB"/></w:pBdr>${sp(240, 100)}<w:outlineLvl w:val="0"/>`, run(24, "14477A", 1))
    + st("Heading2", "heading 2", `<w:keepNext/>${sp(140, 0)}<w:outlineLvl w:val="1"/>`, run(21, "121212", 1))
    + st("Dates", "Dates", `<w:keepNext/>${sp(0, 60)}`, run(19, "545C66"))
    + st("ListBullet", "List Bullet", `<w:numPr><w:numId w:val="1"/></w:numPr>${sp(0, 40)}`, "") + st("Letter", "Letter", sp(0, 220), run(22, "121212")) + "</w:styles>";
  const S = { name: "Title", title: "Subtitle", contact: "Contact", h: "Heading1", job: "Heading2", when: "Dates", li: "ListBullet", p: "Normal", lp: "Letter" }, T = s => `<w:t xml:space="preserve">${X(s)}</w:t>`;
  const body = bl.map(b => `<w:p><w:pPr><w:pStyle w:val="${S[b.t]}"/></w:pPr><w:r>${T(b.x)}</w:r></w:p>`).join("");
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.";
  return zip({
    "[Content_Types].xml": `${HD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    "_rels/.rels": `${HD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `${HD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="r2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`,
    "docProps/core.xml": `${HD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${X(meta.title)}</dc:title><dc:creator>${X(meta.author)}</dc:creator><dc:language>${lg}</dc:language></cp:coreProperties>`,
    "word/styles.xml": styles,
    "word/numbering.xml": `${HD}<w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="284" w:hanging="227"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    "word/document.xml": `${HD}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}

/* ---------- garde-fous et contrôle ---------- */
const nums = s => String(s || "").match(/\d+(?:[.,]\d+)?/g)?.map(x => x.replace(",", ".")) || [];
const lines = s => String(s || "").split("\n").map(x => x.replace(/^[\s•\-–*]+/, "").trim()).filter(Boolean);
// Assemble la réponse de Claude avec le parcours validé. Un chiffre absent du parcours ne passe jamais.
export function guard(o, p, job = "") {
  const src = new Set(nums(JSON.stringify(p))), known = (s, extra) => nums(s).every(n => src.has(n) || extra?.has(n)), jobN = new Set(nums(job)); let fixed = 0;
  const S = x => typeof x === "string" ? x.trim() : "", A = x => Array.isArray(x) ? x : [], drop = (s, ex) => S(s).split(/(?<=[.!?])\s+(?=\S)/).filter(x => known(x, ex) || (fixed++, false)).join(" ");
  const at = (l, i) => A(l).find(e => e?.i === i) || {};
  const exp = p.exp.map((e, i) => { const g = at(o.exp, i); let b = A(g.bullets).map(S).filter(Boolean); const raw = [...lines(e.tasks), ...lines(e.results)];
    if (!b.length) b = raw; else if (!b.every(x => known(x))) { b = b.filter(x => known(x)); fixed++; if (!b.length) b = raw }
    return { i, role: S(g.role) || e.role, bullets: b } });
  const edu = p.edu.map((e, i) => { const g = at(o.edu, i), d = S(g.detail); return { i, degree: S(g.degree) && known(g.degree) ? S(g.degree) : e.degree, detail: known(d) && ![e.school, e.year].some(x => x && d.includes(x)) ? d : e.detail } });
  const langs = p.langs.map((l, i) => { const g = A(o.langs).length === p.langs.length ? o.langs[i] : {}, code = s => (String(s || "").match(/\b[ABC][12]\b/gi) || []).join().toUpperCase(); return code(g.level) === code(l.level) && known(g.level) && S(g.lang) ? { lang: S(g.lang), level: S(g.level) } : l });
  const jl = flat(job), seen = new Set(), keywords = A(o.keywords).map(S).filter(k => k && jl.includes(flat(k)) && !seen.has(flat(k)) && seen.add(flat(k)));
  return { title: S(o.title) || p.title, summary: drop(o.summary), exp, edu, skills: A(o.skills).map(S).filter(x => x && known(x)), langs, certs: known(o.certs) ? S(o.certs) || p.certs : p.certs, extra: known(o.extra) ? S(o.extra) || p.extra : p.extra, keywords,
    ...(o.letter ? { letter: S(o.letter).split(/\n\s*\n/).map(x => drop(x, jobN)).filter(Boolean).join("\n\n") } : {}), fixed };
}
// Relit le PDF produit comme le ferait un logiciel : ce qui n'est pas retrouvé est signalé.
export async function ats(bytes, p, o, lang) {
  const raw = await pdfText(bytes), sq = s => flat(s).replace(/[^\p{L}\p{N}@+]/gu, ""), t = sq(raw), has = s => !s || t.includes(sq(s)), H = HEAD[lang], rows = raw.split("\n").map(sq), wide = " " + flat(raw).replace(/[^\p{L}\p{N}+#]+/gu, " ") + " ";
  const hit = k => { const f = flat(k).replace(/[^\p{L}\p{N}+#]+/gu, " ").trim(); return wide.includes(" " + f + " ") || wide.includes(" " + f + "s ") || (f.endsWith("s") && wide.includes(" " + f.slice(0, -1) + " ")) };
  const ord = ["summary", "exp", "edu", "skills", "langs"].map(k => rows.indexOf(sq(H[k]))).filter(x => x >= 0), jobs = p.exp.filter(e => has(e.company) && has(date(e.start, lang)) && has(date(e.end, lang))).length;
  return { name: has(p.name), contact: has(p.email) && has(p.phone), jobs: [jobs, p.exp.length], edu: p.edu.every(e => has(e.school)), order: ord.every((x, i) => !i || x > ord[i - 1]), found: o.keywords.filter(hit), miss: o.keywords.filter(k => !hit(k)), text: raw };
}
