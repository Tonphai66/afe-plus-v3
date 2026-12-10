import React from 'react';
import { useRouter } from 'next/router';
import { useSelector } from 'react-redux';
import { LogOut, Menu, UserCheck } from 'lucide-react';
import { RootState } from '@/redux/store';
import { useAuth } from '@/context/AuthContext';
import { AdminRouteItem } from './Sidebar';

interface HeaderProps {
  routes: AdminRouteItem[];
  onOpenMobile?: () => void;
}

const Header: React.FC<HeaderProps> = ({ routes, onOpenMobile }) => {
  const router = useRouter();
  const user = useSelector((state: RootState) => state.user.user);
  const { logout } = useAuth();

  let pageTitle = 'AFE Plus V3 Admin Dashboard';
  (routes || []).forEach((route) => {
    if (router.pathname.indexOf(route.path) > -1) {
      pageTitle = route.name;
    }
  });

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-5 flex items-center justify-between sticky top-0 z-30 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        {onOpenMobile && (
          <button
            type="button"
            onClick={onOpenMobile}
            className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="เปิดเมนู"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-800 truncate m-0">
            {pageTitle}
          </h1>
          <p className="text-xs text-slate-500 hidden sm:block m-0">
            ระบบติดตามผู้มีภาวะพึ่งพิง ตรวจจับการหกล้ม และแจ้งเตือนฉุกเฉิน
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md">
          <UserCheck className="w-4 h-4 text-[#0f766e]" />
          <div className="text-xs sm:text-sm leading-tight">
            <span className="font-semibold text-slate-800">
              {user.userName ? user.userName : 'admin'}
            </span>
            <span className="hidden md:inline text-slate-500"> (ผู้ดูแลระบบ)</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-red-700 hover:border-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>ออกจากระบบ</span>
        </button>
      </div>
    </header>
  );
};

export default Header;
