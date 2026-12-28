'use strict';

/**
 * A command that had no signal and came later (GATE_GLASSES_LATE_COMMANDS, off). The iPhone keeps the words with the time
 * and the visit of the moment he said them, and sends them once there is signal. They may run only when they still mean
 * the same: the same day in Florida, no call for help or its end, no "undo", no message to somebody, and no word that points
 * at the moment he said it ("next", "now", "20 minutes"), or at the place when no visit was open. Else nothing runs and he
 * hears his own words again, to say them once more.
 * Whatever does run still makes a card that is read back and needs its own two presses.
 */
const { etDateString, formatETDay, formatETTime } = require('../utils/datetime-et');
const { readSos } = require('./glasses-sos');

const LONGEST_REPEATED = 200;

const MOMENT_WORDS = [
  /\b(?:now|later|soon|ago|currently|current|immediately|right away|asap|yet|remaining|left)\b/i,
  // "next Tuesday" and "last month" mean the same all day; "next" and "last" alone move with the route.
  /\b(?:next|last|previous|following|upcoming)\b(?! (?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|week|weekend|month|year)\b)/i,
  // Any length of time, whatever stands before it: "in 30 seconds", "ten minutes away", "in a bit".
  /\b(?:sec(?:ond)?s?|min(?:ute)?s?|h(?:ou)?rs?|moments?|momentarily|shortly|a (?:bit|while|sec)|eta)\b/i,
  // Taking something back means the last thing he did then.
  /\bundo\b|\btake (?:it|that) back\b|\b(?:don['’]?t|do not) send\b/i,
  // A message to somebody is for the moment he said it: he says it again.
  /\b(?:text|tell|message|notify|inform|let (?:[\w'-]+ ){1,4}know)\b/i,
  /\b(?:on my way|on the way|heading|leaving|arriv(?:e|es|ing)|running (?:late|behind|early)|almost|about to)\b/i,
];
const PLACE_WORDS = [
  /\b(?:here|there|he|she|him|her|hers|his|they|them|their|theirs)\b/i,
  /\b(?:this|that|the|my) (?:\w+ )?(?:visit|stop|job|service|appointment|customer|client|house|home|property|yard|lawn|place|address|one|photo|picture)\b/i,
];

/** True when the words mean now what they meant at `at`, or when they are from now (no `at`). */
function stillMeansTheSame({ words, visitId, at }) {
  if (!at) return true;
  if (etDateString(new Date(at)) !== etDateString() || readSos(words)) return false;
  return ![...MOMENT_WORDS, ...(visitId ? [] : PLACE_WORDS)].some((pattern) => pattern.test(words));
}

const since = (at) => `${etDateString(new Date(at)) === etDateString() ? '' : `${formatETDay(new Date(at))}, `}${formatETTime(new Date(at))}`;

/** Said before the answer of a late command, so he knows which one it is. */
const fromEarlier = (at, say) => (at ? `From ${since(at)}, with no signal. ${say}` : say);

/** Said when it did not run. Long words are not read back, and never cut. */
function sayAgain({ words, at }) {
  const what = words.length > LONGEST_REPEATED ? `From ${since(at)}, with no signal. Nothing was done with that command.`
    : `From ${since(at)}, with no signal. You said: ${words.replace(/[.!?\s]*$/, '.')} Nothing was done.`;
  return `${what} Say it again if you still want it.`;
}

module.exports = { stillMeansTheSame, fromEarlier, sayAgain };
