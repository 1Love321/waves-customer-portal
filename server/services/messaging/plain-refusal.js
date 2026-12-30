// A plain refusal in the sender's own words ("I don't want these texts", "remove my information from your
// database") works the same as STOP (owner 2026-12-30: "Yes, treat plain refusals like STOP").
//
// A wrong match silences a customer who wanted their texts, so a phrase counts only when the sender refuses for
// THEMSELVES and for good. It does not count when it is about someone else ("don't send texts to my wife"), a time
// of day ("I don't want texts at night"), a condition ("if you don't want texts"), a complaint that ours stopped
// ("why did you stop sending me texts"), or when the message also asks us to text. Those stay with the office.

const QUALIFIER = '(?:(?:any|more|all|of|these|those|this|your|the|such|further|future|kind|type|sort|unwanted|random|constant|spam|marketing|promotional|advertising|automated|sales)\\s+){0,5}';
const TEXTS = `${QUALIFIER}(?:text\\s+messages|texts|messages|sms|msgs|solicitations|spam)`;
const NOT = "(?:do\\s+not|don'?t|no\\s+longer)";
const MY_DETAILS = '(?:me|us|(?:my|this|our)\\s+(?:(?:phone|cell|mobile|contact|personal)\\s+)?(?:number|info|information|name|data))';
const YOUR_LIST = '(?:your|the|this|all)\\s+(?:(?:contact|customer|client|marketing|text|texting|sms|company|computer|of|your)\\s+){0,3}(?:lists?|data\\s?base|systems?|records|contacts|files)';

const phrase = (source) => new RegExp(`\\b${source}\\b`, 'gi');

// "don't ..." needs the sender as its subject; "stop ..." and "remove ..." are orders to us.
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

// What may follow in the same clause. Anything else narrows the refusal, so it is not one.
const TAIL = /^(?:$|(?:to|at|on)\s+(?:me|us|this|my)\b|from\s+(?:you|your|waves|y'?all|this|anyone)\b|about\s+(?:pests?|bugs?|lawns?|mosquito(?:e?s)?|termites?|your|this|services?|sales|offers|promotions)\b|(?:or|and|nor)\s+(?:(?:phone\s+)?calls?|emails?|voicemails?)\b|(?:any\s?more|again|ever|please|pls|plz|thanks|thank\s+you|thx|now|right\s+now|at\s+all|immediately|asap|permanently|from\s+now\s+on|because|since)\b)/i;
const NARROWED = /\b(?:at\s+night|before|after|until|till|during|while|early|late|overnight|between|except|unless|other\s+than|today|tomorrow|tonight|on\s+(?:sun|mon|tues|wednes|thurs|fri|satur|week)\w*|in\s+the\s+(?:morning|middle|evening|afternoon)|(?:my|our)\s+(?!number\b|phone\b|cell\b|mobile\b)\w+|the\s+(?:tenants?|renters?|office|owner|manager)|him|her|them)\b/i;

const FIRST_PERSON_JUST_BEFORE = /\b(?:i|we)(?:\s+(?:really|just|also|still|honestly|truly|definitely|absolutely|already|clearly|simply))*\s*$/i;
const ASKED_US_JUST_BEFORE = /\b(?:told|asked|telling|asking)\s+(?:you|you\s+guys|y'?all)(?:\s+please)?\s*$/i;
const OTHER_SUBJECT = /\b(?:you|they|he|she|people|customers?|who|that|my|did|does)\b/i;
const NOT_A_REFUSAL = /\b(?:if|unless|why|whether|did(?:n'?t)?\s+you|have\s+you|has|not\s+saying|(?:did\s+not|didn'?t|never)\s+(?:say|said|ask|asked|mean|meant)|(?:reply|text|send)\s+\W?\w+\W?\s+to)\b/i;
const NEGATED_JUST_BEFORE = /\b(?:do\s+not|don'?t|never|not|didn'?t|won'?t|can'?t)(?:\s+\w+)?\s*$/i;
const ASKS_FOR_TEXTS = /\b(?:please|just|only|but|always|instead|can\s+you|you\s+can)\s+(?:text|message)\s+(?:me|us)\b/i;

function refusesForSelf(before) {
  if (NOT_A_REFUSAL.test(before)) return false;
  return FIRST_PERSON_JUST_BEFORE.test(before) || ASKED_US_JUST_BEFORE.test(before) || !OTHER_SUBJECT.test(before);
}

const ordersUs = (before) => !NOT_A_REFUSAL.test(before) && !NEGATED_JUST_BEFORE.test(before);

function phraseIn(clause, patterns, allowedBefore) {
  for (const pattern of patterns) {
    for (const match of clause.matchAll(pattern)) {
      const tail = clause.slice(match.index + match[0].length).trim();
      if (allowedBefore(clause.slice(0, match.index)) && TAIL.test(tail) && !NARROWED.test(tail)) return match[0];
    }
  }
  return null;
}

/** The words that refuse our texts, or null. */
function matchPlainRefusal(body) {
  const text = String(body || '').replace(/[\u2018\u2019]/g, "'");
  if (ASKS_FOR_TEXTS.test(text)) return null;
  for (const raw of text.split(/[,.;:!?\n\r]+/)) {
    const clause = raw.replace(/\s+/g, ' ').trim();
    const found = phraseIn(clause, REFUSALS, refusesForSelf) || phraseIn(clause, ORDERS, ordersUs);
    if (found) return found;
  }
  return null;
}

module.exports = { matchPlainRefusal };
