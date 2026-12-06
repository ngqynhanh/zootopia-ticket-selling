export type GroupCategory = 'SCHOOL' | 'TRAVEL_AGENCY' | 'ENTERPRISE';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'DEPOSIT_PAID'
  | 'PAID'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUNDED';

export interface OrderItemRequest {
  ticketTypeId: number;
  quantity: number;
}

export interface OrderGroupRequest {
  category: GroupCategory;
  organization: string;
}

export interface CreateOrderRequest {
  visitDate: string; // yyyy-MM-dd
  items: OrderItemRequest[];
  group: OrderGroupRequest | null;
}

export interface OrderItemResponse {
  ticketCode: string;
  ticketName: string;
  unitPrice: number;
  quantity: number;
  entries: number;
  lineTotal: number;
}

export interface OrderGroupResponse {
  category: GroupCategory;
  organization: string;
  visitors: number;
  guides: number;
  deposit: number;
  balance: number;
}

export interface OrderResponse {
  id: number;
  code: string;
  userId: number;
  visitDate: string;
  status: OrderStatus;
  items: OrderItemResponse[];
  subtotal: number;
  discount: number;
  total: number;
  group: OrderGroupResponse | null;
  createdAt: string;
}

export interface TicketResponse {
  token: string;
  expiresAt: string;
  totalEntries: number;
  entriesRemaining: number;
}

export interface ScanTicketRequest {
  token: string;
  people: number;
}

export const GROUP_CATEGORY_META: Record<
  GroupCategory,
  { label: string; policyText: string; sampleOrg: string }
> = {
  SCHOOL: {
    label: 'Trường học / Cơ sở giáo dục',
    policyText: 'Giảm 20% tổng tiền vé (cần giấy giới thiệu hoặc danh sách đoàn).',
    sampleOrg: 'Trường Tiểu học Nguyễn Bỉnh Khiêm',
  },
  TRAVEL_AGENCY: {
    label: 'Công ty Du lịch / Lữ hành',
    policyText: 'Giảm 10% (đoàn < 100 khách) hoặc 15% (đoàn ≥ 100 khách).',
    sampleOrg: 'Công ty Du lịch Sài Gòn Tourist',
  },
  ENTERPRISE: {
    label: 'Doanh nghiệp / Tổ chức',
    policyText: 'Giảm 5% (đoàn < 100 khách) hoặc 12% (đoàn ≥ 100 khách).',
    sampleOrg: 'Công ty TNHH ABC Việt Nam',
  },
};

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  PENDING_REVIEW: {
    label: 'Chờ duyệt minh chứng',
    badgeClass: 'bg-blue-100 text-blue-800',
  },
  APPROVED: {
    label: 'Đã duyệt — Chờ đặt cọc',
    badgeClass: 'bg-indigo-100 text-indigo-800',
  },
  DEPOSIT_PAID: {
    label: 'Đã đặt cọc 30%',
    badgeClass: 'bg-cyan-100 text-cyan-800',
  },
  PAID: {
    label: 'Đã thanh toán',
    badgeClass: 'bg-green-100 text-green-800',
  },
  COMPLETED: {
    label: 'Đã sử dụng',
    badgeClass: 'bg-emerald-100 text-emerald-900',
  },
  CANCELLED: {
    label: 'Đã hủy',
    badgeClass: 'bg-red-100 text-red-700',
  },
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-gray-200 text-gray-700',
  },
  REFUNDED: {
    label: 'Đã hoàn tiền',
    badgeClass: 'bg-purple-100 text-purple-800',
  },
};

/** Tính ước lượng tỷ lệ chiết khấu vé đoàn khớp GroupCategory.java */
export function getGroupDiscountRate(category: GroupCategory, visitors: number): number {
  if (category === 'SCHOOL') return 0.2;
  if (category === 'TRAVEL_AGENCY') return visitors >= 100 ? 0.15 : 0.1;
  return visitors >= 100 ? 0.12 : 0.05;
}