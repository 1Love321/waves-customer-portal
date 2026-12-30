import { describe, expect, test } from 'vitest';
import { amountPatches, gallonsRecord, gallonsShown, onOffPatches, ownMixPatches, strengthPatches, tankGallonsPatches } from './amount-gallons';
import { eachGallon, shownStrength } from './pest-sheet-rows';
import { yardPatches } from './mosquito-short-form';

const METHOD = 'spot_treatment';
const spray = (productId, mixRate, extra = {}) => ({ productId, name: productId, product: { name: productId }, methodInput: METHOD, dimension: 'liquid', amountUnit: 'fl_oz', totalAmount: '', active: true, sharedTank: true, tapGallons: true, mixRate: String(mixRate), ...extra });
const apply = (rows, patches) => rows.map((row) => ({ ...row, ...patches[row.productId] }));
const each = (row) => eachGallon(row, METHOD);
const read = (rows) => rows.map((row) => [Number(row.totalAmount), gallonsShown(row, each(row)), gallonsRecord(row, each(row)).sprayedGallons]);

describe('one tank by its amount or its gallons', () => {
  const start = [spray('A', 0.5), spray('B', 2)];
  const typed = apply(start, amountPatches(start, start[1], METHOD, '4'));

  test('an amount works out the gallons and the other product; none of it is recorded as sprayed', () => {
    expect(read(typed)).toEqual([[1, 2, undefined], [4, 2, undefined]]);
    expect(typed.map((row) => gallonsRecord(row, each(row)).sprayEntry)).toEqual([{ entered: 'amount', typed: [], gallons: 2 }, { entered: 'amount', typed: ['amount'], gallons: 2 }]);
  });

  test('the last one entered wins, either way round', () => {
    const tapped = apply(typed, tankGallonsPatches(typed, typed[0], each(typed[0]), { sprayedGallons: 3, gallonsOther: false }));
    expect(read(tapped)).toEqual([[1.5, 3, 3], [6, 3, 3]]);
    expect(read(apply(tapped, amountPatches(tapped, tapped[0], METHOD, '0.5')))).toEqual([[0.5, 1, undefined], [2, 1, undefined]]);
  });

  test('an amount taken out leaves nothing worked out from it', () => {
    expect(read(apply(typed, amountPatches(typed, typed[1], METHOD, '')))).toEqual([[0, null, undefined], [0, null, undefined]]);
  });

  test('another strength keeps the amount typed and works the gallons out again', () => {
    const rows = [spray('A', 1, { levels: [1, 2] }), spray('B', 2)];
    const one = apply(rows, amountPatches(rows, rows[0], METHOD, '4'));
    expect(read(apply(one, strengthPatches(one, one[0], 1, METHOD)))).toEqual([[4, 2, undefined], [4, 2, undefined]]);
  });

  test('a product put back in the tank takes its gallons, still as worked out', () => {
    const off = typed.map((row) => (row.productId === 'A' ? { ...row, active: false, totalAmount: '', workedGallons: null } : row));
    expect(read(apply(off, onOffPatches(off, off[0], METHOD)))).toEqual([[1, 2, undefined], [4, 2, undefined]]);
  });

  test('Different mix: neither works out the other, and no strength is claimed for them', () => {
    const own = apply(typed, ownMixPatches(typed, typed[0], METHOD));
    const tapped = apply(own, tankGallonsPatches(own, own[0], each(own[0]), { sprayedGallons: 1, gallonsOther: false }));
    expect(read(tapped)).toEqual([[1, 1, 1], [4, 1, 1]]);
    const more = apply(tapped, amountPatches(tapped, tapped[0], METHOD, '3'));
    expect(read(more)).toEqual([[3, 1, 1], [4, 1, 1]]);
    expect(more.map((row) => shownStrength(row, METHOD))).toEqual([{ rate: '', rateUnit: '' }, { rate: '', rateUnit: '' }]);
    expect(read(apply(more, ownMixPatches(more, more[0], METHOD)))).toEqual([[0.5, 1, 1], [2, 1, 1]]);
  });
});

test('no strength on file, or more Taurus than the house tank takes: no gallons are worked out', () => {
  expect(gallonsShown(spray('X', 1, { totalAmount: '4', amountTyped: true }), null)).toBeNull();
  const taurus = spray('Taurus SC', 0.4, { sharedTank: false, amountTyped: true });
  expect(gallonsShown({ ...taurus, totalAmount: '0.8' }, each(taurus))).toBe(2);
  expect(gallonsShown({ ...taurus, totalAmount: '9' }, each(taurus))).toBeNull();
});

test('grams and fluid ounces in one tank, neither a house mix line', () => {
  const perGallon = (id, mixRate, extra) => spray(id, mixRate, { tapGallons: false, product: { name: id, default_unit: extra.amountUnit }, ...extra });
  const rows = [perGallon('Antapex', 10, { dimension: 'weight', amountUnit: 'g', product: { name: 'Antapex', default_rate_per_1000: 10, rate_unit: 'g/gal', default_unit: 'g/gal' } }), perGallon('Gentrol IGR', 1, { amountUnit: 'fl_oz', product: { name: 'Gentrol IGR', default_rate_per_1000: 1, rate_unit: 'fl oz/gal', default_unit: 'fl oz/gal' } })];
  const typed = apply(rows, amountPatches(rows, rows[0], METHOD, '5'));
  expect(read(typed)).toEqual([[5, 0.5, undefined], [0.5, 0.5, undefined]]);
});

test('another yard size leaves a tank whose gallons were worked out from an amount', () => {
  const rows = [spray('A', 1, { kind: 'tank', totalAmount: '2', workedGallons: 2 })];
  expect(yardPatches(rows, 9000, 'start').A).not.toHaveProperty('totalAmount');
});
