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
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  addTicket: (ticket: TicketType, quantity?: number) => void;
  addCombo: (combo: Combo, quantity?: number) => void;
  updateQuantity: (kind: CartItemKind, id: number, quantity: number) => void;
  removeItem: (kind: CartItemKind, id: number) => void;
  clearCart: () => void;
}

const STORAGE_KEY = 'zoopass_cart_v2';

function loadInitialCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadInitialCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }, [items]);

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
      items,
      totalItems,
      subtotal,
      addTicket,
      addCombo,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, totalItems, subtotal, addTicket, addCombo, updateQuantity, removeItem, clearCart]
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