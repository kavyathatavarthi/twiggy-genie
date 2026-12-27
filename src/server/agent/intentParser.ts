import { normalizeAllergen, normalizeCity } from '../utils/normalize.js';

export type IntentKind =
  | 'CONFIRM_ORDER'
  | 'AMBIGUOUS_AFFIRM'
  | 'DECLINE_ORDER'
  | 'TRACK_ORDER'
  | 'CANCEL_ORDER'
  | 'VIEW_CART'
  | 'CLEAR_CART'
  | 'MODIFY_QUANTITY'
  | 'SWAP_SPICE'
  | 'REMOVE_ITEM'
  | 'REORDER_USUAL'
  | 'WEATHER_SUGGESTION'
  | 'ORDER_REQUEST'
  | 'CLARIFY_NEEDED';

export interface ParsedIntent {
  kind: IntentKind;
  quantity?: number;
  maxBudget?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  cuisine?: string;
  city?: string;
  dietHint?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergenHints: string[];
  dishQuery?: string;
  restaurantNameHint?: string;
  orderId?: string;
  isTimeOfDayHint?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  weatherHint?: 'rainy' | 'hot' | 'cool';
  isReauthAffirm?: boolean;
}

const CUISINE_KEYWORDS: Array<{ keyword: RegExp; cuisine: string }> = [
  { keyword: /\bsouth\s+indian\b|\bdosa\b|\bidli\b|\buttapam\b|\bsambar\b|\bvada\b/i, cuisine: 'South Indian' },
  { keyword: /\bnorth\s+indian\b|\bpaneer\b|\bdal\b|\bnaan\b|\broti\b|\bbutter\s+chicken\b|\btikka\b/i, cuisine: 'North Indian' },
  { keyword: /\bchinese\b|\bnoodles\b|\bfried\s+rice\b|\bmanchurian\b|\bmomos?\b|\bhakka\b/i, cuisine: 'Chinese' },
  { keyword: /\bbiryani\b|\bpulao\b/i, cuisine: 'Biryani' },
  { keyword: /\bdessert\b|\bsweet\b|\bgulab\s+jamun\b|\bice\s+cream\b|\bcake\b|\bkheer\b|\bhalwa\b|\bbrownie\b/i, cuisine: 'Desserts' },
  { keyword: /\bhealthy\b|\bsalad\b|\bbowl\b|\blight\b|\bprotein\b|\bsoup\b|\bkhichdi\b/i, cuisine: 'Healthy' },
  { keyword: /\bstreet\s+food\b|\bchaat\b|\bpav\s+bhaji\b|\bsamosa\b|\bpani\s+puri\b|\bvada\s+pav\b/i, cuisine: 'Street Food' },
  { keyword: /\bseafood\b|\bprawn\b|\bfish\b|\bcrab\b|\bshrimp\b|\bshellfish\b/i, cuisine: 'Seafood' },
];

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  ek: 1,
  a: 1,
  two: 2,
  do: 2,
  double: 2,
  three: 3,
  teen: 3,
  four: 4,
  char: 4,
  five: 5,
  paanch: 5,
  six: 6,
  ten: 10,
  das: 10,
};

const KNOWN_CITIES = ['bengaluru', 'bangalore', 'mumbai', 'bombay', 'delhi', 'new delhi', 'hyderabad', 'chennai', 'madras', 'pune'];

