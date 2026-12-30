/**
 * Stock per truck (owner 2026-12-30): once a second truck has its own technician, the company's stock is split between
 * the trucks. The company total stays the number everything else reads; what is on a truck comes from the ledger
 * (truck-stock.js), so there is no second balance to keep. This file only reads; truck-split-changes.js writes.
 *
 * It starts once, by itself: the technician who was already using stock begins with all of it, every other truck with
 * none. With one truck nothing here shows and nothing changes.
 *
 * The trucks and the total can disagree in two ways. They are told apart and never netted, so one cannot hide the other:
 *   unnamed     stock that came in with no technician. The office says which truck got it.
 *   difference  what is left between the total and the trucks. The office counts a truck, which sets the total too.
 */
const db = require('../models/db');
const truckStock = require('./truck-stock');
const { DEAD_VEHICLE_STATUSES } = require('./truck-kit');
const { recentCounts, countFor } = require('./inventory-count-guard');
const { convertInventoryQuantity } = require('./inventory-units');

const TOLERANCE = 0.01; // unit conversions leave dust
const round4 = (n) => Number(Number(n).toFixed(4));
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Technician';

/** Trucks in use that one working technician holds: [{ truckId, technicianId, name }], the longest-serving first. */
async function workingTrucks(conn = db) {
  const rows = await conn('equipment as e').join('technicians as t', 't.id', 'e.assigned_to')
    .where('e.category', 'vehicle').whereNotIn('e.status', DEAD_VEHICLE_STATUSES)
    .whereRaw("t.active IS NOT FALSE AND COALESCE(t.employment_status, 'active') = 'active'")
    .orderBy(['t.created_at', 't.id']).select('e.id as truckId', 't.id as technicianId', 't.name');
  const held = rows.filter((row) => rows.filter((other) => other.technicianId === row.technicianId).length === 1);
  const shared = (row) => held.filter((other) => firstName(other.name) === firstName(row.name)).length > 1;
  return held.map((row) => ({ ...row, name: shared(row) ? row.name : firstName(row.name) }));
}

/** The trucks the stock is split between now, or null with fewer than two or before the start. */
async function splitTrucks(conn = db) {
  const trucks = await workingTrucks(conn);
  if (trucks.length < 2) return null;
  const startedAt = await truckStock.trucksStartedAt(conn);
  return startedAt && { trucks, startedAt };
}

/** Refuses a change to the whole company's stock while it is split: it names no truck. */
async function refuseTotal(conn = db) {
  if (!await splitTrucks(conn)) return;
  throw Object.assign(new Error('Two trucks are in use. Change it for one truck, in the stock form.'), { statusCode: 409, code: 'count_a_truck', isOperational: true });
}

/**
 * Restocks since the start that name no truck and were not undone, oldest first: no technician, or one who has had no truck
 * since (nothing used, counted or moved to them). A driver who left did have one, so their old deliveries are not asked about.
 */
function unnamedRestocks(conn, { trucks, startedAt }, productIds = null) {
  const hadTruck = conn('product_inventory_movements').whereIn('movement_type', ['usage', 'truck_count', 'tech_transfer'])
    .where('created_at', '>=', startedAt).whereNotNull('technician_id').select('technician_id');
  return conn('product_inventory_movements as m').join('products_catalog as p', 'p.id', 'm.product_id')
    .where({ 'm.movement_type': 'restock' }).where('m.created_at', '>', startedAt)
    .where((q) => q.whereNull('m.technician_id')
      .orWhere((named) => named.whereNotIn('m.technician_id', trucks.map((truck) => truck.technicianId)).whereNotIn('m.technician_id', hadTruck)))
    .modify((q) => (productIds ? q.whereIn('m.product_id', productIds) : q.where('p.active', true))) // the bell leaves archived products alone
    .whereRaw("NOT EXISTS (SELECT 1 FROM product_inventory_movements u WHERE u.product_id = m.product_id AND u.metadata->>'undoOfMovementId' = m.id::text)")
    .orderBy('m.created_at').select('m.id', 'm.product_id', 'm.quantity', 'm.unit', 'p.name', 'p.inventory_unit');
}

