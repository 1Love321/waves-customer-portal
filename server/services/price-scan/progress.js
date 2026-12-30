// A daily price check a release cuts short carries on where it stopped. It reads store pages for over an hour, and on a busy
// day the server restarts several times an hour (2026-12-30: cut short twice by 7:40), so a run that starts over never ends.
// Each product is saved as soon as its stores answered; the next run of the same day reads only the rest.
const crypto = require('crypto');
const logger = require('../logger');
const { etDateString } = require('../../utils/datetime-et');

const TABLE = 'price_scan_progress';

// The question asked. A saved price or a store link changed since then is another question, so it is read again. A store
// login is never part of it.
const keyOf = ({ product, vendors }) => crypto.createHash('sha256')
  .update(JSON.stringify([product, (vendors || []).map(({ vendor_id: id, url }) => [id, url])])).digest('hex');

// The page's own text is only needed while it is being matched, and is long.
const withoutText = (key, value) => (key === 'text' ? undefined : value);

async function loadDay(conn, day) {
  try {
    await conn(TABLE).where('day', '<', day).del();
    const rows = await conn(TABLE).where({ day }).select('key', 'scan');
    return new Map(rows.map(({ key, scan }) => [key, scan]));
  } catch (err) {
    logger.error(`[price-scan] what today's check already read could not be loaded: ${err.message}`);
    return new Map();
  }
}

async function save(conn, day, spec, scan) {
  try {
    await conn(TABLE).insert({ day, key: keyOf(spec), scan: JSON.stringify(scan, withoutText) }).onConflict(['day', 'key']).merge(['scan']);
  } catch (err) {
    logger.error(`[price-scan] a product that was read could not be saved: ${err.message}`);
  }
}

/** Runs scanMany for the products nobody read yet that day; the answer holds them all, in the order asked. `isAnswered`: whether a result is worth keeping. */
async function scanTheRest(specs, { scanMany, conn, day: at, isAnswered, scanOptions }) {
  const day = etDateString(at);
  const read = await loadDay(conn, day);
  const isRead = (spec) => read.has(keyOf(spec));
  const rest = specs.filter((spec) => !isRead(spec));
  if (rest.length < specs.length) logger.info(`[price-scan] carrying on: ${specs.length - rest.length} of ${specs.length} products were read earlier today`);
  const onResult = async (spec, result) => { if (isAnswered(result)) await save(conn, day, spec, result.scan); };
  const fresh = rest.length ? await scanMany(rest, { ...scanOptions, onResult }) : [];
  const next = fresh[Symbol.iterator]();
  return specs.map((spec) => (isRead(spec) ? { product: spec.product, scan: read.get(keyOf(spec)) } : next.next().value)).filter(Boolean);
}

module.exports = { scanTheRest, TABLE };
