/**
 * The uniform as the owner counted it (owner 2026-12-28): 8 pairs of pants, all 36 x 34 (waist by inseam), and 3 polo shirts.
 * The size goes in the pants' name, so another size can be its own row. The belt was not counted.
 * The shirts are two kinds, by collar, and he is not sure which they are: Port Authority K540LS is written as a maybe, never as the maker.
 *
 * Only the rows 20261228003000 added, while they still have the names that file gave them. A count the office already made stays.
 * down() is a no-op: stock may have moved by then, and the audit rows hold the values from before.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228004000_uniform_owner_counts';
const COUNTS = [
  { name: 'Waves uniform pants, black (Modern Ambition 5-Pocket)', count: 8, facts: { name: 'Waves uniform pants, black, 36 x 34 (Modern Ambition 5-Pocket)' } },
  {
    name: 'Waves uniform polo shirt, red with logo', count: 3,
    facts: {
      label_source_note: 'Waves Lawn & Pest logo on the chest. Two kinds, by collar. One may be Port Authority K540LS: check the collar tag before reordering.',
    },
  },
];

async function setCount(knex, { name, count, facts }) {
  const item = await knex('products_catalog').where({ name }).forUpdate().first('id', 'inventory_on_hand', 'inventory_unit');
  if (!item) {
    console.warn(`[${MIGRATION}] no "${name}", nothing written`);
    return;
  }
  const uncounted = item.inventory_on_hand == null && item.inventory_unit === 'each';
  const after = { name, ...facts, inventory_on_hand: uncounted ? count : item.inventory_on_hand };
  await knex('products_catalog').where({ id: item.id }).update({ ...after, updated_at: knex.fn.now() });
  if (uncounted) {
    await knex('product_inventory_movements').insert({
      product_id: item.id, movement_type: 'correction', quantity: count, unit: 'each', stock_before: null, stock_after: count,
      metadata: { source: 'owner_count_via_claude', reason: `Physical count by the owner: ${count}`, setTotal: count, delta: count },
    });
  } else console.warn(`[${MIGRATION}] ${name}: already counted at ${item.inventory_on_hand} ${item.inventory_unit}, left as it is`);
  await recordAuditEvent({
    actor_type: 'system', action: `migration:${MIGRATION}:count`, resource_type: 'products_catalog', resource_id: String(item.id),
    metadata: { migration: MIGRATION, before: { name, inventory_on_hand: item.inventory_on_hand }, after }, critical: true, trx: knex,
  });
}

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'product_inventory_movements', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  for (const item of COUNTS) await setCount(knex, item);
};

exports.down = async function down() {};
