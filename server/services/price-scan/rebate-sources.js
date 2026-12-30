/**
 * Keeps the Rebates list (rebates.js) current, once a week with the Monday deals digest, for $0:
 *   1. each program's own page, once a month: a dated window that fits the one we expect replaces it;
 *   2. SiteOne's own list of programs (siteone-programs-check.js stores it once a month);
 *   3. the last week of mail from SiteOne, the makers and PCT, whose ads carry the makers' rebates.
 * A page that cannot be read keeps its old dates and the screen names it. Then one bell when a program is new under
 * "Do now". Nothing is joined, claimed or sent.
 */
const crypto = require('crypto');
const dbModule = require('../../models/db');
const logger = require('../logger');
const { raiseAdminAlert } = require('../admin-alert-compose');
const { etDateString, etWeekStart, addETDays, parseETDateTime } = require('../../utils/datetime-et');
const { dateOnlyString, addDateOnlyDays, diffDateOnlyDays } = require('../../utils/date-only');
const { PROGRAMS, loadRebates, windowOn } = require('./rebates');

const PAGE_TIMEOUT_MS = 15000;
const PAGE_CHARS = 2000000;
const AT_ONCE = 4;
const DRIFT_DAYS = 45; // how far a program's dates move from one year to the next
const MAIL_DAYS = 8; // the job runs weekly
const MAKER_AD_SENDERS = ['pctonline.com'];
const REBATE_SUBJECT = /\brebates?\b|\bearly[- ]order|\brewards?\b|\badvance(?:d)? order/i;

const words = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The one program a text names by its own words, or null when it names none or more than one. */
function programNamed(text, programs) {
  const said = ` ${words(text)} `;
  const named = programs.filter((row) => row.words.some((word) => said.includes(` ${words(word)} `)));
  return named.length === 1 ? named[0] : null;
}

const daysApart = (a, b) => Math.abs(diffDateOnlyDays(a, b));
const currentWindow = (row, today) => windowOn({ opensOn: dateOnlyString(row.opens_on), closesOn: dateOnlyString(row.closes_on), yearly: row.yearly }, today);

/** Does this dated window belong to the one we expect? Both ends must be close to it, and it must not be over. */
function fits({ start, end }, row, today) {
  const known = currentWindow(row, today);
  if (!start || !end || !known.opensOn || end < today || start > end) return false;
  return daysApart(start, known.opensOn) <= DRIFT_DAYS && daysApart(end, known.closesOn) <= DRIFT_DAYS;
}

async function saveWindow(conn, row, { start, end }) {
  const status = row.status_until ? { status_until: end } : {}; // the same window with better dates: the choice stays
  await conn(PROGRAMS).where({ id: row.id }).update({ opens_on: start, closes_on: end, expected: false, confirmed: true, updated_at: conn.fn.now(), ...status });
}

const pageText = (html) => html.slice(0, PAGE_CHARS).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<br\s*\/?>|<\/(p|div|tr|td|li|h[1-6]|section)>/gi, '\n').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&(?:ndash|mdash|#8211|#8212);/gi, '-');

async function readPage(url, fetchImpl) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), headers: { accept: 'text/html' } });
  const type = response.headers.get('content-type') || '';
  if (!response.ok || !type.includes('html')) throw new Error(`answered ${response.status} ${type}`.trim());
  return pageText(await response.text());
}

/** One program's page. Only one window that fits may be taken; two different ones leave the dates as they are. */
async function checkPage(conn, row, { today, now, fetchImpl }) {
  let read = true;
  try {
    const { parseDateRange } = require('../procurement/siteone-programs-check');
    const found = (await readPage(row.url, fetchImpl)).split('\n').map(parseDateRange).filter((range) => range && fits(range, row, today));
    const different = new Map(found.map((range) => [`${range.start} ${range.end}`, range]));
    if (different.size === 1) await saveWindow(conn, row, found[0]);
  } catch (err) {
    read = false;
    logger.warn(`[rebates] ${row.slug}: page not read: ${err.message}`);
  }
  await conn(PROGRAMS).where({ id: row.id }).update({ checked_at: now, page_read: read });
  return read;
}

async function checkPages({ conn, now, today, fetchImpl }) {
  const monthStart = parseETDateTime(`${today.slice(0, 7)}-01T00:00`);
  // SiteOne refuses the server; its programs come from the list below.
  const due = await conn(PROGRAMS).whereNotNull('url').whereNot('url', 'like', '%siteone.com%').where((qb) => qb.whereNull('checked_at').orWhere('checked_at', '<', monthStart)).orderBy('slug');
  let failed = 0;
  for (let i = 0; i < due.length; i += AT_ONCE) {
    const read = await Promise.all(due.slice(i, i + AT_ONCE).map((row) => checkPage(conn, row, { today, now, fetchImpl })));
    failed += read.filter((ok) => !ok).length;
  }
  return { pages: due.length, failed };
}

