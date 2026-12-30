'use strict';

/**
 * The files a bid's Draft can read. A PDF is read as it is. An email, a Word or Excel file and plain text become a PDF of
 * their words, so one reader, one page limit and one price cover them all. Nothing here is stored, and no model is called.
 */
const path = require('path');
const { unzipSync } = require('fflate');
const { Parser } = require('xml2js');
const PDFKit = require('pdfkit');
const { htmlToText } = require('./detector');
const { printable, collect } = require('./pdf-words');

// What a file may unpack to: a real scope of work is far smaller, and a zip can claim to be small and not be.
const MAX_UNPACKED = 40 * 1024 * 1024;
// About 130 pages of words, past the reader's page limit: a longer file is refused there, never read in part.
const MAX_WORDS = 800000;
const READS = { '.pdf': 'pdf', '.docx': 'docx', '.xlsx': 'xlsx', '.xlsm': 'xlsx', '.txt': 'text', '.csv': 'text' };
// Files a bid can hold that Draft cannot open. Pictures are left out: most are logos in a signature.
const CANNOT_READ = new Set(['.doc', '.xls', '.xlsb', '.rtf', '.odt', '.ods', '.ppt', '.pptx', '.zip', '.rar', '.7z', '.dwg', '.msg', '.eml', '.pages', '.numbers']);

const extOf = (name) => path.extname(String(name || '')).toLowerCase();
/** 'pdf' | 'docx' | 'xlsx' | 'text' | null, from the file's name; a PDF with no name is known by its type. */
const formatOf = (name, mime = '') => READS[extOf(name)] || (/pdf/i.test(mime || '') ? 'pdf' : null);
const cannotRead = (name) => CANNOT_READ.has(extOf(name));

// The bytes a file of each kind starts with, so a renamed file is refused before a read is paid for.
const STARTS = { pdf: '%PDF-', docx: 'PK', xlsx: 'PK' };
const looksRight = (name, data) => {
  const format = formatOf(name) || 'pdf';
  return (!STARTS[format] || data.subarray(0, STARTS[format].length).toString('latin1') === STARTS[format]);
};

// ---------- Office files ----------

function unpack(data, wanted) {
  let size = 0;
  return unzipSync(data, {
    filter: ({ name, originalSize }) => {
      if (!wanted.test(name)) return false;
      size += originalSize;
      if (size > MAX_UNPACKED) throw new Error('unpacks too large');
      return true;
    },
  });
}

// Each element as { name, attrs, text, children } with its children in the order they are written.
async function xml(bytes) {
  const parser = new Parser({ explicitRoot: false, explicitChildren: true, preserveChildrenOrder: true, charsAsChildren: true, includeWhiteChars: true });
  return parser.parseStringPromise(Buffer.from(bytes).toString('utf8'));
}
const nameOf = (node) => node['#name'].replace(/^.*:/, '');
const kids = (node, name) => (node?.$$ || []).filter((child) => !name || nameOf(child) === name);
const attr = (node, name) => node?.$?.[name];

const BREAKS = { tab: '\t', br: '\n', cr: '\n', noBreakHyphen: '-' };
// Removed text of a tracked change, field codes, and the older copy Word keeps of a text box.
const NOT_WORDS = new Set(['del', 'moveFrom', 'instrText', 'delText', 'Fallback']);

function wordsOf(node) {
  const name = nameOf(node);
  if (BREAKS[name]) return BREAKS[name];
  if (NOT_WORDS.has(name)) return '';
  if (name === 't') return kids(node).map((part) => part._ || '').join('');
  const inside = kids(node).map(wordsOf);
  if (name === 'tr') return `${inside.map((cell) => cell.trim().replace(/\s*\n\s*/g, ' ')).filter(Boolean).join(' | ')}\n`;
  return `${inside.join('')}${name === 'p' ? '\n' : ''}`;
}

async function docxText(data) {
  const parts = unpack(data, /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/);
  if (!parts['word/document.xml']) throw new Error('no document');
  const order = Object.keys(parts).sort((a, b) => (b === 'word/document.xml') - (a === 'word/document.xml') || a.localeCompare(b));
  const texts = [];
  for (const name of order) texts.push(wordsOf(await xml(parts[name])));
  return texts.join('\n');
}

const richText = (node) => kids(node).filter((child) => nameOf(child) !== 'rPh').map((child) => (nameOf(child) === 't' ? wordsOf(child) : richText(child))).join('');

function cellText(cell, shared) {
  if (attr(cell, 't') === 'inlineStr') return richText(kids(cell, 'is')[0]);
  const value = kids(kids(cell, 'v')[0]).map((part) => part._ || '').join('');
  return attr(cell, 't') === 's' ? shared[Number(value)] || '' : value;
}

// The sheets in the order the workbook lists them, by the names people gave them. A hidden sheet is read too.
async function sheetList(parts) {
  const [book, links] = [await xml(parts['xl/workbook.xml']), await xml(parts['xl/_rels/workbook.xml.rels'])];
  const targets = new Map(kids(links).map((link) => [attr(link, 'Id'), String(attr(link, 'Target') || '').replace(/^\/?(xl\/)?/, 'xl/')]));
  return kids(kids(book, 'sheets')[0], 'sheet').map((sheet) => ({ name: attr(sheet, 'name'), part: parts[targets.get(attr(sheet, 'r:id'))] })).filter(({ part }) => part);
}

async function xlsxText(data) {
  const parts = unpack(data, /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/);
  const shared = parts['xl/sharedStrings.xml'] ? kids(await xml(parts['xl/sharedStrings.xml']), 'si').map(richText) : [];
  const texts = [];
  for (const { name, part } of await sheetList(parts)) {
    const rows = kids(kids(await xml(part), 'sheetData')[0], 'row')
      .map((row) => kids(row, 'c').map((cell) => cellText(cell, shared).trim()).filter(Boolean).join(' | ')).filter(Boolean);
    texts.push([`Sheet: ${name}`, ...rows].join('\n'));
  }
  return texts.join('\n\n');
}

const TEXT_OF = { docx: docxText, xlsx: xlsxText, text: async (data) => data.toString('utf8') };
/** The words of a Word, Excel or text file. */
const wordsIn = async (name, data) => (await TEXT_OF[formatOf(name)](data)).trim();

// ---------- emails ----------

const LINK = /<?\bhttps?:\/\/[^\s<>()]+>?/gi;
/** An email's own words: links out (many sign the reader in), and what is left. '' when it says nothing. */
function emailWords({ body_text: plain, body_html: html }) {
  const body = String(plain || '').trim() || htmlToText(html || '');
  return body.replace(LINK, '').replace(/\[cid:[^\]]*\]/gi, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

// ---------- to PDF ----------

async function wordsPdf(words) {
  const doc = new PDFKit({ size: 'LETTER', margin: 54 });
  const done = collect(doc);
  doc.font('Helvetica').fontSize(10).text(printable(words.replace(/\n{3,}/g, '\n\n').slice(0, MAX_WORDS)), { lineGap: 2 });
  doc.end();
  return done;
}

/** A file as the reader takes it: { ...file, data: PDF, words: true when it was made from words }. Throws when it cannot be opened or is empty. */
async function toPdf(file) {
  if ((formatOf(file.name) || 'pdf') === 'pdf') return file;
  const words = await wordsIn(file.name, file.data);
  if (!words) throw new Error('no words');
  return { ...file, data: await wordsPdf(words), words: true };
}

module.exports = { formatOf, cannotRead, looksRight, emailWords, wordsIn, toPdf };
