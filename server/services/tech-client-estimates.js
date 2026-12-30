/**
 * A technician's own clients' estimates (owner 2026-12-30: "the same screens we do, but for their clients"): any estimate of
 * a customer on their route, whoever made it, and a new one started from a Waves Assessment visit of theirs. It gives the
 * walk-up estimator (tech-walkup-estimates.js) a scope that needs no intake row: `estimate-<id>` or `visit-<id>` in place
 * of the intake id. The route is read again on every request, so a customer who leaves it closes with the next one.
 */
const db = require('../models/db');
const logger = require('./logger');
const { technicianCustomerIdsSubquery, technicianCurrentVisitFilter } = require('./technician-visit-scope');

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SCOPE_RE = new RegExp(`^(estimate|visit)-(${UUID})$`, 'i');
const CHECKOUT_SOURCE = 'one_tap_purchase'; // a customer's own checkout in progress, not a quote
const UNSENT = ['draft', 'send_failed'];
const SENDABLE = [...UNSENT, 'sent', 'viewed'];

const isClientScopeId = (id) => typeof id === 'string' && SCOPE_RE.test(id);
const isObj = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const refuse = (status, message, code) => new (require('./tech-walkup-estimates').WalkupError)(status, message, code);
const notFound = () => refuse(404, 'Estimate not found.', 'ESTIMATE_NOT_FOUND');
const requestOf = ({ technicianId, isAdmin }) => ({ techRole: isAdmin ? 'admin' : 'technician', technicianId });

function dataOf(estimate) {
  const raw = estimate?.estimate_data;
  if (typeof raw !== 'string') return raw || {};
  try { return JSON.parse(raw) || {}; } catch { return {}; }
}

async function routeCustomer(database, who, customerId) {
  if (!customerId) throw notFound();
  const query = database('customers').where({ id: customerId }).whereNull('deleted_at');
  if (!who.isAdmin) query.whereIn('id', technicianCustomerIdsSubquery(requestOf(who), database));
  const customer = await query.first();
  if (!customer) throw notFound();
  return customer;
}

// A save holds the visit's row, as the booking's own draft writer does (booking-predraft.js), so a visit never gets two.
async function ownVisit(database, who, visitId, lock) {
  const query = () => technicianCurrentVisitFilter(requestOf(who), database('scheduled_services').where('scheduled_services.id', visitId));
  const visit = await query().first('scheduled_services.*');
  if (!lock || !visit) return visit;
  await database('customers').where({ id: visit.customer_id }).forKeyShare().first('id'); // customers before visits (docs/lock-order.md)
  return query().where('scheduled_services.customer_id', visit.customer_id).forUpdate('scheduled_services').first('scheduled_services.*');
}

// A visit linked to one of the customer's other homes is at that home, also when the visit has no address of its own.
async function visitHome(database, visit, customer) {
  if (!visit.property_id) return customer;
  const home = await database('customer_properties').where({ id: visit.property_id, customer_id: customer.id }).first();
  if (!home?.address_line1 && !visit.service_address_line1) throw refuse(409, 'This visit has no address. Ask the office to add it.', 'ADDRESS_MISSING');
  return home || customer;
}

