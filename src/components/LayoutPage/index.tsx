import React, { useState } from 'react';
import Sidebar, { AdminRouteItem } from './Sidebar';
import Header from './Header';

interface LayoutProps {
  children: React.ReactNode;
  title?: string;
  description?: string;
  slug?: string;
  titleBar?: string;
}

const LayoutPage: React.FC<LayoutProps> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const routes: AdminRouteItem[] = [
    {
      path: '/admin/dashboard',
      name: 'หน้าหลัก (ภาพรวม)',
      icon: 'fas fa-home',
      permission: [1, 2, 3],
    },
    {
      path: '/admin/user_management',
      name: 'บริหารจัดการผู้ใช้งาน',
      icon: 'fas fa-users',
      permission: [1, 2, 3],
    },
    {
      path: '/admin/borrow_equipment',
      name: 'รายการยืมครุภัณฑ์',
      icon: 'fas fa-watch',
      permission: [1, 2, 3],
    },
    {
      path: '/admin/return_equipment',
      name: 'รายการคืนครุภัณฑ์',
      icon: 'fas fa-undo',
      permission: [1, 2, 3],
    },
    {
      path: '/admin/additional_help',
      name: 'รายการขอความช่วยเหลือเพิ่มเติม',
      icon: 'fas fa-bell',
      permission: [1, 2, 3],
    },
    {
      path: '/admin/change_password',
      name: 'เปลี่ยนรหัสผ่าน admin',
      icon: 'fas fa-key',
      permission: [1, 2, 3],
    },
  ];

  return (
    <div className="afe-admin-shell min-h-screen flex bg-[#f8fafc] text-slate-800">
      <Sidebar
        routes={routes}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header routes={routes} onOpenMobile={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 py-3 sm:px-5 sm:py-3.5 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

export default LayoutPage;
