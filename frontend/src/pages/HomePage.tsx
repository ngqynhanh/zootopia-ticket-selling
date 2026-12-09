import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
} from 'lucide-react';
import { catalogApi } from '../api/catalogApi';
import {
  TICKET_CATEGORY_LABELS,
  type Combo,
  type PublicSettings,
  type TicketType,
} from '../types/catalog';
import { GROUP_CATEGORY_LABELS, type GroupCategory } from '../types/order';
import { formatVnd } from '../utils/format';

const GROUP_HIGHLIGHTS: { category: GroupCategory; summary: string }[] = [
  {
    category: 'PRESCHOOL',
    summary:
      'Ưu đãi dành cho trường mầm non, miễn phí vé giáo viên/phụ huynh đi kèm theo tỷ lệ chính sách.',
  },
  {
    category: 'SOCIAL_WELFARE',
    summary:
      'Chính sách hỗ trợ đặc biệt cho đoàn bảo trợ xã hội, trẻ em có hoàn cảnh khó khăn (cần minh chứng).',
  },
  {
    category: 'REVOLUTIONARY_MERIT',
    summary:
      'Chế độ ưu đãi cho đoàn người có công với cách mạng khi xuất trình giấy xác nhận hợp lệ.',
  },
  {
    category: 'STANDARD',
    summary:
      'Đoàn học sinh, sinh viên, doanh nghiệp, công ty lữ hành từ 10 khách trở lên, hỗ trợ thuyết minh viên.',
  },
];

