// How FinanceAI guesses a category from words. One place for all keyword lists.
// The user's own history (services/merchantMemory.js) always wins over these guesses.

// ---------- for what people TYPE to the Telegram bot ("230 petrol", "zara 2500") ----------
export const fuelKeywords = [
  'gas', 'gasoline', 'petrol', 'diesel', 'fuel', 'cng', 'lpg',
  'ev charging', 'charging', 'petrol pump', 'gas station', 'fuel station',
  'shell', 'hp petrol', 'indian oil', 'indianoil', 'bpcl', 'ioc', 'iocl',
  'refuel', 'toll', 'fastag', 'parking'
];

export const retailBrands = [
  'zara', 'h&m', 'hm', 'myntra', 'uniqlo', 'amazon', 'nike', 'adidas',
  'puma', 'flipkart', 'snitch', 'westside', 'pantaloons', 'trends',
  'ajio', 'meesho', 'bewakoof', 'decathlon', 'lifestyle', 'max'
];

export const donationKeywords = [
  'donation', 'trust', 'sangh', 'temple', 'mandir', 'derasar',
  'prabhavna', 'daan', 'dan', 'puja', 'pooja', 'ngo', 'charity',
  'chhatralaya', 'jain sangh', 'sadharan fund', 'samayik', 'annakshetra',
  'ashram', 'foundation', 'relief fund', 'seva', 'khate'
];

export const categoryMap = {
  // Food & Dining
  'food': 'Food', 'meal': 'Food', 'lunch': 'Food', 'dinner': 'Food', 'breakfast': 'Food',
  'grocery': 'Food', 'groceries': 'Food', 'cafe': 'Food', 'restaurant': 'Food',
  'swiggy': 'Food', 'zomato': 'Food', 'snack': 'Food', 'snacks': 'Food',
  'coffee': 'Food', 'tea': 'Food', 'chai': 'Food', 'bakery': 'Food',
  'mcdonalds': 'Food', 'kfc': 'Food', 'dominos': 'Food', 'starbucks': 'Food',

  // Shopping & Fashion Retail
  'shopping': 'Shopping', 'shop': 'Shopping', 'buy': 'Shopping', 'clothes': 'Shopping',
  'clothing': 'Shopping', 'fashion': 'Shopping', 'shoes': 'Shopping', 'electronics': 'Shopping',
  'apparel': 'Shopping', 'footwear': 'Shopping',
  ...Object.fromEntries(retailBrands.map(b => [b, 'Shopping'])),

  // Transport & Vehicle Fuel (Gas, Petrol, Diesel, Fuel, CNG strictly to Transport)
  'transport': 'Transport', 'travel': 'Transport', 'bus': 'Transport', 'train': 'Transport',
  'uber': 'Transport', 'ola': 'Transport', 'rapido': 'Transport', 'flight': 'Transport',
  'auto': 'Transport', 'metro': 'Transport', 'cab': 'Transport', 'taxi': 'Transport',
  'flight ticket': 'Transport', 'train ticket': 'Transport', 'railway': 'Transport',
  ...Object.fromEntries(fuelKeywords.map(f => [f, 'Transport'])),

  // Bills & Utilities & Religious Donations / Trusts
  'bills': 'Bills', 'bill': 'Bills', 'electricity': 'Bills', 'water': 'Bills',
  'internet': 'Bills', 'wifi': 'Bills', 'rent': 'Bills', 'recharge': 'Bills', 'maintenance': 'Bills',
  'donation': 'Bills', 'charity': 'Bills', 'trust': 'Bills', 'temple': 'Bills',
  ...Object.fromEntries(donationKeywords.map(d => [d, 'Bills'])),

  // Entertainment
  'entertainment': 'Entertainment', 'game': 'Entertainment', 'games': 'Entertainment',
  'movie': 'Entertainment', 'movies': 'Entertainment', 'netflix': 'Entertainment',
  'fun': 'Entertainment', 'cinema': 'Entertainment', 'bookmyshow': 'Entertainment',

  // Health (there is no separate Health category, so these go under Bills)
  'health': 'Bills', 'pharmacy': 'Bills', 'gym': 'Bills', 'medicines': 'Bills',
  'hospital': 'Bills', 'doctor': 'Bills', 'clinic': 'Bills', 'apollo': 'Bills',

  // Savings & Investments
  'savings': 'Savings', 'save': 'Savings',
  'investments': 'Investments', 'invest': 'Investments', 'sip': 'Investments', 'mutual fund': 'Investments',
};

export const incomeKeywords = ['salary', 'income', 'freelance', 'bonus', 'payment', 'received'];

// For bank narrations (statement lines, SMS): category guesses when the user has no history with the merchant yet.
export const BANK_TEXT_RULES = [
  ['Investments', /\b(sip|zerodha|groww|upstox|mutual fund|\bmf\b|ppf|nps|stocks?|demat|kuvera|coin by)\b/i],
  ['Savings', /\b(fixed deposit|recurring deposit|\bfd\b|\brd\b|to savings|sweep)\b/i],
  ['Food', /\b(swiggy|zomato|blinkit|zepto|instamart|bigbasket|dmart|grocer|restaurant|cafe|food|dominos|mcdonald|kfc|pizza|bakery|starbucks|chai|dunzo)\b/i],
  ['Transport', /\b(uber|ola|rapido|metro|irctc|railway|petrol|fuel|diesel|cng|hpcl|bpcl|iocl|indian oil|shell|fastag|toll|parking|redbus|indigo|air india|makemytrip)\b/i],
  ['Shopping', /\b(amazon|flipkart|myntra|ajio|nykaa|zara|h&m|meesho|reliance trends|croma|decathlon|tata cliq|lifestyle|westside|snitch)\b/i],
  ['Entertainment', /\b(netflix|spotify|hotstar|prime video|bookmyshow|pvr|inox|youtube|sony liv|zee5|steam|playstation)\b/i],
  ['Bills', /\b(electricity|bescom|msedcl|tata power|adani|airtel|jio|vodafone|\bvi\b|bsnl|broadband|recharge|rent|emi|loan|insurance|lic|premium|hospital|pharmacy|apollo|medplus|clinic|gas|water bill|maintenance|society|school|fees|atm)\b/i],
];
