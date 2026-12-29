/**
 * Daily dollar limit for the automatic "Suggested reply" drafts on inbound
 * texts (estimate-conversion-agent.js#generateLlmReviewDraft).
 *
 * Spend is the call ledger's own estimate for today (Eastern), over every lane
 * a draft is charged to. The fact-check and service lanes are shared with other
 * SMS drafting, so the total can read high, never low. A call the price list
 * does not cover counts at UNPRICED_CALL_USD, and a draft still running counts
 * at IN_FLIGHT_USD, so a burst of texts cannot all pass on the same reading.
 *
 * Ledger writes can fail without a word, so each draft this server started today
 * also counts at least MIN_DRAFT_USD (a restart clears that count).
 *
 * Fails CLOSED: with the ledger or the price list off, empty or unreadable,
 * nothing is drafted. Never throws.
 */
const logger = require('./logger');
const { gateEnvValue, llmCostTrackingLive } = require('../config/feature-gates');
const { etDateString, parseETDateTime } = require('../utils/datetime-et');

const LANES = ['estimate_followup', 'sms_verifier', 'sms_service_identity'];
const DEFAULT_CAP_USD = 3;
const UNPRICED_CALL_USD = 0.1;
const IN_FLIGHT_USD = 0.2; // about three drafts and three checks

const MIN_DRAFT_USD = 0.05;

let inFlight = 0;
let started = { day: null, count: 0 };

function dailyCapUsd() {
  const raw = String(process.env.SMS_DRAFT_DAILY_CAP_USD ?? '').trim();
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : DEFAULT_CAP_USD;
}

/** A release function when one more draft fits under today's limit, else null. */
async function reserveDraft({ now = new Date() } = {}) {
  if (!gateEnvValue('GATE_LLM_CALL_LEDGER') || !llmCostTrackingLive()) {
    logger.warn('[sms-draft-spend] no draft: cost tracking is off, so the daily limit cannot be checked');
    return null;
  }
  inFlight += 1; // counted before the read, so texts arriving together see each other
  let held = true;
  const release = () => {
    if (!held) return;
    held = false;
    inFlight -= 1;
  };
  try {
    const day = etDateString(now);
    const midnight = parseETDateTime(`${day}T00:00`);
    const { byLane, priced } = await require('./llm-cost').laneCosts(midnight, now);
    if (!priced) throw new Error('no model prices');
    const ledger = LANES.reduce((sum, id) => {
      const lane = byLane.get(id);
      return sum + (lane ? lane.usd + lane.unpricedCalls * UNPRICED_CALL_USD : 0);
    }, 0);
    if (started.day !== day) started = { day, count: 0 };
    const spent = Math.max(ledger, started.count * MIN_DRAFT_USD);
    if (spent + inFlight * IN_FLIGHT_USD <= dailyCapUsd()) {
      started.count += 1;
      return release;
    }
    logger.warn(`[sms-draft-spend] no draft: daily limit reached ($${spent.toFixed(2)} of $${dailyCapUsd().toFixed(2)}, ${inFlight - 1} running)`);
  } catch (err) {
    logger.warn(`[sms-draft-spend] no draft: today's spend could not be read (${err.message})`);
  }
  release();
  return null;
}

module.exports = { reserveDraft, dailyCapUsd };
