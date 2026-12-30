/**
 * A staff alert when a service's protocol card and its stored product list name different products (owner 2026-12-30).
 * The goals on Pricing > Margins (planned-margins.js) and the planned products of a visit read the list, so a product swapped only in
 * the protocol would leave both on the old one. Read-only: it changes no list, no protocol and no price. Runs after the 5:35 AM
 * margins save (margin-days.js). One alert a service, closed by the first run that finds them the same.
 */
const protocols = require('../config/protocols.json');
const { LAWN_V13_ANY_GRASS_TRACK, lawnProtocols } = require('./lawn-program');
const { readUsageRows } = require('./tech-scorecard-siteone-use');
const { spotSpray } = require('./planned-margins');
const featureGates = require('../config/feature-gates');
const logger = require('./logger');

/** `cards` are the visits of the protocol that the list is for. */
const WATCHED = [
  { key: 'pest', name: 'pest', cards: [1], lists: ['Quarterly Pest Control', 'Bi-Monthly Pest Control', 'Monthly Pest Control'] },
  { key: 'mosquito', name: 'mosquito', cards: [1, 6, 7], lists: ['Mosquito Treatment - Monthly Plan', 'Mosquito Treatment - Seasonal Plan'] },
  { key: 'cockroach', name: 'cockroach', cards: [1], lists: ['Cockroach Treatment', 'German Roach Cleanout'] },
  { key: 'flea', name: 'flea', cards: [1], lists: ['Flea Treatment'] },
  { key: 'rodent', name: 'rodent bait', cards: [5], lists: ['Rodent Bait'] },
];
const COMMERCIAL = /^commercial sites only/i; // a home's list never holds these
const NOT_A_CHEMICAL = /glue board/i; // the cards name glue boards in a step, with no product
const plain = (name) => String(name).toLowerCase().trim();

/** What a home visit of one card uses: `main` must be on the list, and nothing outside `any` may be. */
function productsOf(card) {
  const mixes = (card.mixRates || []).filter((mix) => !COMMERCIAL.test(mix.where));
  const mixed = mixes.map((mix) => mix.product);
  const hints = Object.entries(card.lineMeta || {}).filter(([line]) => !COMMERCIAL.test(line)).map(([line, meta]) => ({ line, names: meta.catalogProductHints || [] }));
  const steps = card.primary.split('\n');
  const primary = hints.filter(({ line }) => steps.includes(line)).flatMap(({ names }) => names).filter((name) => mixed.includes(name));
  const main = card.completionDefaultProducts || (primary.length ? primary : mixed);
  return { main, any: [...mixed, ...mixes.map((mix) => mix.generic), ...hints.flatMap(({ names }) => names), ...main].filter(Boolean) };
}

/** The first product the cards and one list do not share: `{ missing }` from the list, or `{ extra }` on it. */
function differenceOf(cards, listed) {
  const own = cards.map(productsOf);
  const [on, allowed] = [listed, own.flatMap(({ any }) => any)].map((names) => new Set(names.map(plain)));
  const missing = own.flatMap(({ main }) => main).find((name) => !on.has(plain(name)));
  const extra = listed.find((name) => !allowed.has(plain(name)) && !NOT_A_CHEMICAL.test(name));
  return missing || extra ? { missing, extra } : null;
}

/** The spot spray amounts are in planned-margins.js: a month whose program no longer names the product. */
function spotDifference() {
  if (!featureGates.lawnV13Live?.()) return null; // Margins shows no lawn goal then
  const { visits } = lawnProtocols()[LAWN_V13_ANY_GRASS_TRACK];
  const extra = visits.flatMap((visit, i) => spotSpray(i + 1).slice(0, 1).map(([name]) => name).filter((name) => !visit.secondary.includes(name)))[0];
  return extra ? { extra } : null;
}

const whyOf = ({ missing, extra }) => (missing ? `The protocol uses ${missing}${extra ? `, the list has ${extra}` : ', which is not on the list'}.` : `The list has ${extra}, which is not in the protocol.`);

/** Every watched service with its difference, or null. A list with no rows is reported by the Margins screen itself. */
async function protocolListDifferences(db) {
  const usage = await readUsageRows(db);
  const listed = (list) => usage.filter((row) => row.service_type === list).map((row) => row.product_name);
  return [
    ...WATCHED.map(({ key, name, cards, lists }) => {
      const used = protocols[key].visits.filter(({ visit }) => cards.includes(visit));
      return { key, name, difference: lists.map(listed).filter((names) => names.length).map((names) => differenceOf(used, names)).find(Boolean) || null };
    }),
    { key: 'lawn_spots', name: 'lawn spot spray', difference: spotDifference() },
  ];
}

const raise = (key, name, difference) => require('./admin-alert-compose').raiseAdminAlert('system', {
  area: 'Inventory',
  action: `match the ${name} products to the protocol`,
  why: whyOf(difference),
  severity: 'needs-you',
  link: '/admin/inventory?tab=protocols',
  subject: { type: 'check', id: `protocol-list:${key}` },
  doneWhen: 'product_list_matches_protocol',
  who: 'person',
}, { dedupeKey: `protocol-list:${key}`, dedupeOpenOnly: true, refreshOnDedupe: true, ringOnRefresh: () => false, bellDefault: true });

async function watchProtocolLists({ db = require('../models/db') } = {}) {
  const services = await protocolListDifferences(db);
  for (const { key, name, difference } of services) if (difference) await raise(key, name, difference);
  const same = services.filter(({ difference }) => !difference).map(({ key }) => `protocol-list:${key}`);
  await require('./admin-alert-episodes').closeAdminAlertKeys(db, same, 'product_list_matches_protocol', { resolution: 'The product list and the protocol name the same products' });
  logger.info(`[protocol-list-watch] ${services.length - same.length} of ${services.length} product lists differ from the protocol`);
  return services;
}

module.exports = { differenceOf, protocolListDifferences, watchProtocolLists };
