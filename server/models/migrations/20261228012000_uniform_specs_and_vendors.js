/**
 * Specs for the uniform pants, belt and shirt, and where the shirt is sold for less (owner 2026-12-28: "scope out if there's a
 * better price", "add vendors if we need to", "update the inventory with all the specs").
 *
 * - Jiffy (code 29) is where he bought the shirts. WebstaurantStore (code 30) sells the same K110LS, Rich Red, L for less.
 *   Both prices were read on the sellers' pages on 2026-12-28. Delivery is worked out at checkout, so it stays blank.
 * - Pants and belt get no price: Costco and Amazon would not show one, and a price tracker or resale listing is not a store price.
 * - Pants specs are from Costco's listing, belt specs from Amazon's. Which size the belt is was never recorded.
 *
 * Specs are written only over the note our own files wrote, and a price only where that vendor has none, so an office edit wins.
 * down() is a no-op: these rows are admin-editable, and audit_log holds the values from before.
 */
const { recordAuditEvent } = require('../../services/audit-log');

const MIGRATION = '20261228012000_uniform_specs_and_vendors';
const VENDORS = [
  {
    name: 'Jiffy', code: 29, website: 'https://www.jiffy.com',
    notes: 'Blank clothing. Its shipping page says free delivery from $59; the shirt page also says $79, so check the cart.',
  },
  {
    name: 'WebstaurantStore', code: 30, website: 'https://www.webstaurantstore.com',
    notes: 'Delivery cost shows at checkout. Free delivery needs the paid Plus plan.',
  },
];
const SHIRT = 'Waves uniform polo shirt, long sleeve, Rich Red, L, with logo (Port Authority K110LS)';
const ITEMS = [
  {
    name: 'Waves uniform pants, black, 36 x 34 (Modern Ambition 5-Pocket)', sku: '1863714',
    before: 'The official Waves pants for technicians. Costco item 1863714.',
    specs: 'Official technician pants. 57% recycled polyester, 43% stretch polyester (Elasterell-P). Zip coin pocket, belt loops, gusset. '
      + 'Waist 30 to 42 in even sizes, inseam 29, 30, 32 or 34. Sold at Costco: label says item 1863714, costco.com says 1884244.',
  },
  {
    name: 'Waves uniform belt, blue (JUKMO Tactical Belt)',
    before: 'Amazon order of October 16, 2025.',
    specs: '1.5 in nylon web, metal quick-release buckle. Small fits waist 30 to 36 in (45 in long), Medium 36 to 42 in (49 in long). '
      + 'Bought on Amazon, October 16, 2025. Check the size before reordering.',
  },
  {
    name: SHIRT, sku: 'K110LS',
    before: 'Reorder K110LS, Dry Zone UV Micro-Mesh, knit collar (jiffy.com, sold blank). Not K540LS, Silk Touch: its collar is the silky kind. The Waves patch is ironed on.',
    specs: 'Dry Zone UV Micro-Mesh. 4.5 oz, 100% polyester pique, UPF 30. Flat knit collar, 3 buttons, side vents, no neck tag. '
      + 'Sold blank; the Waves patch is ironed on. Not K540LS, Silk Touch: its collar is the silky kind.',
  },
];
const SHIRT_PRICES = [
  { vendorCode: 29, price: 18.78, sku: 'K110LS', url: 'https://www.jiffy.com/portauthority-K110LS.html', stock: 'unknown' },
  {
    vendorCode: 30, price: 15.95, sku: '39B1394444', stock: 'in_stock',
    url: 'https://www.webstaurantstore.com/port-authority-k110ls-dry-zone-unisex-rich-red-long-sleeve-uv-moisture-wicking-polo-shirt-polyester-large/39B1394444.html',
  },
];

const audit = (knex, action, type, id, metadata) => recordAuditEvent({
  actor_type: 'system', action: `migration:${MIGRATION}:${action}`, resource_type: type, resource_id: String(id),
  metadata: { migration: MIGRATION, ...metadata }, critical: true, trx: knex,
});

