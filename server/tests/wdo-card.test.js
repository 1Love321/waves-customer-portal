'use strict';
// What the WDO inspection card is given, and which visits show it.
const { attachStepCards, withStepCard } = require('../services/step-cards');

const attach = async (programKey, visitNumber) => {
  const procedure = { programKey, visitNumber };
  await attachStepCards([{ procedure }], { visitId: 'v1', conn: () => { throw new Error('the card reads nothing'); } }).catch(() => {});
  return procedure.wdo;
};

test('a WDO inspection has its steps, and every piece of equipment has its picture', async () => {
  for (const visitNumber of [1, '1']) {
    const card = await attach('termite', visitNumber);
    expect(card.parts).toEqual(['Bring', 'Check', 'Inspect', 'Identify', 'Finish']);
    expect(Object.keys(card.gear)).toEqual(['flashlight', 'screwdriver', 'headlamp', 'ladder', 'tape_measure', 'gloves', 'safety_glasses', 'wdo_notice']);
    expect(Object.values(card.gear).filter(({ photo }) => !photo)).toEqual([]);
  }
});

test('a termite inspection with no state form has its own card with the same equipment, and any other visit has neither', async () => {
  const procedure = { programKey: 'termite', visitNumber: 8 };
  await attachStepCards([{ procedure }], { visitId: 'v1', conn: null }).catch(() => {});
  expect(procedure.termiteInspection).toEqual(await attach('termite', 1));
  expect(procedure.wdo).toBeUndefined();
  for (const [programKey, visitNumber] of [['termite', 6], ['rodent', 1], ['bed_bug', 1]]) {
    const other = { programKey, visitNumber };
    await attachStepCards([{ procedure: other }], { visitId: 'v1', conn: null }).catch(() => {});
    expect([other.wdo, other.termiteInspection]).toEqual([undefined, undefined]);
  }
});

test('each inspection SOP shows its own card, and any other SOP stays as it is', async () => {
  const sop = (visitNumber) => ({ available: true, service: { programKey: 'termite', visitNumber } });
  expect(Object.keys(await withStepCard(sop(1), null))).toEqual(['available', 'service', 'wdo']);
  expect(Object.keys(await withStepCard(sop(8), null))).toEqual(['available', 'service', 'termiteInspection']);
  for (const other of [sop(6), { available: false }]) expect(await withStepCard(other, null)).toBe(other);
});
