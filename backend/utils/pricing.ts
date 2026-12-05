/**
 * Canonical selling price resolution for Alpha Tech products.
 *
 * Rule:
 * - `price` is the regular selling price.
 * - `discount_price` is an active promotional price ONLY when strictly positive
 *   and strictly lower than `price` (`0 < discount_price < price`).
 * - Any erroneous `discount_price >= price` is ignored so a compare-at/MSRP price
 *   can never silently override the selling price during checkout.
 */
export function resolveProductUnitPrice(
  product:
    | {
        price?: number | string | null;
        discount_price?: number | string | null;
      }
    | Record<string, any>
): number {
  const basePrice = Number(product.price ?? 0);
  const promoPrice =
    product.discount_price !== null && product.discount_price !== undefined
      ? Number(product.discount_price)
      : NaN;

  if (Number.isFinite(promoPrice) && promoPrice > 0 && Number.isFinite(basePrice) && promoPrice < basePrice) {
    return Number(promoPrice.toFixed(2));
  }
  return Number.isFinite(basePrice) && basePrice >= 0 ? Number(basePrice.toFixed(2)) : 0;
}

export function hasActiveProductDiscount(
  product:
    | {
        price?: number | string | null;
        discount_price?: number | string | null;
      }
    | Record<string, any>
): boolean {
  const basePrice = Number(product.price ?? 0);
  const promoPrice =
    product.discount_price !== null && product.discount_price !== undefined
      ? Number(product.discount_price)
      : NaN;
  return Number.isFinite(promoPrice) && promoPrice > 0 && Number.isFinite(basePrice) && promoPrice < basePrice;
}
