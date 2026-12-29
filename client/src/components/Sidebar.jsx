import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  ClipboardList,
  FileSpreadsheet,
  FolderOpen,
  CheckCircle2,
  FileCheck,
  Users,
  Printer,
  Archive,
  ShieldCheck,
  UserCog,
  FolderArchive,
  Settings
} from 'lucide-react';
import {
  CURRENT_FISCAL_YEAR_DISPLAY,
  CURRENT_FISCAL_YEAR_SHORT,
  CURRENT_FISCAL_YEAR_END
} from '../utils/fiscalYear';

const ROLE_LABELS = {
  IT: 'مسؤول IT',
  Admin: 'المشرف العام',
  TenderOfficer: 'مسؤول الطرح',
  CommitteeMember: 'لجنة البت والتفريغ',
  FinancialAuditor: 'المراجع المالي',
  VendorManager: 'مسؤول الموردين',
  Auditor: 'المراجع الرقابي',
};

export default function Sidebar({ mobileOpen = false, onClose }) {
  const { user } = useAuth();

  const workflowItems = [
    { to: '/needs-request', label: 'طلب الاحتياج والاعتماد', icon: ClipboardList, roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
  ];

  const mainNavItems = [
    { to: '/tenders', label: 'الطرح وكراسة الشروط', icon: FileSpreadsheet, roles: ['IT', 'Admin', 'TenderOfficer'] },
    { to: '/envelope-opening', label: 'فض المظاريف والتفريغ', icon: FolderOpen, roles: ['IT', 'Admin', 'CommitteeMember'] },
    { to: '/evaluation', label: 'البت الفني والمالي', icon: CheckCircle2, roles: ['IT', 'Admin', 'CommitteeMember'] },
    { to: '/awarding', label: 'أوامر الإسناد والترسية', icon: FileCheck, roles: ['IT', 'Admin', 'FinancialAuditor'] },
    { to: '/vendors', label: 'سجل الموردين والمقاولين', icon: Users, roles: ['IT', 'Admin', 'VendorManager'] },
    { to: '/sub-files', label: 'توزيع وأرشفة الملفات', icon: FolderArchive, roles: ['IT', 'Admin', 'TenderOfficer', 'FinancialAuditor'] },
  ];

  const adminNavItems = [
    { to: '/reports', label: 'النماذج والتقارير الرسمية', icon: Printer, roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
    { to: '/archive', label: 'الأرشيف وسلة المحذوفات', icon: Archive, roles: ['IT'] },
    { to: '/audit-trail', label: 'متابعة الحركة والرقابة', icon: ShieldCheck, roles: ['IT'] },
    { to: '/users', label: 'إدارة المستخدمين والصلاحيات', icon: UserCog, roles: ['IT', 'Admin'] },
    { to: '/settings', label: 'الإعدادات الشخصية', icon: Settings, roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
  ];

  const filterByRole = (items) => {
    if (user?.role === 'IT') return items;
    return items.filter(item => item.roles.includes(user?.role));
  };

  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-2.5 px-3 py-2 rounded text-[13px] transition-colors duration-100 border-r-[3px] ${
      isActive
        ? 'bg-[#173b5c] text-white font-semibold border-sky-300'
        : 'text-slate-300 border-transparent hover:text-white hover:bg-white/[0.06] font-normal'
    }`;

  const renderSection = (title, items) => {
    const visible = filterByRole(items);
    if (visible.length === 0) return null;
    return (
      <div className="pt-4">
        <div className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">
          {title}
        </div>
        <div className="space-y-0.5">
          {visible.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={navLinkClass} onClick={onClose}>
                <Icon className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.75} />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </div>
    );
  };

  const sidebarBody = (
    <aside className="w-60 bg-[#0f2942] text-slate-300 flex flex-col shrink-0 h-full min-h-[calc(100vh-56px)] no-print border-l border-[#0a1c2e]">
      {/* Fiscal Year Block */}
      <div className="px-4 py-3.5 border-b border-white/10">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-slate-400">العام المالي</span>
          <span className="font-semibold text-white tabular-nums">
            {CURRENT_FISCAL_YEAR_SHORT} <span className="text-[11px] font-normal text-slate-300">({CURRENT_FISCAL_YEAR_DISPLAY})</span>
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-400">الدور الوظيفي</span>
          <span className="text-sky-200 font-medium truncate max-w-[120px]">
            {ROLE_LABELS[user?.role] || 'زائر'}
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="p-2.5 flex-1 overflow-y-auto">
        <NavLink to="/" end className={navLinkClass} onClick={onClose}>
          <LayoutDashboard className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.75} />
          <span>لوحة المتابعة</span>
        </NavLink>

        {renderSection('الطلبات والاعتماد', workflowItems)}
        {renderSection('الدورة المستندية', mainNavItems)}
        {renderSection('التقارير والرقابة', adminNavItems)}
      </nav>

      {/* Footer note */}
      <div className="px-4 py-3 border-t border-white/10 text-[11px] text-slate-400">
        نهاية العام المالي: <span className="tabular-nums text-slate-300">{CURRENT_FISCAL_YEAR_END}</span>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden lg:block shrink-0">{sidebarBody}</div>

      {/* Mobile / Tablet slide-over drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-slate-950/50 flex no-print modal-backdrop"
          onClick={onClose}
        >
          <div className="h-full max-h-screen overflow-y-auto shadow-xl" onClick={(e) => e.stopPropagation()}>
            {sidebarBody}
          </div>
        </div>
      )}
    </>
  );
}
