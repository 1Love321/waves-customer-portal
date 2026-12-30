// A plain refusal in the sender's own words ("I don't want these texts", "remove my information from your
// database") works the same as STOP (owner 2026-12-30: "Yes, treat plain refusals like STOP").
//
// A wrong match silences a customer who wanted their texts, so the WHOLE MESSAGE must be made of wording on the
// closed lists here: the refusal, the words around it, and every clause and sentence beside it. A limit, a topic, a
// time, a change of mind, someone else's words or anything we do not know then fails by itself and stays with the
// office. Do not add guards for single words. Add wording to a list only with a test for the message that needs it.

const TEXTS = '(?:(?:any|more|all|of|these|those|this|your|the|such|further|future)\\s+){0,5}(?:text\\s+messages|texts|messages|sms|msgs)';
const NOT = "(?:do\\s+not|don'?t|no\\s+longer)";
const ME = '(?:me|us)';
const NOW = '(?:\\s+(?:right\\s+)?now)?'; // "Stop the texts now" is an order; "I don't want texts now" is for the moment.
const MY_DETAILS = '(?:me|us|(?:my|our)\\s+(?:(?:phone|cell|mobile|contact|personal)\\s+)?(?:number|info|information|name|data))';
const LIST_WORDS = '(?:(?:contact|customer|client|text|texting|sms|company|computer)\\s+){0,3}';
const YOUR_LIST = `(?:(?:all\\s+(?:of\\s+)?)?your\\s+${LIST_WORDS}(?:lists?|data\\s?base|systems?|records|contacts|files)|(?:the|this)\\s+(?:data\\s?base|system))`;

const phrase = (source) => new RegExp(`\\b${source}\\b`, 'gi');

// What the sender wants for themselves.
const WISHES = [
  phrase(`${NOT}\\s+(?:want|wish|care)\\s+(?:(?:to\\s+)?(?:receive|get|be\\s+(?:receiving|getting|sent)|have)\\s+|(?:you\\s+(?:to\\s+)?)?(?:send|sending)\\s+${ME}\\s+)?${TEXTS}`),
  phrase(`${NOT}\\s+(?:want|wish)\\s+(?:to\\s+be\\s+(?:texted|messaged|contacted)|you\\s+(?:to\\s+)?(?:text|message|contact)(?:ing)?\\s+${ME})`),
  phrase(`not\\s+interested\\s+in\\s+(?:(?:receiving|getting)\\s+)?${TEXTS}`),
  phrase(`opt\\s+(?:${ME}\\s+out(?:\\s+of\\s+${TEXTS})?|out\\s+of\\s+${TEXTS})${NOW}`),
];
// What we are told to do. After a bare "I" these describe the sender instead: "I don't send texts".
const ORDERS = [
  phrase(`(?:${NOT}|never)\\s+send\\s+(?:${ME}\\s+)?${TEXTS}`),
  phrase(`(?:stop|quit|cease)\\s+(?:sending\\s+(?:${ME}\\s+)?|with\\s+)?${TEXTS}${NOW}`),
  phrase(`(?:stop|quit|cease)\\s+(?:contacting|bothering|harassing)\\s+${ME}${NOW}`),
  phrase(`leave\\s+${ME}\\s+alone`),
  phrase('(?:lose|delete|erase|forget)\\s+my\\s+(?:(?:phone|cell|mobile)\\s+)?number'),
  phrase(`(?:remove|delete|erase)\\s+${MY_DETAILS}\\s+(?:from|off(?:\\s+of)?|out\\s+of)\\s+${YOUR_LIST}${NOW}`),
  phrase(`(?:take|get)\\s+${MY_DETAILS}\\s+(?:off(?:\\s+of)?|out\\s+of)\\s+${YOUR_LIST}${NOW}`), // "get my number from" looks it up
];
const BARE_I = /\b(?:i|we)\s*$/i;

