/**
 * The uniform shirt is Port Authority K110LS, Dry Zone UV Micro-Mesh Long Sleeve Polo, Rich Red, size L (owner 2026-12-28).
 *
 * His Jiffy order holds two styles, 3 of each in L. K110LS has the flat knit collar he wants; K540LS (Silk Touch) has the silky
 * collar he does not. This corrects the note 20261228004000 wrote, which named K540LS as a maybe.
 *
 * Only the row 20261228003000 added, while it still has that file's name and the note above. The count is not touched.
 * down() is a no-op: the audit row holds the values from before.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228011000_uniform_shirt_is_k110ls';
const BEFORE = {
  name: 'Waves uniform polo shirt, red with logo',
  label_source_note: 'Waves Lawn & Pest logo on the chest. Two kinds, by collar. One may be Port Authority K540LS: check the collar tag before reordering.',
};
const AFTER = {
  name: 'Waves uniform polo shirt, long sleeve, Rich Red, L, with logo (Port Authority K110LS)',
  manufacturer: 'Port Authority',
  label_source_note: 'Reorder K110LS, Dry Zone UV Micro-Mesh, knit collar (jiffy.com, sold blank). Not K540LS, Silk Touch: its collar is the silky kind. The Waves patch is ironed on.',
};

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  const [shirt] = await knex('products_catalog').where(BEFORE).update({ ...AFTER, updated_at: knex.fn.now() }).returning('id');
  if (!shirt) {
    console.warn(`[${MIGRATION}] "${BEFORE.name}" not listed or edited since, left as it is`);
    return;
  }
  await recordAuditEvent({
    actor_type: 'system', action: `migration:${MIGRATION}:named`, resource_type: 'products_catalog', resource_id: String(shirt.id),
    metadata: { migration: MIGRATION, before: BEFORE, after: AFTER }, critical: true, trx: knex,
  });
};

exports.down = async function down() {};