async function ensureVendor(knex, vendor) {
  const rows = await knex('vendors').where({ code: vendor.code }).orWhereRaw('LOWER(name) = LOWER(?)', [vendor.name]).select('id', 'name', 'code');
  const clash = rows.find((row) => row.name.toLowerCase() !== vendor.name.toLowerCase() || (row.code != null && row.code !== vendor.code));
  if (clash) throw new Error(`vendors row "${clash.name}" (code ${clash.code}) clashes with ${vendor.name}, code ${vendor.code} (.claude/vendor-codes.md)`);
  const [named] = rows;
  if (named?.code === vendor.code) return;
  const [row] = named
    ? await knex('vendors').where({ id: named.id }).update({ code: vendor.code }).returning('id')
    : await knex('vendors').insert({ ...vendor, type: 'online', active: true, price_scraping_enabled: false, scraping_priority: 'skip' }).returning('id');
  await audit(knex, named ? 'vendor_coded' : 'vendor_added', 'vendor', row.id, { name: vendor.name, code: vendor.code });
}

async function writeSpecs(knex, { name, before, specs, sku }) {
  const item = await knex('products_catalog').where({ name, label_source_note: before }).forUpdate().first('id', 'sku');
  if (!item) {
    console.warn(`[${MIGRATION}] "${name}" not listed or its note was edited, left as it is`);
    return;
  }
  const after = { label_source_note: specs, sku: item.sku || sku || null };
  await knex('products_catalog').where({ id: item.id }).update({ ...after, updated_at: knex.fn.now() });
  await audit(knex, 'specs', 'products_catalog', item.id, { name, before: { label_source_note: before, sku: item.sku }, after });
}

// The columns the Inventory price form writes.
async function addShirtPrice(knex, shirt, { vendorCode, price, sku, url, stock }) {
  const vendor = await knex('vendors').where({ code: vendorCode, active: true }).first('id', 'name');
  if (!vendor || await knex('vendor_pricing').where({ product_id: shirt.id, vendor_id: vendor.id }).first('id')) return false;
  const quantity = '1 shirt';
  const [row] = await knex('vendor_pricing').insert({
    product_id: shirt.id, vendor_id: vendor.id, price, price_amount: price, landed_cost: price, currency: 'USD', quantity, vendor_sku: sku, vendor_product_url: url,
    price_type: 'manual', source_type: 'manual', source_confidence: 0.75, price_confidence: 0.8, availability: stock === 'unknown' ? null : stock,
    availability_status: stock, approval_status: 'approved', is_active: true, last_checked_at: knex.fn.now(),
  }).returning('id');
  await knex('price_history').insert({ product_id: shirt.id, vendor_id: vendor.id, price, quantity, source: 'manual' });
  await audit(knex, 'price_added', 'vendor_pricing', row.id, { product: SHIRT, vendor: vendor.name, url, price, quantity });
  return true;
}

exports.up = async function up(knex) {
  for (const table of ['products_catalog', 'vendors', 'vendor_pricing', 'price_history', 'audit_log']) {
    if (!(await knex.schema.hasTable(table))) return;
  }
  for (const vendor of VENDORS) await ensureVendor(knex, vendor);
  for (const item of ITEMS) await writeSpecs(knex, item);
  const shirt = await knex('products_catalog').where({ name: SHIRT }).first('id');
  if (!shirt) return;
  // The price form takes this lock before it reads or writes a product's prices.
  await knex.raw('SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))', ['inventory.best_price', String(shirt.id)]);
  let added = false;
  for (const listing of SHIRT_PRICES) added = await addShirtPrice(knex, shirt, listing) || added;
  if (added) await require('../../routes/admin-inventory').recalcBestPrice(shirt.id, knex);
};

exports.down = async function down() {};
