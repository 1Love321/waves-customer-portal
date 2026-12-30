// The Rebates list on a real database, in a transaction that is rolled back. Every program, page and email is made up.
const SKIP = !process.env.DATABASE_URL;
const d = SKIP ? describe.skip : describe;
jest.setTimeout(60000);

jest.mock('../services/admin-alert-compose', () => ({ ...jest.requireActual('../services/admin-alert-compose'), raiseAdminAlert: jest.fn(async () => ({})) }));

d('the Rebates list', () => {
  const NOW = new Date('2026-12-30T22:00:00Z');
  const ROLLBACK = new Error('rollback');
  let db; let rebates; let sources;

  beforeAll(() => {
    db = require('../models/db');
    rebates = require('../services/price-scan/rebates');
    sources = require('../services/price-scan/rebate-sources');
  });
  afterAll(() => db.destroy());

  const seeded = (row, fn) => expect(db.transaction(async (trx) => {
    await trx('rebate_money').del();
    await trx('rebate_programs').del();
    const [program] = await trx('rebate_programs').insert({ slug: 'zorvex', name: 'Zorvex Rewards', benefit: '5% back', opens_on: '2026-10-01', closes_on: '2027-01-15', ...row }).returning('*');
    const list = (now = NOW) => rebates.loadRebates({ conn: trx, now });
    const one = async (now) => (await list(now)).programs[0];
    const decide = (body, now = NOW) => rebates.decide(program.id, body, { conn: trx, by: 'Owner', now });
    await fn({ trx, program, list, one, decide });
    throw ROLLBACK;
  })).rejects.toBe(ROLLBACK);

  test('a deadline within 30 days is something to do now; a yearly one comes back a year later as a guess', () => seeded({}, async ({ one }) => {
    expect(await one()).toMatchObject({ group: 'now', closesOn: '2027-01-15', expected: false });
    expect(await one(new Date('2026-11-01T17:00:00Z'))).toMatchObject({ group: 'open' });
    expect(await one(new Date('2027-01-16T17:00:00Z'))).toMatchObject({ group: 'later', opensOn: '2027-10-01', closesOn: '2028-01-15', expected: true });
    expect(await one(new Date('2027-09-20T17:00:00Z'))).toMatchObject({ group: 'now' });
  }));

  test('a one-time program goes away when it ends', () => seeded({ yearly: false }, async ({ list }) => {
    expect((await list(new Date('2027-01-16T17:00:00Z'))).programs).toEqual([]);
  }));

  test('joining or skipping holds for this window only', () => seeded({}, async ({ one, decide }) => {
    await decide({ action: 'skipped' });
    expect(await one()).toMatchObject({ group: 'skipped' });
    await decide({ action: 'joined' });
    expect(await one()).toMatchObject({ group: 'joined', status: 'joined' });
    expect(await one(new Date('2027-10-05T17:00:00Z'))).toMatchObject({ status: 'new', group: 'open' });
  }));

  test('money owed is not money paid; a second tap on Paid adds nothing; undo takes it back', () => seeded({}, async ({ list, one, decide, trx }) => {
    await decide({ action: 'owed', amount: '40.10', on: '2027-02-15' });
    await decide({ action: 'owed', amount: '64.5', on: '2027-02-15' }); // corrected, not added
    expect(await one()).toMatchObject({ group: 'owed', owed: 64.5, claimBy: '2027-02-15' });
    expect((await list()).paid).toEqual([]);
    await decide({ action: 'claimed' });
    expect(await one()).toMatchObject({ claimed: true });
    await decide({ action: 'paid', amount: 64.5, on: '2026-12-30' });
    await expect(decide({ action: 'paid', amount: 64.5, on: '2026-12-30' })).rejects.toMatchObject({ status: 400 });
    const { paid } = await list();
    expect(paid).toEqual([expect.objectContaining({ name: 'Zorvex Rewards', amount: 64.5, paidOn: '2026-12-30' })]);
    expect(await rebates.removePaid(paid[0].id, { conn: trx })).toBe(true);
    expect((await list()).paid).toEqual([]);
  }));

  test('refuses an amount or a date that cannot be right', () => seeded({}, async ({ decide }) => {
    for (const body of [{ action: 'owed', amount: 0 }, { action: 'owed', amount: 'x' }, { action: 'paid', amount: 5 }, { action: 'paid', amount: 5, on: '2027-01-02' }, { action: 'constructor' }, { action: 'claimed' }]) {
      await expect(decide(body)).rejects.toMatchObject({ status: 400 });
    }
  }));

  test('only a percent rebate that is joined and open changes what a price comes to', () => {
    const program = { group: 'joined', name: 'Zorvex Early', store: 'Zorvex Store', percentBack: 3 };
    expect(rebates.afterRebate({ store: 'zorvex store', price: 100 }, [program])).toEqual({ name: 'Zorvex Early', off: 3 });
    for (const other of [{ ...program, group: 'open' }, { ...program, store: 'Else' }, { ...program, percentBack: null }]) {
      expect(rebates.afterRebate({ store: 'Zorvex Store', price: 100 }, [other])).toBeNull();
    }
  });

  const html = (body, status = 200) => async () => new Response(body, { status, headers: { 'content-type': 'text/html' } });
  const refresh = (trx, fetchImpl, now = NOW) => { const raise = require('../services/admin-alert-compose').raiseAdminAlert; raise.mockClear(); return sources.refreshRebates({ conn: trx, now, fetchImpl }).then((result) => ({ result, raise })); };

  test('a page with new dates near the expected ones replaces the guess, once a month', () => seeded({ url: 'https://zorvex.example', expected: true, opens_on: '2027-02-01', closes_on: '2027-04-30' }, async ({ trx, one }) => {
    const { result } = await refresh(trx, html('<p>Order by</p><p>February 9, 2027 - May 7, 2027</p><p>June 1, 2027 - June 30, 2027</p>'));
    expect(result.pages).toEqual({ pages: 1, failed: 0 });
    expect(await one()).toMatchObject({ opensOn: '2027-02-09', closesOn: '2027-05-07', expected: false, confirmed: true });
    expect((await refresh(trx, html('')))).toMatchObject({ result: { pages: { pages: 0 } } });
  }));

  test('two windows that both fit, or a page that is refused, change no date; the refused page is named', () => seeded({ url: 'https://zorvex.example', expected: true, opens_on: '2027-02-01', closes_on: '2027-04-30' }, async ({ trx, one, list }) => {
    await refresh(trx, html('<p>February 9, 2027 - May 7, 2027</p><p>February 1, 2027 - April 20, 2027</p>'));
    expect(await one()).toMatchObject({ opensOn: '2027-02-01', expected: true });
    await refresh(trx, html('no', 403), new Date('2027-01-04T13:00:00Z'));
    expect(await one()).toMatchObject({ opensOn: '2027-02-01', expected: true });
    expect((await list()).notRead).toEqual(['Zorvex Rewards']);
  }));

  const email = (trx, extra) => trx('emails').insert({
    gmail_id: `zorvex-${Math.random()}`, gmail_thread_id: 'zorvex', from_address: 'news@pctonline.com', from_name: 'PCT', subject: 'Zorvex fall rebate', body_text: 'Zorvexone SC: $10 back. Offer ends January 20, 2027.',
    received_at: new Date('2026-12-29T15:00:00Z'), authentication_results: 'mx.google.com; dkim=pass header.i=@pctonline.com header.d=pctonline.com; spf=pass smtp.mailfrom=pctonline.com; dmarc=pass header.from=pctonline.com', ...extra,
  });

  test('a rebate email that names something we carry becomes a line, once; other mail does not', () => seeded({}, async ({ trx, list }) => {
    await trx('products_catalog').insert({ name: 'Zorvexone SC', category: 'Insecticide', active: true });
    await email(trx, {});
    await email(trx, { subject: 'Zorvex news' });
    await email(trx, { subject: 'Other rebate', body_text: 'Something we never buy' });
    await email(trx, { subject: 'Forged rebate', authentication_results: 'mx.google.com; dkim=fail; spf=fail' });
    await refresh(trx, html(''));
    await refresh(trx, html(''));
    const found = (await list()).programs.filter(({ name }) => name !== 'Zorvex Rewards');
    expect(found).toEqual([expect.objectContaining({ name: 'Zorvex fall rebate', closesOn: '2027-01-20', products: ['Zorvexone SC'], group: 'now' })]);
  }));

  test('one bell for what is due, and none when nothing is', () => seeded({ step: 'Register' }, async ({ trx, decide }) => {
    const { raise } = await refresh(trx, html(''));
    expect(raise).toHaveBeenCalledTimes(1);
    const [, spec, opts] = [...raise.mock.calls[0]];
    expect(spec).toMatchObject({ action: 'look at 1 rebate', why: 'Zorvex Rewards: register, ends 1/15.' });
    const again = await refresh(trx, html(''));
    expect(again.raise.mock.calls[0][2].dedupeKey).toBe(opts.dedupeKey);
    await decide({ action: 'joined' });
    expect((await refresh(trx, html(''))).raise).not.toHaveBeenCalled();
  }));
});
