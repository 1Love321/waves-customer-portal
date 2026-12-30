'use strict';

// The technician's termite trenching card: Bring, Check, Mix, Treat and Finish, on the stop, on a visit's SOP and in the library. This gives
// it the products, the pictures and the feet, depth and product the estimate sold; client TrenchingCard.jsx lays it out. READ ONLY.
// The words are from the post-construction directions of the EPA stamped labels: Taurus SC (53883-279, 2019-11-26) and Termidor SC
// (7969-210, 2024-04-30).
const logger = require('./logger');
const { productThumb } = require('./product-thumbs');
const { labelLinks } = require('./pretreat-card');
const { parsedEstimateData, resolveEstimateJob } = require('./pretreat-estimate-job');
const { proposalIsAuthoritative, storedTrenchingRows, trenchingRowFeet } = require('./estimate-result-container');
const { SPECIALTY } = require('./pricing-engine/constants');
const { EQUIPMENT_STEPS } = require('../config/equipment-steps');

const PRODUCTS = [{ name: 'Taurus SC', epa: '53883-279' }, { name: 'Termidor SC', epa: '7969-210' }];
const PICTURES = {
  tank: '110 gallon spray tank', pump: 'Udor Kappa 18 12 hp', gun: 'LESCO MAG1 original spray gun', backpack: 'FlowZone Typhoon 2.5', gloves: 'flocked nitrile gloves',
  glasses: 'safety goggles', tape: 'Stanley PowerLock 25 ft tape measure', sticker: 'termite protection notice sticker', spade: 'Kobalt trenching spade',
  flags: 'Zozen orange marking flags', ears: 'eye-and-ear-protection',
};

const isTrenching = ({ programKey, visitNumber }) => programKey === 'termite' && String(visitNumber) === '3';

// The one value every line agrees on, or null.
const onlyOne = (values) => {
  const known = [...new Set(values.filter(Boolean))];
  return known.length === 1 ? known[0] : null;
};

// The product as sold, with its strength when that is the label's stronger mix.
function soldProduct({ productKey, applicationRate }) {
  const name = SPECIALTY.trenching.products[productKey]?.catalogProductName;
  return name && (applicationRate === 'high' ? `${name} at 0.125%` : name);
}

// What an estimate sold. Null: no trenching on it. An authored proposal is what the customer agreed to, so the priced line behind it gives
// only the sizes.
function trenchingJobFromEstimate(estimate) {
  const data = parsedEstimateData(estimate?.estimate_data);
  const rows = storedTrenchingRows(data, { pricingAuthority: estimate?.pricing_authority });
  if (!rows.length) return null;
  const feet = rows.map(trenchingRowFeet);
  return {
    soilFeet: onlyOne(feet.map(({ soil }) => Math.round(soil))),
    concreteFeet: onlyOne(feet.map(({ concrete }) => Math.round(concrete))),
    depthFt: onlyOne(rows.map((row) => Number(row.trenchDepthFt))),
    productName: proposalIsAuthoritative(data) ? null : onlyOne(rows.map(soldProduct)),
  };
}

/** The card with no job behind it, for the library. The second argument is what the estimate sold. */
async function trenchingCard(conn, { soilFeet = null, concreteFeet = null, depthFt = null, productName = null } = {}) {
  const labels = await labelLinks(conn, PRODUCTS);
  const sold = productName && PRODUCTS.filter(({ name }) => name === productName);
  return {
    // What "This step is wrong" can name (sop-step-reports.js): the card's own steps.
    parts: ['Bring', 'Check', 'Mix', 'Treat', 'Finish'],
    soilFeet,
    concreteFeet,
    depthFt,
    // Sold with a product or strength the card has no directions for: no amounts at all, never another product's.
    ...(sold?.length === 0 && { notReady: productName }),
    products: (sold || PRODUCTS).map((product) => ({ ...product, picture: productThumb(product.name), labelPicture: productThumb(`${product.name} label`), labelUrl: labels.get(product.epa) || null })),
    pictures: Object.fromEntries(Object.entries(PICTURES).map(([key, name]) => [key, productThumb(name)])),
    // How to run what it sprays with, by the picture's key.
    steps: { pump: EQUIPMENT_STEPS.tank_2_pump, backpack: EQUIPMENT_STEPS.backpack_sprayer },
  };
}

async function trenchingCardForVisit(conn, visitId) {
  const visit = await conn('scheduled_services').where({ id: visitId }).first('id', 'customer_id').catch((err) => {
    logger.warn(`[trenching-card] visit ${visitId} not read: ${err.message}`);
    return null;
  });
  return trenchingCard(conn, await resolveEstimateJob(conn, visit, trenchingJobFromEstimate) || {});
}

/** Puts the card on each trenching procedure of a stop. */
async function attachTrenchingCards(procedures, visitId, conn) {
  const mine = procedures.filter((procedure) => procedure && isTrenching(procedure));
  if (!mine.length) return;
  const card = await trenchingCardForVisit(conn, visitId);
  mine.forEach((procedure) => { procedure.trenching = card; });
}

/** An SOP with the card in place of its steps: the visit's own, or the library's. */
async function withTrenchingCard(sop, conn, visitId = null) {
  if (!sop?.available || !isTrenching(sop.service)) return sop;
  return { ...sop, trenching: await (visitId ? trenchingCardForVisit(conn, visitId) : trenchingCard(conn)) };
}

module.exports = { attachTrenchingCards, withTrenchingCard };
