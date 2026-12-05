export const formatCurrency = (amount: number | string) => {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  return `${isNaN(num) ? 0 : num.toLocaleString()} ৳`;
};

/**
 * Canonical selling price rule shared with backend checkout:
 * - If 0 < discount_price < price, effective selling price is discount_price.
 * - Otherwise effective selling price is price (ignoring malformed discount_price >= price).
 */
export function getEffectiveProductPrice(product: {
  price?: number | string | null;
  discount_price?: number | string | null;
}): number {
  const price = Math.max(0, Number(product?.price) || 0);
  const discountPrice = Number(product?.discount_price);
  if (Number.isFinite(discountPrice) && discountPrice > 0 && discountPrice < price) {
    return discountPrice;
  }
  return price;
}

/**
 * Canonical compare-at (crossed-out) price for storefront display:
 * - Picks the highest reference price strictly above the effective selling price.
 * - Returns 0 when no valid compare-at price exists.
 */
export function getCompareAtProductPrice(product: {
  price?: number | string | null;
  discount_price?: number | string | null;
  originalPrice?: number | string | null;
  original_price?: number | string | null;
}): number {
  const effective = getEffectiveProductPrice(product);
  const regularPrice = Math.max(0, Number(product?.price) || 0);
  const rawOriginal = Number(product?.originalPrice ?? product?.original_price ?? 0);
  const compareAt = Math.max(
    regularPrice > effective ? regularPrice : 0,
    Number.isFinite(rawOriginal) && rawOriginal > effective ? rawOriginal : 0
  );
  return compareAt > effective ? compareAt : 0;
}

