'use strict';

// The technician's termite bond and renewal card: Bring, Check, Inspect and Finish, on the stop, on the visit's SOP and in the library.
// One card for the 1, 5 and 10 year bonds and the yearly warranty renewal. Its words are in the client's TermiteBondCard.jsx; this gives
// it the equipment, the pictures and the home's bond. READ ONLY.
const { TERMITE_BOND_CARD_GEAR, withGearPhotos, GEAR } = require('./visit-gear');

const isTermiteBond = (of) => of?.programKey === 'termite' && String(of.visitNumber) === '6';

async function termiteBondCard(conn, visitId = null) {
  const gear = TERMITE_BOND_CARD_GEAR.map((key) => ({ key, name: GEAR[key].name }));
  return {
    // What "This step is wrong" can name (sop-step-reports.js): the card's own steps.
    parts: ['Bring', 'Check', 'Inspect', 'Finish'],
    // Null when none is on record: a first bond visit has none until it is completed, and a renewal has none at all.
    coverage: visitId ? await require('./termite-bait-card').visitCoverage(conn, visitId) : null,
    gear: Object.fromEntries(withGearPhotos(gear).map(({ key, name, photo }) => [key, { name, photo }])),
  };
}

async function attachTermiteBondCards(procedures, visitId, conn) {
  const mine = procedures.filter(isTermiteBond);
  if (!mine.length) return;
  const card = await termiteBondCard(conn, visitId);
  mine.forEach((procedure) => { procedure.termiteBond = card; });
}

const withTermiteBondCard = async (sop, conn, visitId) => (sop?.available && isTermiteBond(sop.service) ? { ...sop, termiteBond: await termiteBondCard(conn, visitId) } : sop);

module.exports = { attachTermiteBondCards, withTermiteBondCard };
