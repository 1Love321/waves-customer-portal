// Real migrated PostgreSQL, synthetic records, rolled back after every test. A technician opens, finishes and sends the
// estimates of customers on their route, whoever made them, and nobody else's (owner 2026-12-30).
const SKIP = !process.env.DATABASE_URL;
const postgres = SKIP ? describe.skip : describe;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
jest.mock('../models/db', () => {
  const db = (...args) => db.connection(...args);
  db.raw = (...args) => db.connection.raw(...args);
  db.transaction = (...args) => db.connection.transaction(...args);
  Object.defineProperty(db, 'fn', { get: () => db.connection.fn });
  return db;
});
let mockStaff;
jest.mock('../middleware/admin-auth', () => ({
  adminAuthenticate: (req, _res, next) => { Object.assign(req, { technician: mockStaff, technicianId: mockStaff.id, techRole: mockStaff.role }); next(); },
  requireTechOrAdmin: (_req, _res, next) => next(),
  requireAdmin: (_req, res) => res.status(403).json({ error: 'Admin access required' }),
}));
const mockBell = { ringOfficeFirst: jest.fn(async () => ({ id: 'bell' })), ringSendFailed: jest.fn(async () => {}) };
jest.mock('../services/tech-estimate-office-bell', () => mockBell);

const { randomUUID } = require('node:crypto');
const express = require('express');
const { etDateString, addETDays } = require('../utils/datetime-et');

jest.setTimeout(120000);

const ADDRESS = '12 Sample Way, Bradenton, FL 34205';
const quote = (homeSqFt = 2000, selectedServices = ['PEST']) => ({
  engineRequest: { profile: { homeSqFt, lotSqFt: 8000, stories: 1, propertyType: 'Single Family' }, selectedServices, options: {} },
  inputs: { address: ADDRESS, homeSqFt: String(homeSqFt), svcPest: true },
});

