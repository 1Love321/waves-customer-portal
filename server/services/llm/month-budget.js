'use strict';
// A hard stop on what one paid AI job may cost in a month. The most a call can cost is booked on its row before it is sent,
// under one lock, so reads that run together can't pass the limit; the real cost replaces it after.
const db = require('../../models/db');
const llmCost = require('../llm-cost');
const { dispatchWithFallback } = require('./call');
const { etDateString, parseETDateTime } = require('../../utils/datetime-et');

const centsOf = (route, usage, prices) => {
  const usd = llmCost.costUsd(route.provider, usage, llmCost.priceFor(prices, route.model));
  return usd == null ? null : usd * 100;
};

/** What the calls in `booked` really cost: [{ route, most, usage }]. A call that reported no usage keeps the most. */
async function spentOn(booked) {
  const { map } = await llmCost.loadPrices();
  return booked.reduce((sum, { route, most, usage }) => sum + ((usage && centsOf(route, usage, map)) ?? most), 0);
}

/**
 * `table` keeps one row per read, with cost_cents and updated_at; `lock` names its advisory lock; `capEnv` overrides `capCents`.
 * `promptTokens`, `pictureTokens` and `maxOutputTokens` bound one call.
 */
function monthBudget({ table, lock, capEnv, capCents: usual, promptTokens, pictureTokens, maxOutputTokens }) {
  const capCents = () => {
    const set = Number(process.env[capEnv]);
    return process.env[capEnv] && Number.isFinite(set) && set >= 0 ? set : usual;
  };

  /** The most one call to `route` with this many pictures can cost, or null when its price is not known: it is then not sent. */
  async function mostFor(route, pictures) {
    const { map } = await llmCost.loadPrices();
    const input = { input_tokens: promptTokens + pictures * pictureTokens };
    const costs = ['output_tokens', 'reasoning_tokens'].map((kind) => centsOf(route, { ...input, [kind]: maxOutputTokens }, map));
    return costs.includes(null) ? null : Math.max(...costs);
  }

  // A read counts, whole, in the month it last ran: a video filmed on the 31st may be read, or read again, on the 1st.
  async function monthCents(conn, now = new Date()) {
    const start = parseETDateTime(`${etDateString(now).slice(0, 7)}-01T00:00`);
    const { cents } = await conn(table).where('updated_at', '>=', start).sum({ cents: 'cost_cents' }).first();
    return Number(cents) || 0;
  }

  /** Books `cents` more on the row. False, and nothing booked, when the month has no room for it. */
  function book(id, cents, conn = db) {
    if (cents == null) return Promise.resolve(false);
    return conn.transaction(async (trx) => {
      await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [lock]);
      if (await monthCents(trx) + cents > capCents()) return false;
      await trx(table).where({ id }).update({ cost_cents: trx.raw('cost_cents + ?', [cents]), updated_at: trx.fn.now() });
      return true;
    });
  }

  /**
   * Sends one read of `payload` (with its images) for row `id`, booking each leg before it goes. Resolves { json } or
   * { problem }: 'month_cap' or 'no_price' (nothing was sent), or 'no_answer'; with what was `booked` and `spent`, in cents.
   */
  async function ask(policy, id, payload, validate) {
    const count = payload.images.length;
    const booked = [];
    const reserve = async (route) => {
      const most = await mostFor(route, count);
      if (!(await book(id, most))) return false;
      booked.push({ route, most });
      return true;
    };
    if (!(await reserve(policy.primary))) return { problem: (await mostFor(policy.primary, count)) == null ? 'no_price' : 'month_cap', booked: 0, spent: 0 };
    const answer = await dispatchWithFallback(policy, { ...payload, maxTokens: maxOutputTokens }, { validate, beforeFallback: reserve, reserveFallbackBudget: true });
    const usages = [...(answer.failures || []), ...(answer.ok ? [answer] : [])];
    for (const call of booked) call.usage = usages.find((leg) => leg.provider === call.route.provider)?.usage;
    const cost = { booked: booked.reduce((sum, call) => sum + call.most, 0), spent: await spentOn(booked) };
    return answer.ok ? { json: answer.json, ...cost } : { problem: 'no_answer', ...cost };
  }

  return { ask, book, mostFor, spentOn, monthCents, capCents };
}

module.exports = { monthBudget };
