// A plain refusal in the sender's own words ("I don't want these texts", "remove my information from your
// database") works the same as STOP (owner 2026-12-30: "Yes, treat plain refusals like STOP").
//
// A wrong match silences a customer who wanted their texts, so both sides of the phrase are closed lists: the words
// before it must be on LEAD and the words after it on TAIL, and nothing else in the sentence may limit it. Someone
// else's texts, a time of day, a condition, a complaint that ours stopped, or wording we do not know, stays with
// the office. Add to LEAD or TAIL only with a test for the sentence that needs it.

const QUALIFIER = '(?:(?:any|more|all|of|these|those|this|your|the|such|further|future|unwanted|random|constant|spam)\\s+){0,5}';
const TEXTS = `${QUALIFIER}(?:text\\s+messages|texts|messages|sms|msgs|solicitations|spam)`;
const NOT = "(?:do\\s+not|don'?t|no\\s+longer)";
const MY_DETAILS = '(?:me|us|(?:my|this|our)\\s+(?:(?:phone|cell|mobile|contact|personal)\\s+)?(?:number|info|information|name|data))';
const YOUR_LIST = '(?:your|the|this|all)\\s+(?:(?:contact|customer|client|marketing|text|texting|sms|company|computer|of|your)\\s+){0,3}(?:lists?|data\\s?base|systems?|records|contacts|files)';

const phrase = (source) => new RegExp(`\\b${source}\\b`, 'gi');

// The sender refuses, or orders us to stop.
const REFUSALS = [
  phrase(`${NOT}\\s+(?:want|wish|care)\\s+(?:(?:to\\s+)?(?:receive|get|be\\s+(?:receiving|getting|sent)|have)\\s+|(?:you\\s+(?:to\\s+)?)?(?:send|sending)\\s+(?:me|us)\\s+)?${TEXTS}`),
  phrase(`${NOT}\\s+(?:want|wish)\\s+(?:to\\s+be\\s+(?:texted|messaged|contacted)|you\\s+(?:to\\s+)?(?:text|message|contact)(?:ing)?\\s+(?:me|us))`),
  phrase(`(?:${NOT}|never)\\s+send\\s+(?:(?:me|us)\\s+)?${TEXTS}`),
  phrase(`not\\s+interested\\s+in\\s+(?:(?:receiving|getting)\\s+)?${TEXTS}`),
];
const ORDERS = [
  phrase(`(?:stop|quit|cease)\\s+(?:sending\\s+(?:(?:me|us)\\s+)?|with\\s+)?${TEXTS}`),
  phrase('(?:stop|quit|cease)\\s+(?:contacting|bothering|harassing)\\s+(?:me|us)'),
  phrase(`opt\\s+(?:me|us)\\s+out(?:\\s+of\\s+${TEXTS})?`),
  phrase(`opt\\s+out\\s+of\\s+${TEXTS}`),
  phrase('leave\\s+(?:me|us)\\s+alone'),
  phrase('(?:lose|delete|erase|forget)\\s+(?:my|this)\\s+(?:(?:phone|cell|mobile)\\s+)?number'),
  phrase(`(?:remove|delete|erase|take|get)\\s+${MY_DETAILS}\\s+(?:from|off(?:\\s+of)?|out\\s+of)\\s+${YOUR_LIST}`),
];

// Both the clause's words before the phrase and its words after it must be made ONLY of these. No two entries in a
// list may match the same words: a texter controls this input, and two ways to read a word make a long one slow.
const onlyThese = (words) => new RegExp(`^(?:(?:${words.join('|')})(?:\\s+|$))*$`, 'i');
const TAIL_WORDS = [
  '(?:to|at|on)\\s+(?:me|us|(?:this|my|our)\\s+(?:(?:cell|mobile)\\s+)?(?:phone(?:\\s+number)?|number|line))',
  'from\\s+(?:you|y\'?all|waves|anyone|(?:this|your)\\s+(?:number|company|business))',
  'about\\s+(?:pest\\s+control|your\\s+(?:company|business|services?))',
  '(?:or|and|nor)\\s+(?:phone\\s+)?(?:calls?|emails?|voicemails?)',
  '(?:any\\s?more|again|ever|at\\s+all|immediately|asap|permanently|from\\s+now\\s+on)',
  '(?:please|pls|plz|thanks|thank\\s+you|thx|guys|sir|adam)',
];
const REFUSAL_TAIL = onlyThese(TAIL_WORDS);
// "Stop the texts now" is an order; "I don't want texts right now" is for the moment.
const ORDER_TAIL = onlyThese([...TAIL_WORDS, '(?:right\\s+)?now']);

