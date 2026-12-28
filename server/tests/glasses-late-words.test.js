/** Which commands said with no signal may still run later (services/glasses-late-words.js). */
const { stillMeansTheSame, sayAgain, fromEarlier } = require('../services/glasses-late-words');

const VISIT = '11111111-1111-4111-8111-111111111111';
const NOON = new Date('2026-12-28T17:00:00Z'); // 12:00 PM in Florida
const at = (clock) => Date.parse(`2026-12-28T${clock}-05:00`);
beforeEach(() => jest.useFakeTimers({ now: NOON, doNotFake: ['nextTick'] }));
afterEach(() => jest.useRealTimers());

test.each([
  'Move Ada Example to tomorrow at three', 'Finish this visit. I used three ounces of Fixol', 'Book Ada for next Tuesday', 'What did we do last month?',
  'Add a house note, the gate sticks', 'Does it rain today?', 'She wants the front yard done first',
])('with the visit he was at, the same day: "%s" runs', (words) => {
  expect(stillMeansTheSame({ words, visitId: VISIT, at: at('09:14:00') })).toBe(true);
});

test.each([
  "What's my next stop?", 'Skip the last one', 'Go back to the previous customer', 'Move it to later', 'Call me now', 'Book Ada in 20 minutes', 'Start in half an hour',
  'Tell Ada I will be there in about ten minutes', "Tell Ada I'm on my way", 'Text Ada that I am running late', 'How many stops are left?', 'Who called an hour ago?',
  'Text Ada Example I will arrive in 30 seconds', 'Ada Example, ten minutes away', 'Start in a bit', 'Text Ada Example the gate was open', 'Let Ada Example know we came', 'Tell the office to order Fixol', 'SOS', 'Cancel the SOS', 'Undo', 'Take that back', "Don't send it",
])('"%s" does not run later, also with a visit', (words) => {
  expect(stillMeansTheSame({ words, visitId: VISIT, at: at('09:14:00') })).toBe(false);
});

test.each(['Finish this visit', 'Put a note on the house', 'Text her the report', 'I am done here', 'Add it for that customer', 'Label the last photo'])('with no visit open, "%s" does not run later', (words) => {
  expect(stillMeansTheSame({ words, at: at('09:14:00') })).toBe(false);
});

test('a day later nothing runs, whatever he said: midnight in Florida counts, not in London', () => {
  const words = 'Move Ada Example to Friday';
  expect(stillMeansTheSame({ words, visitId: VISIT, at: at('00:01:00') })).toBe(true);
  expect(stillMeansTheSame({ words, visitId: VISIT, at: Date.parse('2026-12-28T04:59:00Z') })).toBe(false);
});

test('he hears when he said it, and his words in full or not at all', () => {
  expect(sayAgain({ words: "What's my next stop?", at: at('09:14:00') })).toBe("From 9:14 AM, with no signal. You said: What's my next stop. Nothing was done. Say it again if you still want it.");
  expect(sayAgain({ words: 'word '.repeat(60), at: at('09:14:00') })).toBe('From 9:14 AM, with no signal. Nothing was done with that command. Say it again if you still want it.');
  expect(fromEarlier(at('09:14:00') - 24 * 60 * 60 * 1000, 'Done.')).toBe('From Sunday, 9:14 AM, with no signal. Done.');
});
