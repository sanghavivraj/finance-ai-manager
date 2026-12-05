// Indian market price knowledge for the purchase checker: realistic price floors and ranges per kind of item,
// and how to match a typed item ("royal enfield bullet") to the right rule. Pure data + pure functions, no database.
// ==========================================
// 🛡️ INDIAN MARKET CATEGORY PRICE FLOORS & INTELLIGENCE RULES
// ==========================================
export const CATEGORY_MARKET_RULES = [
  {
    category: 'Motorcycles / Two-Wheelers',
    keywords: ['bike', 'motorcycle', 'bullet', 'pulsar', 'splendor', 'royal enfield', 'ktm', 'yamaha', 'two wheeler', 'two-wheeler', 'shine', 'platina', 'apache', 'duke'],
    minFloor: 50000,
    defaultBenchmark: 85000,
    typicalRange: { min: 65000, max: 180000 },
    icon: '🏍️',
    suggestedCategory: 'Transport',
    clarification: 'motorcycle / petrol or electric two-wheeler in India (e.g. Hero Splendor, Honda Shine, Bajaj Pulsar, Royal Enfield) — NEVER a push bicycle',
    floorNote: 'In India, a new motorcycle starts at ₹50,000+ (e.g. Hero HF/Splendor, Honda Shine).'
  },
  {
    category: 'Scooters / Mopeds',
    keywords: ['scooty', 'scooter', 'activa', 'jupiter', 'access 125', 'ola s1', 'ather', 'chetak', 'burgman', 'iqube', 'tvs ntorq', 'pep+'],
    minFloor: 45000,
    defaultBenchmark: 80000,
    typicalRange: { min: 60000, max: 125000 },
    icon: '🛵',
    suggestedCategory: 'Transport',
    clarification: 'gearless scooter / electric scooter in India (e.g. Honda Activa 6G, TVS Jupiter, Suzuki Access 125, Ola S1)',
    floorNote: 'In India, a new gearless scooter starts around ₹45,000 to ₹75,000+.'
  },
  {
    category: 'Cars / Four-Wheelers',
    keywords: ['car', 'four wheeler', 'four-wheeler', 'suv', 'sedan', 'hatchback', 'maruti', 'hyundai', 'tata', 'swift', 'creta', 'thar', 'nexon', 'baleno', 'brezza', 'scorpio', 'innova'],
    minFloor: 350000,
    defaultBenchmark: 750000,
    typicalRange: { min: 500000, max: 1800000 },
    icon: '🚗',
    suggestedCategory: 'Transport',
    clarification: 'passenger car / automobile in India',
    floorNote: 'In India, a new passenger car starts around ₹3,50,000+ (e.g. Maruti Alto K10, S-Presso).'
  },
  {
    category: 'Bicycles',
    keywords: ['cycle', 'bicycle', 'pedal cycle', 'mtb', 'gear cycle', 'mountain bike', 'hero cycle', 'firefox', 'rockrider', 'btwin', 'hercules'],
    minFloor: 3000,
    defaultBenchmark: 9500,
    typicalRange: { min: 4500, max: 25000 },
    icon: '🚲',
    suggestedCategory: 'Transport',
    clarification: 'pedal bicycle in India',
    floorNote: 'Standard bicycles in India start around ₹3,000 to ₹8,000+.'
  },
  {
    category: 'Smartphones',
    keywords: ['phone', 'mobile', 'smartphone', 'iphone', 'samsung galaxy', 'oneplus', 'redmi', 'realme', 'vivo', 'oppo', 'pixel', 'motorola', 'iqoo', 'poco'],
    minFloor: 6000,
    defaultBenchmark: 22000,
    typicalRange: { min: 10000, max: 80000 },
    icon: '📱',
    suggestedCategory: 'Shopping',
    clarification: 'smartphone in India',
    floorNote: 'Modern Android smartphones in India start around ₹6,000+.'
  },
  {
    category: 'Laptops / Computers',
    keywords: ['laptop', 'notebook', 'macbook', 'chromebook', 'pc', 'computer', 'thinkpad', 'vivobook', 'ideapad', 'gaming laptop', 'tuf gaming'],
    minFloor: 22000,
    defaultBenchmark: 55000,
    typicalRange: { min: 32000, max: 125000 },
    icon: '💻',
    suggestedCategory: 'Shopping',
    clarification: 'laptop / notebook computer in India',
    floorNote: 'Basic entry laptops in India start at ₹22,000+.'
  },
  {
    category: 'Tablets / iPads',
    keywords: ['tablet', 'ipad', 'tab', 'galaxy tab', 'xiaomi pad', 'oneplus pad', 'ipad air', 'ipad pro'],
    minFloor: 10000,
    defaultBenchmark: 28000,
    typicalRange: { min: 15000, max: 65000 },
    icon: '📱',
    suggestedCategory: 'Shopping',
    clarification: 'tablet / iPad in India',
    floorNote: 'Tablets in India start around ₹10,000+.'
  },
  {
    category: 'Air Conditioners',
    keywords: ['ac', 'air conditioner', 'split ac', 'inverter ac', 'window ac', '1.5 ton ac', '1 ton ac', 'voltas ac', 'daikin', 'hitachi'],
    minFloor: 24000,
    defaultBenchmark: 36000,
    typicalRange: { min: 26000, max: 55000 },
    icon: '❄️',
    suggestedCategory: 'Bills',
    clarification: 'air conditioner in India',
    floorNote: 'New 1-ton to 1.5-ton ACs start at ₹24,000+ in India.'
  },
  {
    category: 'Refrigerators',
    keywords: ['fridge', 'refrigerator', 'single door fridge', 'double door fridge', 'frost free fridge', 'mini fridge'],
    minFloor: 11000,
    defaultBenchmark: 24000,
    typicalRange: { min: 14000, max: 50000 },
    icon: '🧊',
    suggestedCategory: 'Bills',
    clarification: 'refrigerator in India',
    floorNote: 'Single door refrigerators in India start around ₹11,000+.'
  },
  {
    category: 'Smart Televisions',
    keywords: ['tv', 'television', 'smart tv', 'oled tv', 'led tv', 'qled', '4k tv', 'sony bravia', 'mi tv'],
    minFloor: 9000,
    defaultBenchmark: 28000,
    typicalRange: { min: 15000, max: 75000 },
    icon: '📺',
    suggestedCategory: 'Entertainment',
    clarification: 'smart TV in India',
    floorNote: '32-inch Smart LED TVs start around ₹9,000+ in India.'
  },
  {
    category: 'Washing Machines',
    keywords: ['washing machine', 'washer', 'front load', 'top load', 'fully automatic washing machine', 'semi automatic'],
    minFloor: 9000,
    defaultBenchmark: 22000,
    typicalRange: { min: 12000, max: 42000 },
    icon: '🧺',
    suggestedCategory: 'Bills',
    clarification: 'washing machine in India',
    floorNote: 'Washing machines in India start around ₹9,000+.'
  },
  {
    category: 'Audio / Earbuds / Headphones',
    keywords: ['airpods', 'earbuds', 'earphones', 'headphones', 'tws', 'bluetooth headset', 'neckband', 'boat airdopes', 'galaxy buds', 'sony wh-1000xm'],
    minFloor: 800,
    defaultBenchmark: 3500,
    typicalRange: { min: 1500, max: 24000 },
    icon: '🎧',
    suggestedCategory: 'Shopping',
    clarification: 'earbuds / headphones in India',
    floorNote: 'True wireless earbuds start around ₹800 to ₹1,500+ in India.'
  },
  {
    category: 'Air Coolers',
    keywords: ['cooler', 'air cooler', 'desert cooler', 'room cooler', 'symphony cooler', 'kenstar cooler'],
    minFloor: 3500,
    defaultBenchmark: 8000,
    typicalRange: { min: 4500, max: 15000 },
    icon: '💨',
    suggestedCategory: 'Bills',
    clarification: 'air cooler in India',
    floorNote: 'Room air coolers in India start at ₹3,500+.'
  },
  {
    category: 'Smartwatches',
    keywords: ['smartwatch', 'apple watch', 'galaxy watch', 'fitness band', 'noise smartwatch', 'fire-boltt', 'amazfit'],
    minFloor: 1200,
    defaultBenchmark: 3500,
    typicalRange: { min: 1800, max: 35000 },
    icon: '⌚',
    suggestedCategory: 'Shopping',
    clarification: 'smartwatch in India',
    floorNote: 'Smartwatches in India start at ₹1,200+.'
  },
  {
    category: 'Kitchen Appliances',
    keywords: ['microwave', 'oven', 'air fryer', 'mixer', 'mixer grinder', 'geyser', 'water heater', 'water purifier', 'ro purifier', 'induction cooktop', 'chimney'],
    minFloor: 1500,
    defaultBenchmark: 5500,
    typicalRange: { min: 2500, max: 18000 },
    icon: '🍳',
    suggestedCategory: 'Bills',
    clarification: 'kitchen appliance in India',
    floorNote: 'Home and kitchen appliances in India start around ₹1,500+.'
  },
  {
    category: 'Shoes & Sneakers',
    keywords: ['shoes', 'sneakers', 'running shoes', 'nike shoes', 'adidas', 'puma', 'boots', 'sports shoes'],
    minFloor: 600,
    defaultBenchmark: 3500,
    typicalRange: { min: 1200, max: 14000 },
    icon: '👟',
    suggestedCategory: 'Shopping',
    clarification: 'footwear / shoes in India',
    floorNote: 'Brand footwear in India starts around ₹600+.'
  },
  {
    category: 'Clothing & Apparel',
    keywords: ['jacket', 'coat', 'hoodie', 'jeans', 'suit', 'blazer', 't-shirt', 'shirt', 'dress', 'saree', 'lehenga', 'kurta'],
    minFloor: 400,
    defaultBenchmark: 2500,
    typicalRange: { min: 800, max: 12000 },
    icon: '👗',
    suggestedCategory: 'Shopping',
    clarification: 'clothing / apparel in India',
    floorNote: 'Apparel in India starts around ₹400+.'
  }
];

