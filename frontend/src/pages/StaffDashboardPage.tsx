import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  History,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { getApiError } from '../api/client';
import { orderApi } from '../api/orderApi';
import { CashBalancePanel } from '../components/staff/CashBalancePanel';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination } from '../components/ui/Pagination';
import type { PageResponse } from '../types/api';
import {
  DOCUMENT_TYPE_LABELS,
  getTicketStatusMeta,
  type DocumentType,
  type Gate,
  type GateOption,
  type GateTicketView,
  type QueueItem,
  type VerificationResponse,
  type VerificationStatus,
} from '../types/order';
import { formatDateTime } from '../utils/format';

type StaffTab = 'verifications' | 'checkin';

interface ReviewModalState {
  item: QueueItem;
  approved: boolean;
}

interface PreviewModalState {
  doc: VerificationResponse;
  organizationName: string;
}

interface ShiftScanRecord {
  id: string;
  code: string;
  orderCode?: string;
  people: number;
  gateLabel: string;
  success: boolean;
  message: string;
  scannedAt: string;
}

const DEFAULT_GATES: GateOption[] = [
  { code: 'NBK_MAIN', label: 'Cổng chính Nguyễn Bỉnh Khiêm' },
  { code: 'NBK_SIDE', label: 'Cổng phụ Nguyễn Bỉnh Khiêm' },
  { code: 'NTMK', label: 'Cổng Nguyễn Thị Minh Khai' },
];

const ALL_DOC_TYPES = Object.keys(DOCUMENT_TYPE_LABELS) as DocumentType[];

