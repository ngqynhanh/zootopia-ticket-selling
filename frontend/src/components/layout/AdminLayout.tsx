import { ChevronRight, ClipboardList, Sparkles, Ticket, Users } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

interface AdminNavItem {
  to: string;
  label: string;
  icon: typeof Ticket;
  adminOnly?: boolean;
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { to: '/admin/tickets', label: 'Quản lý Loại vé', icon: Ticket },
  { to: '/admin/combos', label: 'Quản lý Combo', icon: Sparkles },
  { to: '/admin/users', label: 'Quản lý Người dùng', icon: Users, adminOnly: true },
  { to: '/admin/audit-logs', label: 'Nhật ký hệ thống', icon: ClipboardList, adminOnly: true },
];

const BREADCRUMB_LABELS: Record<string, string> = {
  tickets: 'Quản lý Loại vé',
  combos: 'Quản lý Combo',
  users: 'Quản lý Người dùng',
  'audit-logs': 'Nhật ký hệ thống',
};

export function AdminLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const isAdmin = user?.role === 'ADMIN';

  const visibleItems = ADMIN_NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const currentSegment = location.pathname.split('/').filter(Boolean)[1] ?? '';
  const currentTitle = BREADCRUMB_LABELS[currentSegment] ?? 'Tổng quan';

  return (
    <div className="space-y-5">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-gray-500">
        <Link to="/" className="hover:text-zoo-green transition-colors">
          Trang chủ
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
        <Link to="/admin/tickets" className="hover:text-zoo-green transition-colors">
          Quản trị
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-gray-400" aria-hidden="true" />
        <span className="font-semibold text-gray-800" aria-current="page">
          {currentTitle}
        </span>
      </nav>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Sidebar (Desktop) / Horizontal Nav (Mobile & Tablet) */}
        <aside className="w-full lg:w-60 shrink-0 bg-white rounded-2xl border border-gray-200 shadow-sm p-3">
          <div className="px-3 py-2 mb-2 border-b border-gray-100 hidden lg:block">
            <p className="text-xs font-bold uppercase tracking-wider text-zoo-green">
              Khu vực Quản trị
            </p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Vai trò: <span className="font-semibold text-gray-700">{user?.role}</span>
            </p>
          </div>

          <nav
            className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0"
            aria-label="Menu quản trị"
          >
            {visibleItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-zoo-green text-white shadow-sm'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* Nested Admin Page Content */}
        <div className="flex-1 min-w-0 w-full">
          <Outlet />
        </div>
      </div>
    </div>
  );
}