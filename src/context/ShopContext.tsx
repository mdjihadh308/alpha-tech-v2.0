import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Product, CartItem } from '@/types';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';
import { useStoreData } from './StoreDataContext';
import { apiFetch } from '@/lib/apiClient';
import { mapProduct } from '@/lib/mappers';
import { getEffectiveProductPrice } from '@/utils/currency';

interface ShopContextType {
  cart: CartItem[];
  cartLoading: boolean;
  wishlist: Product[];
  addToCart: (product: Product, quantity?: number) => Promise<boolean>;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  toggleWishlist: (product: Product) => void;
  isInWishlist: (productId: string) => boolean;
  cartTotal: number;
  cartCount: number;
  clearCart: () => void;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

function isValidCartRecord(item: any): item is CartItem {
  return Boolean(
    item &&
      typeof item === 'object' &&
      !('nativeEvent' in item) &&
      typeof item.id === 'string' &&
      item.id.trim().length > 0 &&
      typeof item.name === 'string'
  );
}

function readGuestStorage<T>(key: string): T[] {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readCartStorage(key: string): CartItem[] {
  return readGuestStorage<CartItem>(key)
    .filter(isValidCartRecord)
    .map((item) => ({
      ...item,
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
    }));
}

function getUserCartKey(userId: string): string {
  return `alpha_cart_user_${userId}`;
}

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const { backendUser, loading: authLoading } = useAuth();
  const { allProducts } = useStoreData();

  const [cart, setCart] = useState<CartItem[]>(() => {
    if (backendUser?.id) {
      return readCartStorage(getUserCartKey(backendUser.id));
    }
    return readCartStorage('cart');
  });
  const [cartLoading, setCartLoading] = useState<boolean>(() => Boolean(backendUser?.id));

  const [wishlist, setWishlist] = useState<Product[]>(() => {
    return backendUser ? [] : readGuestStorage<Product>('wishlist');
  });

  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;
  const wishlistRef = useRef<Product[]>(wishlist);
  wishlistRef.current = wishlist;
  const prevUserIdRef = useRef<string | null>(backendUser?.id || null);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());

