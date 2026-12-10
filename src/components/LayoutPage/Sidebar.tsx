import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  LayoutDashboard,
  Users,
  Watch,
  RotateCcw,
  AlertTriangle,
  KeyRound,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface AdminRouteItem {
  path: string;
  name: string;
  icon: string;
  permission: number[];
}

interface SidebarProps {
  routes: AdminRouteItem[];
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

function getRouteIcon(path: string) {
  if (path.includes('dashboard')) return LayoutDashboard;
  if (path.includes('user_management')) return Users;
  if (path.includes('borrow_equipment')) return Watch;
  if (path.includes('return_equipment')) return RotateCcw;
  if (path.includes('additional_help')) return AlertTriangle;
  if (path.includes('change_password')) return KeyRound;
  return LayoutDashboard;
}

const Sidebar: React.FC<SidebarProps> = ({
  routes,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const router = useRouter();

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#1e293b] text-slate-100 flex flex-col border-r border-slate-700/60 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-700/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-[#0f766e] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="leading-tight">
              <div className="text-base font-bold text-white tracking-wide">
                AFE Plus V3
              </div>
              <div className="text-[11px] text-slate-300">
                เทศบาลเมืองท่าโพธิ์ จ.พิษณุโลก
              </div>
            </div>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden text-slate-300 hover:text-white p-1"
              aria-label="ปิดเมนู"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="px-3 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          เมนูหลักผู้ดูแลระบบ
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {(routes || []).map((route) => {
            const Icon = getRouteIcon(route.path);
            const active =
              router.pathname === route.path ||
              router.pathname.startsWith(`${route.path}/`);

            return (
              <Link
                key={route.path}
                href={route.path}
                onClick={onCloseMobile}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium transition-colors no-underline ${
                  active
                    ? 'bg-[#0f766e] text-white'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="leading-snug">{route.name}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-700/80 text-xs text-slate-400 space-y-1">
          <div className="font-medium text-slate-300">ศูนย์บริหารจัดการและเฝ้าระวัง</div>
          <div>ตำบลท่าโพธิ์ อ.เมืองพิษณุโลก</div>
          <div className="text-[11px] text-slate-400">
            ฐานข้อมูล: PostgreSQL (Prisma ORM)
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
