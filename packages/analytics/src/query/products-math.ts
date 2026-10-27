export type ProductType = 'gamepass' | 'devproduct' | 'subscription' | 'other';

const PREFIXES: Record<string, ProductType> = {
  gamepass: 'gamepass',
  devproduct: 'devproduct',
  developerproduct: 'devproduct',
  subscription: 'subscription',
};

/** Reads "GamePass:123", "DevProduct:456" or "Subscription:EXP-1" purchase names. */
export function parseProduct(name: string): { productType: ProductType; productId: string | null } {
  const [head, ...rest] = name.split(':');
  const productType = PREFIXES[(head ?? '').toLowerCase()];
  if (!productType || rest.length === 0) return { productType: 'other', productId: null };
  const productId = rest.join(':').trim();
  return { productType, productId: productId.length > 0 ? productId : null };
}