export function parseUserIntent(textRaw: string): ParsedIntent {
  const text = textRaw.trim();
  const lower = text.toLowerCase();

  // Order ID extraction
  const orderIdMatch = text.match(/\b(c[a-z0-9]{20,32})\b/);
  const orderId = orderIdMatch?.[1];

  // Explicit confirmation vs ambiguous affirmation vs decline
  const isDecline =
    /^(no|nah|nope|cancel|don't|do not|stop|never mind|find another|different option|something else)\b/i.test(lower);
  const isAmbiguousAffirm =
    /\b(looks good|sounds good|maybe|perhaps|what do you think|not sure|hmm|ok maybe|nice option|seems fine)\b/i.test(lower) &&
    !/\b(confirm|place|yes|go ahead|authorize|book it|proceed|order it now)\b/i.test(lower);
  const isExplicitConfirm =
    /^(yes|yep|yeah|haan|ha|confirm|place\s*(the\s*)?order|go\s+ahead|proceed|book\s+it|i\s+confirm|i\s+authorize)/i.test(lower) ||
    /\b(yes[,\s]+(confirm|place|proceed|go ahead|authorize)|confirm\s+(the\s+)?order|place\s+(the\s+)?order|order\s+kar\s*do)\b/i.test(lower);

  const isReauthAffirm =
    /\b(authorize|authorise|approve|reauth|exceed|over\s*2000|₹?\s*2[,\s]?000|confirm\s+high)\b/i.test(lower) ||
    /\byes[,\s]+place\b/i.test(lower);

  if (isDecline && !/\bcancel\s+order\b/i.test(lower)) {
    return { kind: 'DECLINE_ORDER', allergenHints: [] };
  }
  if (/\bcancel\s+(my\s+)?order\b/i.test(lower) || /\bcancel\s+c[a-z0-9]{15,}\b/i.test(lower)) {
    return { kind: 'CANCEL_ORDER', orderId, allergenHints: [] };
  }
  if (/\btrack\s+(my\s+)?order\b/i.test(lower) || /\bwhere\s+is\s+my\s+(order|food)\b/i.test(lower) || /\border\s+status\b/i.test(lower)) {
    return { kind: 'TRACK_ORDER', orderId, allergenHints: [] };
  }
  if (/\b(view|show|check|what'?s in)\s+(my\s+)?cart\b/i.test(lower) || /^cart$/i.test(lower)) {
    return { kind: 'VIEW_CART', allergenHints: [] };
  }
  if (/\b(clear|empty)\s+(my\s+)?cart\b/i.test(lower)) {
    return { kind: 'CLEAR_CART', allergenHints: [] };
  }
  if (isAmbiguousAffirm) {
    return { kind: 'AMBIGUOUS_AFFIRM', allergenHints: [] };
  }
  if (isExplicitConfirm && !/\b(order\s+something|order\s+from|order\s+\d+|want\s+)\b/i.test(lower)) {
    return { kind: 'CONFIRM_ORDER', isReauthAffirm, allergenHints: [] };
  }

  // Extract quantity
  let quantity: number | undefined;
  const qtyDigitMatch =
    lower.match(/\b(\d+)\s+(?:x\s+)?(?:plate|plates|piece|pieces|paneer|chicken|veg|jain|biryani|dosa|order|items?|bowls?|idli|naan|paratha|noodles|rice|curry|roti|gulab|samosa|chaat|prawn|fish|egg)/i) ??
    lower.match(/\b(?:make it|qty|quantity|set to|change to|update to)\s*(\d+)\b/i) ??
    lower.match(/\bfor\s+(\d+)\b/i) ??
    lower.match(/\b(\d+)\s*x\b/i);
  if (qtyDigitMatch) {
    const parsed = Number(qtyDigitMatch[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 50) quantity = parsed;
  } else {
    const qtyWordMatch = lower.match(/\b(?:make it|for|order|want|get)\s+(one|two|three|four|five|six|ten|ek|do|teen|char|paanch|das)\b/i);
    if (qtyWordMatch) {
      quantity = WORD_NUMBERS[qtyWordMatch[1].toLowerCase()];
    }
  }

  // Pure multi-turn quantity modification (e.g. "make it two", "do kar do")
  if (
    /^(?:make it|change it to|set quantity to|update to|add one more|one more|ek aur|do kar do)\b/i.test(lower) ||
    (quantity != null && text.split(/\s+/).length <= 4 && !/biryani|dosa|paneer|chicken|curry|rice|dessert/i.test(lower))
  ) {
    return {
      kind: 'MODIFY_QUANTITY',
      quantity: quantity ?? 2,
      allergenHints: [],
    };
  }

  // Multi-turn spice swap (e.g. "swap paneer for something less spicy")
  if (/\b(swap|replace|change|switch)\b.*\b(less spicy|milder|mild|not spicy|kam teekha|spicier|more spicy)\b/i.test(lower)) {
    const wantsLess = /less spicy|milder|mild|not spicy|kam teekha/i.test(lower);
    return {
      kind: 'SWAP_SPICE',
      maxSpice: wantsLess ? 2 : undefined,
      minSpice: wantsLess ? undefined : 3,
      allergenHints: [],
    };
  }

  // Remove item
  const removeMatch = lower.match(/\b(?:remove|delete|drop)\s+(?:the\s+)?(.+?)(?:\s+from\s+(?:my\s+)?cart)?$/i);
  if (removeMatch) {
    return {
      kind: 'REMOVE_ITEM',
      dishQuery: removeMatch[1].trim(),
      allergenHints: [],
    };
  }

  // Preference memory / reorder usual
  if (/\b(my usual|previous order|last order|same as last|reorder)\b/i.test(lower)) {
    return { kind: 'REORDER_USUAL', allergenHints: [] };
  }

  // Weather-based recommendations (English + Hinglish)
  if (
    /\b(weather|mausam|barish|baarish|rain|rainy|monsoon|sunny|hot outside|heatwave|garmi|cold outside|chilly|sardi|thandi)\b/i.test(
      lower
    )
  ) {
    let weatherHint: ParsedIntent['weatherHint'];
    if (/\b(rain|rainy|monsoon|barish|baarish)\b/i.test(lower)) weatherHint = 'rainy';
    else if (/\b(hot|sunny|heatwave|garmi|summer)\b/i.test(lower)) weatherHint = 'hot';
    else if (/\b(cold|chilly|sardi|thandi|winter|cool)\b/i.test(lower)) weatherHint = 'cool';
    let city: string | undefined;
    for (const c of KNOWN_CITIES) {
      if (new RegExp(`\\b${c}\\b`, 'i').test(lower)) {
        city = normalizeCity(c);
        break;
      }
    }
    return { kind: 'WEATHER_SUGGESTION', weatherHint, city, allergenHints: [] };
  }

  // Extract budget (supports English + Hinglish: "under 300", "below ₹350", "300 ke andar")
  let maxBudget: number | undefined;
  const budgetMatch =
    lower.match(/(?:under|below|less than|within|max|budget|upto|up to|₹|rs\.?\s*)\s*₹?\s*(\d{2,5})/i) ??
    lower.match(/(\d{2,5})\s*(?:ke\s*andar|tak|rupees?|inr|rs\b)/i);
  if (budgetMatch) {
    const b = Number(budgetMatch[1]);
    if (b >= 50 && b <= 50000) maxBudget = b;
  }

  // Extract ETA ("in 30 minutes", "under 25 min", "30 mins")
  let maxEtaMinutes: number | undefined;
  const etaMatch = lower.match(/(?:in|within|under|below|max)\s+(\d{1,3})\s*(?:min|mins|minute|minutes)/i);
  if (etaMatch) {
    maxEtaMinutes = Number(etaMatch[1]);
  }

  // Extract spice preferences (English + Hinglish)
  let minSpice: number | undefined;
  let maxSpice: number | undefined;
  if (/\b(very spicy|extra spicy|super spicy|bahut teekha)\b/i.test(lower)) minSpice = 4;
  else if (/\b(spicy|teekha|hot|masaledar|masala)\b/i.test(lower) && !/\b(not spicy|less spicy|no spice|mild|kam teekha)\b/i.test(lower)) minSpice = 3;
  else if (/\b(mild|less spicy|not spicy|light spice|kam teekha|bland|light)\b/i.test(lower)) maxSpice = 2;

  // Extract diet hints
  let dietHint: ParsedIntent['dietHint'];
  if (/\bjain\b/i.test(lower)) dietHint = 'jain';
  else if (/\beggetarian\b/i.test(lower)) dietHint = 'eggetarian';
  else if (/\b(vegetarian|pure veg|veg)\b/i.test(lower) && !/\bnon[\s-]?veg\b/i.test(lower)) dietHint = 'veg';

  // Extract allergen hints ("no peanuts", "without dairy", "allergic to soy", "gluten free")
  const allergenHints: string[] = [];
  const allergenMatchRegex = [
    /\b(?:no|without|avoid|allergic to|allergy to|free of)\s+(peanuts?|dairy|milk|gluten|soy|soya|eggs?|shellfish|prawns?|tree\s*nuts?|nuts?)\b/gi,
    /\b(gluten|dairy|peanut|soy|nut|egg|shellfish)[\s-]+free\b/gi,
  ];
  for (const re of allergenMatchRegex) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower)) !== null) {
      allergenHints.push(normalizeAllergen(m[1]));
    }
  }

  // Extract cuisine
  let cuisine: string | undefined;
  for (const item of CUISINE_KEYWORDS) {
    if (item.keyword.test(lower)) {
      cuisine = item.cuisine;
      break;
    }
  }

  // Extract city
  let city: string | undefined;
  for (const c of KNOWN_CITIES) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(lower)) {
      city = normalizeCity(c);
      break;
    }
  }

  // Extract restaurant name hint ("from Spice House 7", "at Dosa Junction 7")
  const restMatch = text.match(/\b(?:from|at)\s+([A-Z][A-Za-z\s&]+?\s+\d{1,3})\b/i);
  const restaurantNameHint = restMatch?.[1]?.trim();

  // Extract dish query keywords
  const dishKeywords = [
    'prawn curry',
    'egg fried rice',
    'chicken biryani',
    'paneer biryani',
    'paneer tikka',
    'masala dosa',
    'mysore masala dosa',
    'fried rice',
    'hakka noodles',
    'biryani',
    'dosa',
    'idli',
    'paneer',
    'chicken',
    'prawn',
    'fish',
    'egg',
    'noodles',
    'curry',
    'salad',
    'dessert',
    'gulab jamun',
    'chaat',
    'samosa',
    'tikka',
    'dal',
    'soup',
    'khichdi',
    'thali',
  ];
  let dishQuery: string | undefined;
  for (const kw of dishKeywords) {
    if (lower.includes(kw)) {
      dishQuery = kw;
      break;
    }
  }

  // Time-of-day hints (bonus B2)
  let isTimeOfDayHint: ParsedIntent['isTimeOfDayHint'];
  if (/\b(breakfast|nashta|morning)\b/i.test(lower)) isTimeOfDayHint = 'breakfast';
  else if (/\b(lunch|dopahar|afternoon)\b/i.test(lower)) isTimeOfDayHint = 'lunch';
  else if (/\b(dinner|raat|night)\b/i.test(lower)) isTimeOfDayHint = 'dinner';
  else if (/\b(snack|evening|shaam)\b/i.test(lower)) isTimeOfDayHint = 'snack';

  // Detect vague requests requiring a clarifying question
  const hasSpecificSignal =
    Boolean(dishQuery) ||
    Boolean(cuisine) ||
    Boolean(restaurantNameHint) ||
    maxBudget != null ||
    maxEtaMinutes != null ||
    minSpice != null ||
    maxSpice != null ||
    Boolean(dietHint) ||
    allergenHints.length > 0 ||
    Boolean(isTimeOfDayHint);

  const isVaguePhrase =
    /^(something nice|anything|surprise me|order food|food|i am hungry|kuch accha|kuch mangwa do|what should i eat|recommend something|hungry)\W*$/i.test(
      lower
    );

  if (isVaguePhrase || (!hasSpecificSignal && text.split(/\s+/).length <= 4)) {
    return {
      kind: 'CLARIFY_NEEDED',
      allergenHints,
    };
  }

  return {
    kind: 'ORDER_REQUEST',
    quantity,
    maxBudget,
    maxEtaMinutes,
    minSpice,
    maxSpice,
    cuisine,
    city,
    dietHint,
    allergenHints,
    dishQuery,
    restaurantNameHint,
    isTimeOfDayHint,
  };
}

