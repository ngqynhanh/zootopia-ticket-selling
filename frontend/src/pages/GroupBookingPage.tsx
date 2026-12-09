import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { z } from 'zod';
import { catalogApi } from '../api/catalogApi';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { useAuth } from '../context/AuthContext';
import type { TicketType } from '../types/catalog';
import {
  DOCUMENT_TYPE_LABELS,
  GROUP_BOOKING_VISITOR_GROUPS,
  GROUP_CATEGORY_LABELS,
  VISITOR_GROUP_LABELS,
  getOrderStatusMeta,
  type DocumentType,
  type GroupCategory,
  type GroupPolicyResponse,
  type GuideLanguage,
  type OrderResponse,
  type VisitorGroup,
} from '../types/order';
import { formatVnd, todayLocal } from '../utils/format';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PROOF_FILES = 10;
const VN_PHONE_REGEX = /^(0|\+84)[35789]\d{8}$/;

const ALLOWED_EXT_BY_MIME: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
};

const ALL_GROUP_CATEGORIES: GroupCategory[] = [
  'PRESCHOOL',
  'SOCIAL_WELFARE',
  'REVOLUTIONARY_MERIT',
  'STANDARD',
];

const ALL_DOCUMENT_TYPES = Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[];

function addDaysLocal(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function validateProofFile(file: File): string | null {
  if (file.size === 0) return 'Tệp tin rỗng. Vui lòng chọn tệp hợp lệ.';
  if (file.size > MAX_FILE_BYTES) return 'Dung lượng mỗi tệp tối đa 5 MB.';

  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const allowedExts = ALLOWED_EXT_BY_MIME[file.type];
  if (!allowedExts || !allowedExts.includes(ext)) {
    return 'Chỉ chấp nhận tệp định dạng JPG, PNG, WEBP hoặc PDF.';
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function defaultVisitorGroupForCategory(cat: GroupCategory): VisitorGroup {
  if (cat === 'PRESCHOOL') return 'STUDENT';
  if (cat === 'SOCIAL_WELFARE' || cat === 'REVOLUTIONARY_MERIT') return 'BENEFICIARY';
  return 'ADULT';
}

interface GroupLineDraft {
  uid: string;
  ticketTypeId: number;
  visitorGroup: VisitorGroup;
  quantity: number;
}

interface QueuedProofFile {
  uid: string;
  file: File;
  documentType: DocumentType;
  previewUrl: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  errorMsg?: string;
}

const groupBookingSchema = z.object({
  visitDate: z
    .string()
    .min(1, 'Vui lòng chọn ngày tham quan.')
    .refine((val) => val >= todayLocal(), 'Ngày tham quan không được ở trong quá khứ.'),
  category: z.enum(['PRESCHOOL', 'SOCIAL_WELFARE', 'REVOLUTIONARY_MERIT', 'STANDARD']),
  organizationName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập tên đơn vị / trường học / tổ chức.')
    .max(200, 'Tên đơn vị tối đa 200 ký tự.'),
  organizationAddress: z.string().trim().max(300, 'Địa chỉ tối đa 300 ký tự.'),
  contactName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập họ tên người liên hệ.')
    .max(120, 'Tên người liên hệ tối đa 120 ký tự.'),
  contactPhone: z
    .string()
    .trim()
    .regex(VN_PHONE_REGEX, 'Số điện thoại Việt Nam gồm 10 số (bắt đầu bằng 03, 05, 07, 08, 09).'),
  contactEmail: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      'Email không đúng định dạng.'
    ),
  guideLanguage: z.enum(['', 'VI', 'EN']),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự.'),
  policyAccepted: z.boolean().refine((val) => val === true, {
    message: 'Vui lòng đồng ý với chính sách đặt vé đoàn.',
  }),
});

type GroupBookingFormValues = z.infer<typeof groupBookingSchema>;

export function GroupBookingPage() {
  const [today] = useState(todayLocal);
  const [maxDate] = useState(() => addDaysLocal(todayLocal(), 30));
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();

  const [tickets, setTickets] = useState<TicketType[]>([]);
  const [policies, setPolicies] = useState<GroupPolicyResponse[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Các dòng vé của đoàn
  const lineIdSeq = useRef(1);
  const [lines, setLines] = useState<GroupLineDraft[]>([]);

  // Danh sách tệp minh chứng kèm preview
  const fileIdSeq = useRef(1);
  const [proofFiles, setProofFiles] = useState<QueuedProofFile[]>([]);
  const proofFilesRef = useRef<QueuedProofFile[]>([]);
  const [pendingDocType, setPendingDocType] = useState<DocumentType>('CONFIRMATION_LETTER');
  const [fileError, setFileError] = useState<string | null>(null);

  // Kết quả tạo đơn & thanh toán cọc ngay (nếu không cần duyệt minh chứng)
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<OrderResponse | null>(null);
  const [payingMode, setPayingMode] = useState<'vnpay' | 'mock' | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<GroupBookingFormValues>({
    resolver: zodResolver(groupBookingSchema),
    mode: 'onTouched',
    defaultValues: {
      visitDate: today,
      category: 'STANDARD',
      organizationName: '',
      organizationAddress: '',
      contactName: user?.fullName ?? '',
      contactPhone: user?.phone ?? '',
      contactEmail: user?.email ?? '',
      guideLanguage: '',
      note: '',
      policyAccepted: false,
    },
  });

  const selectedCategory = useWatch({ control, name: 'category' });
  const selectedGuideLang = useWatch({ control, name: 'guideLanguage' });

  useEffect(() => {
    proofFilesRef.current = proofFiles;
  }, [proofFiles]);

  // Thu hồi toàn bộ Object URL khi rời trang
  useEffect(() => {
    return () => {
      proofFilesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  // Tải danh sách vé & chính sách đoàn động từ Backend
  useEffect(() => {
    const controller = new AbortController();

    const loadInitial = async () => {
      setIsLoadingData(true);
      setLoadError(null);
      try {
        const ticketsPromise = catalogApi.getTicketTypes(
          { active: true, page: 0, size: 50 },
          controller.signal
        );
        const policiesPromise = isAuthenticated
          ? orderApi.getGroupPolicies(controller.signal)
          : Promise.resolve([] as GroupPolicyResponse[]);

        const [ticketsRes, policiesRes] = await Promise.all([ticketsPromise, policiesPromise]);
        if (controller.signal.aborted) return;

        // Vé đoàn chỉ hỗ trợ GATE, TRAIN, TOUR theo quy định Backend
        const eligible = ticketsRes.content.filter((t) =>
          ['GATE', 'TRAIN', 'TOUR'].includes(t.category)
        );
        const finalTickets = eligible.length > 0 ? eligible : ticketsRes.content;
        setTickets(finalTickets);
        setPolicies(policiesRes);

        if (finalTickets.length > 0) {
          setLines((prev) =>
            prev.length > 0
              ? prev
              : [
                  {
                    uid: `line-${lineIdSeq.current++}`,
                    ticketTypeId: finalTickets[0].id,
                    visitorGroup: 'ADULT',
                    quantity: 10,
                  },
                ]
          );
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setLoadError(apiErr?.message || 'Không thể tải bảng giá vé và chính sách vé đoàn.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingData(false);
        }
      }
    };

    void loadInitial();
    return () => controller.abort();
  }, [isAuthenticated]);

  const activePolicy = useMemo(
    () => policies.find((p) => p.category === selectedCategory) ?? null,
    [policies, selectedCategory]
  );

  const minGroupSize = activePolicy?.minGroupSize ?? 10;
  const requiresVerification = activePolicy?.requiresVerification ?? selectedCategory !== 'STANDARD';

  const ticketById = useMemo(() => {
    const map = new Map<number, TicketType>();
    tickets.forEach((t) => map.set(t.id, t));
    return map;
  }, [tickets]);

  const totalGateVisitors = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const ticket = ticketById.get(line.ticketTypeId);
        if (!ticket || ticket.category !== 'GATE') return sum;
        return sum + line.quantity * (ticket.entriesPerUnit || 1);
      }, 0),
    [lines, ticketById]
  );

  const rawSubtotal = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const ticket = ticketById.get(line.ticketTypeId);
        return sum + (ticket ? ticket.price * line.quantity : 0);
      }, 0),
    [lines, ticketById]
  );

  const estimatedGuides = useMemo(() => {
    if (!selectedGuideLang || totalGateVisitors <= 0) return 0;
    return Math.ceil(totalGateVisitors / 50);
  }, [selectedGuideLang, totalGateVisitors]);

  const addLine = () => {
    if (tickets.length === 0 || lines.length >= 20) return;
    setLines((prev) => [
      ...prev,
      {
        uid: `line-${lineIdSeq.current++}`,
        ticketTypeId: tickets[0].id,
        visitorGroup: defaultVisitorGroupForCategory(selectedCategory),
        quantity: 1,
      },
    ]);
  };

  const updateLine = (uid: string, patch: Partial<Omit<GroupLineDraft, 'uid'>>) => {
    setLines((prev) => prev.map((line) => (line.uid === uid ? { ...line, ...patch } : line)));
  };

  const removeLine = (uid: string) => {
    setLines((prev) => prev.filter((line) => line.uid !== uid));
  };

  const handleAddProofFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    setFileError(null);
    if (selected.length === 0) return;

    if (proofFiles.length + selected.length > MAX_PROOF_FILES) {
      setFileError(`Mỗi đơn đoàn chỉ được tải tối đa ${MAX_PROOF_FILES} tệp minh chứng.`);
      return;
    }

    const validEntries: QueuedProofFile[] = [];
    for (const file of selected) {
      const err = validateProofFile(file);
      if (err) {
        setFileError(`${file.name}: ${err}`);
        validEntries.forEach((v) => URL.revokeObjectURL(v.previewUrl));
        return;
      }
      validEntries.push({
        uid: `file-${fileIdSeq.current++}`,
        file,
        documentType: pendingDocType,
        previewUrl: URL.createObjectURL(file),
        status: 'pending',
      });
    }

    setProofFiles((prev) => [...prev, ...validEntries]);
  };

  const updateProofDocType = (uid: string, documentType: DocumentType) => {
    setProofFiles((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, documentType } : item))
    );
  };

  const removeProofFile = (uid: string) => {
    setProofFiles((prev) => {
      const target = prev.find((i) => i.uid === uid);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.uid !== uid);
    });
  };

  const uploadSingleProof = async (groupBookingId: number, item: QueuedProofFile) => {
    setProofFiles((prev) =>
      prev.map((p) => (p.uid === item.uid ? { ...p, status: 'uploading', errorMsg: undefined } : p))
    );
    try {
      await orderApi.uploadGroupDocument(groupBookingId, item.file, item.documentType);
      setProofFiles((prev) =>
        prev.map((p) => (p.uid === item.uid ? { ...p, status: 'done', errorMsg: undefined } : p))
      );
    } catch (err) {
      const apiErr = getApiError(err);
      setProofFiles((prev) =>
        prev.map((p) =>
          p.uid === item.uid
            ? { ...p, status: 'error', errorMsg: apiErr?.message || 'Tải tệp thất bại.' }
            : p
        )
      );
    }
  };

  const onSubmit = async (values: GroupBookingFormValues) => {
    setSubmitError(null);
    setFileError(null);

    const validLines = lines.filter((l) => l.quantity >= 1);
    if (validLines.length === 0) {
      setSubmitError('Vui lòng chọn ít nhất 1 dòng vé cho đoàn.');
      return;
    }

    if (totalGateVisitors < minGroupSize) {
      setSubmitError(
        `Đoàn cần tối thiểu ${minGroupSize} vé cổng (hiện tại mới chọn ${totalGateVisitors} lượt vé cổng).`
      );
      return;
    }

    if (requiresVerification && proofFiles.length === 0) {
      setFileError(
        'Nhóm đoàn này yêu cầu ít nhất 1 tệp minh chứng (JPG, PNG, WEBP hoặc PDF ≤ 5 MB).'
      );
      return;
    }

    try {
      const order = await orderApi.createGroupBooking({
        visitDate: values.visitDate,
        category: values.category,
        organizationName: values.organizationName.trim(),
        organizationAddress: values.organizationAddress.trim() || undefined,
        contactName: values.contactName.trim(),
        contactPhone: values.contactPhone.trim(),
        contactEmail: values.contactEmail.trim() || undefined,
        guideLanguage: (values.guideLanguage || null) as GuideLanguage | null,
        note: values.note.trim() || undefined,
        items: validLines.map((line) => ({
          ticketTypeId: line.ticketTypeId,
          visitorGroup: line.visitorGroup,
          quantity: line.quantity,
        })),
        policyAccepted: true,
      });

      setCreatedOrder(order);

      const groupBookingId = order.group?.id;
      if (groupBookingId && proofFiles.length > 0) {
        for (const item of proofFiles) {
          await uploadSingleProof(groupBookingId, item);
        }
      }
    } catch (err) {
      const apiErr = getApiError(err);
      setSubmitError(
        apiErr?.message || 'Không thể gửi yêu cầu đặt vé đoàn lúc này. Vui lòng kiểm tra lại thông tin.'
      );
    }
  };

  const handleDepositVnPay = async () => {
    if (!createdOrder) return;
    setPayingMode('vnpay');
    setSubmitError(null);
    try {
      const link = await orderApi.createVnPayLink(createdOrder.id);
      window.location.href = link.paymentUrl;
    } catch (err) {
      const apiErr = getApiError(err);
      setSubmitError(apiErr?.message || 'Không thể khởi tạo cổng thanh toán VNPay.');
      setPayingMode(null);
    }
  };

  const handleDepositMock = async () => {
    if (!createdOrder) return;
    setPayingMode('mock');
    setSubmitError(null);
    try {
      const updated = await orderApi.payOrderMock(createdOrder.id);
      setCreatedOrder(updated);
    } catch (err) {
      const apiErr = getApiError(err);
      setSubmitError(apiErr?.message || 'Thanh toán đặt cọc thất bại.');
    } finally {
      setPayingMode(null);
    }
  };

  // Màn hình kết quả sau khi tạo đơn đoàn
  if (createdOrder) {
    const statusMeta = getOrderStatusMeta(createdOrder.status);
    const groupBookingId = createdOrder.group?.id;
    const canDepositNow =
      (createdOrder.status === 'AWAITING_DEPOSIT' || createdOrder.status === 'APPROVED') &&
      createdOrder.nextPayment > 0;

    return (
      <div className="max-w-2xl mx-auto py-4">
        <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <CheckCircle2 className="h-12 w-12 text-green-600 mx-auto" aria-hidden="true" />
            <h1 className="text-2xl font-bold text-gray-900">Đã tiếp nhận đơn vé đoàn!</h1>
            <p className="text-sm text-gray-600">
              Mã đơn hàng:{' '}
              <span className="font-mono font-bold text-zoo-green">{createdOrder.orderCode}</span>
            </p>
            <span
              className={`inline-flex px-3 py-1 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {submitError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Tiến trình tải từng tệp minh chứng */}
          {proofFiles.length > 0 && (
            <div className="rounded-xl border border-gray-200 p-4 space-y-2.5">
              <p className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                Trạng thái tải tệp minh chứng
              </p>
              {proofFiles.map((item) => (
                <div
                  key={item.uid}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-gray-50"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{item.file.name}</p>
                    <p className="text-gray-500">{DOCUMENT_TYPE_LABELS[item.documentType]}</p>
                    {item.errorMsg && <p className="text-red-600 mt-0.5">{item.errorMsg}</p>}
                  </div>
                  <div className="shrink-0">
                    {item.status === 'uploading' && (
                      <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Đang tải...
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="inline-flex items-center gap-1 text-green-700 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Đã gửi
                      </span>
                    )}
                    {item.status === 'error' && groupBookingId && (
                      <button
                        type="button"
                        onClick={() => void uploadSingleProof(groupBookingId, item)}
                        className="px-2.5 py-1 rounded-md bg-red-600 text-white font-semibold hover:bg-red-700"
                      >
                        Thử lại
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Bảng giá chính thức từ máy chủ */}
          <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Đơn vị</span>
              <span className="font-semibold text-gray-900">
                {createdOrder.group?.organizationName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Chính sách áp dụng</span>
              <span className="font-semibold text-gray-900">
                {createdOrder.group?.policyName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Ngày tham quan</span>
              <span className="font-semibold text-gray-900">{createdOrder.visitDate}</span>
            </div>
            {createdOrder.group && (
              <div className="flex justify-between">
                <span className="text-gray-600">Quy mô &amp; Thuyết minh viên</span>
                <span className="font-semibold text-gray-900">
                  {createdOrder.group.totalVisitors} khách
                  {createdOrder.group.guideCount > 0
                    ? ` · ${createdOrder.group.guideCount} HDV (${createdOrder.group.guideLanguage})`
                    : ''}
                </span>
              </div>
            )}

            <div className="border-t border-gray-200 pt-2.5 space-y-1.5 text-xs">
              {createdOrder.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span className="text-gray-700">
                    {item.name}
                    {item.visitorGroup ? ` (${VISITOR_GROUP_LABELS[item.visitorGroup]})` : ''} ×{' '}
                    <strong>{item.quantity}</strong>
                    {item.discountPercent > 0 && (
                      <span className="ml-1 text-green-700">(-{item.discountPercent}%)</span>
                    )}
                  </span>
                  <span className="font-semibold text-gray-900">{formatVnd(item.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="border-t border-gray-200 pt-2.5 space-y-1">
              <div className="flex justify-between text-xs text-gray-600">
                <span>Tạm tính</span>
                <span>{formatVnd(createdOrder.subtotal)}</span>
              </div>
              {createdOrder.discountAmount > 0 && (
                <div className="flex justify-between text-xs text-green-700 font-medium">
                  <span>Chiết khấu đoàn</span>
                  <span>− {formatVnd(createdOrder.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-gray-900 pt-1">
                <span>Tổng giá trị đơn</span>
                <span className="text-zoo-green text-base">
                  {formatVnd(createdOrder.totalAmount)}
                </span>
              </div>
              {createdOrder.group && (
                <div className="flex justify-between text-xs text-gray-600">
                  <span>Tiền đặt cọc</span>
                  <span className="font-semibold text-gray-900">
                    {formatVnd(createdOrder.group.depositAmount)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {canDepositNow && (
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => void handleDepositVnPay()}
                  disabled={payingMode !== null}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
                >
                  {payingMode === 'vnpay' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Đặt cọc VNPay ({formatVnd(createdOrder.nextPayment)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleDepositMock()}
                  disabled={payingMode !== null}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-ticket-gold text-zoo-green-dark text-sm font-bold hover:bg-amber-400 disabled:opacity-60"
                >
                  {payingMode === 'mock' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Đặt cọc nhanh (Test)</span>
                </button>
              </div>
            )}

            <Link
              to="/orders"
              className="w-full inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl border border-zoo-green text-zoo-green text-sm font-semibold hover:bg-green-50"
            >
              <span>Theo dõi trạng thái tại Vé của tôi</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-2 text-ticket-gold text-xs font-bold uppercase tracking-wider mb-2">
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Chính sách khách đoàn (≥ {minGroupSize} khách)</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">
          Đăng ký Vé đoàn &amp; Nộp minh chứng trực tuyến
        </h1>
        <p className="mt-2 text-sm sm:text-base text-gray-100 max-w-2xl">
          Chiết khấu, số lượng thuyết minh viên (1 HDV / 50 khách) và tiền đặt cọc được hệ thống
          tính tự động theo chính sách thực tế của Thảo Cầm Viên.
        </p>
      </section>

      {!isAuthenticated && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950">
          <p>
            Đăng nhập để hệ thống tải chính sách ưu đãi chi tiết cho từng nhóm đoàn và gửi hồ sơ đặt
            vé đoàn trực tuyến.
          </p>
          <Link
            to="/login"
            state={{ from: location }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark shrink-0"
          >
            <span>Đăng nhập ngay</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start"
      >
        {/* Cột trái: 3 bước đăng ký */}
        <div className="lg:col-span-2 space-y-6">
          {/* Phần 1: Loại đoàn & Thông tin đơn vị */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-5">
            <h2 className="text-lg font-bold text-gray-900">1. Loại đoàn &amp; Thông tin liên hệ</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ALL_GROUP_CATEGORIES.map((cat) => {
                const policy = policies.find((p) => p.category === cat);
                const isSelected = selectedCategory === cat;
                return (
                  <label
                    key={cat}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-colors space-y-1.5 ${
                      isSelected
                        ? 'border-zoo-green bg-green-50 ring-2 ring-green-200'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <input
                      type="radio"
                      value={cat}
                      {...register('category')}
                      className="sr-only"
                    />
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-gray-900">
                        {policy?.name || GROUP_CATEGORY_LABELS[cat]}
                      </p>
                      {policy && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                            policy.requiresVerification
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-green-100 text-green-800'
                          }`}
                        >
                          {policy.requiresVerification ? 'Cần minh chứng' : 'Duyệt tự động'}
                        </span>
                      )}
                    </div>

                    {policy ? (
                      <ul className="text-[11px] text-gray-600 space-y-0.5">
                        <li>
                          • Tối thiểu {policy.minGroupSize} khách · Đặt cọc {policy.depositPercent}%
                        </li>
                        {policy.visitorDiscountPercent > 0 && (
                          <li>• Giảm {policy.visitorDiscountPercent}% vé khách/học sinh</li>
                        )}
                        {policy.beneficiaryDiscountPercent > 0 && (
                          <li>• Giảm {policy.beneficiaryDiscountPercent}% đối tượng chính sách</li>
                        )}
                        {policy.staffDiscountPercent > 0 && (
                          <li>• Giảm {policy.staffDiscountPercent}% nhân viên hỗ trợ</li>
                        )}
                        {policy.trainDiscountPercent > 0 && (
                          <li>• Giảm {policy.trainDiscountPercent}% vé xe lửa</li>
                        )}
                        {policy.freeAdultPerStudents && (
                          <li>
                            • Miễn phí 1 giáo viên/người lớn mỗi {policy.freeAdultPerStudents} bé
                          </li>
                        )}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-gray-500">
                        Đăng nhập để xem tỷ lệ chiết khấu chi tiết từ máy chủ.
                      </p>
                    )}
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="gb-org" className="block text-sm font-medium text-gray-700 mb-1">
                  Tên đơn vị / Tổ chức <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-org"
                  type="text"
                  placeholder="VD: Trường Mầm non Hoa Sen"
                  {...register('organizationName')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.organizationName
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.organizationName && (
                  <p className="mt-1 text-xs text-red-600">{errors.organizationName.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="gb-date" className="block text-sm font-medium text-gray-700 mb-1">
                  Ngày tham quan <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-date"
                  type="date"
                  min={today}
                  max={maxDate}
                  {...register('visitDate')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.visitDate
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.visitDate && (
                  <p className="mt-1 text-xs text-red-600">{errors.visitDate.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="gb-addr" className="block text-sm font-medium text-gray-700 mb-1">
                  Địa chỉ đơn vị <span className="text-xs text-gray-400">(tùy chọn)</span>
                </label>
                <input
                  id="gb-addr"
                  type="text"
                  placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố"
                  {...register('organizationAddress')}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                />
                {errors.organizationAddress && (
                  <p className="mt-1 text-xs text-red-600">{errors.organizationAddress.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="gb-contact-name"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Người liên hệ <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-contact-name"
                  type="text"
                  placeholder="Nguyễn Văn A"
                  {...register('contactName')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.contactName
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.contactName && (
                  <p className="mt-1 text-xs text-red-600">{errors.contactName.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="gb-contact-phone"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Số điện thoại liên hệ <span className="text-red-500">*</span>
                </label>
                <input
                  id="gb-contact-phone"
                  type="tel"
                  placeholder="0901234567"
                  {...register('contactPhone')}
                  className={`w-full px-3.5 py-2.5 rounded-lg border text-sm focus:outline-none focus:ring-2 ${
                    errors.contactPhone
                      ? 'border-red-400 focus:ring-red-200'
                      : 'border-gray-300 focus:ring-green-200 focus:border-zoo-green'
                  }`}
                />
                {errors.contactPhone && (
                  <p className="mt-1 text-xs text-red-600">{errors.contactPhone.message}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="gb-contact-email"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Email nhận thông báo <span className="text-xs text-gray-400">(tùy chọn)</span>
                </label>
                <input
                  id="gb-contact-email"
                  type="email"
                  placeholder={user?.email || 'Mặc định dùng email tài khoản'}
                  {...register('contactEmail')}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                />
                {errors.contactEmail && (
                  <p className="mt-1 text-xs text-red-600">{errors.contactEmail.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="gb-guide" className="block text-sm font-medium text-gray-700 mb-1">
                  Dịch vụ thuyết minh viên (1 HDV / 50 khách)
                </label>
                <select
                  id="gb-guide"
                  {...register('guideLanguage')}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                >
                  <option value="">Không đăng ký thuyết minh viên</option>
                  <option value="VI">Tiếng Việt (VI)</option>
                  <option value="EN">Tiếng Anh (EN)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="gb-note" className="block text-sm font-medium text-gray-700 mb-1">
                  Ghi chú thêm <span className="text-xs text-gray-400">(tùy chọn)</span>
                </label>
                <textarea
                  id="gb-note"
                  rows={2}
                  placeholder="Giờ đến dự kiến, yêu cầu xe điện hoặc hỗ trợ đặc biệt..."
                  {...register('note')}
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                />
                {errors.note && <p className="mt-1 text-xs text-red-600">{errors.note.message}</p>}
              </div>
            </div>
          </section>

          {/* Phần 2: Chọn các dòng vé & đối tượng */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  2. Danh sách vé &amp; Phân nhóm khách
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Chọn đúng đối tượng cho từng dòng vé để máy chủ áp dụng chiết khấu chính xác.
                </p>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  totalGateVisitors >= minGroupSize
                    ? 'bg-green-100 text-green-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                Vé cổng: {totalGateVisitors} / tối thiểu {minGroupSize}
              </span>
            </div>

            {isLoadingData ? (
              <div className="py-10 flex items-center justify-center text-gray-500 gap-2 text-sm">
                <Loader2 className="h-5 w-5 animate-spin text-zoo-green" aria-hidden="true" />
                <span>Đang tải danh sách loại vé...</span>
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800"
              >
                {loadError}
              </div>
            ) : (
              <div className="space-y-3">
                {lines.map((line, index) => {
                  const ticket = ticketById.get(line.ticketTypeId);
                  return (
                    <div
                      key={line.uid}
                      className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/70 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                    >
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`gb-ticket-${line.uid}`}
                          className="block text-xs font-medium text-gray-600 mb-1"
                        >
                          Loại vé #{index + 1}
                        </label>
                        <select
                          id={`gb-ticket-${line.uid}`}
                          value={line.ticketTypeId}
                          onChange={(e) =>
                            updateLine(line.uid, { ticketTypeId: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                        >
                          {tickets.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({formatVnd(t.price)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`gb-vg-${line.uid}`}
                          className="block text-xs font-medium text-gray-600 mb-1"
                        >
                          Đối tượng
                        </label>
                        <select
                          id={`gb-vg-${line.uid}`}
                          value={line.visitorGroup}
                          onChange={(e) =>
                            updateLine(line.uid, {
                              visitorGroup: e.target.value as VisitorGroup,
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                        >
                          {GROUP_BOOKING_VISITOR_GROUPS.map((vg) => (
                            <option key={vg} value={vg}>
                              {VISITOR_GROUP_LABELS[vg]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`gb-qty-${line.uid}`}
                          className="block text-xs font-medium text-gray-600 mb-1"
                        >
                          Số lượng
                        </label>
                        <input
                          id={`gb-qty-${line.uid}`}
                          type="number"
                          min={1}
                          max={1000}
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(line.uid, {
                              quantity: Math.max(1, Math.min(1000, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                        />
                      </div>

                      <div className="sm:col-span-1 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => removeLine(line.uid)}
                          disabled={lines.length <= 1}
                          aria-label="Xóa dòng vé"
                          className="p-2 rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      {ticket && (
                        <div className="sm:col-span-12 flex justify-between text-xs text-gray-500 pt-1 border-t border-gray-200/70">
                          <span>Nhóm: {ticket.category}</span>
                          <span>
                            Tạm tính dòng:{' '}
                            <strong className="text-gray-800">
                              {formatVnd(ticket.price * line.quantity)}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={addLine}
                  disabled={tickets.length === 0 || lines.length >= 20}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-dashed border-zoo-green text-zoo-green text-xs font-semibold hover:bg-green-50 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Thêm dòng vé / đối tượng khác</span>
                </button>
              </div>
            )}
          </section>

          {/* Phần 3: Upload tài liệu minh chứng */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  3. Tài liệu minh chứng{' '}
                  {requiresVerification ? (
                    <span className="text-red-500">*</span>
                  ) : (
                    <span className="text-xs font-normal text-gray-500">(tùy chọn)</span>
                  )}
                </h2>
                <p className="text-xs text-gray-600 mt-1">
                  Hỗ trợ <strong>JPG, PNG, WEBP, PDF</strong> tối đa <strong>5 MB / tệp</strong>{' '}
                  (tối đa {MAX_PROOF_FILES} tệp cho mỗi đơn).
                </p>
              </div>
              <span className="text-xs font-semibold text-gray-500">
                {proofFiles.length} / {MAX_PROOF_FILES} tệp
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label
                  htmlFor="gb-doc-type"
                  className="block text-xs font-medium text-gray-700 mb-1"
                >
                  Loại tài liệu sắp tải lên
                </label>
                <select
                  id="gb-doc-type"
                  value={pendingDocType}
                  onChange={(e) => setPendingDocType(e.target.value as DocumentType)}
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                >
                  {ALL_DOCUMENT_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {DOCUMENT_TYPE_LABELS[dt]}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border-2 border-dashed border-zoo-green text-zoo-green bg-green-50/50 hover:bg-green-50 text-sm font-semibold cursor-pointer">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Chọn tệp minh chứng</span>
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleAddProofFiles}
                  className="sr-only"
                />
              </label>
            </div>

            {fileError && (
              <p role="alert" className="text-xs text-red-600 font-medium">
                {fileError}
              </p>
            )}

            {proofFiles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {proofFiles.map((item) => (
                  <div
                    key={item.uid}
                    className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-900 truncate">
                          {item.file.name}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {formatFileSize(item.file.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeProofFile(item.uid)}
                        aria-label={`Gỡ tệp ${item.file.name}`}
                        className="p-1 rounded-md text-gray-400 hover:bg-red-50 hover:text-red-600 shrink-0"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <select
                      value={item.documentType}
                      onChange={(e) =>
                        updateProofDocType(item.uid, e.target.value as DocumentType)
                      }
                      aria-label={`Loại tài liệu cho ${item.file.name}`}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
                    >
                      {ALL_DOCUMENT_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {DOCUMENT_TYPE_LABELS[dt]}
                        </option>
                      ))}
                    </select>

                    {item.file.type.startsWith('image/') ? (
                      <div className="rounded-lg overflow-hidden border border-gray-200 bg-white">
                        <img
                          src={item.previewUrl}
                          alt={`Xem trước ${item.file.name}`}
                          className="h-36 w-full object-contain bg-gray-50"
                        />
                      </div>
                    ) : (
                      <a
                        href={item.previewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zoo-green hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mở xem trước PDF trong tab mới</span>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Cột phải: Tóm tắt đơn đoàn */}
        <aside className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4 lg:sticky lg:top-20">
          <h2 className="text-lg font-bold text-gray-900">Tóm tắt hồ sơ đoàn</h2>

          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Nhóm đoàn</span>
              <span className="font-semibold text-gray-900 text-right">
                {activePolicy?.name || GROUP_CATEGORY_LABELS[selectedCategory]}
              </span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Số lượt vé cổng</span>
              <span className="font-semibold text-gray-900">{totalGateVisitors} khách</span>
            </div>
            {estimatedGuides > 0 && (
              <div className="flex justify-between text-gray-600">
                <span>Thuyết minh viên dự kiến</span>
                <span className="font-semibold text-gray-900">
                  {estimatedGuides} HDV ({selectedGuideLang})
                </span>
              </div>
            )}
            <div className="flex justify-between text-gray-600">
              <span>Giá gốc chưa chiết khấu</span>
              <span className="font-semibold text-gray-900">{formatVnd(rawSubtotal)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Tỷ lệ đặt cọc</span>
              <span className="font-semibold text-zoo-green">
                {activePolicy?.depositPercent ?? 30}%
              </span>
            </div>
          </div>

          <p className="text-[11px] text-gray-500 bg-gray-50 rounded-xl p-3 border border-gray-200 leading-relaxed">
            Chiết khấu chi tiết theo từng nhóm đối tượng, suất miễn phí giáo viên/phụ huynh và phụ
            phí thuyết minh viên sẽ được máy chủ tính chính xác ngay khi tạo đơn.
          </p>

          <div>
            <label className="flex items-start gap-2.5 text-xs text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                {...register('policyAccepted')}
                className="mt-0.5 rounded border-gray-300 text-zoo-green focus:ring-zoo-green"
              />
              <span>
                Tôi cam kết thông tin đoàn và tài liệu minh chứng là chính xác, đồng ý với quy định
                đặt cọc và tham quan theo đoàn của Thảo Cầm Viên.
              </span>
            </label>
            {errors.policyAccepted && (
              <p className="mt-1 text-xs text-red-600">{errors.policyAccepted.message}</p>
            )}
          </div>

          {isAuthenticated && user?.role !== 'CUSTOMER' ? (
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-700">
              Tài khoản nhân viên / quản lý không đặt vé. Vui lòng dùng tài khoản khách hàng.
            </div>
          ) : isAuthenticated ? (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Đang tạo hồ sơ đoàn...</span>
                </>
              ) : (
                <span>Gửi đăng ký vé đoàn</span>
              )}
            </button>
          ) : (
            <Link
              to="/login"
              state={{ from: location }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark"
            >
              <span>Đăng nhập để gửi hồ sơ</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </aside>
      </form>
    </div>
  );
}