/** SiteOne's stored list: newer dates for a program we watch. */
async function readSiteOne({ conn, today }) {
  const [latest] = await require('../procurement/siteone-programs-check').loadProgramHistory(conn, { months: 1 });
  const rows = await conn(PROGRAMS).select('*');
  let updated = 0;
  for (const { name, start, end } of latest?.programs || []) {
    const row = programNamed(name, rows);
    if (row && fits({ start, end }, row, today)) { await saveWindow(conn, row, { start, end }); updated += 1; }
  }
  return updated;
}

// A maker's program we do not have yet, from its own email. The subject says what it is; the owner decides.
async function addFromEmail(conn, deal, today) {
  const slug = `email:${crypto.createHash('sha256').update(words(`${deal.store} ${deal.subject}`)).digest('hex').slice(0, 32)}`;
  const added = await conn(PROGRAMS).insert({
    slug, name: deal.subject.slice(0, 200), benefit: `Email from ${deal.store}`.slice(0, 300), opens_on: deal.receivedOn, closes_on: deal.endsOn || addDateOnlyDays(today, 30),
    yearly: false, expected: !deal.endsOn, confirmed: Boolean(deal.endsOn), source: 'email', products: JSON.stringify(deal.products),
  }).onConflict('slug').ignore().returning('id');
  return added.length;
}

/** Rebate mail of the last week: newer dates for a program we watch, or a new line when it names something we carry. */
async function readMail({ conn, now, today }) {
  const { readMakerPrograms, matchProducts } = require('../procurement/siteone-deals-digest');
  const deals = (await readMakerPrograms({ conn, now, since: addETDays(now, -MAIL_DAYS), extraSenders: MAKER_AD_SENDERS })).filter(({ subject }) => REBATE_SUBJECT.test(subject));
  const catalog = (await conn('products_catalog').where({ active: true }).select('name')).map(({ name }) => name);
  const rows = await conn(PROGRAMS).select('*');
  let added = 0;
  for (const { text, ...deal } of deals) {
    const row = programNamed(text, rows);
    const start = row && currentWindow(row, today).opensOn;
    if (row) {
      if (deal.endsOn && fits({ start, end: deal.endsOn }, row, today)) await saveWindow(conn, row, { start, end: deal.endsOn });
      continue;
    }
    const products = matchProducts(text, catalog, { catalog });
    if (products.length && !(deal.endsOn < today)) added += await addFromEmail(conn, { ...deal, products }, today);
  }
  return added;
}

// One bell for each set of programs under "Do now": it rings again only when a program joins the set.
async function tellDueNow({ conn, now }) {
  const due = (await loadRebates({ conn, now })).programs.filter(({ group }) => group === 'now');
  if (!due.length) return 0;
  const shown = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8))}`;
  const line = ({ name, step, closesOn, expected }) => `${name}${step ? `: ${step.toLowerCase()}` : ''}${closesOn ? `, ${expected ? 'usually ends' : 'ends'} ${shown(closesOn)}` : ''}`;
  await raiseAdminAlert('system', {
    area: 'Inventory', action: due.length === 1 ? 'look at 1 rebate' : `look at ${due.length} rebates`, why: `${line(due[0]).slice(0, 108)}.`,
    severity: 'needs-you', who: 'person', link: '/admin/inventory?tab=rebates', subject: { type: 'check', id: 'rebates-due' }, doneWhen: 'count_zero',
  }, {
    bell: true, detail: due.map(line).join('\n'),
    dedupeKey: `rebates-due:${crypto.createHash('sha256').update(due.map(({ id, closesOn }) => `${id} ${String(closesOn).slice(0, 4)}`).sort().join(' ')).digest('hex').slice(0, 24)}`,
  });
  return due.length;
}

/** The weekly run. Each source stands alone: one that fails is logged and the others still count, then the run fails. */
async function refreshRebates({ conn = dbModule, now = new Date(), fetchImpl = fetch } = {}) {
  const at = { conn, now, today: etDateString(now), fetchImpl };
  const result = { week: etWeekStart(now) };
  const errors = [];
  for (const [name, run] of [['pages', checkPages], ['siteOne', readSiteOne], ['mail', readMail], ['due', tellDueNow]]) {
    try {
      result[name] = await run(at);
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
    }
  }
  if (errors.length) throw new Error(`rebates not fully refreshed: ${errors.join('; ')}`);
  return result;
}

module.exports = { refreshRebates, programNamed };
