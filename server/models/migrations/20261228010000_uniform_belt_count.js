/**
 * One uniform belt on hand, and the logo patches are the iron-on kind (owner 2026-12-28).
 *
 * Only the rows 20261228003000 and 20261228005000 added, by the names they gave them, and only where nobody has counted or written
 * a note since. down() is a no-op: stock may have moved by then, and the audit rows hold the values from before.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228010000_uniform_belt_count';
const BELT = 'Waves uniform belt, blue (JUKMO Tactical Belt)';
const PATCHES = 'Waves logo patches for uniform shirts';
const PATCH_NOTE = 'Iron-on. They go on the chest of the red polo shirts.';

const audit = (knex, id, before, after) => recordAuditEvent({
  actor_type: 'system', action: `migration:${MIGRATION}:set`, resource_type: 'products_catalog', resource_id: String(id),
  metadata: { migration: MIGRATION, before, after }, critical: true, trx: knex,
});

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'product_inventory_movements', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  const [belt] = await knex('products_catalog').where({ name: BELT, inventory_unit: 'each' }).whereNull('inventory_on_hand')
    .update({ inventory_on_hand: 1, updated_at: knex.fn.now() }).returning('id');
  if (belt) {
    await knex('product_inventory_movements').insert({
      product_id: belt.id, movement_type: 'correction', quantity: 1, unit: 'each', stock_before: null, stock_after: 1,
      metadata: { source: 'owner_count_via_claude', reason: 'Physical count by the owner: 1', setTotal: 1, delta: 1 },
    });
    await audit(knex, belt.id, { inventory_on_hand: null }, { inventory_on_hand: 1 });
  } else console.warn(`[${MIGRATION}] ${BELT}: not listed or already counted, left as it is`);

  const [patches] = await knex('products_catalog').where({ name: PATCHES }).whereNull('label_source_note')
    .update({ label_source_note: PATCH_NOTE, updated_at: knex.fn.now() }).returning('id');
  if (patches) await audit(knex, patches.id, { label_source_note: null }, { label_source_note: PATCH_NOTE });
  else console.warn(`[${MIGRATION}] ${PATCHES}: not listed or already has a note, left as it is`);
};

exports.down = async function down() {};