postgres("a technician's clients' estimates against migrated PostgreSQL", () => {
  let database;
  let trx;
  let server;
  let base;

  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL);
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Use a disposable local or CI database');
    database = require('knex')({ client: 'pg', connection: process.env.DATABASE_URL, pool: { min: 0, max: 4 } });
    const app = express();
    app.use(express.json());
    app.use('/e', require('../routes/tech-walkup-estimates'));
    app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}/e`;
  });
  beforeEach(async () => {
    process.env.GATE_WALKUP_TECH_ESTIMATE = 'true';
    process.env.GATE_TECH_ESTIMATE_DISCOUNTS = 'true';
    jest.clearAllMocks();
    trx = await database.transaction();
    require('../models/db').connection = trx;
    mockStaff = await technician();
  });
  afterEach(async () => { delete process.env.GATE_WALKUP_TECH_ESTIMATE; delete process.env.GATE_TECH_ESTIMATE_DISCOUNTS; if (trx) await trx.rollback(); });
  afterAll(async () => {
    if (server) await new Promise((resolve) => { server.close(resolve); });
    await database?.destroy();
  });

  async function technician(fields = {}) {
    const id = randomUUID();
    return (await trx('technicians').insert({ id, name: 'Synthetic Tech', email: `${id}@example.invalid`, role: 'technician', active: true, can_create_estimates: true, ...fields }).returning('*'))[0];
  }
  async function client(tech, visit = {}) {
    const id = randomUUID();
    await trx('customers').insert({
      id, first_name: 'Route', last_name: 'Sample', phone: '+19415550142', email: 'route@example.invalid',
      address_line1: '12 Sample Way', city: 'Bradenton', state: 'FL', zip: '34205',
    });
    const [row] = await trx('scheduled_services').insert({
      id: randomUUID(), customer_id: id, technician_id: tech.id, scheduled_date: etDateString(new Date()),
      service_type: 'Waves Assessment', status: 'confirmed', ...visit,
    }).returning('*');
    return { customerId: id, visit: row };
  }
  async function officeEstimate(customerId, fields = {}) {
    const id = randomUUID();
    return (await trx('estimates').insert({
      id, token: `fixture-${id}`, status: 'draft', customer_id: customerId, customer_name: 'Route Sample', customer_phone: '+19415550142',
      customer_email: 'route@example.invalid', address: ADDRESS, monthly_total: 59, pricing_authority: 'SERVER', estimate_data: JSON.stringify(quote()), ...fields,
    }).returning('*'))[0];
  }
  const walkup = (taker, customerId) => ({
    id: randomUUID(), technician_id: taker.id, customer_id: customerId, customer_was_created: true, had_existing_customer_match: false,
    submitted_first_name: 'Route', submitted_last_name: 'Sample', submitted_email: 'route@example.invalid', submitted_address: ADDRESS,
    consent_phone_normalized: '+19415550142', submitted_phone_raw: '9415550142', consent_at: new Date(), consent_text_version: 'v', consent_text: 't',
    expires_at: new Date(Date.now() + 86400000), idempotency_key: randomUUID(),
  });
  async function call(path, method = 'GET', body = undefined) {
    const res = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  }
  const stored = (id) => trx('estimates').where({ id }).first();
  const versionOf = async (id) => require('../services/admin-estimate-persistence').estimateEditVersion(await stored(id));
  const delivered = jest.fn(async () => ({ sent: true, channels: { sms: { ok: true } } }));
  async function send(scopeId, extra = {}) {
    return require('../services/tech-walkup-estimates').sendWalkupEstimate({
      intakeId: scopeId, technician: mockStaff, isAdmin: false, channel: 'sms',
      body: { idempotencyKey: randomUUID(), shownPhone: '(941) 555-0142', shownEmail: 'route@example.invalid', ...extra }, sendEstimate: delivered,
    });
  }

  test('opens, finishes and keeps an estimate the office made for a customer on their route', async () => {
    const { customerId } = await client(mockStaff);
    const est = await officeEstimate(customerId, { notes: 'Office: dog bites', bill_by_invoice: true });
    const scope = `/intakes/estimate-${est.id}`;

    const opened = await call(scope);
    expect(opened).toMatchObject({ status: 200, body: { estimateId: est.id, customerName: 'Route Sample', address: ADDRESS, maxSends: null } });
    expect(opened.body.readOnly).toBeUndefined();
    const source = await call(`${scope}/estimates/${est.id}/edit-source`);
    expect(source.body).toMatchObject({ editable: true, notes: '' });
    expect(JSON.stringify(source.body)).not.toContain('dog bites');

    const saved = await call(`${scope}/estimates/${est.id}`, 'PUT', { expectedEditVersion: source.body.editVersion, estimateData: quote(2600) });
    expect(saved).toMatchObject({ status: 200, body: { id: est.id, pricingAuthority: 'SERVER' } });
    // The customer, the office's note and how it bills are as the office left them.
    expect(await stored(est.id)).toMatchObject({ customer_id: customerId, address: ADDRESS, notes: 'Office: dog bites', bill_by_invoice: true });
  });

  test("another technician's customer is refused by id, by save, by visit and by send", async () => {
    const other = await technician();
    const { customerId, visit } = await client(other);
    const est = await officeEstimate(customerId);
    const scope = `/intakes/estimate-${est.id}`;
    const version = await versionOf(est.id);

    expect((await call('/mine')).body).toEqual([]);
    expect((await call(scope)).status).toBe(404);
    expect((await call(`${scope}/estimates/${est.id}/edit-source`)).status).toBe(404);
    expect((await call(`${scope}/calculate-estimate`, 'POST', quote().engineRequest)).status).toBe(404);
    expect((await call(`${scope}/estimates/${est.id}`, 'PUT', { estimateData: quote(2600) })).status).toBe(404);
    expect((await call(`/intakes/visit-${visit.id}`)).status).toBe(404);
    expect((await call(`/intakes/visit-${visit.id}/estimates`, 'POST', { estimateData: quote() })).status).toBe(404);
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: version })).rejects.toMatchObject({ status: 404 });
    expect(delivered).not.toHaveBeenCalled();
    expect(await versionOf(est.id)).toBe(version);
  });

  test('a customer whose last visit was over a week ago is off the route', async () => {
    const { customerId } = await client(mockStaff, { scheduled_date: etDateString(addETDays(new Date(), -9)), status: 'completed' });
    const est = await officeEstimate(customerId);
    expect((await call(`/intakes/estimate-${est.id}`)).status).toBe(404);
  });

  test('an estimate of theirs does not open another estimate in the same scope', async () => {
    const mine = await officeEstimate((await client(mockStaff)).customerId);
    const theirs = await officeEstimate((await client(await technician())).customerId);
    expect((await call(`/intakes/estimate-${mine.id}/estimates/${theirs.id}/edit-source`)).status).toBe(404);
    expect((await call(`/intakes/estimate-${mine.id}/estimates/${theirs.id}`, 'PUT', { estimateData: quote() })).status).toBe(404);
  });

  test('starts one estimate for their assessment visit, and that visit then shows it', async () => {
    const { customerId, visit } = await client(mockStaff);
    const scope = `/intakes/visit-${visit.id}`;
    expect((await call(scope)).body).toMatchObject({ estimateId: null, address: ADDRESS, phone: '+19415550142' });

    const created = await call(`${scope}/estimates`, 'POST', { estimateData: quote() });
    expect(created).toMatchObject({ status: 200, body: { status: 'draft', pricingAuthority: 'SERVER' } });
    // A second page that started before this save is told, never handed this estimate as its own.
    expect(await call(`${scope}/estimates`, 'POST', { estimateData: quote(3000) })).toMatchObject({ status: 409, body: { code: 'ESTIMATE_EXISTS' } });
    expect((await stored(created.body.id)).customer_id).toBe(customerId);

    const { assessmentEstimateSummary } = require('../services/assessment-estimate-summary');
    expect(await assessmentEstimateSummary(visit, { conn: trx })).toMatchObject({ state: 'found', estimate: { id: created.body.id } });
    expect((await call(scope)).body.estimateId).toBe(created.body.id);
    const source = await call(`${scope}/estimates/${created.body.id}/edit-source`);
    const saved = await call(`${scope}/estimates/${created.body.id}`, 'PUT', { expectedEditVersion: source.body.editVersion, estimateData: quote(2600) });
    expect(saved.status).toBe(200);
    // Editing keeps it on the visit.
    expect((await call(scope)).body.estimateId).toBe(created.body.id);
  });

  test("a colleague's visit to a shared customer starts nothing", async () => {
    const { customerId } = await client(mockStaff);
    const colleague = await technician();
    const [visit] = await trx('scheduled_services').insert({
      id: randomUUID(), customer_id: customerId, technician_id: colleague.id, scheduled_date: etDateString(new Date()),
      service_type: 'Waves Assessment', status: 'confirmed',
    }).returning('*');
    expect((await call(`/intakes/visit-${visit.id}`)).status).toBe(404);
    expect((await call(`/intakes/visit-${visit.id}/estimates`, 'POST', { estimateData: quote() })).status).toBe(404);
  });

  test('a visit that is not an assessment starts nothing', async () => {
    const { visit } = await client(mockStaff, { service_type: 'Quarterly Pest Control' });
    expect((await call(`/intakes/visit-${visit.id}`)).status).toBe(404);
  });

  test('sends the version they reviewed, once', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    const scopeId = `estimate-${est.id}`;
    await expect(send(scopeId, { expectedEditVersion: 'old' })).rejects.toMatchObject({ code: 'ESTIMATE_REVIEW_STALE' });
    await expect(send(scopeId)).rejects.toMatchObject({ code: 'ESTIMATE_REVIEW_STALE' });
    expect(delivered).not.toHaveBeenCalled();

    const reviewed = { expectedEditVersion: await versionOf(est.id), idempotencyKey: randomUUID() };
    expect(await send(scopeId, reviewed)).toMatchObject({ sent: true, maxSends: null });
    // The answer was lost and the phone asks again: the record answers, nothing goes twice.
    expect(await send(scopeId, reviewed)).toMatchObject({ sent: true, replayed: true });
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(delivered.mock.calls[0][2]).toMatchObject({ techEstimateSend: {} });
    expect(mockBell.ringSendFailed).not.toHaveBeenCalled();
  });

  test('a send that does not go rings the office', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    delivered.mockResolvedValueOnce({ sent: false, channels: { sms: { ok: false, error: 'blocked' } } });
    expect(await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).toMatchObject({ sent: false });
    expect(mockBell.ringSendFailed).toHaveBeenCalledWith(expect.objectContaining({ channels: { sms: { ok: false, error: 'blocked' } } }));
    expect(await stored(est.id)).toMatchObject({ status: 'send_failed', last_send_error: 'tech_send_not_sent' });
    // The office has it now, so a second try from the phone does not go.
    delivered.mockClear();
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    expect(delivered).not.toHaveBeenCalled();
  });

  test('a send that stopped with no answer goes to the office, and is not sent twice', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    delivered.mockImplementationOnce(async () => {
      const { estimate_data: data } = await stored(est.id);
      if (!data.manualSendAttempts?.length) throw new Error('fixture: no attempt was recorded');
      // The process died before the result was written.
      await trx('estimates').where({ id: est.id }).update({ status: 'draft', estimate_data: { ...data, manualSendAttempts: data.manualSendAttempts.map(({ result, ...entry }) => entry) } });
      throw Object.assign(new Error('lost'), { code: 'LOST' });
    });
    const first = await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) }).catch((err) => err);
    expect(mockBell.ringSendFailed.mock.calls.map(([bell]) => bell.channels)).toEqual([{ sms: { uncertain: true } }]);
    expect(first.sent).not.toBe(true);
    delivered.mockClear();
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    expect(delivered).not.toHaveBeenCalled();
  });

  test('a second tap while the first is still sending does not ring the office', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    const reviewed = { expectedEditVersion: await versionOf(est.id), idempotencyKey: randomUUID() };
    delivered.mockImplementationOnce(async () => {
      await send(`estimate-${est.id}`, reviewed).catch(() => {});
      return { sent: true, channels: { sms: { ok: true } } };
    });
    expect(await send(`estimate-${est.id}`, reviewed)).toMatchObject({ sent: true });
    expect(delivered).toHaveBeenCalledTimes(1);
    expect(mockBell.ringSendFailed).not.toHaveBeenCalled();
    expect((await stored(est.id)).last_send_error).toBeNull();
  });

  test('a send that went by text but may not have by email tells the office about that send', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    const wentAt = new Date();
    delivered.mockImplementationOnce(async () => {
      await trx('estimates').where({ id: est.id }).update({ status: 'sent', sent_at: wentAt });
      return { sent: true, channels: { sms: { ok: true }, email: { ok: false, uncertain: true } } };
    });
    await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) });
    expect(mockBell.ringSendFailed.mock.calls.map(([bell]) => bell.estimate.sent_at)).toEqual([wentAt]);
  });

  test('a revoked walk-up quote is not listed and does not open', async () => {
    const { customerId } = await client(mockStaff);
    const est = await officeEstimate(customerId);
    await trx('tech_walkup_intakes').insert({ ...walkup(mockStaff, customerId), estimate_id: est.id, revoked_at: new Date() });
    expect((await call('/mine')).body).toEqual([]);
    expect((await call(`/intakes/estimate-${est.id}`)).status).toBe(404);
  });

  test.each([
    ['a one-time total over $1,000', { onetime_total: 1000.01 }, 'one_time_over_limit'],
    ['a termite quote', { estimate_data: JSON.stringify({ engineRequest: { selectedServices: ['TRENCHING'] }, inputs: { svcTrenching: true } }) }, 'termite'],
    ['a commercial quote', { estimate_data: JSON.stringify({ ...quote(), isCommercial: true }) }, 'commercial'],
    ['a commercial estimate marked only on its row', { category: 'COMMERCIAL' }, 'commercial'],
    ['a commercial proposal', { estimate_data: JSON.stringify({ ...quote(), proposal: { enabled: true } }) }, 'commercial'],
    ['a quote for several homes', { estimate_group_id: randomUUID() }, 'grouped'],
  ])('%s goes to the office instead of the customer', async (_label, fields, reason) => {
    const est = await officeEstimate((await client(mockStaff)).customerId, fields);
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ status: 409, code: 'OFFICE_SENDS' });
    expect(delivered).not.toHaveBeenCalled();
    expect(mockBell.ringOfficeFirst).toHaveBeenCalledWith(expect.objectContaining({ detailed: expect.arrayContaining([reason]) }));
  });

  test('an estimate the technician tool held stays held here, and the answer is honest when the bell did not ring', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    await trx('tech_estimates').insert({ estimate_id: est.id, technician_id: mockStaff.id, office_first_reasons: JSON.stringify(['changed_fact:homeSqFt']) });
    mockBell.ringOfficeFirst.mockRejectedValueOnce(new Error('bell down')).mockResolvedValueOnce(null);
    const answers = [];
    for (let tap = 0; tap < 3; tap += 1) answers.push(await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) }).catch((err) => err.message));
    const ask = 'The office sends this one. Ask them to send it.';
    expect(answers).toEqual([ask, ask, 'The office sends this one. They have it on their list.']);
    expect(mockBell.ringOfficeFirst).toHaveBeenCalledWith(expect.objectContaining({ detailed: ['changed_fact:homeSqFt'] }));
    expect(delivered).not.toHaveBeenCalled();
  });

  test('a walk-up quote keeps its consent and send limit, whoever took it', async () => {
    const { customerId } = await client(mockStaff);
    const est = await officeEstimate(customerId);
    const taker = await technician();
    const intake = (fields) => trx('tech_walkup_intakes').where({ estimate_id: est.id }).update(fields);
    await trx('tech_walkup_intakes').insert({ ...walkup(taker, customerId), estimate_id: est.id, typed_by_tech: true, expires_at: new Date(Date.now() - 86400000) });
    const scopeId = `estimate-${est.id}`;
    expect((await call(`/intakes/${scopeId}`)).body).toMatchObject({ smsAllowed: false, maxSends: 3 });
    const expectedEditVersion = await versionOf(est.id);
    await expect(send(scopeId, { expectedEditVersion })).rejects.toMatchObject({ code: 'EMAIL_ONLY_TYPED_BY_TECH' });
    await intake({ typed_by_tech: false, send_count: 3 });
    await expect(send(scopeId, { expectedEditVersion })).rejects.toMatchObject({ code: 'SEND_CAP_REACHED' });
    expect(delivered).not.toHaveBeenCalled();
    // The office's limits hold on a colleague's walk-up quote, not on their own.
    await trx('estimates').where({ id: est.id }).update({ onetime_total: 1500 });
    const version = { expectedEditVersion: await versionOf(est.id) };
    await intake({ send_count: 0 });
    await expect(send(scopeId, version)).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    await intake({ technician_id: mockStaff.id });
    expect(await send(scopeId, version)).toMatchObject({ sent: true });
  });

  test("a note to the customer never replaces the office's hidden note, or shows it", async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { notes: 'Office: dog bites' });
    const path = `/intakes/estimate-${est.id}/estimates/${est.id}`;
    const save = async (notes) => {
      const data = quote(2600);
      Object.assign(data.inputs, { notes, clientNoteShown: true });
      return call(path, 'PUT', { expectedEditVersion: await versionOf(est.id), notes, estimateData: data });
    };
    expect(await save('Gate is on the left')).toMatchObject({ status: 409, body: { code: 'OFFICE_NOTE' } });
    expect((await save('')).status).toBe(200);
    const row = await stored(est.id);
    expect(row.notes).toBe('Office: dog bites');
    expect(row.estimate_data.inputs.clientNoteShown).toBe(false);
    expect(require('../services/estimate-client-note').publicNotes(row.notes, row.estimate_data)).toEqual({ notes: null });
  });

  test("a long note the customer sees is not cut by a technician's save", async () => {
    const notes = `Gate on the left. ${'Long note. '.repeat(150)}End`;
    const data = quote();
    Object.assign(data.inputs, { notes, clientNoteShown: true });
    const est = await officeEstimate((await client(mockStaff)).customerId, { notes, estimate_data: JSON.stringify(data) });
    const next = quote(2600);
    Object.assign(next.inputs, { notes, clientNoteShown: true });
    const saved = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), notes, estimateData: next });
    expect(saved.status).toBe(200);
    const row = await stored(est.id);
    expect([row.notes, row.estimate_data.inputs.notes]).toEqual([notes, notes]);

    const changed = `Gate on the right. ${notes.slice(18)}`;
    Object.assign(next.inputs, { notes: changed });
    const refused = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), notes: changed, estimateData: next });
    expect(refused).toMatchObject({ status: 409, body: { code: 'OFFICE_NOTE' } });
    expect((await stored(est.id)).notes).toBe(notes);
  });

  test("a long hidden office note does not stop a technician's save", async () => {
    const notes = `Office: ${'dog bites. '.repeat(150)}`.trim();
    const est = await officeEstimate((await client(mockStaff)).customerId, { notes });
    const saved = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), notes: '', estimateData: quote(2600) });
    expect(saved.status).toBe(200);
    expect((await stored(est.id)).notes).toBe(notes);
  });

  test("a visit linked to the customer's other home is priced for that home", async () => {
    const { customerId, visit } = await client(mockStaff);
    const [home] = await trx('customer_properties').insert({ customer_id: customerId, address_line1: '99 Other Street', city: 'Venice', state: 'FL', zip: '34285', is_primary: false, active: true }).returning('*');
    await trx('scheduled_services').where({ id: visit.id }).update({ property_id: home.id, service_address_line1: null });
    expect((await call(`/intakes/visit-${visit.id}`)).body.address).toBe('99 Other Street, Venice, FL 34285');
  });

  test('a first save stops when the office moved the visit to another home', async () => {
    const { customerId, visit } = await client(mockStaff);
    await trx('customers').where({ id: customerId }).update({ address_line1: '99 Other Street' });
    expect(await call(`/intakes/visit-${visit.id}/estimates`, 'POST', { estimateData: quote() })).toMatchObject({ status: 409, body: { code: 'ADDRESS_CHANGED' } });
    expect(await trx('estimates').where({ customer_id: customerId })).toEqual([]);
  });

  test('an older price is saved once before it goes, and one the customer has goes to the office', async () => {
    const { customerId } = await client(mockStaff);
    const est = await officeEstimate(customerId, { pricing_authority: null });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'ESTIMATE_PRICE_OLD' });
    const saved = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), estimateData: quote() });
    expect(saved.status).toBe(200);
    expect(await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).toMatchObject({ sent: true });
    const old = await officeEstimate(customerId, { pricing_authority: null, status: 'sent', sent_at: new Date() });
    await expect(send(`estimate-${old.id}`, { expectedEditVersion: await versionOf(old.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
  });

  test('a price the engine wants checked goes to the office', async () => {
    const data = { ...quote(), engineResult: { lineItems: [{ service: 'lawn_care', turfBasis: 'lotFallback' }] } };
    const est = await officeEstimate((await client(mockStaff)).customerId, { estimate_data: JSON.stringify(data) });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
  });

  test('a save made from an older copy is refused', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    const path = `/intakes/estimate-${est.id}/estimates/${est.id}`;
    const old = await versionOf(est.id);
    await trx('estimates').where({ id: est.id }).update({ monthly_total: 75 });
    for (const expectedEditVersion of [old, undefined]) {
      expect(await call(path, 'PUT', { expectedEditVersion, estimateData: quote() })).toMatchObject({ status: 409, body: { code: 'ESTIMATE_REVIEW_STALE' } });
    }
  });

  test('an expired draft of the visit is not opened again, and one they made stays on their list off the route', async () => {
    const { customerId, visit } = await client(mockStaff);
    const scope = `/intakes/visit-${visit.id}`;
    const first = (await call(`${scope}/estimates`, 'POST', { estimateData: quote() })).body.id;
    await trx('estimates').where({ id: first }).update({ expires_at: new Date(Date.now() - 86400000) });
    expect((await call(scope)).body.estimateId).toBeNull();
    const second = await call(`${scope}/estimates`, 'POST', { estimateData: quote() });
    expect(second.status).toBe(200);
    expect(second.body.id).not.toBe(first);

    await trx('scheduled_services').where({ customer_id: customerId }).update({ scheduled_date: etDateString(addETDays(new Date(), -9)), status: 'completed' });
    const listed = (await call('/mine')).body;
    expect(listed.map((row) => row.id).sort()).toEqual([first, second.body.id].sort());
    expect(listed.every((row) => row.token === null && row.editIntakeId === null)).toBe(true);
  });

  test('exactly $1,000 one time is still theirs to send', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { onetime_total: 1000 });
    expect(await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).toMatchObject({ sent: true });
  });

  test('a sent estimate cannot be edited into one the office must check', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { status: 'sent', sent_at: new Date(), expires_at: new Date(Date.now() + 5 * 86400000) });
    const scope = `/intakes/estimate-${est.id}/estimates/${est.id}`;
    const before = await versionOf(est.id);
    const termite = quote(2000, ['PEST', 'TERMITE_BAIT']);
    termite.inputs.svcTermiteBait = true;
    const refused = await call(scope, 'PUT', { expectedEditVersion: before, estimateData: termite });
    expect(refused).toMatchObject({ status: 409, body: { code: 'OFFICE_EDITS' } });
    expect(await versionOf(est.id)).toBe(before);
    expect((await call(scope, 'PUT', { expectedEditVersion: before, estimateData: quote(2600) })).status).toBe(200);
  });

  test('a price the office set is shown and sent, never saved over', async () => {
    const data = quote();
    data.firstVisitDiscount = { amount: 25, internalReason: 'neighbor of the owner' };
    const est = await officeEstimate((await client(mockStaff)).customerId, { estimate_data: JSON.stringify(data) });
    const scope = `/intakes/estimate-${est.id}`;
    const opened = await call(scope);
    expect(opened.body.readOnly).toMatchObject({ reason: 'The office set this price. Ask them to change it.', canSend: true, monthlyTotal: 59, token: est.token });
    const source = await call(`${scope}/estimates/${est.id}/edit-source`);
    expect(source.body).toMatchObject({ editable: false });
    expect(JSON.stringify([opened.body, source.body])).not.toContain('neighbor');
    expect(await call(`${scope}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), estimateData: quote() })).toMatchObject({ status: 409, body: { code: 'OFFICE_EDITS' } });
    expect(await send(`estimate-${est.id}`, { expectedEditVersion: opened.body.readOnly.editVersion })).toMatchObject({ sent: true });
  });

  test('a list discount can be edited until the office changes its amount, and its reason stays private', async () => {
    const row = (await trx('discounts').where({ discount_key: 'military' }).first());
    const data = quote();
    const discount = { type: 'PERCENT', value: Number(row.amount), presetKey: 'military', internalReason: 'office only' };
    Object.assign(data.inputs, { manualDiscountPreset: 'military', manualDiscountType: 'PERCENT', manualDiscountValue: String(Number(row.amount)), manualDiscountInternalReason: 'office only' });
    data.engineRequest.options.manualDiscount = discount;
    data.result = { manualDiscount: discount, totals: { manualDiscount: discount } };
    data.summary = { manualDiscount: discount }; // the office builder saves a copy here
    const { customerId } = await client(mockStaff);
    const listed = await officeEstimate(customerId, { estimate_data: JSON.stringify(data) });
    const source = await call(`/intakes/estimate-${listed.id}/estimates/${listed.id}/edit-source`);
    expect(source.body.editable).toBe(true);
    expect(JSON.stringify(source.body)).not.toContain('office only');
    delete process.env.GATE_TECH_ESTIMATE_DISCOUNTS;
    expect((await call(`/intakes/estimate-${listed.id}/estimates/${listed.id}/edit-source`)).body.editable).not.toBe(true);
    process.env.GATE_TECH_ESTIMATE_DISCOUNTS = 'true';

    const changed = structuredClone(data);
    changed.inputs.manualDiscountValue = '15';
    for (const spot of [changed.engineRequest.options, changed.result, changed.result.totals, changed.summary]) spot.manualDiscount.value = 15;
    const adjusted = await officeEstimate(customerId, { estimate_data: JSON.stringify(changed) });
    expect((await call(`/intakes/estimate-${adjusted.id}`)).body.readOnly.reason).toBe('The office set this price. Ask them to change it.');
    expect(await call(`/intakes/estimate-${adjusted.id}/estimates/${adjusted.id}`, 'PUT', { expectedEditVersion: await versionOf(adjusted.id), estimateData: quote() }))
      .toMatchObject({ status: 409, body: { code: 'OFFICE_EDITS' } });
  });

  test('offers only the ways the estimate itself can be sent, and says when an earlier try is unknown', async () => {
    const { customerId } = await client(mockStaff);
    const est = await officeEstimate(customerId, { customer_email: null });
    expect((await call(`/intakes/estimate-${est.id}`)).body).toMatchObject({ smsAllowed: true, emailAllowed: false });

    const key = randomUUID();
    const expectedEditVersion = await versionOf(est.id);
    delivered.mockRejectedValueOnce(new Error('connection lost'));
    await send(`estimate-${est.id}`, { expectedEditVersion, idempotencyKey: key }).catch(() => {});
    const data = (await stored(est.id)).estimate_data;
    data.manualSendAttempts = [{ ...(data.manualSendAttempts || [])[0], key, startedAt: new Date().toISOString(), binding: JSON.stringify(['sms', null, expectedEditVersion, null, null]) }];
    delete data.manualSendAttempts[0].result;
    await trx('estimates').where({ id: est.id }).update({ status: 'draft', estimate_data: JSON.stringify(data) });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion, idempotencyKey: key })).rejects.toMatchObject({ status: 409, code: 'SEND_OUTCOME_UNCERTAIN' });
  });

  test('an AI draft flagged for review can be finished, stays flagged, and the office sends it', async () => {
    const data = { ...quote(), estimatorEngine: { lane: 'yellow', laneReasons: ['lot size unsure'], reviewNotes: 'Caller said half an acre.' } };
    const est = await officeEstimate((await client(mockStaff)).customerId, { estimate_data: JSON.stringify(data) });
    const path = `/intakes/estimate-${est.id}/estimates/${est.id}`;
    const saved = await call(path, 'PUT', { expectedEditVersion: await versionOf(est.id), estimateData: quote(2600) });
    expect(saved.status).toBe(200);
    expect(saved.body.editVersion).toBe(await versionOf(est.id));
    expect((await stored(est.id)).estimate_data.estimatorEngine).toMatchObject({ lane: 'yellow', laneReasons: ['lot size unsure'], reviewNotes: 'Caller said half an acre.' });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: saved.body.editVersion })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    expect(mockBell.ringOfficeFirst).toHaveBeenCalledWith(expect.objectContaining({ detailed: ['engine_review'] }));
  });

  test.each(['tech_send_uncertain', 'tech_send_not_sent'])('a text the office took over (%s) is not sent again from the phone', async (code) => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { status: 'send_failed', last_send_error: code });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    expect(delivered).not.toHaveBeenCalled();
  });

  test('an archived customer is off the list', async () => {
    const { customerId } = await client(mockStaff);
    await officeEstimate(customerId);
    await trx('customers').where({ id: customerId }).update({ deleted_at: new Date() });
    expect((await call('/mine')).body).toEqual([]);
  });

  test("a customer's own checkout in progress is not a quote to open", async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { source: 'one_tap_purchase' });
    expect((await call('/mine')).body).toEqual([]);
    expect((await call(`/intakes/estimate-${est.id}`)).status).toBe(404);
  });

  test('a change that makes it one the office sends is held in the technician tool too', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId);
    await trx('tech_estimates').insert({ estimate_id: est.id, technician_id: mockStaff.id, office_first_reasons: '[]', request_fingerprint: 'f' });
    const saved = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), estimateData: quote(2000, ['TERMITE_BAIT']) });
    expect(saved.status).toBe(200);
    expect((await trx('tech_estimates').where({ estimate_id: est.id }).first()).office_first_reasons).toContain('termite');
    const undone = await call(`/intakes/estimate-${est.id}/estimates/${est.id}`, 'PUT', { expectedEditVersion: await versionOf(est.id), estimateData: quote() });
    expect(undone.status).toBe(200);
    expect((await trx('tech_estimates').where({ estimate_id: est.id }).first()).office_first_reasons).toEqual([]);
  });

  test('a one-time choice over $1,000 on the customer page is one the office sends', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { show_one_time_option: true });
    const price = jest.spyOn(require('../routes/estimate-public'), 'oneTimeChoiceAmountForEstimate').mockReturnValue(1200);
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'OFFICE_SENDS' });
    price.mockReturnValue(320);
    expect(await send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).toMatchObject({ sent: true });
    price.mockRestore();
  });

  test('one that ran out is not sent, before the nightly job marks it', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { status: 'sent', expires_at: new Date(Date.now() - 60000) });
    expect((await call(`/intakes/estimate-${est.id}`)).body.readOnly.canSend).toBe(false);
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: await versionOf(est.id) })).rejects.toMatchObject({ code: 'ESTIMATE_NOT_SENDABLE' });
  });

  test('goes only to the phone on the screen', async () => {
    const { customerId, visit } = await client(mockStaff);
    await trx('customers').where({ id: customerId }).update({ phone: '+19415550199' });
    const { id } = (await call(`/intakes/visit-${visit.id}/estimates`, 'POST', { estimateData: quote() })).body;
    const expectedEditVersion = await versionOf(id);
    await expect(send(`visit-${visit.id}`, { expectedEditVersion })).rejects.toMatchObject({ code: 'ESTIMATE_REVIEW_STALE' });
    expect(delivered).not.toHaveBeenCalled();
    expect(await send(`visit-${visit.id}`, { expectedEditVersion, shownPhone: '+19415550199' })).toMatchObject({ sent: true });
  });

  test.each([
    ['services staff picked for a member discount', { inputs: { tierExtensionPick: { ticked: ['pest_control'], unticked: [] } } }],
    ['a credit stored only with the prices', { result: { totals: { serviceSpecificDiscounts: [{ service: 'pest_control', amount: 25 }] } } }],
    ['a termite setup the office waived', { operatorTermiteTerms: { waiveSetup: true } }],
    ['a raise an AI draft carries', { inputs: undefined, engineRequest: undefined, engineInputs: { linePriceOverrides: { pest_control: { amount: 65, perVisit: 65 } } } }],
  ])("%s is the office's price", async (_label, set) => {
    const data = { ...quote(), ...set };
    const est = await officeEstimate((await client(mockStaff)).customerId, { estimate_data: JSON.stringify(data) });
    expect((await call(`/intakes/estimate-${est.id}`)).body.readOnly.reason).toMatch(/office set this price/);
  });

  test('no cost or margin reaches a technician, in a new price or a saved one', async () => {
    const { visit } = await client(mockStaff);
    const scope = `/intakes/visit-${visit.id}`;
    const data = quote(2000, ['PEST', 'LAWN', 'MOSQUITO', 'TREE_SHRUB', 'TERMITE_BAIT']);
    Object.assign(data.engineRequest.profile, { estimatedTurfSf: 4000, estimatedBedAreaSf: 900 });
    const priced = await call(`${scope}/calculate-estimate`, 'POST', data.engineRequest);
    const { id } = (await call(`${scope}/estimates`, 'POST', { estimateData: data })).body;
    const source = await call(`${scope}/estimates/${id}/edit-source`);
    expect([priced.status, source.body.editable]).toEqual([200, true]);
    const found = [];
    const look = (value) => Object.entries(value || {}).forEach(([key, item]) => {
      if (/cost|margin|labor|burden|overhead|wage|profit/i.test(key) && typeof item === 'number') found.push(key);
      if (item && typeof item === 'object') look(item);
    });
    look(priced.body);
    look(source.body);
    expect(found).toEqual([]);
    expect(source.body.result.results.lawnMeta).toBeTruthy();
  });

  test('an accepted estimate can be looked at, not edited or sent', async () => {
    const est = await officeEstimate((await client(mockStaff)).customerId, { status: 'accepted', accepted_at: new Date(), price_locked_at: new Date() });
    const opened = await call(`/intakes/estimate-${est.id}`);
    expect(opened.body.readOnly).toMatchObject({ canSend: false, status: 'accepted' });
    await expect(send(`estimate-${est.id}`, { expectedEditVersion: opened.body.readOnly.editVersion })).rejects.toMatchObject({ code: 'ESTIMATE_NOT_SENDABLE' });
  });
});
