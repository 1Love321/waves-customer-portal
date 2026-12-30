/**
 * Who gets the stock there is, for the weekly buy list (weekly-buy-list.js planGroups). `needs`: one { key, pid, product, need }
 * per list and product, the list served first being first. Each answer goes on its need as
 * { take, onHand, truck, move }: what it covers, what to call "on hand", whose truck that is, and what another truck could give.
 */
const exact = (n) => Number(Number(n).toPrecision(12));

/** One count for the company, given out in order. */
function shareCompany(needs) {
  const left = new Map();
  for (const need of needs) {
    const { pid, product } = need;
    if (!left.has(pid)) left.set(pid, Math.max(0, product.onHand ?? 0) + product.onOrder);
    need.take = Math.min(left.get(pid), need.need);
    left.set(pid, exact(left.get(pid) - need.take));
  }
}

/**
 * Two trucks (owner 2026-12-30): each list takes from its own truck first. What is on order, and stock nobody has said which
 * truck got, then goes out once, in order. A list with no truck takes what the trucks have over. What a truck has over is
 * offered to a list that is still short, never promised twice. `splits`: truck-split.js splitOf().
 */
function shareTrucks(needs, splits) {
  const trucks = new Map();
  const pool = new Map();
  for (const { pid, product } of needs) {
    if (pool.has(pid)) continue;
    const split = splits.get(pid);
    pool.set(pid, product.onOrder + split.unnamed);
    trucks.set(pid, split.trucks.map(({ technicianId, name, amount }) => ({ key: technicianId, name, left: amount ?? 0 })));
  }
  const draw = (need, from) => {
    const taken = Math.min(from.left, exact(need.need - need.take));
    from.left = exact(from.left - taken);
    need.take = exact(need.take + taken);
  };
  for (const need of needs) {
    const own = trucks.get(need.pid).find(({ key }) => key === need.key);
    Object.assign(need, { take: 0, onHand: own?.left ?? 0, truck: own?.name || null });
    if (own) draw(need, own);
  }
  for (const need of needs) {
    const shared = { left: pool.get(need.pid) };
    draw(need, shared);
    pool.set(need.pid, shared.left);
  }
  for (const need of needs.filter(({ truck }) => !truck)) {
    need.onHand = trucks.get(need.pid).reduce((sum, { left }) => exact(sum + left), 0);
    for (const other of trucks.get(need.pid)) draw(need, other);
  }
  for (const need of needs) {
    const short = exact(need.need - need.take);
    const [from] = [...trucks.get(need.pid)].sort((a, b) => b.left - a.left);
    if (!(short > 0) || !need.truck || !(from.left > 0)) continue;
    need.move = { from: from.name, spare: from.left, quantity: Math.min(short, from.left) };
    from.left = exact(from.left - need.move.quantity);
  }
}

module.exports = { shareCompany, shareTrucks };
