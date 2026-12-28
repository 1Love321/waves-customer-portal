// Migration 20261228003000 on real Postgres. Each test runs inside a transaction that is always rolled back.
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
});
