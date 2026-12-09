import type { ListQueryParams } from './api';

export type OrderType = 'INDIVIDUAL' | 'GROUP';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PENDING_VERIFICATION'
  | 'REJECTED'
  | 'APPROVED'
  | 'AWAITING_DEPOSIT'
  | 'CONFIRMED'
  | 'PAID'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'CANCELLED';

export type GroupCategory =
  | 'PRESCHOOL'
  | 'SOCIAL_WELFARE'
  | 'REVOLUTIONARY_MERIT'
  | 'STANDARD';

export type VisitorGroup =
  | 'GENERAL'
  | 'ADULT'
  | 'CHILD'
  | 'INFANT'
  | 'STUDENT'
  | 'TEACHER'
  | 'BENEFICIARY'
  | 'SUPPORT_STAFF';

export type GuideLanguage = 'VI' | 'EN';

export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'NOT_REQUIRED';

export type DocumentType =
  | 'CONFIRMATION_LETTER'
  | 'BENEFICIARY_LIST'
  | 'MERIT_CERTIFICATE'
  | 'ID_CARD'
  | 'PORTRAIT_PHOTO'
  | 'OTHER';

export type TicketStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';

export type PaymentMethod = 'VNPAY' | 'MOCK' | string;
export type PaymentPurpose = 'FULL' | 'DEPOSIT' | 'REMAINING';
export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';

export type Gate = 'NBK_MAIN' | 'NBK_SIDE' | 'NTMK';

// ----- Orders & Group Bookings -------------------------------------------------

export interface OrderLineRequest {
  ticketTypeId?: number | null;
  comboId?: number | null;
  quantity: number;
}

export interface CreateOrderRequest {
  visitDate: string; // yyyy-MM-dd
  items: OrderLineRequest[];
  contactEmail?: string | null;
  contactPhone?: string | null;
  note?: string | null;
  policyAccepted: true;
}

export interface GroupLineRequest {
  ticketTypeId: number;
  visitorGroup: VisitorGroup;
  quantity: number;
}

export interface CreateGroupBookingRequest {
  visitDate: string; // yyyy-MM-dd
  category: GroupCategory;
  organizationName: string;
  organizationAddress?: string | null;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  guideLanguage?: GuideLanguage | null;
  note?: string | null;
  items: GroupLineRequest[];
  policyAccepted: true;
}

export interface GroupPolicyResponse {
  category: GroupCategory;
  name: string;
  minGroupSize: number;
  visitorDiscountPercent: number;
  beneficiaryDiscountPercent: number;
  staffDiscountPercent: number;
  trainDiscountPercent: number;
  freeAdultPerStudents: number | null;
  requiresVerification: boolean;
  depositPercent: number;
}

export interface OrderItemResponse {
  id: number;
  code: string;
  name: string;
  category: string;
  visitorGroup: VisitorGroup | null;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  lineTotal: number;
}

export interface OrderGroupResponse {
  id: number;
  category: GroupCategory;
  policyName: string;
  organizationName: string;
  organizationAddress: string | null;
  contactName: string;
  contactPhone: string;
  totalVisitors: number;
  guideCount: number;
  guideLanguage: GuideLanguage | null;
  usesTrain: boolean;
  depositAmount: number;
  verificationStatus: VerificationStatus;
  reviewedAt: string | null;
  rejectReason: string | null;
}

export interface OrderResponse {
  id: number;
  orderCode: string;
  type: OrderType;
  status: OrderStatus;
  visitDate: string;
  items: OrderItemResponse[];
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  nextPayment: number;
  contactEmail: string | null;
  contactPhone: string | null;
  note: string | null;
  paymentDeadline: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  group: OrderGroupResponse | null;
}

export interface MyOrdersSearchParams extends ListQueryParams {
  status?: OrderStatus | '';
}

// ----- Proof Documents & Staff Verification Queue ------------------------------

export interface VerificationResponse {
  id: number;
  groupBookingId: number;
  orderId: number;
  uploadedBy: number;
  documentType: DocumentType;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  status: VerificationStatus;
  reviewerId: number | null;
  reviewerNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  fileUrl: string;
}

export interface QueueItem {
  document: VerificationResponse;
  organizationName: string;
}

export interface ReviewDecisionRequest {
  approved: boolean;
  note?: string | null;
}

export interface VerificationQueueParams extends ListQueryParams {
  status?: VerificationStatus | '';
  documentType?: DocumentType | '';
  groupBookingId?: number;
  uploadedBy?: number;
  from?: string;
  to?: string;
}

// ----- E-Tickets ---------------------------------------------------------------

export interface TicketResponse {
  id: number;
  orderId: number;
  holderName: string;
  totalEntries: number;
  usedEntries: number;
  remainingEntries: number;
  maxPeoplePerScan: number;
  status: TicketStatus;
  validFrom: string;
  expiresAt: string;
  issuedAt: string;
  qrImageUrl: string;
}

export interface MyTicketsParams extends ListQueryParams {
  status?: TicketStatus | '';
  orderId?: number;
}

// ----- Payments (VNPay) --------------------------------------------------------

export interface VnPayLinkResponse {
  paymentId: number;
  transactionRef: string;
  purpose: PaymentPurpose;
  amount: number;
  paymentUrl: string;
  expiresAt: string;
}