const LEAD = onlyThese([
  '(?:i|we)', '(?:i|we)\\s+(?:already\\s+)?(?:told|asked)\\s+(?:you|y\'?all)(?:\\s+to)?',
  '(?:i|we)\\s+(?:want|need|would\\s+like)(?:\\s+you)?\\s+to', "(?:i|we)'d\\s+like(?:\\s+you)?\\s+to",
  '(?:can|could|would|will)\\s+you', '(?:can|how\\s+do|how\\s+can)\\s+(?:i|we)', 'you\\s+(?:need|have)\\s+to', 'you\\s+must',
  'official\\s+(?:notice|notification)(?:\\s+to)?', 'cancel\\s+(?:all\\s+)?(?:(?:my|our|the)\\s+)?(?:services?|plan|account)',
  '(?:really|just|also|still|honestly|truly|definitely|absolutely|already|clearly|simply|again|and|so|but)',
  '(?:hi|hello|hey|ok|okay|yes|no|enough|sorry|thanks|thank\\s+you|please|pls|plz|adam|waves|guys|sir|team)',
]);

// Anywhere in the sentence, these limit a refusal to a time or a condition, or to one kind of text.
const LIMIT = /\b(?:if|unless|except|when|whenever|while|only|until|till|before|after|during|between|early|late|overnight|today|tomorrow|tonight|weekends?|weekdays?|mornings?|evenings?|afternoons?|nights?|other\s+than|for\s+(?:now|a|an|the|this)|this\s+(?:week|month|year)|at\s+the\s+moment|currently|driving|asleep|sleeping|busy|vacation|meeting|at\s+work|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|\d{1,2}\s*(?::\d\d)?\s*[ap]\.?m)\b/i;
const ONE_KIND = /\b(?:promo\w*|marketing|advertis\w*|ads?|sales?|offers?|deals?|discounts?|coupons?|newsletters?|surveys?|reviews?|referrals?|reminders?|confirmations?|billing|bills?|invoices?|payments?|receipts?|estimates?|quotes?|reports?|appointments?|visits?|kinds?|types?|sorts?|ones?)\b/i;
const STARTS_WITH_A_LIMIT = /^\s*(?:only|just|except|unless|at|on|during|before|after|until|between|i\s+mean|the\s+\w+\s+(?:\w+\s+)?ones|i'?m\s+(?:driving|busy|at|in|on|asleep|sleeping))\b/i;
// "I don't want you to call and delete my number": an earlier "don't" can still govern the order. Facts cannot.
const EARLIER_NO = /\b(?:do\s+not|don'?t|never|not|didn'?t|won'?t|can'?t)\s+(?!(?:live|own|use|have|know|recognize|an?|your|need\s+(?!you\b))\b)/i;
const ASKS_FOR_TEXTS = /\b(?:please|just|only|but|always|instead|can\s+you|you\s+can)\s+(?:text|message)\s+(?:me|us)\b/i;
// "Delete my number and use this one" moves the texts; it does not refuse them.
const MOVES_THE_TEXTS = /\b(?:new\s+(?:number|one|phone|cell)|use\s+(?:this|my|the|\W?\d+)|add\s+(?:my|this|another)|instead|replace|update|change|switch)\b/i;
const QUOTES_OUR_TEXT = /^\s*(?:liked|loved|disliked|laughed\s+at|emphasized|questioned|reacted\b.*?)\s+["\u201c]/i;

function phraseIn(clause, patterns, tail) {
  for (const pattern of patterns) {
    for (const match of clause.matchAll(pattern)) {
      const after = clause.slice(match.index + match[0].length).trim();
      if (LEAD.test(clause.slice(0, match.index)) && tail.test(after)) return match[0];
    }
  }
  return null;
}

function refusalIn(sentence, next) {
  if (LIMIT.test(sentence) || ONE_KIND.test(sentence) || STARTS_WITH_A_LIMIT.test(next || '')) return null;
  let earlier = '';
  for (const raw of sentence.split(/,|\s+(?=(?:and|so|but)\s)/i)) {
    const clause = raw.replace(/\s+/g, ' ').trim();
    const found = phraseIn(clause, REFUSALS, REFUSAL_TAIL)
      || (EARLIER_NO.test(earlier) ? null : phraseIn(clause, ORDERS, ORDER_TAIL));
    if (found) return found;
    earlier += ` ${clause}`;
  }
  return null;
}

/** The words that refuse our texts, or null. */
function matchPlainRefusal(body) {
  const text = String(body || '').replace(/[\u2018\u2019]/g, "'").replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]/gu, ' ').replace(/\s[-\u2013\u2014]+\s|\u2014/g, ', ');
  if ([ASKS_FOR_TEXTS, MOVES_THE_TEXTS, QUOTES_OUR_TEXT].some((pattern) => pattern.test(text))) return null;
  const sentences = text.split(/[.;:!?\n\r]+/).filter((part) => part.trim());
  for (const [index, sentence] of sentences.entries()) {
    const found = refusalIn(sentence, sentences[index + 1]);
    if (found) return found;
  }
  return null;
}

module.exports = { matchPlainRefusal };