// Words must be made ONLY of the list's entries. No two entries in a list may match the same words: a texter
// controls this input, and two ways to read a word make a long one slow.
const onlyThese = (words) => new RegExp(`^(?:(?:${words.join('|')})(?:\\s+|$))*$`, 'i');
const TAIL = onlyThese([
  '(?:to|at|on)\\s+(?:me|us|(?:this|my|our)\\s+(?:(?:cell|mobile)\\s+)?(?:phone(?:\\s+number)?|number|line))',
  'from\\s+(?:you|y\'?all|waves|anyone|(?:this|your)\\s+(?:number|company|business))',
  'about\\s+(?:pest\\s+control|your\\s+(?:company|business))',
  '(?:or|and|nor)\\s+(?:phone\\s+)?(?:calls|emails|voicemails)', // "and call" asks for a call
  '(?:any\\s?more|again|ever|at\\s+all|immediately|asap|permanently|from\\s+now\\s+on)',
  '(?:please|pls|plz|thanks|thank\\s+you|thx|guys|sir|adam)',
]);
const LEAD = onlyThese([
  '(?:i|we)', '(?:i|we)\\s+(?:already\\s+)?(?:told|asked)\\s+(?:you|y\'?all)(?:\\s+to)?',
  '(?:i|we)\\s+(?:want|need|would\\s+like)(?:\\s+you)?\\s+to', "(?:i|we)'d\\s+like(?:\\s+you)?\\s+to",
  '(?:can|could|would|will)\\s+you', '(?:can|how\\s+do|how\\s+can)\\s+(?:i|we)', 'you\\s+(?:need|have)\\s+to', 'you\\s+must',
  'official\\s+(?:notice|notification)(?:\\s+to)?', 'cancel\\s+(?:all\\s+)?(?:(?:my|our|the)\\s+)?(?:services?|plan|account)',
  '(?:really|just|also|still|honestly|truly|definitely|absolutely|already|clearly|simply|again|and|so|but)',
  '(?:hi|hello|hey|ok|okay|yes|no|enough|sorry|thanks|thank\\s+you|please|pls|plz|adam|waves|guys|sir|team)',
]);

// Why someone refuses. Facts about them that limit nothing.
const REASON = new RegExp(`^(?:(?:and|so|but|ok|okay)\\s+)?(?:${[
  "(?:i|we)(?:\\s+have|'ve)?\\s+(?:already\\s+)?(?:moved(?:\\s+(?:away|out))?|sold\\s+(?:the|our|my)\\s+(?:house|home|property))",
  `(?:i|we)\\s+${NOT}\\s+live\\s+(?:there|here|in\\s+\\w+(?:\\s+\\w+)?)(?:\\s+any\\s?more)?`,
  "i(?:\\s+a|')m\\s+not\\s+(?:a|your)\\s+customer(?:\\s+any\\s?more)?",
  'you\\s+(?:need|have)\\s+to\\s+(?:speak|talk)\\s+(?:with|to)\\s+\\w+',
  'my\\s+(?:husband|wife|partner)',
].join('|')})$`, 'i');

function phraseIn(clause, patterns, leadFits) {
  for (const pattern of patterns) {
    for (const match of clause.matchAll(pattern)) {
      const after = clause.slice(match.index + match[0].length).trim();
      if (leadFits(clause.slice(0, match.index)) && TAIL.test(after)) return match[0];
    }
  }
  return null;
}

const refusalIn = (clause) => phraseIn(clause, WISHES, (lead) => LEAD.test(lead))
  || phraseIn(clause, ORDERS, (lead) => LEAD.test(lead) && !BARE_I.test(lead));
const isKnownWording = (clause) => LEAD.test(clause) || TAIL.test(clause) || REASON.test(clause);

/** The words that refuse our texts, or null. */
function matchPlainRefusal(body) {
  const text = String(body || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu, ' ')
    .replace(/\s+/g, ' '); // A line break ends nothing: the limit can be on the next line.
  if (/\?\s*(?:no|nope|nah)\b/i.test(text)) return null; // "Stop texts? No"
  let refusal = null;
  for (const part of text.split(/[.!?,:;\u2014]|\s[-\u2013]+\s|\s(?=(?:and|so|but)\s)/i)) {
    const clause = part.trim();
    const found = refusalIn(clause);
    if (!found && !isKnownWording(clause)) return null;
    refusal = refusal || found;
  }
  return refusal;
}

module.exports = { matchPlainRefusal };
