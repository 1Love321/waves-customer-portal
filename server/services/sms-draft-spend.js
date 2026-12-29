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
 * Ledger writes can fail without a word, so a shared daily count of drafts
 * (DRAFT_COUNT_CAP) is the backstop, across restarts and servers.
 *
 * Fails CLOSED: with the ledger or the price list off, empty or unreadable,
 * nothing is drafted. Never throws.
 */
const logger = require('./logger');
const { gateEnvValue, llmCostTrackingLive } = require('../config/feature-gates');
const { etDateString, parseETDateTime } = require('../utils/datetime-et');

const LANES = ['estimate_followup', 'sms_verifier', 'sms_service_identity', 'sms_person_check'];
const DEFAULT_CAP_USD = 3;
const UNPRICED_CALL_USD = 0.1;
const IN_FLIGHT_USD = 0.2; // about three drafts and three checks
const DRAFT_COUNT_CAP = { bucket: 'sms-review-draft', defaultMax: 60, failClosed: true };

let inFlight = 0;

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
    const midnight = parseETDateTime(`${etDateString(now)}T00:00`);
    const { byLane, priced } = await require('./llm-cost').laneCosts(midnight, now);
    if (!priced) throw new Error('no model prices');
    const spent = LANES.reduce((sum, id) => {
      const lane = byLane.get(id);
      return sum + (lane ? lane.usd + lane.unpricedCalls * UNPRICED_CALL_USD : 0);
    }, 0);
    const { consumeSharedDailyCap } = require('../middleware/public-llm-shared-cap');
    if (spent + inFlight * IN_FLIGHT_USD <= dailyCapUsd()
      && (await consumeSharedDailyCap(DRAFT_COUNT_CAP)).allowed) return release;
    logger.warn(`[sms-draft-spend] no draft: daily limit reached ($${spent.toFixed(2)} of $${dailyCapUsd().toFixed(2)}, ${inFlight - 1} running)`);
  } catch (err) {
    logger.warn(`[sms-draft-spend] no draft: today's spend could not be read (${err.message})`);
  }
  release();
  return null;
}

module.exports = { reserveDraft, dailyCapUsd };
