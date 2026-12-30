// A portal release killed the Monday site audit on 2026-12-21 and 2026-12-28 and
// nothing started it again. The Monday cron now looks hourly.
jest.mock('../models/db', () => jest.fn());

const fs = require('fs');
const path = require('path');
const knex = require('knex')({ client: 'pg' });
const db = require('../models/db');
const auditor = require('../services/seo/site-auditor');

const now = new Date('2026-12-28T07:30:00.000Z'); // Monday 2:30 AM ET
let query;

function answerWith(row) {
  db.mockImplementation((table) => {
    const qb = knex(table);
    qb.first = (...cols) => {
      query = qb.select(cols).limit(1).toSQL().toNative();
      return Promise.resolve(row);
    };
    return qb;
  });
}

describe('weekly site audit restart', () => {
  let run;
  beforeEach(() => { run = jest.spyOn(auditor, 'runSiteAudit').mockResolvedValue({ pages: 206 }); });
  afterEach(() => { run.mockRestore(); db.mockReset(); });

  test('starts the audit when this morning has no finished or live run', async () => {
    answerWith(undefined);
    await expect(auditor.runWeeklySiteAuditIfNeeded({ now })).resolves.toEqual({ pages: 206 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  test.each(['completed', 'running'])('does nothing when this morning already has a %s run', async (status) => {
    answerWith({ id: 'a', status });
    await expect(auditor.runWeeklySiteAuditIfNeeded({ now })).resolves.toEqual({ skipped: true, reason: status });
    expect(run).not.toHaveBeenCalled();
  });

  test('counts only this morning, and a running row only while its heartbeat is fresh', async () => {
    answerWith(undefined);
    await auditor.runWeeklySiteAuditIfNeeded({ now });
    expect(query.sql).toContain('"domain" = $1 and "run_date" >= $2 and ("status" = $3 or ("status" = $4 and "updated_at" >= $5))');
    expect(query.bindings.slice(0, 5)).toEqual([
      'wavespestcontrol.com',
      new Date('2026-12-27T19:30:00.000Z'),
      'completed',
      'running',
      new Date('2026-12-28T07:00:00.000Z'),
    ]);
  });

  test('the Monday cron looks again each hour, one instance at a time', () => {
    const src = fs.readFileSync(path.join(__dirname, '../services/scheduler.js'), 'utf8');
    const at = src.indexOf("cron.schedule('30 1-6 * * 1'");
    expect(at).toBeGreaterThan(-1);
    expect(src.slice(at, at + 500)).toContain("runExclusive('site-audit-weekly', () => require('./seo/site-auditor').runWeeklySiteAuditIfNeeded())");
  });
});
