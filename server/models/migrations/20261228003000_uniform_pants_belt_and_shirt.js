/**
 * Technician uniform pants, belt and shirt (owner 2026-12-28: "these are the official Waves pants" for techs, "also belt", "also shirt").
 *
 * - The pants' sewn label reads Modern Ambition, item 1863714: Costco's 5-Pocket Pant. The belt is from the owner's Amazon order.
 *   The shirt is the red polo with the Waves Lawn & Pest logo; his video shows no maker, so none is written.
 * - Counts, sizes and prices stay blank: the videos and the order show neither a count nor a size.
 * - Category "supplies" keeps them out of treatment lists, reports and recaps.
 *
 * An item is added only when no row, active or not, already looks like it; otherwise it is logged and left alone.
 * down() is a no-op: a row can hold stock, orders or edits by then.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228003000_uniform_pants_belt_and_shirt';

// `same`: a name matching this pattern, in any letter case, is the same item.
const ITEMS = [
  {
    name: 'Waves uniform pants, black (Modern Ambition 5-Pocket)', manufacturer: 'Modern Ambition', container_size: '1 pair',
    label_source_note: 'The official Waves pants for technicians. Costco item 1863714.', same: 'modern ambition|\\m(pants|trousers)\\M',
  },
  {
    name: 'Waves uniform belt, blue (JUKMO Tactical Belt)', manufacturer: 'JUKMO', container_size: '1 belt',
    label_source_note: 'Amazon order of October 16, 2025.', same: 'jukmo|(uniform|tactical) belt',
  },
  {
    name: 'Waves uniform polo shirt, red with logo', container_size: '1 shirt',
    label_source_note: 'Waves Lawn & Pest logo on the chest.', same: '\\m(polo|shirts?)\\M',
  },
];

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  for (const { same, ...item } of ITEMS) {
    const listed = await knex('products_catalog').whereRaw('name ~* ?', [same]).first('name');
    if (listed) {
      console.warn(`[${MIGRATION}] ${item.name}: already listed as "${listed.name}"`);
      continue;
    }
    const [added] = await knex('products_catalog').insert({
      ...item, category: 'supplies', inventory_unit: 'each', default_unit: 'each', active: true, needs_pricing: true, customer_visibility: 'internal_only',
    }).returning('id');
    await recordAuditEvent({
      actor_type: 'system', action: `migration:${MIGRATION}:added`, resource_type: 'products_catalog', resource_id: String(added.id),
      metadata: { migration: MIGRATION, name: item.name }, critical: true, trx: knex,
    });
  }
};

exports.down = async function down() {};