/**
 * Resolves category rules, floor price caps, and market benchmarks using longest-match specificity.
 */
export const resolveMarketFloor = (itemQuery, customPrice = 0) => {
  const lower = itemQuery.toLowerCase().trim();
  let bestMatch = null;
  let longestKeywordLen = 0;

  for (const rule of CATEGORY_MARKET_RULES) {
    for (const kw of rule.keywords) {
      const isMatch =
        lower === kw ||
        lower.startsWith(kw + ' ') ||
        lower.endsWith(' ' + kw) ||
        lower.includes(' ' + kw + ' ');

      if (isMatch && kw.length > longestKeywordLen) {
        longestKeywordLen = kw.length;
        bestMatch = { rule, matchedKeyword: kw };
      }
    }
  }

  const matchedRule = bestMatch?.rule || null;
  let isBelowFloor = false;
  let effectiveBudget = customPrice;
  let estimatedPrice = matchedRule ? matchedRule.defaultBenchmark : 15000;
  let priceRange = matchedRule
    ? matchedRule.typicalRange
    : { min: Math.round(estimatedPrice * 0.8), max: Math.round(estimatedPrice * 1.2) };
  let icon = matchedRule?.icon || '🛍️';
  let suggestedCategory = matchedRule?.suggestedCategory || 'Shopping';
  let floorWarning = null;

  if (matchedRule) {
    if (customPrice > 0 && customPrice < matchedRule.minFloor) {
      isBelowFloor = true;
      effectiveBudget = matchedRule.defaultBenchmark;
      floorWarning = `${matchedRule.floorNote} Showing realistic options around the ₹${matchedRule.defaultBenchmark.toLocaleString('en-IN')} benchmark.`;
    } else if (customPrice >= matchedRule.minFloor) {
      effectiveBudget = customPrice;
      estimatedPrice = customPrice;
      priceRange = { min: Math.round(customPrice * 0.8), max: Math.round(customPrice * 1.2) };
    } else {
      // customPrice is 0 or unassigned
      effectiveBudget = matchedRule.defaultBenchmark;
      estimatedPrice = matchedRule.defaultBenchmark;
    }
  } else {
    if (customPrice > 0) {
      effectiveBudget = customPrice;
      estimatedPrice = customPrice;
      priceRange = { min: Math.round(customPrice * 0.8), max: Math.round(customPrice * 1.2) };
    }
  }

  const resolvedClarification = matchedRule
    ? `${itemQuery} — in Indian market this means: ${matchedRule.clarification}`
    : itemQuery;

  return {
    matchedRule,
    isBelowFloor,
    effectiveBudget: Math.round(effectiveBudget),
    estimatedPrice: Math.round(estimatedPrice),
    priceRange,
    icon,
    suggestedCategory,
    floorWarning,
    resolvedClarification,
  };
};
