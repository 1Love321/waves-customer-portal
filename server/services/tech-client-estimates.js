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

const ownVisit = (database, who, visitId) => technicianCurrentVisitFilter(
  requestOf(who), database('scheduled_services').where('scheduled_services.id', visitId),
).first('scheduled_services.*');

function visitAddress(visit, customer) {
  const { line1, line2, city, state, zip } = require('./service-report/report-identity-snapshot').resolveVisitAddress({ visit, customer });
  return [line1, line2, city, [state || 'FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

// Who and where, from the estimate itself; the customer's record fills only what it lacks.
function contactOf(customer, estimate) {
  const on = estimate || {};
  return {
    submitted_first_name: on.customer_name || [customer.first_name, customer.last_name].filter(Boolean).join(' '),
    submitted_last_name: '',
    consent_phone_normalized: on.customer_phone || customer.phone || '',
    submitted_email: on.customer_email || customer.email || '',
  };
}

// The fields the estimator reads from an intake.
function scopeFrom({ id, customer, estimate = null, visit = null, draftSeed = null }) {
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
    submitted_address: estimate?.address || (visit ? visitAddress(visit, customer) : ''),
  };
}

// The assessment visit a new estimate is started on, so that visit's screen finds it.
const visitLink = (scope) => (scope.visit_id && !scope.estimate_id ? { scheduled_service_id: String(scope.visit_id) } : {});

// The visit's estimate: the one the assessment screen shows, else a draft this visit already started, else none yet.
async function visitEstimate(database, visit) {
  const { assessmentEstimateSummary } = require('./assessment-estimate-summary');
  const summary = await assessmentEstimateSummary(visit, { conn: database, identify: true });
  if (summary.state === 'unavailable') throw refuse(503, 'The estimate did not load. Try again.', 'ESTIMATE_UNAVAILABLE');
  if (summary.state === 'ambiguous') throw refuse(409, 'This visit has more than one estimate. Open the right one from Estimates.', 'ESTIMATE_AMBIGUOUS');
  if (summary.state === 'found') return { estimate: await database('estimates').where({ id: summary.estimate.id }).first() };
  const linked = await database('estimates').where({ customer_id: visit.customer_id })
    .whereRaw("estimate_data ->> 'scheduled_service_id' = ?", [String(visit.id)]).orderBy('created_at', 'desc');
  const draft = linked.find((row) => !row.archived_at && UNSENT.includes(row.status));
  // Each closed estimate of the visit moves the seed on, so a new one never lands on the id of a declined one.
  return { estimate: draft || null, draftSeed: `visit-${visit.id}:${linked.length}` };
}

async function loadVisitScope(database, id, visitId, who, forUpdate) {
  // One estimate per visit: two saves of the same new estimate wait for each other here.
  if (forUpdate) await database.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [`tech-client-estimate:${visitId}`]);
  const visit = await ownVisit(database, who, visitId);
  if (!visit || !(await require('./assessment-booking').isAssessmentBooking(visit, database))) throw notFound();
  const customer = await routeCustomer(database, who, visit.customer_id);
  return scopeFrom({ id, customer, visit, ...(await visitEstimate(database, visit)) });
}

async function loadClientScope({ database = db, scopeId, technicianId, isAdmin = false, forUpdate = false }) {
  const [, kind, rowId] = scopeId.match(SCOPE_RE);
  const who = { technicianId, isAdmin };
  if (kind.toLowerCase() === 'visit') return loadVisitScope(database, scopeId, rowId, who, forUpdate);
  const estimate = await database('estimates').where({ id: rowId }).whereNull('archived_at').first();
  if (!estimate) throw notFound();
  return scopeFrom({ id: scopeId, customer: await routeCustomer(database, who, estimate.customer_id), estimate });
}

// A price the office set by hand. A technician's save prices without it, so it would be lost without a word. A discount
// from the Discounts list is not one: the save names it and the server reads its amount again.
function officeSetPrice(data) {
  const inputs = isObj(data.inputs) ? { ...data.inputs } : {};
  const request = isObj(data.engineRequest) ? data.engineRequest : {};
  const options = { ...(isObj(request.options) ? request.options : {}) };
  const kept = { inputs, engineRequest: { ...request, options }, firstVisitDiscount: data.firstVisitDiscount, operatorPriceAdjustment: data.operatorPriceAdjustment };
  const preset = inputs.manualDiscountPreset;
  const fromList = Boolean(preset) && preset !== '__custom__';
  if (fromList) {
    for (const key of Object.keys(inputs)) if (key.startsWith('manualDiscount')) delete inputs[key];
    delete options.manualDiscount;
  }
  if (require('./returning-setup-fee-waiver').returningSetupFeeWaiverOf(data)) delete kept.operatorPriceAdjustment;
  const { findActiveOperatorPriceAdjustment } = require('./pricing-engine/operator-price-adjustments');
  const { storedManualDiscountCandidates } = require('./estimate-manual-discount-replay');
  return Boolean(findActiveOperatorPriceAdjustment({ estimateData: kept }))
    || (!fromList && storedManualDiscountCandidates(data).some((discount) => Number(discount?.value ?? discount?.amount) > 0))
    || Boolean(inputs.tierExtensionPick?.unticked?.length);
}

// Older notes can be office text the technician is not shown, so their save leaves such a note as it was.
const officeNote = (inputs) => inputs?.clientNoteShown !== true;
function keptOfficeNote(scope, raw) {
  if (!scope.client_scope || !scope.estimate || !officeNote(raw.estimateData?.inputs)) return '';
  return officeNote(dataOf(scope.estimate).inputs) ? String(scope.estimate.notes || '') : '';
}

function inputsForTechnician(inputs) {
  if (!inputs) return inputs;
  const { manualDiscountInternalReason: _reason, ...shown } = inputs;
  return officeNote(inputs) ? { ...shown, notes: '' } : shown;
}

// Why a technician may look at this estimate but not save it. Null when they may.
function officeEditBlock(estimate) {
  const data = dataOf(estimate);
  if (require('./estimate-delivery-options').isCommercialEstimateData(data)) return 'The office edits commercial estimates.';
  if (estimate.estimate_group_id || data.move) return 'The office edits this estimate.';
  return officeSetPrice(data) ? 'The office set this price. Ask them to change it.' : null;
}

// Why the office sends this one: the same limits as an estimate a technician makes on a visit.
function officeSendReasons(estimate) {
  const data = dataOf(estimate);
  const { isTermiteTreatmentEstimate, isWdoInspectionEstimate } = require('./wdo-positive-finding-alert');
  const { ONE_TIME_HOLD_DOLLARS } = require('./tech-estimate-price');
  return [
    Number(estimate.onetime_total) > ONE_TIME_HOLD_DOLLARS && 'one_time_over_limit',
    (isTermiteTreatmentEstimate(estimate) || isWdoInspectionEstimate(estimate)) && 'termite',
    require('./estimate-delivery-options').isCommercialEstimateData(data) && 'commercial',
    estimate.estimate_group_id && 'grouped',
  ].filter(Boolean);
}

const isLive = (estimate) => !UNSENT.includes(estimate.status) || Boolean(estimate.sent_at);

function assertClientEditable(scope, isAdmin) {
  const block = isAdmin ? null : officeEditBlock(scope.estimate);
  if (block) throw refuse(409, block, 'OFFICE_EDITS');
}

// A saved change shows on a sent estimate's page at once, with no Send to hold it. So the limits apply to the save too.
function assertLiveRevisionAllowed(scope, saved, isAdmin) {
  if (isAdmin || !saved || !isLive(scope.estimate) || !officeSendReasons(saved).length) return;
  throw refuse(409, 'The customer already has this estimate, and the office must check this change. Ask them to make it.', 'OFFICE_EDITS');
}

// What the page needs beyond the intake fields. An estimate that cannot be edited is shown, previewed and sent as it is.
function presentClientScope(scope, isAdmin) {
  const { estimate } = scope;
  const base = { clientEstimate: true, sendCount: 0, maxSends: null, expiresAt: null };
  if (!estimate) return base;
  const persistence = require('./admin-estimate-persistence');
  const block = persistence.estimateReviseBlock(estimate)?.message || (isAdmin ? null : officeEditBlock(estimate));
  if (!block) return base;
  const { opens, estimateRow } = require('./tech-own-estimates');
  return {
    ...base,
    readOnly: {
      ...estimateRow(estimate),
      reason: block,
      token: opens(estimate) ? estimate.token : null,
      editVersion: persistence.estimateEditVersion(estimate),
      canSend: SENDABLE.includes(estimate.status) && !estimate.price_locked_at,
    },
  };
}

async function ring(work, estimateId) {
  try { await work(); } catch (err) {
    logger.warn(`[tech-client-estimates] office bell not raised for estimate ${estimateId}: ${String(err?.code || err?.name || 'error').slice(0, 40)}`);
  }
}

async function assertClientSendable({ scope, technician, isAdmin, expectedEditVersion }) {
  const { estimate } = scope;
  if (!estimate) throw refuse(400, 'Save an estimate before sending.', 'ESTIMATE_NOT_SAVED');
  if (!SENDABLE.includes(estimate.status) || estimate.price_locked_at) throw refuse(409, 'This estimate can no longer be sent.', 'ESTIMATE_NOT_SENDABLE');
  // The office's send checks this version again under its lock, so what passed here is what goes out.
  if (!expectedEditVersion || expectedEditVersion !== require('./admin-estimate-persistence').estimateEditVersion(estimate)) {
    throw refuse(409, 'This estimate changed. Open it again before sending.', 'ESTIMATE_REVIEW_STALE');
  }
  const reasons = isAdmin ? [] : officeSendReasons(estimate);
  if (!reasons.length) return;
  await ring(() => require('./tech-estimate-office-bell').ringOfficeFirst({ estimate, detailed: reasons, technician }), estimate.id);
  throw refuse(409, 'The office sends this one. They have it on their list.', 'OFFICE_SENDS');
}

function sendAnswer({ status, json }) {
  const { sent, replayed, channels, error, code } = isObj(json) ? json : {};
  if (status >= 400 && !channels) throw refuse(status, error || 'Estimate could not be sent.', code || 'SEND_REJECTED');
  const uncertain = Object.values(channels || {}).some((ch) => ch?.uncertain === true);
  return { ok: sent === true, sent: sent === true, uncertain, replayed: replayed === true, sendCount: 0, maxSends: null, channels: channels || {} };
}

// A tap on Send. The same sender, claim and send record as the office's, with the technician's entry point.
async function sendClientEstimate({ database = db, scopeId, technician, isAdmin = false, channel, attemptKey, body = {}, sendEstimate = null }) {
  if (!['sms', 'email', 'both'].includes(channel)) throw refuse(400, 'Channel must be sms, email, or both.', 'INVALID_CHANNEL');
  const scope = await loadClientScope({ database, scopeId, technicianId: technician.id, isAdmin });
  const { expectedEditVersion } = body;
  await assertClientSendable({ scope, technician, isAdmin, expectedEditVersion });
  const { executeEstimateSend } = require('../routes/admin-estimates');
  const reply = await executeEstimateSend({
    database,
    estimateId: scope.estimate_id,
    technicianId: technician.id,
    sendFn: sendEstimate,
    body: {
      sendMethod: channel, idempotencyKey: attemptKey, expectedEditVersion,
      ...(body.confirmedPalmCount !== undefined ? { confirmedPalmCount: body.confirmedPalmCount } : {}),
    },
    extraSendOptions: { techEstimateSend: {} },
  });
  const answer = sendAnswer(reply);
  if ((!answer.sent || answer.uncertain) && !answer.replayed) {
    await ring(() => require('./tech-estimate-office-bell').ringSendFailed({ estimate: scope.estimate, technician }), scope.estimate_id);
  }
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
  assertClientEditable,
  assertLiveRevisionAllowed,
  presentClientScope,
  sendClientEstimate,
};
