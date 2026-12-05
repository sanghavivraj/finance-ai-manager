export const formatINR = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
};

export const formatINRCompact = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
};
/** ₹ with Indian grouping, keeping paise when there are any (450.5 -> "₹450.5"). Empty values show "₹0". */
export const formatINRExact = (amount) => '₹' + (Number.isFinite(Number(amount)) ? Number(amount) : 0).toLocaleString('en-IN');
