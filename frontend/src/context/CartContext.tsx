import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { TicketType } from '../types/catalog';

export interface CartItem {
  ticket: TicketType;
  quantity: number;
}

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  addItem: (ticket: TicketType, quantity?: number) => void;
  updateQuantity: (ticketId: number, quantity: number) => void;
  removeItem: (ticketId: number) => void;
  clearCart: () => void;
}

const STORAGE_KEY = 'zoopass_cart_v1';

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

  const addItem = useCallback((ticket: TicketType, quantity?: number) => {
    setItems((prev) => {
      const existing = prev.find((item) => item.ticket.id === ticket.id);
      if (existing) {
        const step = quantity ?? 1;
        return prev.map((item) =>
          item.ticket.id === ticket.id
            ? { ...item, ticket, quantity: item.quantity + step }
            : item
        );
      }
      const initialQty = Math.max(ticket.minQuantity || 1, quantity ?? ticket.minQuantity ?? 1);
      return [...prev, { ticket, quantity: initialQty }];
    });
  }, []);

  const updateQuantity = useCallback((ticketId: number, quantity: number) => {
    setItems((prev) => {
      if (quantity <= 0) {
        return prev.filter((item) => item.ticket.id !== ticketId);
      }
      return prev.map((item) => {
        if (item.ticket.id !== ticketId) return item;
        const minQty = item.ticket.minQuantity || 1;
        return { ...item, quantity: Math.max(minQty, quantity) };
      });
    });
  }, []);

  const removeItem = useCallback((ticketId: number) => {
    setItems((prev) => prev.filter((item) => item.ticket.id !== ticketId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.ticket.price * item.quantity, 0),
    [items]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totalItems,
      subtotal,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, totalItems, subtotal, addItem, updateQuantity, removeItem, clearCart]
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