export function HomePage() {
  const [featuredTickets, setFeaturedTickets] = useState<TicketType[]>([]);
  const [featuredCombos, setFeaturedCombos] = useState<Combo[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    const loadHomeData = async () => {
      setIsLoading(true);
      try {
        const [ticketsRes, combosRes, settingsRes] = await Promise.allSettled([
          catalogApi.getTicketTypes({ active: true, page: 0, size: 4 }, controller.signal),
          catalogApi.getCombos({ active: true, page: 0, size: 3 }, controller.signal),
          catalogApi.getPublicSettings(),
        ]);

        if (controller.signal.aborted) return;

        if (ticketsRes.status === 'fulfilled') {
          setFeaturedTickets(ticketsRes.value.content);
        }
        if (combosRes.status === 'fulfilled') {
          setFeaturedCombos(combosRes.value.content);
        }
        if (settingsRes.status === 'fulfilled') {
          setSettings(settingsRes.value);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    void loadHomeData();
    return () => controller.abort();
  }, []);

  const openTime = settings?.opening_time || settings?.open_time || '07:00';
  const closeTime = settings?.closing_time || settings?.close_time || '18:30';
  const cutoffTime =
    settings?.['ticket.sales_cutoff_time'] || settings?.ticket_sales_cutoff || '17:30';
  const minGroupSize =
    settings?.['group.min_size'] || settings?.min_group_size || '10';

  return (
    <div className="space-y-10">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-zoo-green via-zoo-green to-zoo-green-dark text-white p-7 sm:p-10 lg:p-12 shadow-md">
        <div className="max-w-3xl space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-ticket-gold text-xs font-semibold">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Mở cửa mỗi ngày {openTime} – {closeTime} (bán vé trong ngày đến {cutoffTime})
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
            Đặt vé tham quan trực tuyến{' '}
            <span className="text-ticket-gold">nhanh chóng, vào cổng bằng mã QR</span>
          </h1>

          <p className="text-sm sm:text-base text-gray-100 leading-relaxed max-w-2xl">
            Khám phá thiên nhiên mà không cần xếp hàng mua vé. Hỗ trợ đặt vé lẻ, combo trải nghiệm,
            thanh toán trực tuyến VNPay và chính sách ưu đãi riêng dành cho đoàn trường học, tổ
            chức xã hội và doanh nghiệp.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to="/tickets"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-ticket-gold text-zoo-green-dark text-sm font-bold hover:bg-amber-400 transition-colors"
            >
              <Ticket className="h-4 w-4" aria-hidden="true" />
              <span>Xem bảng giá &amp; Đặt vé</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/group-booking"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 border border-white/25 text-white text-sm font-semibold hover:bg-white/20 transition-colors"
            >
              <Users className="h-4 w-4 text-ticket-gold" aria-hidden="true" />
              <span>Đăng ký vé đoàn (≥ {minGroupSize} khách)</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Value Highlights */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4" aria-label="Ưu điểm dịch vụ">
        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-green-100 text-zoo-green flex items-center justify-center shrink-0">
            <QrCode className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900">Vé điện tử QR tức thì</h2>
            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
              Nhận mã QR qua email và trong tài khoản ngay sau khi thanh toán, quét trực tiếp tại
              các cổng kiểm soát.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900">Ưu đãi đoàn theo chính sách</h2>
            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
              Tự động áp dụng mức chiết khấu theo từng nhóm đối tượng từ {minGroupSize} khách, nộp
              minh chứng trực tuyến và đặt cọc 30%.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900">Minh bạch quy định chiều cao</h2>
            <p className="mt-1 text-xs text-gray-600 leading-relaxed">
              Bộ lọc chiều cao giúp gia đình chọn đúng loại vé phù hợp cho trẻ em dưới 1m, trẻ em và
              người lớn.
            </p>
          </div>
        </div>
      </section>

      {/* Featured Ticket Types */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900">Bảng giá vé phổ biến</h2>
            <p className="text-sm text-gray-600 mt-0.5">
              Các loại vé cổng và dịch vụ được khách tham quan chọn nhiều nhất.
            </p>
          </div>
          <Link
            to="/tickets"
            className="inline-flex items-center gap-1 text-sm font-semibold text-zoo-green hover:underline shrink-0"
          >
            <span>Xem tất cả</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-40 rounded-2xl bg-white border border-gray-200 p-5 animate-pulse space-y-3"
              >
                <div className="h-4 w-20 bg-gray-200 rounded" />
                <div className="h-5 w-3/4 bg-gray-200 rounded" />
                <div className="h-6 w-1/2 bg-gray-200 rounded mt-6" />
              </div>
            ))}
          </div>
        ) : featuredTickets.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {featuredTickets.map((ticket) => (
              <article
                key={ticket.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-green-100 text-zoo-green">
                    {TICKET_CATEGORY_LABELS[ticket.category] ?? ticket.category}
                  </span>
                  <h3 className="mt-2.5 text-base font-bold text-gray-900 line-clamp-2">
                    {ticket.name}
                  </h3>
                  {ticket.description && (
                    <p className="mt-1.5 text-xs text-gray-600 line-clamp-2">
                      {ticket.description}
                    </p>
                  )}
                </div>
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-lg font-extrabold text-zoo-green">
                    {formatVnd(ticket.price)}
                  </span>
                  <Link
                    to="/tickets"
                    className="text-xs font-semibold text-zoo-green hover:underline"
                  >
                    Chi tiết →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center text-sm text-gray-600">
            Vui lòng truy cập{' '}
            <Link to="/tickets" className="font-semibold text-zoo-green hover:underline">
              trang Bảng giá vé
            </Link>{' '}
            để xem danh sách đầy đủ.
          </div>
        )}
      </section>

      {/* Featured Combos */}
      {featuredCombos.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
                Combo trải nghiệm nổi bật
              </h2>
              <p className="text-sm text-gray-600 mt-0.5">
                Trọn gói hoạt động tương tác thiên nhiên, tour xe điện và thuyết minh viên.
              </p>
            </div>
            <Link
              to="/combos"
              className="inline-flex items-center gap-1 text-sm font-semibold text-zoo-green hover:underline shrink-0"
            >
              <span>Khám phá thêm</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {featuredCombos.map((combo) => (
              <article
                key={combo.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 mb-2">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{combo.durationMinutes} phút</span>
                  </div>
                  <h3 className="text-base font-bold text-gray-900">{combo.name}</h3>
                  {combo.description && (
                    <p className="mt-1.5 text-xs text-gray-600 line-clamp-3">
                      {combo.description}
                    </p>
                  )}
                </div>
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-lg font-extrabold text-zoo-green">
                    {formatVnd(combo.price)}
                  </span>
                  <Link
                    to="/combos"
                    className="text-xs font-semibold text-zoo-green hover:underline"
                  >
                    Xem gói →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Group Discount Policy Preview */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Chính sách ưu đãi Vé đoàn</h2>
            <p className="text-sm text-gray-600 mt-0.5">
              Áp dụng cho đoàn từ {minGroupSize} khách trở lên. Mức chiết khấu chi tiết được cập
              nhật tự động từ hệ thống khi đăng ký.
            </p>
          </div>
          <Link
            to="/group-booking"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors shrink-0"
          >
            <span>Đăng ký vé đoàn ngay</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {GROUP_HIGHLIGHTS.map((item) => (
            <div
              key={item.category}
              className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-1.5"
            >
              <p className="text-sm font-bold text-zoo-green">
                {GROUP_CATEGORY_LABELS[item.category]}
              </p>
              <p className="text-xs text-gray-600 leading-relaxed">{item.summary}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}