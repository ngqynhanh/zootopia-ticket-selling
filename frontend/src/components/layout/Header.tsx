import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Menu, Shield, ShoppingCart, Ticket, User, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';

const publicNavLinks = [
  { to: '/', label: 'Trang chủ' },
  { to: '/tickets', label: 'Bảng giá vé' },
  { to: '/combos', label: 'Combo trải nghiệm' },
  { to: '/group-booking', label: 'Vé đoàn & Ưu đãi' },
];

export function Header() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { user, isAuthenticated, isInitializing, logout } = useAuth();
  const { totalItems } = useCart();
  const navigate = useNavigate();

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const isStaffMember =
    user?.role === 'STAFF' || user?.role === 'MANAGER' || user?.role === 'ADMIN';
  // Nhân viên, quản lý, admin không mua vé: ẩn giỏ vé và "Vé của tôi"
  const canBuy = !isStaffMember;
  const isCustomer = user?.role === 'CUSTOMER';

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      setIsMobileMenuOpen(false);
      navigate('/login');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const desktopLinkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-2 rounded-md text-sm font-medium transition-colors ${
      isActive
        ? 'bg-zoo-green-dark text-ticket-gold'
        : 'text-gray-100 hover:bg-zoo-green-dark/70 hover:text-ticket-gold'
    }`;

  const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
    `block px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
      isActive
        ? 'bg-zoo-green text-ticket-gold'
        : 'text-gray-100 hover:bg-zoo-green/80'
    }`;

  return (
    <header className="bg-zoo-green text-white shadow-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          {/* Brand Logo */}
          <Link
            to="/"
            className="flex items-center gap-2.5 focus:outline-none"
            onClick={() => setIsMobileMenuOpen(false)}
          >
            <Ticket className="h-7 w-7 text-ticket-gold" aria-hidden="true" />
            <div className="flex flex-col leading-tight">
              <span className="text-xl font-extrabold tracking-wide text-ticket-gold">
                ZooPass
              </span>
              <span className="text-[11px] text-gray-200 hidden sm:inline">
                Đặt vé &amp; Lên kế hoạch tham quan
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Điều hướng chính">
            {publicNavLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={desktopLinkClass}
              >
                {item.label}
              </NavLink>
            ))}

            {isCustomer && (
              <NavLink to="/orders" className={desktopLinkClass}>
                Vé của tôi
              </NavLink>
            )}

            {isStaffMember && (
              <NavLink to="/staff" className={desktopLinkClass}>
                Quầy vé
              </NavLink>
            )}

            {isAdminOrManager && (
              <NavLink to="/admin" className={desktopLinkClass}>
                Quản trị
              </NavLink>
            )}
          </nav>

          {/* Desktop Cart + Auth Actions */}
          <div className="hidden md:flex items-center gap-2">
            {canBuy && (
              <Link
                to="/checkout"
                className="relative p-2 rounded-lg text-gray-100 hover:bg-zoo-green-dark hover:text-ticket-gold transition-colors"
                aria-label={`Giỏ vé (${totalItems} vé)`}
              >
                <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                {totalItems > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-ticket-gold text-zoo-green-dark text-[10px] font-extrabold flex items-center justify-center">
                    {totalItems}
                  </span>
                )}
              </Link>
            )}

            {isInitializing ? (
              <div
                className="h-9 w-36 rounded-lg bg-zoo-green-dark/60 animate-pulse"
                aria-label="Đang tải trạng thái tài khoản"
              />
            ) : isAuthenticated && user ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/profile"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zoo-green-dark/70 hover:bg-zoo-green-dark transition-colors text-sm"
                >
                  {isAdminOrManager ? (
                    <Shield className="h-4 w-4 text-ticket-gold" aria-hidden="true" />
                  ) : (
                    <User className="h-4 w-4 text-ticket-gold" aria-hidden="true" />
                  )}
                  <span className="max-w-[130px] truncate font-medium">{user.fullName}</span>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-ticket-gold text-zoo-green-dark">
                    {user.role}
                  </span>
                </Link>

                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-gray-100 hover:bg-red-700/80 transition-colors disabled:opacity-50"
                  aria-label="Đăng xuất"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{isLoggingOut ? 'Đang thoát...' : 'Thoát'}</span>
                </button>
              </div>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-2 text-sm font-medium text-white hover:text-ticket-gold transition-colors"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-ticket-gold text-zoo-green-dark hover:bg-amber-400 transition-colors"
                >
                  Đăng ký
                </Link>
              </>
            )}
          </div>

          {/* Mobile Cart Icon + Hamburger Button */}
          <div className="md:hidden flex items-center gap-1">
            {canBuy && (
              <Link
                to="/checkout"
                onClick={() => setIsMobileMenuOpen(false)}
                className="relative p-2 rounded-md text-gray-100 hover:bg-zoo-green-dark"
                aria-label={`Giỏ vé (${totalItems} vé)`}
              >
                <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                {totalItems > 0 && (
                  <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-ticket-gold text-zoo-green-dark text-[10px] font-extrabold flex items-center justify-center">
                    {totalItems}
                  </span>
                )}
              </Link>
            )}

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              className="p-2 rounded-md text-gray-100 hover:bg-zoo-green-dark focus:outline-none focus:ring-2 focus:ring-ticket-gold"
              aria-label="Mở menu điều hướng"
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? (
                <X className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Menu className="h-6 w-6" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Dropdown Menu */}
      {isMobileMenuOpen && (
        <nav
          className="md:hidden bg-zoo-green-dark px-4 pt-2 pb-4 space-y-1 border-t border-green-800"
          aria-label="Menu di động"
        >
          {publicNavLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={mobileLinkClass}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}

          {canBuy && (
            <NavLink
              to="/checkout"
              className={mobileLinkClass}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              Giỏ vé {totalItems > 0 ? `(${totalItems})` : ''}
            </NavLink>
          )}

          {isCustomer && (
            <NavLink
              to="/orders"
              className={mobileLinkClass}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              Vé của tôi
            </NavLink>
          )}

          {isStaffMember && (
            <NavLink
              to="/staff"
              className={mobileLinkClass}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              Quầy vé (Staff)
            </NavLink>
          )}

          {isAdminOrManager && (
            <NavLink
              to="/admin"
              className={mobileLinkClass}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              Quản trị hệ thống
            </NavLink>
          )}

          <div className="pt-3 mt-3 border-t border-green-800 flex flex-col gap-2">
            {isAuthenticated && user ? (
              <>
                <Link
                  to="/profile"
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-zoo-green/60 text-sm"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <span className="font-medium truncate">{user.fullName}</span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-ticket-gold text-zoo-green-dark">
                    {user.role}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-red-700/80 hover:bg-red-700 text-sm font-medium disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{isLoggingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="w-full text-center py-2.5 rounded-lg border border-green-600 text-sm font-medium hover:bg-zoo-green"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="w-full text-center py-2.5 rounded-lg bg-ticket-gold text-zoo-green-dark text-sm font-semibold hover:bg-amber-400"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  Đăng ký tài khoản
                </Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}