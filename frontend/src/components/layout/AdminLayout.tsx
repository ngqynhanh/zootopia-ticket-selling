import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3,
  ScrollText,
  Shield,
  Sparkles,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AdminNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { to: '/admin/dashboard', label: 'Doanh thu & Thống kê', icon: BarChart3 },
  { to: '/admin/tickets', label: 'Quản lý loại vé', icon: Ticket },
  { to: '/admin/combos', label: 'Quản lý combo', icon: Sparkles },
  { to: '/admin/users', label: 'Người dùng & Phân quyền', icon: Users, adminOnly: true },
  { to: '/admin/audit-logs', label: 'Nhật ký hệ thống', icon: ScrollText, adminOnly: true },
];

export function AdminLayout() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';

  const visibleItems = ADMIN_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-zoo-green text-white shadow-sm'
        : 'text-gray-700 hover:bg-green-50 hover:text-zoo-green'
    }`;

  return (
    <div className="space-y-6">
      {/* Banner Quản trị */}
      <section className="bg-zoo-green text-white rounded-2xl px-6 py-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            <Shield className="h-5 w-5 text-ticket-gold" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-ticket-gold">
              Bảng điều khiển Quản trị
            </h1>
            <p className="text-xs text-gray-200">
              Quản lý danh mục vé, combo, tài khoản và theo dõi doanh thu hệ thống ZooPass.
            </p>
          </div>
        </div>

        {user && (
          <span className="px-3 py-1 rounded-full bg-ticket-gold text-zoo-green-dark text-xs font-extrabold uppercase">
            {user.role}
          </span>
        )}
      </section>

      {/* Khung điều hướng + Nội dung chính */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 bg-white rounded-2xl border border-gray-200 shadow-sm p-3 lg:sticky lg:top-20">
          <nav
            aria-label="Điều hướng quản trị"
            className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible pb-1 lg:pb-0"
          >
            {visibleItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} className={navItemClass}>
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        <div className="lg:col-span-9 min-w-0">
          <Outlet />
        </div>
      </div>
    </div>
  );
}