export interface PaymentResponse {
  id: number;
  orderId: number;
  amount: number;
  method: PaymentMethod;
  purpose: PaymentPurpose;
  status: PaymentStatus;
  transactionRef: string;
  gatewayTxnNo: string | null;
  paidAt: string | null;
  createdAt: string;
}

// ----- Gate Check-in -----------------------------------------------------------

export interface GateOption {
  code: Gate;
  label: string;
}

export interface LookupTicketRequest {
  code: string;
}

export interface ScanTicketRequest {
  code: string;
  people: number;
  gate: Gate;
}

export interface GateTicketView {
  ticketId: number;
  orderCode: string;
  holderName: string;
  totalEntries: number;
  usedEntries: number;
  remainingEntries: number;
  maxPeoplePerScan: number;
  status: TicketStatus;
  validFrom: string;
  expiresAt: string;
  canEnter: boolean;
  reason: string | null;
}

export interface CheckInResponse {
  id: number;
  ticketId: number;
  staffId: number;
  peopleCount: number;
  gate: Gate;
  gateLabel: string;
  scannedAt: string;
}

export interface ScanResult {
  checkIn: CheckInResponse;
  ticket: GateTicketView;
}

// ----- Labels & Safe Fallback Helpers ------------------------------------------

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_PAYMENT: {
    label: 'Chờ thanh toán',
    badgeClass: 'bg-amber-100 text-amber-800',
  },
  PENDING_VERIFICATION: {
    label: 'Chờ duyệt minh chứng',
    badgeClass: 'bg-blue-100 text-blue-800',
  },
  REJECTED: {
    label: 'Bị từ chối — Cần bổ sung',
    badgeClass: 'bg-rose-100 text-rose-800',
  },
  APPROVED: {
    label: 'Đã duyệt — Chờ đặt cọc',
    badgeClass: 'bg-indigo-100 text-indigo-800',
  },
  AWAITING_DEPOSIT: {
    label: 'Chờ đặt cọc',
    badgeClass: 'bg-indigo-100 text-indigo-800',
  },
  CONFIRMED: {
    label: 'Đã đặt cọc',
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
  EXPIRED: {
    label: 'Hết hạn',
    badgeClass: 'bg-gray-200 text-gray-700',
  },
  CANCELLED: {
    label: 'Đã hủy',
    badgeClass: 'bg-red-100 text-red-700',
  },
};

export function getOrderStatusMeta(status: string): { label: string; badgeClass: string } {
  return (
    ORDER_STATUS_META[status as OrderStatus] ?? {
      label: status || 'Không xác định',
      badgeClass: 'bg-gray-100 text-gray-700',
    }
  );
}

export const GROUP_CATEGORY_LABELS: Record<GroupCategory, string> = {
  PRESCHOOL: 'Đoàn Mầm non',
  SOCIAL_WELFARE: 'Đoàn Bảo trợ xã hội / Trẻ em khó khăn',
  REVOLUTIONARY_MERIT: 'Đoàn Người có công cách mạng',
  STANDARD: 'Đoàn phổ thông (Trường học / Doanh nghiệp / Du lịch)',
};

export const VISITOR_GROUP_LABELS: Record<VisitorGroup, string> = {
  GENERAL: 'Khách thông thường',
  ADULT: 'Người lớn',
  CHILD: 'Trẻ em',
  INFANT: 'Trẻ dưới 1m',
  STUDENT: 'Học sinh / Sinh viên',
  TEACHER: 'Giáo viên / Phụ huynh đi kèm',
  BENEFICIARY: 'Đối tượng chính sách / Bảo trợ',
  SUPPORT_STAFF: 'Nhân viên hỗ trợ đi kèm',
};

export const GROUP_BOOKING_VISITOR_GROUPS: VisitorGroup[] = [
  'ADULT',
  'CHILD',
  'STUDENT',
  'TEACHER',
  'BENEFICIARY',
  'SUPPORT_STAFF',
];

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  CONFIRMATION_LETTER: 'Công văn / Giấy giới thiệu đoàn',
  BENEFICIARY_LIST: 'Danh sách thành viên / đối tượng',
  MERIT_CERTIFICATE: 'Giấy chứng nhận người có công',
  ID_CARD: 'CCCD / Giấy tờ tùy thân',
  PORTRAIT_PHOTO: 'Ảnh chân dung',
  OTHER: 'Tài liệu minh chứng khác',
};

export const TICKET_STATUS_META: Record<
  TicketStatus,
  { label: string; badgeClass: string }
> = {
  ACTIVE: { label: 'Còn hiệu lực', badgeClass: 'bg-green-100 text-green-800' },
  USED: { label: 'Đã dùng hết lượt', badgeClass: 'bg-gray-200 text-gray-700' },
  EXPIRED: { label: 'Đã hết hạn', badgeClass: 'bg-amber-100 text-amber-800' },
  REVOKED: { label: 'Đã thu hồi', badgeClass: 'bg-red-100 text-red-700' },
};

export function getTicketStatusMeta(status: string): { label: string; badgeClass: string } {
  return (
    TICKET_STATUS_META[status as TicketStatus] ?? {
      label: status || 'Không xác định',
      badgeClass: 'bg-gray-100 text-gray-700',
    }
  );
}