function visitAddress(visit, customer) {
  const { line1, line2, city, state, zip } = require('./service-report/report-identity-snapshot').resolveVisitAddress({ visit, customer });
  return [line1, line2, city, [state || 'FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

// Who it goes to: the phone and email a send uses are the estimate's own, so only a new one takes the customer's.
function contactOf(customer, estimate) {
  const name = [customer.first_name, customer.last_name].filter(Boolean).join(' ');
  const on = estimate || { customer_phone: customer.phone, customer_email: customer.email };
  return {
    submitted_first_name: on.customer_name || name,
    submitted_last_name: '',
    consent_phone_normalized: on.customer_phone || '',
    submitted_email: on.customer_email || '',
  };
}

// The fields the estimator reads from an intake.
function scopeFrom({ id, customer, estimate = null, visit = null, home = null, draftSeed = null }) {
  return {
    ...contactOf(customer, estimate),
    id,
    client_scope: true,
    draft_seed: draftSeed,
    customer_id: customer.id,
    estimate_id: estimate?.id || null,
    estimate,
    visit_id: visit?.id,
    property_id: (estimate ? estimate.property_id : visit?.property_id) || null,
    bill_by_invoice: estimate?.bill_by_invoice === true,
    submitted_address: estimate?.address || (visit ? visitAddress(visit, home) : ''),
  };
}

// Whether the saved discount is one from the Discounts list at the amount the list has now. The office can pick one and then
// change its amount; that is a price the office set.
async function isListDiscount(database, data) {
  const inputs = isObj(data.inputs) ? data.inputs : {};
  if (!inputs.manualDiscountPreset || inputs.manualDiscountPreset === '__custom__') return false;
  const { resolveCatalogDiscount } = require('./pricing-engine/tech-catalog-discount');
  // Read as the technician: one they may not give is refused at their save, so it is the office's price.
  const row = await resolveCatalogDiscount(database, inputs.manualDiscountPreset)
    .catch((err) => { if (err.failClosed) return null; throw err; });
  const stored = require('./estimate-manual-discount-replay').storedManualDiscountCandidates(data).filter((discount) => Number(discount?.value) > 0);
  const same = (type, value) => type === row.type && Number(value) === row.value;
  return Boolean(row) && same(inputs.manualDiscountType, inputs.manualDiscountValue) && stored.every((discount) => same(discount.type, discount.value));
}

// The technician tool parked these for the office: the text did not go, or may have (tech-estimate-send.js).
const EARLIER_SEND = ['tech_send_uncertain', 'tech_send_not_sent'];

// The walk-up intake behind an estimate (its consent and send limit still hold) and what the technician tool held it for.
async function sendRecords(database, estimate, who) {
  if (!estimate) return {};
  const intake = await database('tech_walkup_intakes').where({ estimate_id: estimate.id }).orderBy('created_at', 'desc').first('id', 'technician_id', 'typed_by_tech', 'send_count', 'revoked_at');
  if (intake?.revoked_at) throw refuse(404, 'Estimate not found.', 'NOT_FOUND');
  const tool = await database('tech_estimates').where({ estimate_id: estimate.id }).first('office_first_reasons');
  const Raises = require('./tech-estimate-price-raises');
  const raised = tool && Raises.recurringOrInstallRaiseMap(Raises.appliedRaisesFromEstimate(estimate));
  return {
    list_discount: await isListDiscount(database, dataOf(estimate)),
    walkup_intake_id: intake?.id || null,
    typed_by_tech: intake?.typed_by_tech === true,
    own_walkup: Boolean(intake) && intake.technician_id === who.technicianId,
    send_count: intake?.send_count || 0,
    held_for: [...(EARLIER_SEND.includes(estimate.last_send_error) ? ['earlier_send'] : []), ...(Array.isArray(tool?.office_first_reasons) ? tool.office_first_reasons : []), ...(raised ? ['engine_review'] : [])],
  };
}

// The assessment visit a new estimate is started on, so that visit's screen finds it.
const visitLink = (scope) => (scope.visit_id && !scope.estimate_id ? { scheduled_service_id: String(scope.visit_id) } : {});

// The visit's estimate: the one the assessment screen shows, else none yet.
async function visitEstimate(database, visit) {
  const { assessmentEstimateSummary } = require('./assessment-estimate-summary');
  const summary = await assessmentEstimateSummary(visit, { conn: database, identify: true });
  if (summary.state === 'unavailable') throw refuse(503, 'The estimate did not load. Try again.', 'ESTIMATE_UNAVAILABLE');
  if (summary.state === 'ambiguous') throw refuse(409, 'This visit has more than one estimate. Open the right one from Estimates.', 'ESTIMATE_AMBIGUOUS');
  if (summary.state === 'found') return { estimate: await database('estimates').where({ id: summary.estimate.id }).first() };
  const linked = await database('estimates').where({ customer_id: visit.customer_id })
    .whereRaw("estimate_data ->> 'scheduled_service_id' = ?", [String(visit.id)]).select('id');
  // Each closed estimate of the visit moves the seed on, so a new one never lands on the id of a declined one.
  return { estimate: null, draftSeed: `visit-${visit.id}:${linked.length}` };
}

async function loadVisitScope(database, id, visitId, who, forUpdate) {
  const visit = await ownVisit(database, who, visitId, forUpdate);
  if (!visit || !(await require('./assessment-booking').isAssessmentBooking(visit, database))) throw notFound();
  const customer = await routeCustomer(database, who, visit.customer_id);
  const home = await visitHome(database, visit, customer);
  const found = await visitEstimate(database, visit);
  return { ...scopeFrom({ id, customer, visit, home, ...found }), ...(await sendRecords(database, found.estimate, who)) };
}

async function loadClientScope({ database = db, scopeId, technicianId, isAdmin = false, forUpdate = false }) {
  const [, kind, rowId] = scopeId.match(SCOPE_RE);
  const who = { technicianId, isAdmin };
  if (kind.toLowerCase() === 'visit') return loadVisitScope(database, scopeId, rowId, who, forUpdate);
  const estimate = await database('estimates').where({ id: rowId }).whereNull('archived_at').first();
  if (!estimate || estimate.source === CHECKOUT_SOURCE) throw notFound();
  const customer = await routeCustomer(database, who, estimate.customer_id);
  return { ...scopeFrom({ id: scopeId, customer, estimate }), ...(await sendRecords(database, estimate, who)) };
}

// A credit on one service is always typed by the office, and may be stored only with the prices.
const credits = (from) => ({ serviceSpecificDiscounts: from?.serviceSpecificDiscounts, serviceSpecificCredits: from?.serviceSpecificCredits });

// A price the office set by hand. A technician's save prices without it, so it would be lost without a word. A discount
// from the Discounts list is not one: the save names it and the server reads its amount again.
function officeSetPrice(data, fromList) {
  const inputs = { ...data.inputs };
  const options = { ...data.engineRequest?.options };
  const engineInputs = { ...data.engineInputs }; // an AI draft keeps its price here
  // What the engine worked out, and the website's own record of its setup fee, are not prices the office typed.
  const kept = { ...data, result: { ...credits(data.result), totals: credits(data.result?.totals) }, engineResult: { summary: credits(data.engineResult?.summary) }, setupFeeQuote: undefined, inputs, engineInputs, summary: { ...data.summary }, engineRequest: { ...data.engineRequest, options } };
  if (fromList) {
    for (const key of Object.keys(inputs)) if (key.startsWith('manualDiscount')) delete inputs[key];
    delete options.manualDiscount;
    delete engineInputs.manualDiscount;
    delete kept.summary.manualDiscount;
  }
  if (require('./returning-setup-fee-waiver').returningSetupFeeWaiverOf(data)) delete kept.operatorPriceAdjustment;
  const { findActiveOperatorPriceAdjustment } = require('./pricing-engine/operator-price-adjustments');
  const { storedManualDiscountCandidates } = require('./estimate-manual-discount-replay');
  const raises = require('./pricing-engine/line-price-raises').storedLinePriceOverridesOf(data);
  return Boolean(findActiveOperatorPriceAdjustment({ estimateData: kept }))
    || Object.keys(raises || {}).length > 0
    || (!fromList && Number(inputs.manualDiscountValue) > 0)
    || (!fromList && storedManualDiscountCandidates(data).some((discount) => Number(discount?.value ?? discount?.amount) > 0))
    || Boolean(inputs.tierExtensionPick);
}

// Older notes can be office text the technician is not shown, so their save leaves such a note as it was, still hidden.
const officeNote = (inputs) => inputs?.clientNoteShown !== true;
function keptOfficeNote(scope, written = '') {
  const kept = scope.client_scope && scope.estimate && officeNote(dataOf(scope.estimate).inputs) ? String(scope.estimate.notes || '') : '';
  if (kept && written) throw refuse(409, 'The office has a note on this estimate. Ask them to add yours.', 'OFFICE_NOTE');
  return kept;
}

// What our work costs and earns, and reasons the office wrote for itself. The public page's filter keeps some of these.
const OFFICE_KEY = /internalReason$|margin$|^margin|costs?$|^costFloor(?!Applied)|^labor|^material|^burden|^overhead/i;

// What a technician's page gets of a priced result, a request or the saved inputs, at any depth.
function forTechnician(value) {
  if (!isObj(value) && !Array.isArray(value)) return value;
  return JSON.parse(JSON.stringify(value, (key, item) => (OFFICE_KEY.test(key) ? undefined : item)));
}
const inputsForTechnician = (inputs) => forTechnician(inputs && officeNote(inputs) ? { ...inputs, notes: '' } : inputs);

const isCommercial = (estimate, data) => String(estimate.category || '').toUpperCase() === 'COMMERCIAL'
  || require('./estimate-delivery-options').isCommercialEstimateData(data)
  || require('./estimate-proposal').isCommercialProposalData(data);

// Why a technician may look at this estimate but not save it. Null when they may.
function officeEditBlock({ estimate, list_discount: fromList }) {
  const data = dataOf(estimate);
  if (isCommercial(estimate, data)) return 'The office edits commercial estimates.';
  if (estimate.estimate_group_id || data.move) return 'The office edits this estimate.';
  return officeSetPrice(data, fromList) ? 'The office set this price. Ask them to change it.' : null;
}

// The most one-time work the customer can say yes to. A one-time alternative to a plan is priced by their page, not saved.
async function oneTimeDollars(estimate, data) {
  const saved = Number(estimate.onetime_total) || 0;
  if (!estimate.show_one_time_option) return saved;
  const page = require('../routes/estimate-public');
  return Math.max(saved, Number(page.oneTimeChoiceAmountForEstimate(estimate, data, await page.buildPricingBundle(estimate))) || 0);
}

// A line the price engine wants a person to check, as the technician tool judges it (tech-estimate-price.js).
function linesNeedCheck(data) {
  const lines = [data.engineResult?.lineItems, data.result?.lineItems].find(Array.isArray) || [];
  return lines.some((line) => require('./estimator-engine/draft-builder').lineNeedsReviewBeforeExactPrice(line));
}

// What the quote itself decides, so a corrected quote clears it. Any other reason it was held for stays.
const QUOTE_REASONS = ['engine_review', 'one_time_over_limit', 'termite', 'commercial', 'grouped'];
const lastingHolds = (scope) => scope.held_for.filter((reason) => !QUOTE_REASONS.includes(reason));

// Why the office sends this one: the same limits as an estimate a technician makes on a visit, and any it was held for there.
// Their own walk-up quote has none, from either page (owner 2026-12-20).
async function officeSendReasons(estimate, scope, heldFor = scope.held_for) {
  if (scope.own_walkup) return [];
  const data = dataOf(estimate);
  const { isTermiteTreatmentEstimate, isWdoInspectionEstimate } = require('./wdo-positive-finding-alert');
  const { ONE_TIME_HOLD_DOLLARS } = require('./tech-estimate-price');
  return [...new Set([
    ...heldFor,
    (await oneTimeDollars(estimate, data)) > ONE_TIME_HOLD_DOLLARS && 'one_time_over_limit',
    (isTermiteTreatmentEstimate(estimate) || isWdoInspectionEstimate(estimate)) && 'termite',
    isCommercial(estimate, data) && 'commercial',
    (data.estimatorEngine?.lane === 'yellow' || require('./termite-bait-length-source').uncheckedBaitLength(data) || linesNeedCheck(data)) && 'engine_review',
    estimate.estimate_group_id && 'grouped',
  ].filter(Boolean))];
}

// The office extends one that ran out. The nightly job marks it later, so its date decides.
const sendable = ({ status, price_locked_at: locked, expires_at: expires }) => SENDABLE.includes(status) && !locked && !(expires && new Date(expires) <= new Date());
const isLive = (estimate) => !UNSENT.includes(estimate.status) || Boolean(estimate.sent_at);

const STALE = 'ESTIMATE_REVIEW_STALE';
const versionOf = (estimate) => require('./admin-estimate-persistence').estimateEditVersion(estimate);

// The save checks this same version again under its row lock, so what is judged here is what it changes.
function assertClientEditable(scope, isAdmin, expectedEditVersion) {
  if (!expectedEditVersion || expectedEditVersion !== versionOf(scope.estimate)) throw refuse(409, 'This estimate changed. Open it again before saving.', STALE);
  const block = isAdmin ? null : officeEditBlock(scope);
  if (block) throw refuse(409, block, 'OFFICE_EDITS');
}

// What the office reviews an AI draft by. The save itself decides about the send and re-price markers beside it.
const REVIEW_KEYS = ['laneReasons', 'reviewNotes', 'evidence', 'constraintFlags', 'operationalNotes', 'propertyFacts', 'propertyFactsV2', 'comps', 'calibration', 'composer'];

// An AI draft flagged for the office's review stays flagged after a technician's save, with what the office reviews it by.
async function keepReview(trx, prior, saved) {
  const engine = dataOf(prior).estimatorEngine;
  if (engine?.lane !== 'yellow') return saved;
  const data = dataOf(saved);
  const review = Object.fromEntries(REVIEW_KEYS.filter((key) => key in engine).map((key) => [key, engine[key]]));
  const [row] = await trx('estimates').where({ id: saved.id })
    .update({ estimate_data: JSON.stringify({ ...data, estimatorEngine: { ...data.estimatorEngine, ...review, lane: 'yellow' } }) }).returning('*');
  return row;
}

// A technician's save, in its own transaction: still their customer now that it is priced, still flagged, and held for the
// office wherever it can be sent from. The technician tool sends by the holds stored on its own record.
async function finishTechnicianSave(trx, scope, technician, saved) {
  await routeCustomer(trx, { technicianId: technician.id }, scope.customer_id);
  const estimate = await keepReview(trx, scope.estimate, saved);
  const holds = (await officeSendReasons(estimate, scope, lastingHolds(scope))).filter((reason) => reason !== 'earlier_send');
  await trx('tech_estimates').where({ estimate_id: estimate.id }).update({ office_first_reasons: JSON.stringify(holds) });
  return estimate;
}

// A saved change shows on a sent estimate's page at once, with no Send to hold it. So the limits apply to the save too.
async function assertLiveRevisionAllowed(scope, saved, isAdmin) {
  if (isAdmin || !saved || !isLive(scope.estimate) || !(await officeSendReasons(saved, scope, lastingHolds(scope))).length) return;
  throw refuse(409, 'The customer already has this estimate, and the office must check this change. Ask them to make it.', 'OFFICE_EDITS');
}

// What the page needs beyond the intake fields. An estimate that cannot be edited is shown, previewed and sent as it is.
function presentClientScope(scope, isAdmin) {
  const { estimate } = scope;
  // A walk-up quote keeps its own send limit.
  const base = { clientEstimate: true, expiresAt: null, ...(scope.walkup_intake_id ? {} : { sendCount: 0, maxSends: null }) };
  if (!estimate) return base;
  const persistence = require('./admin-estimate-persistence');
  const block = persistence.estimateReviseBlock(estimate)?.message || (isAdmin ? null : officeEditBlock(scope));
  if (!block) return base;
  const { opens, estimateRow } = require('./tech-own-estimates');
  return {
    ...base,
    readOnly: {
      ...estimateRow(estimate),
      reason: block,
      token: opens(estimate) ? estimate.token : null,
      editVersion: versionOf(estimate),
      canSend: sendable(estimate),
    },
  };
}

// True only when the bell is on the office's list: a write that failed answers null.
async function ring(work, estimateId) {
  try {
    const row = await work();
    return Boolean(row?.id) && !row.done_at;
  } catch (err) {
    logger.warn(`[tech-client-estimates] office bell not raised for estimate ${estimateId}: ${String(err?.code || err?.name || 'error').slice(0, 40)}`);
    return false;
  }
}

async function assertClientSendable({ scope, technician, isAdmin, expectedEditVersion, attemptKey }) {
  const { estimate } = scope;
  if (!estimate) throw refuse(400, 'Save an estimate before sending.', 'ESTIMATE_NOT_SAVED');
  // A retry of a send already recorded: the office's send answers it from its record and sends nothing again.
  const attempts = dataOf(estimate).manualSendAttempts;
  if (Array.isArray(attempts) && attempts.some((attempt) => attempt?.key === attemptKey)) return;
  if (!sendable(estimate)) throw refuse(409, 'This estimate can no longer be sent.', 'ESTIMATE_NOT_SENDABLE');
  // The office's send checks this version again under its lock, so what passed here is what goes out.
  if (!expectedEditVersion || expectedEditVersion !== versionOf(estimate)) throw refuse(409, 'This estimate changed. Open it again before sending.', STALE);
  const reasons = isAdmin ? [] : await officeSendReasons(estimate, scope);
  // Only a price the server worked out goes out from a phone. Saving an older draft gives it one.
  if (!isAdmin && estimate.pricing_authority !== 'SERVER') {
    if (!isLive(estimate) && !officeEditBlock(scope)) throw refuse(409, 'This is an older price. Save the estimate, then send it.', 'ESTIMATE_PRICE_OLD');
    reasons.push('engine_review');
  }
  if (!reasons.length) return;
  const rang = await ring(() => require('./tech-estimate-office-bell').ringOfficeFirst({ estimate, detailed: [...new Set(reasons)], technician }), estimate.id);
  throw refuse(409, `The office sends this one. ${rang ? 'They have it on their list.' : 'Ask them to send it.'}`, 'OFFICE_SENDS');
}

function sendAnswer({ status, json }) {
  const { sent, replayed, channels, error, code } = isObj(json) ? json : {};
  // An earlier try with no recorded result: the page must not call that "not sent".
  if (status >= 400 && (!channels || code === 'SEND_OUTCOME_UNCERTAIN')) throw refuse(status, error || 'Estimate could not be sent.', code || 'SEND_REJECTED');
  const uncertain = Object.values(channels || {}).some((ch) => ch?.uncertain === true);
  return { ok: sent === true, sent: sent === true, uncertain, replayed: replayed === true, sendCount: 0, maxSends: null, channels: channels || {} };
}

// A tap on Send. The same sender, claim and send record as the office's, with the technician's entry point.
// The office takes it from here, so no phone sends it again. The bell reads the row as this send left it.
// Only for the last send started, once it has stopped: a later one, or one still running, is not this one.
async function handToOffice(database, id, technician, attemptKey, { uncertain, channels }) {
  const [estimate] = await database('estimates').where({ id }).whereNot({ status: 'sending' })
    .whereRaw("estimate_data::jsonb -> 'manualSendAttempts' -> -1 ->> 'key' = ?", [attemptKey]).update({
    status: database.raw("CASE WHEN status = 'draft' THEN 'send_failed' ELSE status END"),
    last_send_error: EARLIER_SEND[uncertain ? 0 : 1],
  }).returning('*');
  if (estimate) await ring(() => require('./tech-estimate-office-bell').ringSendFailed({ estimate, technician, channels }), id);
}

async function sendClientEstimate({ database = db, scopeId, technician, isAdmin = false, channel, attemptKey, body = {}, sendEstimate = null }) {
  if (!['sms', 'email', 'both'].includes(channel)) throw refuse(400, 'Channel must be sms, email, or both.', 'INVALID_CHANNEL');
  const { estimateMatchesConsentedRecipients } = require('./tech-walkup-estimates');
  const scope = await loadClientScope({ database, scopeId, technicianId: technician.id, isAdmin });
  const { expectedEditVersion } = body;
  await assertClientSendable({ scope, technician, isAdmin, expectedEditVersion, attemptKey });
  // The office can change the phone or email while the page is open. It goes only to the one on the screen.
  if (!estimateMatchesConsentedRecipients(scope.estimate, channel, body.shownPhone, body.shownEmail)) {
    throw refuse(409, 'The phone or email on this estimate changed. Open it again before sending.', STALE);
  }
  if (scope.walkup_intake_id) {
    return require('./tech-walkup-estimates').sendWalkupEstimate({ database, intakeId: scope.walkup_intake_id, technician, isAdmin, channel, body, sendEstimate, onRoute: true });
  }
  const { executeEstimateSend } = require('../routes/admin-estimates');
  let answer;
  try {
    answer = sendAnswer(await executeEstimateSend({
      database,
      estimateId: scope.estimate_id,
      technicianId: technician.id,
      sendFn: sendEstimate,
      body: {
        sendMethod: channel, idempotencyKey: attemptKey, expectedEditVersion,
        confirmedPalmCount: body.confirmedPalmCount,
      },
      extraSendOptions: { techEstimateSend: {} },
    }));
  } catch (err) {
    // It stopped with no answer: one that may have reached the customer is the office's to check.
    const { manualSendAttempts } = dataOf(await database('estimates').where({ id: scope.estimate_id }).first());
    const stopped = (manualSendAttempts || []).slice(-1).some((attempt) => attempt.startedAt && !attempt.result);
    const channels = Object.fromEntries((channel === 'both' ? ['sms', 'email'] : [channel]).map((name) => [name, { uncertain: true }]));
    if (stopped) await handToOffice(database, scope.estimate_id, technician, attemptKey, { uncertain: true, channels });
    throw err;
  }
  if ((!answer.sent || answer.uncertain) && !answer.replayed) await handToOffice(database, scope.estimate_id, technician, attemptKey, answer);
  return answer;
}

module.exports = {
  isClientScopeId,
  loadClientScope,
  officeEditBlock,
  officeSendReasons,
  visitLink,
  keptOfficeNote,
  inputsForTechnician,
  forTechnician,
  assertClientEditable,
  assertLiveRevisionAllowed,
  finishTechnicianSave,
  presentClientScope,
  sendClientEstimate,
};
