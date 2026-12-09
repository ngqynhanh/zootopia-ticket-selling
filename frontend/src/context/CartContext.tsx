import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Combo, TicketType } from '../types/catalog';
import { useAuth } from './AuthContext';

export type CartItemKind = 'TICKET' | 'COMBO';

export interface CartItem {
  kind: CartItemKind;
  id: number;
  code: string;
  name: string;
  price: number;
  minQuantity: number;
  maxQuantity?: number | null;
  quantity: number;
}

interface CartContextValue {
  /** false với STAFF / MANAGER / ADMIN: tài khoản nội bộ không mua vé. */
  canBuy: boolean;
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  addTicket: (ticket: TicketType, quantity?: number) => void;
  addCombo: (combo: Combo, quantity?: number) => void;
  updateQuantity: (kind: CartItemKind, id: number, quantity: number) => void;
  removeItem: (kind: CartItemKind, id: number) => void;
  clearCart: () => void;
}

// Mỗi tài khoản có giỏ riêng (khách chưa đăng nhập dùng giỏ "guest"), để đổi tài khoản không mang
// theo giỏ của người khác.
const STORAGE_PREFIX = 'zoopass_cart_v3';
const GUEST = 'guest';

function storageKey(owner: string): string {
  return `${STORAGE_PREFIX}:${owner}`;
}

function readCart(owner: string): CartItem[] {
  try {
    const raw = window.localStorage.getItem(storageKey(owner));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

function writeCart(owner: string, items: CartItem[]): void {
  try {
    if (items.length === 0) window.localStorage.removeItem(storageKey(owner));
    else window.localStorage.setItem(storageKey(owner), JSON.stringify(items));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

/**
 * Giỏ của người vừa đăng nhập. Nếu họ chọn vé lúc chưa đăng nhập (giỏ guest) mà giỏ tài khoản đang
 * trống, chuyển giỏ guest sang tài khoản đó.
 */
function cartFor(owner: string): CartItem[] {
  const own = readCart(owner);
  if (owner === GUEST || own.length > 0) return own;
  const guest = readCart(GUEST);
  if (guest.length > 0) {
    writeCart(owner, guest);
    writeCart(GUEST, []);
  }
  return guest;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, isInitializing } = useAuth();
  // Chờ khôi phục phiên xong mới biết giỏ của ai
  const owner = isInitializing ? null : user ? String(user.id) : GUEST;
  const canBuy = !user || user.role === 'CUSTOMER';

  const [cartOwner, setCartOwner] = useState<string | null>(owner);
  const [items, setItems] = useState<CartItem[]>(() => (owner ? cartFor(owner) : []));

  // Đổi tài khoản (đăng nhập / đăng xuất / chuyển acc) → nạp giỏ của người mới
  if (owner !== cartOwner) {
    setCartOwner(owner);
    setItems(owner ? cartFor(owner) : []);
  }

  useEffect(() => {
    if (cartOwner) writeCart(cartOwner, items);
  }, [cartOwner, items]);

  const upsertItem = useCallback((entry: Omit<CartItem, 'quantity'>, stepQty?: number) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.kind === entry.kind && i.id === entry.id);
      if (existing) {
        const nextQty = existing.quantity + (stepQty ?? 1);
        const capped = entry.maxQuantity ? Math.min(entry.maxQuantity, nextQty) : nextQty;
        return prev.map((i) =>
          i.kind === entry.kind && i.id === entry.id
            ? { ...entry, quantity: Math.max(entry.minQuantity, capped) }
            : i
        );
      }
      const initialQty = Math.max(entry.minQuantity, stepQty ?? entry.minQuantity);
      const capped = entry.maxQuantity ? Math.min(entry.maxQuantity, initialQty) : initialQty;
      return [...prev, { ...entry, quantity: capped }];
    });
  }, []);

  const addTicket = useCallback(
    (ticket: TicketType, quantity?: number) => {
      upsertItem(
        {
          kind: 'TICKET',
          id: ticket.id,
          code: ticket.code,
          name: ticket.name,
          price: ticket.price,
          minQuantity: Math.max(1, ticket.minQuantity || 1),
          maxQuantity: 500,
        },
        quantity
      );
    },
    [upsertItem]
  );

  const addCombo = useCallback(
    (combo: Combo, quantity?: number) => {
      upsertItem(
        {
          kind: 'COMBO',
          id: combo.id,
          code: combo.code,
          name: combo.name,
          price: combo.price,
          minQuantity: Math.max(1, combo.minParticipants || 1),
          maxQuantity: combo.maxParticipants ?? 500,
        },
        quantity
      );
    },
    [upsertItem]
  );

  const updateQuantity = useCallback((kind: CartItemKind, id: number, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((item) => !(item.kind === kind && item.id === id));
      }
      return prev.map((item) => {
        if (item.kind !== kind || item.id !== id) return item;
        const clampedMin = Math.max(item.minQuantity || 1, quantity);
        const clamped = item.maxQuantity ? Math.min(item.maxQuantity, clampedMin) : clampedMin;
        return { ...item, quantity: clamped };
      });
    });
  }, []);

  const removeItem = useCallback((kind: CartItemKind, id: number) => {
    setItems((prev) => prev.filter((item) => !(item.kind === kind && item.id === id)));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [items]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      canBuy,
      items,
      totalItems,
      subtotal,
      addTicket,
      addCombo,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [canBuy, items, totalItems, subtotal, addTicket, addCombo, updateQuantity, removeItem, clearCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}