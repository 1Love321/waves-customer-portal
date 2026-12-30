// "Draft proposal" on a bid (bid-desk/draft-proposal.js) through PostgreSQL. The AI and the mailbox are stubbed. Every
// write runs in a transaction that is rolled back. Synthetic names only. Skips without DATABASE_URL.
let mockTrx = null;
jest.mock('../models/db', () => {
  const db = (...args) => mockTrx(...args);
  for (const name of ['raw', 'transaction', 'queryBuilder', 'ref']) db[name] = (...args) => mockTrx[name](...args);
  for (const name of ['schema', 'fn']) Object.defineProperty(db, name, { get: () => mockTrx[name] });
  return db;
});
jest.mock('../services/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const mockDispatch = jest.fn();
jest.mock('../services/llm/call', () => ({ ...jest.requireActual('../services/llm/call'), dispatchWithFallback: (...args) => mockDispatch(...args) }));

const knex = require('knex');
const { randomUUID } = require('crypto');
const { PDFDocument } = require('pdf-lib');
const { draftProposal } = require('../services/bid-desk/draft-proposal');
const { deriveProposalDraft } = require('../services/estimate-proposal-generate');
const { estimateDataHasQuoteRequirement } = require('../services/estimate-delivery-options');

const SKIP = !process.env.DATABASE_URL;
const describeDb = SKIP ? describe.skip : describe;
jest.setTimeout(60000);

const READ = {
  summary: 'Lawn treatment for a 40-home community.', client_name: 'Sample Lakes HOA', property_address: '100 Sample Way, Sampletown, FL 34200',
  homes: 40, buildings: null, turf_sqft: 30000, building_sqft: null, lot_sqft: null,
  services: [{ service: 'lawn', visits_per_year: null }, { service: 'pest', visits_per_year: 4 }], other_work: ['Termite pre-treatment'], not_our_work: ['Mowing'],
  asks: [{ ask: 'Send proof of insurance.', quote: 'Vendor shall furnish a certificate of insurance.', where: 'rfp.pdf, page 2' }],
  open_questions: ['Who gives gate access?'],
};
const pdfOf = async (pages) => { const doc = await PDFDocument.create(); for (let i = 0; i < pages; i += 1) doc.addPage(); return Buffer.from(await doc.save()); };

describeDb('draft proposal from a bid (PostgreSQL)', () => {
  let database;
  beforeAll(() => { database = knex({ client: 'pg', connection: process.env.DATABASE_URL, pool: { min: 0, max: 2 } }); });
  beforeEach(async () => { mockTrx = await database.transaction(); mockDispatch.mockReset().mockResolvedValue({ ok: true, json: READ }); });
  afterEach(() => mockTrx.rollback());
  afterAll(() => database.destroy());

  const makeBid = async (files = [], over = {}) => {
    const [bid] = await mockTrx('bid_opportunities').insert({ source: 'manual', status: 'bid', project_title: 'Sample Lakes', ...over }).returning('*');
    const [email] = await mockTrx('emails').insert({ gmail_id: randomUUID(), gmail_thread_id: randomUUID(), from_address: 'buyer@example.com', subject: 'RFP', body_text: 'Please bid.', received_at: new Date() }).returning('*');
    await mockTrx('bid_opportunity_emails').insert({ bid_id: bid.id, email_id: email.id, kind: 'invite', received_at: new Date() });
    for (const name of files) await mockTrx('email_attachments').insert({ email_id: email.id, filename: name, mime_type: name.endsWith('.pdf') ? 'application/pdf' : 'application/msword', size_bytes: 1000, gmail_attachment_id: name });
    return bid;
  };
  const reload = (bid) => mockTrx('bid_opportunities').where({ id: bid.id }).first();

  test('leaves a linked draft that cannot be sent, rough prices only, and the asks on the checklist', async () => {
    const bid = await makeBid(['rfp.pdf']);
    const { estimateId, message } = await draftProposal(bid.id, { getAttachment: () => pdfOf(3) });
    expect(message).toBe('Draft made. 1 line added to the checklist.');
    expect((await reload(bid)).estimate_id).toBe(estimateId);

    const estimate = await mockTrx('estimates').where({ id: estimateId }).first();
    expect(estimate).toMatchObject({ status: 'draft', category: 'COMMERCIAL', customer_name: 'Sample Lakes HOA', customer_id: null, monthly_total: null, annual_total: null, onetime_total: null, notes: null, sent_at: null });
    expect(estimateDataHasQuoteRequirement(estimate.estimate_data)).toBe(true);
    const draft = await deriveProposalDraft(estimate, { database: mockTrx });
    // One line per service asked for, every price left for a person to type.
    expect(draft.monthlyLines.map(({ family, unitPrice, needsPrice }) => ({ family, unitPrice, needsPrice }))).toEqual([
      { family: 'lawn', unitPrice: null, needsPrice: true }, { family: 'pest', unitPrice: null, needsPrice: true },
    ]);
    expect(draft.monthlyLines[1].description).toContain('4 applications per year');
    expect(draft.warnings.join(' ')).toMatch(/rough number/);
    expect(JSON.stringify(draft)).not.toContain('40-home community'); // the AI's words stay on the staff card

    const card = (typeof estimate.estimate_data === 'string' ? JSON.parse(estimate.estimate_data) : estimate.estimate_data).commercialProspect;
    expect(card.openQuestions).toEqual(['Also asked for. Add it by hand: Termite pre-treatment.', 'They also ask for work we do not do: Mowing.', 'Who gives gate access?']);

    const [line] = await mockTrx('bid_checklist_items').where({ bid_id: bid.id });
    expect(line).toMatchObject({ label: 'Send proof of insurance.', section: 'custom', source_text: 'Vendor shall furnish a certificate of insurance. (rfp.pdf, page 2)' });
    expect(mockDispatch.mock.calls[0][1].documents).toHaveLength(1);
    expect(mockDispatch.mock.calls[0][1].text).toContain('File 1: rfp.pdf');
  });

  test('names every file it did not read', async () => {
    const bid = await makeBid(['long.pdf', 'scope.doc', 'broken.pdf']);
    const { message } = await draftProposal(bid.id, { getAttachment: (_, id) => (id === 'long.pdf' ? pdfOf(101) : Buffer.from('not a pdf')) });
    expect(message).toContain('Not read, open by hand: broken.pdf, long.pdf, scope.doc.');
    expect(mockDispatch.mock.calls[0][1].documents).toEqual([]);
  });

  test('says how many asks did not fit', async () => {
    mockDispatch.mockResolvedValue({ ok: true, json: { ...READ, asks: Array.from({ length: 63 }, (_, n) => ({ ...READ.asks[0], ask: `Ask ${n}` })) } });
    const bid = await makeBid();
    expect((await draftProposal(bid.id)).message).toBe('Draft made. 60 lines added to the checklist. 3 more did not fit. Read the files for the rest.');
  });

  test('says when an email was not read in full', async () => {
    const bid = await makeBid();
    const linked = mockTrx('bid_opportunity_emails').where({ bid_id: bid.id }).select('email_id');
    await mockTrx('emails').whereIn('id', linked).update({ body_text: 'a'.repeat(20001) });
    expect((await draftProposal(bid.id)).message).toContain('1 email not read in full. Read by hand.');
  });

  test('reads an email that came only as a web page', async () => {
    const bid = await makeBid();
    const linked = mockTrx('bid_opportunity_emails').where({ bid_id: bid.id }).select('email_id');
    await mockTrx('emails').whereIn('id', linked).update({ body_text: null, body_html: '<p>Send three <b>references</b></p>' });
    await draftProposal(bid.id);
    expect(mockDispatch.mock.calls[0][1].text).toMatch(/Send three\s+references/);
    expect(mockDispatch.mock.calls[0][1].text).not.toContain('<b>');
  });

  test('pays for no second read, and none before the bid is marked Bid', async () => {
    const linked = await makeBid();
    await draftProposal(linked.id);
    await expect(draftProposal(linked.id)).rejects.toMatchObject({ status: 409 });
    const undecided = await makeBid([], { status: 'new' });
    await expect(draftProposal(undecided.id)).rejects.toMatchObject({ status: 409 });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  test('a failed read leaves nothing behind', async () => {
    mockDispatch.mockResolvedValue({ ok: false });
    const bid = await makeBid();
    await expect(draftProposal(bid.id)).rejects.toMatchObject({ status: 502, expose: true });
    expect((await reload(bid)).estimate_id).toBeNull();
    expect(await mockTrx('bid_checklist_items').where({ bid_id: bid.id })).toEqual([]);
  });
});
