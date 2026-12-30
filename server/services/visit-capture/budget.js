'use strict';
// What visit reads may cost in a month (GATE_VISIT_CAPTURE): a hard stop, $25 (owner 2026-12-29).
const { monthBudget } = require('../llm/month-budget');

// Hearing up to five minutes of talking, at about a third of a cent a minute.
const SOUND_CENTS = 2;

module.exports = {
  ...monthBudget({
    table: 'visit_captures', lock: 'visit-capture-budget', capEnv: 'VISIT_CAPTURE_MONTH_CAP_CENTS', capCents: 2500,
    promptTokens: 12000, pictureTokens: 1200, maxOutputTokens: 8192,
  }),
  SOUND_CENTS,
};