  const persistAuthenticatedCartCache = useCallback((userId: string, items: CartItem[]) => {
    try {
      const key = getUserCartKey(userId);
      if (items.length > 0) {
        localStorage.setItem(key, JSON.stringify(items));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const hydrateCartRow = useCallback(
    (row: any): CartItem => {
      const productId = String(row.product_id || row.id || '');
      const catalogMatch = allProducts.find((p) => p.id === productId);
      const base = catalogMatch || mapProduct({ ...row, id: productId });
      return {
        ...base,
        quantity: Math.max(1, Number(row.quantity || 1)),
      };
    },
    [allProducts]
  );

  // Re-enrich server cart/wishlist items once catalog products finish loading
  useEffect(() => {
    if (allProducts.length === 0) return;
    setCart((prev) =>
      prev.map((item) => {
        const match = allProducts.find((p) => p.id === item.id);
        return match ? { ...item, ...match, quantity: item.quantity } : item;
      })
    );
    setWishlist((prev) =>
      prev.map((item) => {
        const match = allProducts.find((p) => p.id === item.id);
        return match || item;
      })
    );
  }, [allProducts]);

  // Synchronize on login/logout/session restore (after auth session verification completes)
  useEffect(() => {
    if (authLoading) {
      if (backendUser?.id) {
        setCartLoading(true);
      }
      return;
    }

    let active = true;
    const userId = backendUser?.id || null;
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = userId;

    if (!userId) {
      // Transitioning from logged-in -> logged-out: clear previous user's state cleanly
      if (prevUserId) {
        cartRef.current = [];
        setCart([]);
        wishlistRef.current = [];
        setWishlist([]);
        try {
          localStorage.removeItem(getUserCartKey(prevUserId));
          localStorage.removeItem('cart');
          localStorage.removeItem('wishlist');
        } catch {
          // ignore
        }
      }
      setCartLoading(false);
      return;
    }

    if (prevUserId && prevUserId !== userId) {
      // Direct account switch: purge previous user's in-memory and cached cart before loading the new account
      cartRef.current = [];
      setCart([]);
      wishlistRef.current = [];
      setWishlist([]);
      try {
        localStorage.removeItem(getUserCartKey(prevUserId));
      } catch {
        // ignore
      }
    }

    async function hydrateAuthenticatedShop() {
      setCartLoading(true);
      const guestCart = readCartStorage('cart');
      const cachedUserCart = readCartStorage(getUserCartKey(userId));
      const guestWishlist = readGuestStorage<Product>('wishlist');

      try {
        const [cartRes, wishRes] = await Promise.all([
          apiFetch('/api/cart').catch(() => null),
          apiFetch('/api/wishlist').catch(() => null),
        ]);

        if (!active) return;

        const cartApiSucceeded = Boolean(cartRes?.success && Array.isArray(cartRes.data));
        const serverCartRows: any[] = cartApiSucceeded ? cartRes.data : [];
        const serverCartItems: CartItem[] = serverCartRows.map(hydrateCartRow).filter(isValidCartRecord);

        // Merge any guest cart items into server cart on login, or keep authoritative server cart
        if (guestCart.length > 0) {
          const mergedMap = new Map<string, CartItem>();
          for (const item of serverCartItems) {
            mergedMap.set(item.id, item);
          }
          for (const gItem of guestCart) {
            if (!gItem?.id) continue;
            const existing = mergedMap.get(gItem.id);
            const qty = Math.max(1, Number(gItem.quantity || 1));
            if (existing) {
              const maxStock = typeof existing.stock === 'number' && existing.stock > 0 ? existing.stock : Infinity;
              mergedMap.set(gItem.id, { ...existing, quantity: Math.min(maxStock, existing.quantity + qty) });
            } else {
              mergedMap.set(gItem.id, { ...gItem, quantity: qty });
            }
          }
          const mergedCart = Array.from(mergedMap.values());
          setCart(mergedCart);
          persistAuthenticatedCartCache(userId, mergedCart);
          try {
            localStorage.removeItem('cart');
          } catch {
            // ignore
          }
          await apiFetch('/api/cart/sync', {
            method: 'POST',
            body: JSON.stringify({
              items: mergedCart.map((i) => ({ product_id: i.id, quantity: i.quantity })),
            }),
          }).catch(() => {});
        } else if (cartApiSucceeded) {
          setCart(serverCartItems);
          persistAuthenticatedCartCache(userId, serverCartItems);
        } else if (cachedUserCart.length > 0) {
          setCart((prev) => (prev.length > 0 ? prev : cachedUserCart));
        }

        // Hydrate & merge wishlist
        const serverWishRows: any[] = wishRes?.success && Array.isArray(wishRes.data) ? wishRes.data : [];
        let serverWishlist: Product[] = serverWishRows.map((row) => {
          const pid = String(row.product_id || row.id || '');
          return allProducts.find((p) => p.id === pid) || mapProduct({ ...row, id: pid });
        });

        if (guestWishlist.length > 0) {
          const existingIds = new Set(serverWishlist.map((w) => w.id));
          const missingGuestItems = guestWishlist.filter((g) => g?.id && !existingIds.has(g.id));
          for (const gItem of missingGuestItems) {
            await apiFetch(`/api/wishlist/${encodeURIComponent(gItem.id)}/toggle`, { method: 'POST' }).catch(() => {});
            serverWishlist = [...serverWishlist, gItem];
          }
          try {
            localStorage.removeItem('wishlist');
          } catch {
            // ignore
          }
        }
        if (active) {
          setWishlist(serverWishlist);
        }
      } catch {
        // Keep current state cleanly without crashing UI
      } finally {
        if (active) {
          setCartLoading(false);
        }
      }
    }

    hydrateAuthenticatedShop();
    return () => {
      active = false;
    };
    // Intentionally keyed to backendUser?.id and authLoading so catalog refreshes don't re-trigger guest merge
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendUser?.id, authLoading]);

  // Cart persistence (guest uses 'cart'; authenticated uses user-scoped cache alongside MySQL)
  useEffect(() => {
    if (authLoading) return;
    if (backendUser?.id) {
      if (cartLoading || prevUserIdRef.current !== backendUser.id) return;
      persistAuthenticatedCartCache(backendUser.id, cart);
      return;
    }
    try {
      localStorage.setItem('cart', JSON.stringify(cart));
    } catch (e) {
      console.warn('Failed to save cart to localStorage', e);
    }
  }, [cart, backendUser?.id, authLoading, cartLoading, persistAuthenticatedCartCache]);

  useEffect(() => {
    if (backendUser) return;
    try {
      localStorage.setItem('wishlist', JSON.stringify(wishlist));
    } catch (e) {
      console.warn('Failed to save wishlist to localStorage', e);
    }
  }, [wishlist, backendUser]);

  const syncServerCart = useCallback(
    (nextCart: CartItem[]): Promise<void> => {
      if (!backendUser?.id) return Promise.resolve();
      const payloadItems = nextCart
        .filter(isValidCartRecord)
        .map((i) => ({ product_id: i.id, quantity: Math.max(1, Math.floor(Number(i.quantity) || 1)) }));

      const run = syncQueueRef.current.then(async () => {
        try {
          await apiFetch('/api/cart/sync', {
            method: 'POST',
            body: JSON.stringify({ items: payloadItems }),
          });
        } catch (err: any) {
          showToast(err?.message || 'Failed to sync cart with server', 'error');
        }
      });
      syncQueueRef.current = run.catch(() => {});
      return run;
    },
    [backendUser?.id, showToast]
  );

  const addToCart = async (product: Product, quantityToAdd: number = 1): Promise<boolean> => {
    const hasStockLimit = typeof product.stock === 'number';
    const isOutOfStock =
      product.status === 'Out of Stock' ||
      product.inStock === false ||
      product.in_stock === false ||
      (hasStockLimit && product.stock! <= 0);
    if (isOutOfStock) {
      showToast(`${product.name} is currently out of stock`, 'error');
      return false;
    }

    const safeAdd = Math.max(1, Math.floor(Number(quantityToAdd) || 1));
    const current = cartRef.current;
    const existingItem = current.find((item) => item.id === product.id);
    const currentQty = existingItem ? existingItem.quantity : 0;
    const maxStock = hasStockLimit && product.stock! > 0 ? product.stock! : Infinity;
    const nextQty = Math.min(maxStock, currentQty + safeAdd);

    if (existingItem && nextQty === currentQty) {
      showToast(`Maximum available quantity reached for ${product.name}`, 'info');
      return false;
    }

    const nextCart = existingItem
      ? current.map((item) =>
          item.id === product.id ? { ...item, quantity: Math.min(maxStock, item.quantity + safeAdd) } : item
        )
      : [...current, { ...product, quantity: Math.min(maxStock, safeAdd) }];

    cartRef.current = nextCart;
    setCart(nextCart);
    await syncServerCart(nextCart);

    showToast(
      existingItem ? `${product.name} quantity updated in cart` : `${product.name} added to cart`,
      'success'
    );
    return true;
  };

  const removeFromCart = (productId: string) => {
    const current = cartRef.current;
    const itemToRemove = current.find((i) => i.id === productId);
    const nextCart = current.filter((item) => item.id !== productId);
    cartRef.current = nextCart;
    setCart(nextCart);
    void syncServerCart(nextCart);
    if (itemToRemove) {
      showToast(`${itemToRemove.name} removed from cart`, 'info');
    }
  };

  const updateQuantity = (productId: string, quantity: number) => {
    const safeQty = Math.floor(Number(quantity) || 0);
    if (safeQty < 1) {
      removeFromCart(productId);
      return;
    }
    const nextCart = cartRef.current.map((item) => {
      if (item.id !== productId) return item;
      const maxStock = typeof item.stock === 'number' && item.stock > 0 ? item.stock : Infinity;
      return { ...item, quantity: Math.min(maxStock, safeQty) };
    });
    cartRef.current = nextCart;
    setCart(nextCart);
    void syncServerCart(nextCart);
  };

  const toggleWishlist = (product: Product) => {
    const current = wishlistRef.current;
    const exists = current.some((item) => item.id === product.id);
    const nextWishlist = exists
      ? current.filter((item) => item.id !== product.id)
      : [...current, product];

    setWishlist(nextWishlist);

    if (backendUser) {
      apiFetch(`/api/wishlist/${encodeURIComponent(product.id)}/toggle`, { method: 'POST' }).catch((err: any) => {
        setWishlist(current);
        showToast(err?.message || 'Failed to update wishlist', 'error');
      });
    }

    showToast(
      exists ? `${product.name} removed from wishlist` : `${product.name} added to wishlist`,
      exists ? 'info' : 'success'
    );
  };

  const isInWishlist = (productId: string) => wishlist.some((item) => item.id === productId);

  const cartTotal = cart.reduce((total, item) => total + getEffectiveProductPrice(item) * (Number(item.quantity) || 1), 0);
  const cartCount = cart.reduce((total, item) => total + (Number(item.quantity) || 0), 0);

  const clearCart = () => {
    cartRef.current = [];
    setCart([]);
    try {
      if (backendUser?.id) {
        localStorage.removeItem(getUserCartKey(backendUser.id));
      } else {
        localStorage.removeItem('cart');
      }
    } catch {
      // ignore
    }
    void syncServerCart([]);
  };

  return (
    <ShopContext.Provider
      value={{
        cart,
        cartLoading,
        wishlist,
        addToCart,
        removeFromCart,
        updateQuantity,
        toggleWishlist,
        isInWishlist,
        cartTotal,
        cartCount,
        clearCart,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}

export function useShop() {
  const context = useContext(ShopContext);
  if (context === undefined) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
}
