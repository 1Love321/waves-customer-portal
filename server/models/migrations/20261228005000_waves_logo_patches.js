/**
 * The Waves logo patches that go onto the uniform shirts (owner 2026-12-28). Not counted yet, so the count stays blank.
 *
 * Added only when no row, active or not, already looks like it. Category "supplies" keeps it out of treatment lists, reports and recaps.
 * down() is a no-op: the row can hold stock, orders or edits by then.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228005000_waves_logo_patches';
const NAME = 'Waves logo patches for uniform shirts';
// Not the word "patch" alone: lawn products are named for large patch and brown patch.
const SAME = '(waves|logo|uniform|shirt|iron.?on|embroidered).*\\mpatch(es)?\\M';

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  const listed = await knex('products_catalog').whereRaw('name ~* ?', [SAME]).first('name');
  if (listed) {
    console.warn(`[${MIGRATION}] ${NAME}: already listed as "${listed.name}"`);
    return;
  }
  const [added] = await knex('products_catalog').insert({
    name: NAME, category: 'supplies', container_size: '1 patch', inventory_unit: 'each', default_unit: 'each', active: true, needs_pricing: true,
    customer_visibility: 'internal_only',
  }).returning('id');
  await recordAuditEvent({
    actor_type: 'system', action: `migration:${MIGRATION}:added`, resource_type: 'products_catalog', resource_id: String(added.id),
    metadata: { migration: MIGRATION, name: NAME }, critical: true, trx: knex,
  });
};

exports.down = async function down() {};
