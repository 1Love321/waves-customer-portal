'use strict';

// The technician's termite inspection cards: Bring, Check, Inspect, Identify and Finish, on the stop, on a visit's SOP and in the library.
// The real-estate WDO inspection (Form FDACS-13645, client WdoCard.jsx) and the termite inspection with no state form, paid or the
// WaveGuard yearly check (owner 2026-12-30, client TermiteInspectionCard.jsx). This gives them the equipment and the pictures. READ ONLY.
const { WDO_CARD_GEAR, withGearPhotos, GEAR } = require('./visit-gear');

function inspectionCard() {
  const gear = WDO_CARD_GEAR.map((key) => ({ key, name: GEAR[key].name }));
  return {
    // What "This step is wrong" can name (sop-step-reports.js): the card's own steps.
    parts: ['Bring', 'Check', 'Inspect', 'Identify', 'Finish'],
    gear: Object.fromEntries(withGearPhotos(gear).map(({ key, name, photo }) => [key, { name, photo }])),
  };
}

const isStep = (visit) => (of) => of?.programKey === 'termite' && String(of.visitNumber) === visit;

/** Puts the card under `key` on each stop's procedure of that termite visit, and on its SOP in place of the steps. */
const cardFor = (key, isMine) => ({
  attach: (procedures) => procedures.filter(isMine).forEach((procedure) => { procedure[key] = inspectionCard(); }),
  withCard: (sop) => (sop?.available && isMine(sop.service) ? { ...sop, [key]: inspectionCard() } : sop),
});

const wdo = cardFor('wdo', isStep('1'));
const termite = cardFor('termiteInspection', isStep('8'));

module.exports = { attachWdoCards: wdo.attach, withWdoCard: wdo.withCard, attachTermiteInspectionCards: termite.attach, withTermiteInspectionCard: termite.withCard };
