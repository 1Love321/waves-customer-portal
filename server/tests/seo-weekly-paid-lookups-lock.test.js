'use strict';

// The two weekly paid search lookups run under a job lock, so two servers alive during a deploy never both buy them.
const fs = require('fs');
const path = require('path');
const { scanRegisteredCronJobs } = require('../utils/registered-cron-jobs');

const source = fs.readFileSync(path.join(__dirname, '../services/scheduler.js'), 'utf8');

test('the weekly rank and AI Overview lookups are locked jobs, and nothing in the scheduler starts them without the lock', () => {
  const { exact } = scanRegisteredCronJobs();
  expect([...exact]).toEqual(expect.arrayContaining(['seo-rank-tracking', 'ai-overview-tracking']));
  const starts = source.split('\n').filter((line) => /\.(trackRanks|trackDaily)\(/.test(line));
  expect(starts).toHaveLength(2);
  for (const line of starts) expect(line).toContain('runExclusive(');
});