const VERIFICATION_STATUS_META: Record<
  VerificationStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: { label: 'Chờ duyệt', badgeClass: 'bg-amber-100 text-amber-800' },
  APPROVED: { label: 'Đã duyệt', badgeClass: 'bg-green-100 text-green-800' },
  REJECTED: { label: 'Đã từ chối', badgeClass: 'bg-rose-100 text-rose-800' },
  NOT_REQUIRED: { label: 'Không yêu cầu', badgeClass: 'bg-gray-100 text-gray-700' },
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StaffDashboardPage() {
  const [activeTab, setActiveTab] = useState<StaffTab>('verifications');

  // --- Tab 1: Hàng đợi duyệt minh chứng ---
  const [statusFilter, setStatusFilter] = useState<VerificationStatus | ''>('PENDING');
  const [docTypeFilter, setDocTypeFilter] = useState<DocumentType | ''>('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const reloadQueue = () => setReloadKey((k) => k + 1);

  const [queueData, setQueueData] = useState<PageResponse<QueueItem> | null>(null);
  const [isLoadingQueue, setIsLoadingQueue] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modal xem tệp minh chứng (Blob có JWT)
  const [previewTarget, setPreviewTarget] = useState<PreviewModalState | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Modal duyệt / từ chối minh chứng (bắt buộc nhập note khi từ chối)
  const [reviewModal, setReviewModal] = useState<ReviewModalState | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewNoteError, setReviewNoteError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  // --- Tab 2: Soát vé cổng Check-in ---
  const [gates, setGates] = useState<GateOption[]>(DEFAULT_GATES);
  const [selectedGate, setSelectedGate] = useState<Gate>('NBK_MAIN');
  const [qrCodeInput, setQrCodeInput] = useState('');
  const [peopleCount, setPeopleCount] = useState(1);

  const [lookupView, setLookupView] = useState<GateTicketView | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInSuccess, setCheckInSuccess] = useState<string | null>(null);
  const [shiftHistory, setShiftHistory] = useState<ShiftScanRecord[]>([]);

  // Tải hàng đợi minh chứng
  useEffect(() => {
    const controller = new AbortController();

    const loadQueue = async () => {
      setIsLoadingQueue(true);
      setQueueError(null);
      try {
        const res = await orderApi.getVerificationQueue(
          {
            status: statusFilter,
            documentType: docTypeFilter,
            page,
            size,
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setQueueData(res);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setQueueError(
          apiErr?.message || 'Không thể tải danh sách minh chứng. Vui lòng kiểm tra kết nối.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingQueue(false);
        }
      }
    };

    void loadQueue();
    return () => controller.abort();
  }, [statusFilter, docTypeFilter, page, size, reloadKey]);

  // Tải danh sách cổng soát vé
  useEffect(() => {
    const controller = new AbortController();

    const loadGates = async () => {
      try {
        const list = await orderApi.getCheckInGates(controller.signal);
        if (!controller.signal.aborted && list.length > 0) {
          setGates(list);
          setSelectedGate((curr) =>
            list.some((g) => g.code === curr) ? curr : list[0].code
          );
        }
      } catch {
        // Giữ danh sách cổng mặc định nếu lỗi mạng tạm thời
      }
    };

    void loadGates();
    return () => controller.abort();
  }, []);

  // Tải Blob tệp minh chứng khi mở hộp thoại xem trước
  useEffect(() => {
    if (!previewTarget) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    const loadFile = async () => {
      setIsLoadingPreview(true);
      setPreviewError(null);
      setPreviewUrl(null);
      try {
        const blob = await orderApi.getVerificationFileBlob(
          previewTarget.doc.id,
          controller.signal
        );
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
      } catch (err) {
        if (controller.signal.aborted) return;
        const apiErr = getApiError(err);
        setPreviewError(apiErr?.message || 'Không thể tải tệp minh chứng từ máy chủ.');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingPreview(false);
        }
      }
    };

    void loadFile();
    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [previewTarget]);

  const openReviewDialog = (item: QueueItem, approved: boolean) => {
    setReviewModal({ item, approved });
    setReviewNote('');
    setReviewNoteError(null);
  };

  const closeReviewDialog = () => {
    if (isSubmittingReview) return;
    setReviewModal(null);
    setReviewNote('');
    setReviewNoteError(null);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;

    const trimmedNote = reviewNote.trim();
    if (!reviewModal.approved && !trimmedNote) {
      setReviewNoteError('Vui lòng nhập lý do từ chối để khách hàng biết cần bổ sung gì.');
      return;
    }
    if (trimmedNote.length > 500) {
      setReviewNoteError('Ghi chú tối đa 500 ký tự.');
      return;
    }

    setIsSubmittingReview(true);
    setReviewNoteError(null);
    setFeedback(null);

    try {
      await orderApi.reviewVerification(reviewModal.item.document.id, {
        approved: reviewModal.approved,
        note: trimmedNote || null,
      });
      setFeedback({
        type: 'success',
        text: reviewModal.approved
          ? `Đã duyệt minh chứng #${reviewModal.item.document.id} (${reviewModal.item.organizationName}).`
          : `Đã từ chối minh chứng #${reviewModal.item.document.id} (${reviewModal.item.organizationName}).`,
      });
      setReviewModal(null);
      setReviewNote('');
      reloadQueue();
    } catch (err) {
      const apiErr = getApiError(err);
      setReviewNoteError(
        apiErr?.message || 'Không thể lưu quyết định xét duyệt. Vui lòng thử lại.'
      );
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const code = qrCodeInput.trim();
    if (!code) {
      setCheckInError('Vui lòng quét mã QR (ZOOPASS:<token>) hoặc nhập mã đơn (vd ZP2612...).');
      return;
    }

    setIsLookingUp(true);
    setCheckInError(null);
    setCheckInSuccess(null);
    try {
      const view = await orderApi.lookupGateTicket(code);
      setLookupView(view);
      const maxAllowed = Math.max(1, Math.min(4, view.maxPeoplePerScan, view.remainingEntries || 1));
      setPeopleCount((curr) => Math.min(curr, maxAllowed));
    } catch (err) {
      const apiErr = getApiError(err);
      setLookupView(null);
      setCheckInError(apiErr?.message || 'Không tìm thấy vé khớp với mã QR vừa nhập.');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleAdmitScan = async () => {
    const code = qrCodeInput.trim();
    if (!code) {
      setCheckInError('Vui lòng nhập hoặc quét mã QR trước khi xác nhận.');
      return;
    }
    if (peopleCount < 1 || peopleCount > 4) {
      setCheckInError('Số người vào mỗi lần quét phải từ 1 đến 4.');
      return;
    }

    setIsScanning(true);
    setCheckInError(null);
    setCheckInSuccess(null);

    const gateLabel = gates.find((g) => g.code === selectedGate)?.label ?? selectedGate;

    try {
      const result = await orderApi.scanGateTicket({
        code,
        people: peopleCount,
        gate: selectedGate,
      });
      setLookupView(result.ticket);
      const successMsg = `Cho vào ${result.checkIn.peopleCount} khách tại ${result.checkIn.gateLabel} — Còn ${result.ticket.remainingEntries}/${result.ticket.totalEntries} lượt.`;
      setCheckInSuccess(successMsg);

      setShiftHistory((prev) =>
        [
          {
            id: `${result.checkIn.id}-${Date.now()}`,
            code,
            orderCode: result.ticket.orderCode,
            people: result.checkIn.peopleCount,
            gateLabel: result.checkIn.gateLabel,
            success: true,
            message: `Còn ${result.ticket.remainingEntries}/${result.ticket.totalEntries} lượt`,
            scannedAt: result.checkIn.scannedAt,
          },
          ...prev,
        ].slice(0, 12)
      );

      if (result.ticket.remainingEntries === 0) {
        setQrCodeInput('');
      } else {
        setPeopleCount(1);
      }
    } catch (err) {
      const apiErr = getApiError(err);
      const errMsg = apiErr?.message || 'Không thể check-in vé này.';
      setCheckInError(errMsg);

      setShiftHistory((prev) =>
        [
          {
            id: `err-${Date.now()}`,
            code,
            orderCode: lookupView?.orderCode,
            people: peopleCount,
            gateLabel,
            success: false,
            message: errMsg,
            scannedAt: new Date().toISOString(),
          },
          ...prev,
        ].slice(0, 12)
      );
    } finally {
      setIsScanning(false);
    }
  };

  const pendingBadgeCount = statusFilter === 'PENDING' ? (queueData?.totalElements ?? 0) : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-zoo-green text-white rounded-2xl p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ticket-gold">
              Quầy vé &amp; Kiểm soát vào cổng
            </h1>
            <p className="mt-1.5 text-sm text-gray-100">
              Xét duyệt từng tài liệu minh chứng vé đoàn và soát vé QR check-in theo cổng.
            </p>
          </div>

          {activeTab === 'verifications' && (
            <button
              type="button"
              onClick={reloadQueue}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/25 text-white text-xs font-semibold hover:bg-white/20 transition-colors self-start sm:self-auto"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Làm mới hàng đợi</span>
            </button>
          )}
        </div>

        {/* Tabs */}
        <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Chức năng nhân viên">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'verifications'}
            onClick={() => setActiveTab('verifications')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'verifications'
                ? 'bg-ticket-gold text-zoo-green-dark shadow-sm'
                : 'bg-zoo-green-dark/60 text-gray-100 hover:bg-zoo-green-dark'
            }`}
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            <span>Duyệt minh chứng vé đoàn</span>
            {pendingBadgeCount > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                  activeTab === 'verifications'
                    ? 'bg-zoo-green-dark text-ticket-gold'
                    : 'bg-ticket-gold text-zoo-green-dark'
                }`}
              >
                {pendingBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'checkin'}
            onClick={() => setActiveTab('checkin')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'checkin'
                ? 'bg-ticket-gold text-zoo-green-dark shadow-sm'
                : 'bg-zoo-green-dark/60 text-gray-100 hover:bg-zoo-green-dark'
            }`}
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Soát vé Check-in cổng</span>
          </button>
        </div>
      </section>

      {/* TAB 1: HÀNG ĐỢI DUYỆT TỪNG MINH CHỨNG */}
      {activeTab === 'verifications' && (
        <div className="space-y-4">
          {/* Bộ lọc */}
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-wrap items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as VerificationStatus | '');
                setPage(0);
              }}
              aria-label="Lọc trạng thái minh chứng"
              className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              <option value="PENDING">Chờ duyệt (mặc định)</option>
              <option value="APPROVED">Đã duyệt</option>
              <option value="REJECTED">Đã từ chối</option>
            </select>

            <select
              value={docTypeFilter}
              onChange={(e) => {
                setDocTypeFilter(e.target.value as DocumentType | '');
                setPage(0);
              }}
              aria-label="Lọc theo loại tài liệu"
              className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
            >
              <option value="">Tất cả loại tài liệu</option>
              {ALL_DOC_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {DOCUMENT_TYPE_LABELS[dt]}
                </option>
              ))}
            </select>
          </div>

          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`p-3.5 rounded-xl border text-sm flex items-start justify-between gap-3 ${
                feedback.type === 'success'
                  ? 'bg-green-50 border-green-200 text-green-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <div className="flex items-start gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2
                    className="h-5 w-5 text-green-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="h-5 w-5 text-red-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <p>{feedback.text}</p>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Đóng thông báo"
                className="opacity-60 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {queueError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{queueError}</p>
              </div>
              <button
                type="button"
                onClick={reloadQueue}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 self-start sm:self-auto"
              >
                Thử lại
              </button>
            </div>
          )}

          {isLoadingQueue ? (
            <div className="bg-white rounded-2xl border border-gray-200 py-16 flex flex-col items-center justify-center text-gray-500">
              <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
              <p className="mt-2 text-sm">Đang tải hàng đợi tài liệu minh chứng...</p>
            </div>
          ) : !queueData || queueData.content.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
              title="Không có tài liệu minh chứng nào trong mục này"
              description="Tất cả tài liệu chờ duyệt đã được xử lý hoặc thử chuyển bộ lọc trạng thái."
              actionLabel="Làm mới hàng đợi"
              onAction={reloadQueue}
            />
          ) : (
            <>
              <div className="space-y-4">
                {queueData.content.map((item) => {
                  const { document: doc, organizationName } = item;
                  const statusMeta = VERIFICATION_STATUS_META[doc.status] ?? {
                    label: doc.status,
                    badgeClass: 'bg-gray-100 text-gray-700',
                  };
                  const isPending = doc.status === 'PENDING';

                  return (
                    <article
                      key={doc.id}
                      className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-zoo-green">
                              Minh chứng #{doc.id}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                            <span className="text-xs text-gray-500">
                              Đơn #{doc.orderId} · Đoàn #{doc.groupBookingId}
                            </span>
                          </div>
                          <h2 className="text-base font-bold text-gray-900">{organizationName}</h2>
                          <p className="text-xs text-gray-600">
                            Loại tài liệu:{' '}
                            <strong className="text-gray-900">
                              {DOCUMENT_TYPE_LABELS[doc.documentType] ?? doc.documentType}
                            </strong>
                          </p>
                        </div>

                        <span className="text-xs text-gray-500">
                          Tải lên lúc: {formatDateTime(doc.createdAt)}
                        </span>
                      </div>

                      <div className="rounded-xl bg-gray-50 border border-gray-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="h-10 w-10 rounded-lg bg-green-100 text-zoo-green flex items-center justify-center shrink-0">
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-gray-900 truncate">
                              {doc.originalFileName}
                            </p>
                            <p className="text-xs text-gray-500">
                              {doc.mimeType} · {formatFileSize(doc.fileSizeBytes)} · Người tải:
                              User #{doc.uploadedBy}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ doc, organizationName })}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-zoo-green text-zoo-green text-xs font-semibold hover:bg-green-50 shrink-0"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span>Xem tệp minh chứng</span>
                        </button>
                      </div>

                      {doc.reviewerNote && (
                        <div className="text-xs bg-gray-50 border border-gray-200 rounded-lg px-3.5 py-2 text-gray-700">
                          <strong>Ghi chú xét duyệt:</strong> {doc.reviewerNote}
                          {doc.reviewedAt && (
                            <span className="ml-2 text-gray-400">
                              ({formatDateTime(doc.reviewedAt)})
                            </span>
                          )}
                        </div>
                      )}

                      {isPending && (
                        <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => openReviewDialog(item, false)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 text-red-700 text-xs font-semibold hover:bg-red-50 transition-colors"
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            <span>Từ chối (nhập lý do)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openReviewDialog(item, true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark transition-colors"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>Duyệt minh chứng</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <Pagination
                page={queueData.page}
                size={queueData.size}
                totalElements={queueData.totalElements}
                totalPages={queueData.totalPages}
                from={queueData.from}
                to={queueData.to}
                onPageChange={setPage}
                onSizeChange={(nextSize) => {
                  setSize(nextSize);
                  setPage(0);
                }}
              />
            </>
          )}
        </div>
      )}

      {/* TAB 2: SOÁT VÉ CHECK-IN CỔNG */}
      {activeTab === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
          {/* Form tra cứu & xác nhận vào cổng */}
          <section className="lg:col-span-3 bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Soát vé điện tử tại cổng</h2>
              <p className="text-xs text-gray-600 mt-1">
                Chọn cổng làm việc, quét mã <code>ZOOPASS:&lt;token&gt;</code> hoặc nhập mã đơn, tra cứu
                lượt còn lại rồi xác nhận cho 1–4 khách qua cổng.
              </p>
            </div>

            {/* Chọn cổng trực */}
            <div>
              <label
                htmlFor="checkin-gate"
                className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1.5"
              >
                <MapPin className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                <span>Cổng kiểm soát</span>
              </label>
              <select
                id="checkin-gate"
                value={selectedGate}
                onChange={(e) => setSelectedGate(e.target.value as Gate)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              >
                {gates.map((g) => (
                  <option key={g.code} value={g.code}>
                    {g.label} ({g.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Bước 1: Quét / Tra cứu không trừ lượt */}
            <form onSubmit={handleLookup} className="space-y-3">
              <label htmlFor="checkin-code" className="block text-sm font-medium text-gray-700">
                Mã QR vé điện tử <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="checkin-code"
                  type="text"
                  autoComplete="off"
                  value={qrCodeInput}
                  onChange={(e) => setQrCodeInput(e.target.value)}
                  placeholder="Quét QR (ZOOPASS:...) hoặc nhập mã đơn ZP..."
                  className="flex-1 px-3.5 py-2.5 rounded-lg border border-gray-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                />
                <button
                  type="submit"
                  disabled={isLookingUp || !qrCodeInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-zoo-green text-zoo-green text-sm font-semibold hover:bg-green-50 disabled:opacity-50 shrink-0"
                >
                  {isLookingUp ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Tra cứu vé</span>
                </button>
              </div>
            </form>

            {/* Kết quả tra cứu vé */}
            {lookupView && (
              <div
                className={`rounded-xl border p-4 space-y-3 text-xs ${
                  lookupView.canEnter
                    ? 'bg-green-50/70 border-green-200'
                    : 'bg-rose-50/70 border-rose-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-zoo-green">
                      {lookupView.orderCode}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold ${
                        getTicketStatusMeta(lookupView.status).badgeClass
                      }`}
                    >
                      {getTicketStatusMeta(lookupView.status).label}
                    </span>
                  </div>
                  <span
                    className={`font-bold ${
                      lookupView.canEnter ? 'text-green-700' : 'text-rose-700'
                    }`}
                  >
                    {lookupView.canEnter ? 'Đủ điều kiện vào cổng' : 'Không thể vào cổng'}
                  </span>
                </div>

                {!lookupView.canEnter && lookupView.reason && (
                  <p className="font-semibold text-rose-800 bg-rose-100/70 rounded-lg px-3 py-2">
                    Lý do: {lookupView.reason}
                  </p>
                )}

                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <dt className="text-gray-500">Chủ vé</dt>
                    <dd className="font-bold text-gray-900 mt-0.5">{lookupView.holderName}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Lượt còn lại</dt>
                    <dd className="text-base font-extrabold text-zoo-green mt-0.5">
                      {lookupView.remainingEntries} / {lookupView.totalEntries}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Hiệu lực từ</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">{lookupView.validFrom}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Hạn sử dụng</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {formatDateTime(lookupView.expiresAt)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}

            {/* Bước 2: Chọn số người (1-4) & Xác nhận trừ lượt */}
            <div className="pt-2 border-t border-gray-100 space-y-3">
              <label className="block text-sm font-medium text-gray-700">
                Số khách qua cổng lần quét này (tối đa 4 người/lần)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {[1, 2, 3, 4].map((num) => {
                  const exceedsRemaining = Boolean(
                    lookupView && lookupView.canEnter && num > lookupView.remainingEntries
                  );
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled={exceedsRemaining}
                      onClick={() => setPeopleCount(num)}
                      className={`px-4 py-2 rounded-lg border text-sm font-bold transition-colors disabled:opacity-35 ${
                        peopleCount === num
                          ? 'border-zoo-green bg-zoo-green text-white'
                          : 'border-gray-300 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {num} khách
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void handleAdmitScan()}
                disabled={
                  isScanning ||
                  !qrCodeInput.trim() ||
                  Boolean(lookupView && !lookupView.canEnter)
                }
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark disabled:opacity-50"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang ghi nhận check-in...</span>
                  </>
                ) : (
                  <>
                    <QrCode className="h-4 w-4" aria-hidden="true" />
                    <span>Xác nhận cho {peopleCount} khách vào cổng</span>
                  </>
                )}
              </button>
            </div>

            {checkInSuccess && (
              <div
                role="status"
                className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800 flex items-start gap-2.5"
              >
                <CheckCircle2
                  className="h-5 w-5 text-green-600 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="font-semibold">{checkInSuccess}</p>
              </div>
            )}

            {checkInError && (
              <div
                role="alert"
                className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{checkInError}</p>
              </div>
            )}
          </section>

          {/* Lịch sử soát vé trong ca */}
          <div className="lg:col-span-2 space-y-6">
            <CashBalancePanel orderCode={lookupView?.orderCode} />

            <aside className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-zoo-green" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-gray-900">Lịch sử soát vé trong ca</h2>
                </div>
                {shiftHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShiftHistory([])}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-700"
                  >
                    Xóa tạm
                  </button>
                )}
              </div>

              {shiftHistory.length === 0 ? (
                <p className="text-xs text-gray-500 py-6 text-center border border-dashed border-gray-200 rounded-xl">
                  Chưa có lượt soát vé nào trong phiên làm việc hiện tại.
                </p>
              ) : (
                <ul className="divide-y divide-gray-100 text-xs">
                  {shiftHistory.map((entry) => (
                    <li key={entry.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold ${
                            entry.success ? 'text-green-700' : 'text-red-700'
                          }`}
                        >
                          {entry.success ? '✓ Hợp lệ' : '✕ Từ chối'} ({entry.people} khách)
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {formatDateTime(entry.scannedAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-600">
                        {entry.orderCode ? `${entry.orderCode} · ` : ''}
                        {entry.gateLabel}
                      </p>
                      <p className="text-gray-700">{entry.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* MODAL XEM TỆP MINH CHỨNG (ẢNH / PDF) */}
      {previewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-doc-title"
          onClick={() => setPreviewTarget(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-3xl w-full overflow-hidden my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-zoo-green text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 id="preview-doc-title" className="text-base font-bold truncate">
                  {previewTarget.doc.originalFileName}
                </h2>
                <p className="text-xs text-ticket-gold truncate">
                  {previewTarget.organizationName} ·{' '}
                  {DOCUMENT_TYPE_LABELS[previewTarget.doc.documentType]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                aria-label="Đóng xem trước tài liệu"
                className="p-1 rounded-md text-gray-200 hover:bg-zoo-green-dark shrink-0"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {isLoadingPreview && (
                <div className="py-16 flex flex-col items-center justify-center text-gray-500 gap-2">
                  <Loader2 className="h-7 w-7 animate-spin text-zoo-green" aria-hidden="true" />
                  <p className="text-sm">Đang tải tệp minh chứng...</p>
                </div>
              )}

              {!isLoadingPreview && previewError && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2"
                >
                  <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{previewError}</span>
                </div>
              )}

              {!isLoadingPreview && !previewError && previewUrl && (
                <>
                  {previewTarget.doc.mimeType.startsWith('image/') ? (
                    <div className="rounded-xl border border-gray-200 bg-gray-50 overflow-hidden flex justify-center">
                      <img
                        src={previewUrl}
                        alt={previewTarget.doc.originalFileName}
                        className="max-h-[70vh] object-contain"
                      />
                    </div>
                  ) : (
                    <iframe
                      src={previewUrl}
                      title={previewTarget.doc.originalFileName}
                      className="w-full h-[70vh] rounded-xl border border-gray-200"
                    />
                  )}

                  <div className="flex justify-end gap-2">
                    <a
                      href={previewUrl}
                      download={previewTarget.doc.originalFileName}
                      className="px-4 py-2 rounded-lg border border-zoo-green text-zoo-green text-xs font-semibold hover:bg-green-50"
                    >
                      Tải tệp xuống
                    </a>
                    <button
                      type="button"
                      onClick={() => setPreviewTarget(null)}
                      className="px-4 py-2 rounded-lg bg-zoo-green text-white text-xs font-semibold hover:bg-zoo-green-dark"
                    >
                      Đóng
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN DUYỆT / TỪ CHỐI (BẮT BUỘC NOTE KHI TỪ CHỐI) */}
      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
          onClick={closeReviewDialog}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-6 py-4 text-white flex items-center justify-between ${
                reviewModal.approved ? 'bg-zoo-green' : 'bg-red-700'
              }`}
            >
              <div>
                <h2 id="review-modal-title" className="text-base font-bold">
                  {reviewModal.approved ? 'Duyệt tài liệu minh chứng' : 'Từ chối tài liệu minh chứng'}
                </h2>
                <p className="text-xs text-white/90 truncate">
                  {reviewModal.item.organizationName} · #{reviewModal.item.document.id}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReviewDialog}
                disabled={isSubmittingReview}
                aria-label="Đóng hộp thoại duyệt"
                className="p-1 rounded-md text-white/80 hover:bg-black/15"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmitReview} className="p-6 space-y-4">
              <p className="text-xs text-gray-600 leading-relaxed">
                {reviewModal.approved
                  ? 'Khi tất cả tệp minh chứng của đoàn đều được duyệt, đơn đoàn sẽ tự động chuyển sang trạng thái Đã duyệt để khách đặt cọc.'
                  : 'Từ chối tệp minh chứng sẽ chuyển đơn đoàn sang trạng thái Bị từ chối và hiển thị lý do bên dưới để khách hàng nộp bổ sung.'}
              </p>

              <div>
                <label
                  htmlFor="review-note-input"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  {reviewModal.approved ? 'Ghi chú nội bộ (tùy chọn)' : 'Lý do từ chối'}{' '}
                  {!reviewModal.approved && <span className="text-red-500">*</span>}
                </label>
                <textarea
                  id="review-note-input"
                  rows={3}
                  maxLength={500}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder={
                    reviewModal.approved
                      ? 'VD: Hồ sơ rõ nét, đầy đủ dấu mộc...'
                      : 'VD: Ảnh công văn bị mờ dấu mộc, vui lòng chụp lại rõ nét hơn.'
                  }
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
                />
                {reviewNoteError && (
                  <p role="alert" className="mt-1 text-xs text-red-600 font-medium">
                    {reviewNoteError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeReviewDialog}
                  disabled={isSubmittingReview}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReview}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-50 ${
                    reviewModal.approved
                      ? 'bg-zoo-green hover:bg-zoo-green-dark'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {isSubmittingReview && (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  <span>{reviewModal.approved ? 'Xác nhận duyệt' : 'Xác nhận từ chối'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}