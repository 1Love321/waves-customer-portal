// Migrations 20261228003000, 20261228004000, 20261228005000, 20261228010000, 20261228011000 and 20261228012000 on real Postgres. Each test runs inside a transaction that is always rolled back.
const SKIP = !process.env.DATABASE_URL;

(SKIP ? describe.skip : describe)('uniform pants, belt and shirt (real PG)', () => {
  const migration = require('../models/migrations/20261228003000_uniform_pants_belt_and_shirt');
  const MATCH = "name ~* 'pants|trousers|modern ambition|jukmo|uniform belt|tactical belt|polo|shirt'";
  let db;
  let trx;
  beforeAll(() => { db = require('../models/db'); });
  afterAll(async () => { if (db) await db.destroy(); });
  beforeEach(async () => {
    trx = await db.transaction();
    await trx('products_catalog').whereRaw(MATCH).update({ name: trx.raw("'Renamed ' || id") });
  });
  afterEach(async () => { await trx.rollback(); });
  const found = () => trx('products_catalog').whereRaw(MATCH).orderBy('name').select('*');

  test('adds the pants, belt and shirt once, staff only, with no made-up count', async () => {
    await migration.up(trx);
    await migration.up(trx);
    const rows = await found();
    expect(rows.map((row) => row.name).sort()).toEqual([
      'Waves uniform belt, blue (JUKMO Tactical Belt)', 'Waves uniform pants, black (Modern Ambition 5-Pocket)', 'Waves uniform polo shirt, red with logo',
    ]);
    expect(rows.every((row) => row.active && row.category === 'supplies' && row.inventory_unit === 'each'
      && row.inventory_on_hand === null && row.customer_visibility === 'internal_only')).toBe(true);
  });

  test('leaves pants the office already lists and still adds the rest', async () => {
    await trx('products_catalog').insert({ name: 'Uniform Pants', category: 'supplies', active: false });
    await migration.up(trx);
    expect((await found()).map((row) => row.name).sort()).toEqual([
      'Uniform Pants', 'Waves uniform belt, blue (JUKMO Tactical Belt)', 'Waves uniform polo shirt, red with logo',
    ]);
  });

  describe('owner counts', () => {
    const PANTS = 'Waves uniform pants, black, 36 x 34 (Modern Ambition 5-Pocket)';
    const SHIRT = 'Waves uniform polo shirt, red with logo';
    const counts = require('../models/migrations/20261228004000_uniform_owner_counts');
    const row = (name) => trx('products_catalog').where({ name }).first();
    const moves = async (id) => (await trx('product_inventory_movements').where({ product_id: id }))
      .map((move) => [Number(move.quantity), Number(move.stock_after), move.unit]);
    beforeEach(async () => { await migration.up(trx); });

    test('8 pairs of 36 x 34 pants and 3 shirts, each counted once; the belt stays uncounted', async () => {
      await counts.up(trx);
      const pants = await row(PANTS);
      const shirt = await row(SHIRT);
      expect([Number(pants.inventory_on_hand), Number(shirt.inventory_on_hand)]).toEqual([8, 3]);
      expect(shirt.manufacturer).toBeNull();
      expect(await moves(pants.id)).toEqual([[8, 8, 'each']]);
      expect(await moves(shirt.id)).toEqual([[3, 3, 'each']]);
      expect((await row('Waves uniform belt, blue (JUKMO Tactical Belt)')).inventory_on_hand).toBeNull();
      await counts.up(trx);
      expect(await moves(shirt.id)).toEqual([[3, 3, 'each']]);
    });

    test('a count the office already made stays', async () => {
      await trx('products_catalog').where({ name: SHIRT }).update({ inventory_on_hand: 5 });
      await counts.up(trx);
      const shirt = await row(SHIRT);
      expect(Number(shirt.inventory_on_hand)).toBe(5);
      expect(await moves(shirt.id)).toEqual([]);
    });
  });

  test('the logo patches are added once, uncounted, whatever lawn product says "patch"', async () => {
    const patches = require('../models/migrations/20261228005000_waves_logo_patches');
    const listed = () => trx('products_catalog').whereRaw("name ~* 'logo.*patch'");
    await listed().update({ name: trx.raw("'Renamed ' || id") });
    await trx('products_catalog').insert({ name: 'Large Patch Fungicide', category: 'fungicide' });
    await patches.up(trx);
    await patches.up(trx);
    const rows = await listed();
    expect(rows.map((row) => [row.name, row.category, row.inventory_on_hand, row.customer_visibility])).toEqual([
      ['Waves logo patches for uniform shirts', 'supplies', null, 'internal_only'],
    ]);
  });

  test('one belt, counted once; an office count stays', async () => {
    const beltCount = require('../models/migrations/20261228010000_uniform_belt_count');
    const belt = () => trx('products_catalog').where({ name: 'Waves uniform belt, blue (JUKMO Tactical Belt)' });
    await migration.up(trx);
    await beltCount.up(trx);
    await beltCount.up(trx);
    const [row] = await belt();
    expect(Number(row.inventory_on_hand)).toBe(1);
    expect(await trx('product_inventory_movements').where({ product_id: row.id })).toHaveLength(1);
    await belt().update({ inventory_on_hand: 4 });
    await beltCount.up(trx);
    expect(Number((await belt())[0].inventory_on_hand)).toBe(4);
  });

  test('the shirt becomes K110LS and keeps its count; a row the office edited is left alone', async () => {
    const counts = require('../models/migrations/20261228004000_uniform_owner_counts');
    const style = require('../models/migrations/20261228011000_uniform_shirt_is_k110ls');
    const shirt = () => trx('products_catalog').whereRaw("name ~* 'uniform polo shirt'");
    await migration.up(trx);
    await counts.up(trx);
    const { id, label_source_note: note } = await shirt().first();
    await shirt().update({ label_source_note: 'Office note' });
    await style.up(trx);
    expect((await shirt().first()).manufacturer).toBeNull();
    await trx('products_catalog').where({ id }).update({ label_source_note: note });
    await style.up(trx);
    const row = await shirt().first();
    expect([row.id, row.manufacturer, Number(row.inventory_on_hand)]).toEqual([id, 'Port Authority', 3]);
    expect(row.name).toContain('K110LS');
  });

  describe('specs and shirt prices', () => {
    const specs = require('../models/migrations/20261228012000_uniform_specs_and_vendors');
    const BEFORE = ['20261228004000_uniform_owner_counts', '20261228011000_uniform_shirt_is_k110ls'].map((file) => require(`../models/migrations/${file}`));
    const shirt = () => trx('products_catalog').whereRaw("name ~* 'K110LS'").first();
    const prices = (id) => trx('vendor_pricing').join('vendors', 'vendors.id', 'vendor_pricing.vendor_id').where({ product_id: id })
      .orderBy('vendors.code').select('vendors.name', 'vendor_pricing.price', 'vendor_pricing.is_best_price');
    beforeEach(async () => {
      await migration.up(trx);
      for (const step of BEFORE) await step.up(trx);
    });

    test('the shirt lists both stores, the cheaper one as best, and a second run adds nothing', async () => {
      await specs.up(trx);
      await specs.up(trx);
      const row = await shirt();
      expect((await prices(row.id)).map((p) => [p.name, Number(p.price), p.is_best_price])).toEqual([['Jiffy', 18.78, false], ['WebstaurantStore', 15.95, true]]);
      expect([Number(row.best_price), row.best_vendor, row.sku, Number(row.inventory_on_hand)]).toEqual([15.95, 'WebstaurantStore', 'K110LS', 3]);
      expect(row.label_source_note).toContain('UPF 30');
    });

    test('the pants and belt get specs but no made-up price', async () => {
      await specs.up(trx);
      const rows = await trx('products_catalog').whereRaw("name ~* 'uniform (pants|belt)'").orderBy('name');
      expect(rows.map((row) => [row.sku, row.best_price, row.needs_pricing])).toEqual([[null, null, true], ['1863714', null, true]]);
      expect(rows[0].label_source_note).toContain('1.5 in nylon web');
      expect(rows[1].label_source_note).toContain('57% recycled polyester');
    });

    test('a note and a price the office wrote stay', async () => {
      const { id } = await shirt();
      await trx('products_catalog').where({ id }).update({ label_source_note: 'Office note' });
      await trx('vendors').where({ code: 29 }).del();
      const [jiffy] = await trx('vendors').insert({ name: 'jiffy', active: true }).returning('id');
      await trx('vendor_pricing').insert({ product_id: id, vendor_id: jiffy.id, price: 17, quantity: '1 shirt' });
      await specs.up(trx);
      expect((await shirt()).label_source_note).toBe('Office note');
      expect((await prices(id)).map((p) => [p.name, Number(p.price)])).toEqual([['jiffy', 17], ['WebstaurantStore', 15.95]]);
    });
  });
});