/**
 * When all of a product was last counted, or null: the newest count of everything, or, with the stock split, the moment
 * since which every truck has been counted. One truck's count is no proof of what another one holds (order-dispatch.js).
 */
async function allCountedAt(productId, conn = db) {
  const counts = await recentCounts(conn, productId);
  if (!counts.length) return null;
  const split = counts.some((count) => count.trucks) ? await splitTrucks(conn) : null;
  const newest = (split ? split.trucks.map((truck) => truck.technicianId) : [null]).map((technicianId) => countFor(counts, technicianId));
  return newest.includes(null) ? null : new Date(Math.min(...newest.map((count) => count.countedAt.getTime())));
}

// The products someone had since the start who holds no truck now.
const leftByDrivers = async (conn, { trucks, startedAt }, productIds) => new Set(await conn('product_inventory_movements')
  .whereIn('product_id', productIds).where('created_at', '>=', startedAt).whereNotNull('technician_id')
  .whereNotIn('technician_id', trucks.map((truck) => truck.technicianId)).distinct().pluck('product_id'));

function splitOne(product, { trucks, startedAt: since }, { amounts, restocks, left }) {
  const held = trucks.map(({ technicianId, name }) => {
    const { amount: known, countedAt, assumed } = amounts.get(`${technicianId}:${product.id}`) || {};
    const raw = product.inventory_unit ? known ?? null : 0;
    return { technicianId, name, countedAt, assumed, raw, amount: raw == null ? null : Math.max(0, raw), countIt: raw == null || raw < -TOLERANCE };
  });
  const parts = [...held.map((truck) => truck.raw), ...restocks.map((row) => convertInventoryQuantity(Number(row.quantity), row.unit, product.inventory_unit))];
  const unnamed = round4(parts.slice(held.length).reduce((sum, part) => sum + (part || 0), 0));
  // A product with no company number yet counts as none, so what a truck has of it shows.
  const difference = !parts.includes(null) ? round4(Number(product.inventory_on_hand ?? 0) - parts.reduce((sum, part) => sum + part, 0)) : 0;
  return { trucks: held, since, waiting: restocks.length, unnamed, difference: Math.abs(difference) > TOLERANCE ? difference : 0,
    leftBehind: left && difference > TOLERANCE ? difference : 0 };
}

/**
 * Map(product id -> { trucks: [{ technicianId, name, countedAt, assumed, amount, raw, countIt }], since, waiting, unnamed, difference,
 * leftBehind }), empty while there is one truck. For the office only: it names every truck.
 *   assumed     nobody counted it on this truck, so it began at none
 *   amount      what to show; `raw` goes below zero when more was used than the truck held
 *   waiting     how many restocks have no truck named, `unnamed` what they add up to
 *   leftBehind  the difference, when a driver who left had this product
 * `products`: products_catalog rows { id, name, inventory_unit, inventory_on_hand }.
 */
async function splitOf(products, conn = db) {
  const split = products.length ? await splitTrucks(conn) : null;
  if (!split) return new Map();
  const { trucks, startedAt } = split;
  const amounts = await truckStock.amountsSinceStart({ technicianIds: trucks.map((truck) => truck.technicianId), products, startedAt }, conn);
  const restocks = await unnamedRestocks(conn, split, products.map((product) => product.id));
  const left = await leftByDrivers(conn, split, products.map((product) => product.id));
  const byTruck = new Map(amounts.map((row) => [`${row.technicianId}:${row.productId}`, row]));
  return new Map(products.map((product) => [product.id, splitOne(product, split,
    { amounts: byTruck, restocks: restocks.filter((row) => row.product_id === product.id), left: left.has(product.id) })]));
}

module.exports = { workingTrucks, splitTrucks, refuseTotal, unnamedRestocks, allCountedAt, splitOf };
