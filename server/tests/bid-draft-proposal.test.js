// The rows "Draft proposal" writes for each service a bid asks for. No price stands without a person.
jest.mock('../models/db', () => jest.fn());
const { serviceRows } = require('../services/bid-desk/draft-proposal');
const { COMMERCIAL_LAWN } = require('../services/pricing-engine/constants');
const read = (over) => ({ turf_sqft: null, building_sqft: null, lot_sqft: null, services: [], ...over });

test('prices a service only from a size the buyer wrote, and always marks it for review', () => {
  const [lawn, pest, trees] = serviceRows(read({ turf_sqft: 30000, services: [{ service: 'lawn' }, { service: 'pest' }, { service: 'tree_shrub' }] }));
  expect(lawn).toMatchObject({ service: 'commercial_lawn', visitsPerYear: COMMERCIAL_LAWN.programVisits, requiresManualReview: true });
  expect(lawn.annual).toBeGreaterThan(0);
  expect(pest).toMatchObject({ service: 'commercial_pest', annual: null, requiresManualReview: true });
  expect(trees).toMatchObject({ service: 'commercial_tree_shrub', annual: null, requiresManualReview: true });
});

test('a visit count that is not ours is kept as asked, with no price', () => {
  expect(serviceRows(read({ turf_sqft: 30000, services: [{ service: 'lawn', visits_per_year: 6 }] }))[0]).toMatchObject({ visitsPerYear: 6, annual: null });
});

test('a service asked for twice is one row', () => {
  expect(serviceRows(read({ services: [{ service: 'pest' }, { service: 'pest' }] }))).toHaveLength(1);
});
