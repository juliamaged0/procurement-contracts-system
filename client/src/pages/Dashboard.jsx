import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Plus,
  Trash2,
  XCircle,
  CheckCircle2,
  Clock,
  Info,
  X,
  Download,
  Search
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { fixMojibake } from '../utils/fixMojibake';
import { exportToCsv } from '../utils/exportCsv';
import DashboardVisuals from '../components/DashboardVisuals';
import Pagination from '../components/Pagination';
import {
  CURRENT_FISCAL_YEAR_DISPLAY,
  CURRENT_FISCAL_YEAR_SHORT
} from '../utils/fiscalYear';

const ROLE_LABELS = {
  IT: 'مسؤول تقنية المعلومات (IT)',
  Admin: 'المشرف العام',
  TenderOfficer: 'مسؤول الطرح',
  CommitteeMember: 'لجنة البت والتفريغ',
  FinancialAuditor: 'المراجع المالي والإسناد',
  VendorManager: 'مسؤول الموردين',
  Auditor: 'المراجع الرقابي',
};

function buildLocalAnalytics(tList = [], nList = [], vList = []) {
  let approvedReady = 0, pending = 0, tenderedReq = 0, rejected = 0;
  let totalEstimatedValue = 0;
  const deptMap = {};
  const typeMap = {};

  for (const r of nList) {
    const val = Number(r.EstimatedValue) || 0;
    totalEstimatedValue += val;
    const isRej = r.WorkflowStatus === 'مرفوض' || r.AuthorityApprovalStatus === 'مرفوض';
    const isApp = (r.WorkflowStatus === 'معتمد' || r.AuthorityApprovalStatus === 'معتمد') && !isRej;
    if (isRej) rejected++;
    else if (r.Status === 'مطروح') tenderedReq++;
    else if (isApp) approvedReady++;
    else pending++;

    const dept = (r.RequestingDepartment || 'غير محدد').trim();
    if (!deptMap[dept]) deptMap[dept] = { name: dept, count: 0, value: 0 };
    deptMap[dept].count++;
    deptMap[dept].value += val;

    const t = (r.OperationType || 'أخرى').trim();
    if (!typeMap[t]) typeMap[t] = { name: t, count: 0, value: 0 };
    typeMap[t].count++;
    typeMap[t].value += val;
  }

  let tActive = 0, tEval = 0, tAwarded = 0, tCancelled = 0;
  let totalTenderedValue = 0;
  const methodMap = {};

  for (const t of tList) {
    totalTenderedValue += Number(t.EstimatedValue) || 0;
    if (t.Status === 'مطروح' || t.Status === 'نشط') tActive++;
    else if (t.Status === 'مبتوت') tEval++;
    else if (t.Status === 'مسند') tAwarded++;
    else if (t.Status === 'ملغي') tCancelled++;
    else tActive++;

    const m = (t.TenderMethod || 'غير محدد').trim();
    if (!methodMap[m]) methodMap[m] = { name: m, count: 0 };
    methodMap[m].count++;
  }

  let vActive = 0, vBlacklisted = 0;
  const vendorTypeMap = {};
  for (const v of vList) {
    if (v.IsBlacklisted) vBlacklisted++;
    else vActive++;
    const vt = (v.VendorType || 'مورد').trim();
    if (!vendorTypeMap[vt]) vendorTypeMap[vt] = { name: vt, count: 0 };
    vendorTypeMap[vt].count++;
  }

  const totalApproved = approvedReady + tenderedReq;
  return {
    requestsByStatus: [
      { name: 'جاهزة للطرح', value: approvedReady, color: '#059669' },
      { name: 'قيد المراجعة', value: pending, color: '#d97706' },
      { name: 'تم طرحها', value: tenderedReq, color: '#144972' },
      { name: 'مرفوضة', value: rejected, color: '#e11d48' },
    ],
    tendersByStatus: [
      { name: 'مطروح / نشط', value: tActive, color: '#144972' },
      { name: 'مبتوت', value: tEval, color: '#d97706' },
      { name: 'مسند', value: tAwarded, color: '#059669' },
      { name: 'ملغي', value: tCancelled, color: '#94a3b8' },
    ],
    requestsByType: Object.values(typeMap).sort((a, b) => b.count - a.count),
    requestsByDepartment: Object.values(deptMap).sort((a, b) => b.value - a.value).slice(0, 6),
    tendersByMethod: Object.values(methodMap).sort((a, b) => b.count - a.count).slice(0, 6),
    vendorsSummary: {
      total: vList.length,
      active: vActive,
      blacklisted: vBlacklisted,
      byType: Object.values(vendorTypeMap).sort((a, b) => b.count - a.count),
    },
    financialSummary: {
      totalEstimatedValue,
      totalTenderedValue,
      totalAwardedValue: 0,
      savings: 0,
      awardedCount: tAwarded,
    },
    totalSubmissions: 0,
    funnel: [
      { key: 'needs', label: 'طلبات الاحتياج', count: nList.length, route: '/needs-request' },
      { key: 'approved', label: 'المعتمدة', count: totalApproved, route: '/needs-request' },
      { key: 'tendered', label: 'المطروحة', count: tList.length, route: '/tenders' },
      { key: 'evaluated', label: 'المبتوتة', count: tEval + tAwarded, route: '/evaluation' },
      { key: 'awarded', label: 'المسندة', count: tAwarded, route: '/awarding' },
    ],
    auditDaily: [],
    archivedCount: 0,
  };
}

export default function Dashboard() {
  const { user, hasPermission } = useAuth();
  const { settings } = useSettings();
  const canArchive = hasPermission('Admin');
  const navigate = useNavigate();
  const displayName = user?.username === 'sa'
    ? 'المشرف العام'
    : (fixMojibake(user?.fullName) || 'المستخدم');
  const [showWelcome, setShowWelcome] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingData, setLoadingData] = useState(true);
  const [sortBy, setSortBy] = useState('RequestId');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const handleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'OperationName' ? 'asc' : 'desc');
    }
  };
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    if (settings && settings.showWelcomeBanner === false) return;
    try {
      if (sessionStorage.getItem('procurement_welcome_pending') === '1') {
        sessionStorage.removeItem('procurement_welcome_pending');
        setShowWelcome(true);
        const timer = setTimeout(() => setShowWelcome(false), 6000);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore
    }
  }, [settings]);
  const [stats, setStats] = useState({
    tendersCount: 0,
    activeSubmissionsCount: 0,
    evaluatedCount: 0,
    awardedCount: 0,
    blacklistedCount: 0,
    rejectedRequestsCount: 0
  });

  const [needsRequests, setNeedsRequests] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [filterMode, setFilterMode] = useState('ALL');
  const [selectedRejectedReq, setSelectedRejectedReq] = useState(null);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoadingData(true);
      const [tendersRes, needsRes, vendorsRes, analyticsRes] = await Promise.all([
        axios.get('/api/tenders'),
        axios.get('/api/needs-requests'),
        axios.get('/api/vendors'),
        axios.get('/api/dashboard/analytics').catch(() => ({ data: null }))
      ]);

      const tList = tendersRes.data || [];
      const nList = needsRes.data || [];
      const vList = vendorsRes.data || [];

      setNeedsRequests(nList);
      setAnalytics(analyticsRes?.data || buildLocalAnalytics(tList, nList, vList));

      const rejectedCount = nList.filter(
        r => r.WorkflowStatus === 'مرفوض' || r.AuthorityApprovalStatus === 'مرفوض'
      ).length;

      setStats({
        tendersCount: tList.length,
        activeSubmissionsCount: tList.filter(t => t.Status === 'مطروح' || t.Status === 'نشط').length,
        evaluatedCount: tList.filter(t => t.Status === 'مبتوت').length,
        awardedCount: tList.filter(t => t.Status === 'مسند').length,
        blacklistedCount: vList.filter(v => v.IsBlacklisted).length,
        rejectedRequestsCount: rejectedCount
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingData(false);
    }
  };

  const approvedCount = needsRequests.filter(
    r =>
      (r.WorkflowStatus === 'معتمد' || r.AuthorityApprovalStatus === 'معتمد') &&
      r.Status !== 'مطروح' &&
      r.WorkflowStatus !== 'مرفوض' &&
      r.AuthorityApprovalStatus !== 'مرفوض'
  ).length;

  const pendingCount = needsRequests.filter(
    r =>
      r.WorkflowStatus !== 'معتمد' &&
      r.AuthorityApprovalStatus !== 'معتمد' &&
      r.WorkflowStatus !== 'مرفوض' &&
      r.AuthorityApprovalStatus !== 'مرفوض'
  ).length;

  const tenderedCount = needsRequests.filter(r => r.Status === 'مطروح').length;

  const filteredRequests = needsRequests.filter(req => {
    const isRejected = req.WorkflowStatus === 'مرفوض' || req.AuthorityApprovalStatus === 'مرفوض';
    const isApproved = (req.WorkflowStatus === 'معتمد' || req.AuthorityApprovalStatus === 'معتمد') && !isRejected;

    const matchesTab =
      filterMode === 'REJECTED' ? isRejected :
      filterMode === 'APPROVED' ? (isApproved && req.Status !== 'مطروح') :
      filterMode === 'TENDERED' ? req.Status === 'مطروح' :
      filterMode === 'PENDING' ? (!isRejected && !isApproved) : true;

    if (!matchesTab) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(req.OperationName || '').toLowerCase().includes(q) ||
      String(req.RequestingDepartment || '').toLowerCase().includes(q) ||
      String(req.FinancialOperationNumber || '').toLowerCase().includes(q) ||
      String(req.RequestId || '').includes(q)
    );
  });

  const sortedRequests = [...filteredRequests].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'EstimatedValue' || sortBy === 'RequestId') {
      return ((Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0)) * dir;
    }
    return String(a[sortBy] || '').localeCompare(String(b[sortBy] || ''), 'ar') * dir;
  });

  const paginatedRequests = sortedRequests.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [filterMode, searchQuery]);

  const handleConfirmArchive = async (e) => {
    e.preventDefault();
    if (!archiveTarget) return;
    try {
      setArchiving(true);
      await axios.delete(`/api/needs-requests/${archiveTarget.RequestId}`, {
        data: { reason: archiveReason.trim() || 'حذف ونقل للأرشيف' }
      });
      setArchiveTarget(null);
      setArchiveReason('');
      showToast('success', 'تم نقل طلب الاحتياج إلى الأرشيف بنجاح.');
      fetchDashboardData();
    } catch (err) {
      showToast('error', err.response?.data?.error || err.message);
    } finally {
      setArchiving(false);
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      `needs-requests-${CURRENT_FISCAL_YEAR_SHORT}`,
      [
        { label: 'رقم الطلب', key: 'RequestId' },
        { label: 'اسم العملية', key: 'OperationName' },
        { label: 'رقم العملية المالي', key: 'FinancialOperationNumber' },
        { label: 'النوع', key: 'OperationType' },
        { label: 'القيمة التقديرية', key: 'EstimatedValue' },
        { label: 'الجهة الطالبة', key: 'RequestingDepartment' },
        { label: 'العام المالي', key: 'FiscalYear' },
        { label: 'حالة الاعتماد', value: (r) => r.WorkflowStatus || r.AuthorityApprovalStatus || r.Status || '' },
      ],
      filteredRequests
    );
  };

  const statItems = [
    { label: 'العمليات المطروحة', value: stats.tendersCount, tone: 'text-slate-900' },
    { label: 'تفريغ المظاريف', value: stats.activeSubmissionsCount, tone: 'text-slate-900' },
    { label: 'العمليات المبتوتة', value: stats.evaluatedCount, tone: 'text-slate-900' },
    { label: 'العمليات المسندة', value: stats.awardedCount, tone: 'text-emerald-700' },
    {
      label: 'الطلبات المرفوضة',
      value: stats.rejectedRequestsCount,
      tone: 'text-rose-700',
      onClick: () => setFilterMode('REJECTED'),
      active: filterMode === 'REJECTED'
    },
    { label: 'سجل الشطب', value: stats.blacklistedCount, tone: 'text-slate-900' },
  ];

  const tabs = [
    { id: 'ALL', label: 'الكل', count: needsRequests.length },
    { id: 'APPROVED', label: 'جاهزة للطرح', count: approvedCount },
    { id: 'PENDING', label: 'قيد المراجعة', count: pendingCount },
    { id: 'TENDERED', label: 'تم طرحها', count: tenderedCount },
    { id: 'REJECTED', label: 'مرفوضة', count: stats.rejectedRequestsCount },
  ];

  return (
    <div className="space-y-5" dir="rtl">
      {/* Welcome Toast after login */}
      {showWelcome && (
        <div className="bg-[#0f2942] text-white px-4 py-3 rounded-lg flex items-center justify-between gap-3 modal-panel shadow-sm">
          <div className="flex items-center gap-2.5 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              <span className="font-bold">مرحباً بك، {displayName}</span>
              <span className="text-slate-300 mr-2">
                — {ROLE_LABELS[user?.role] || 'مستخدم النظام'}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowWelcome(false)}
            className="text-slate-300 hover:text-white p-0.5 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            مرحباً بك، {displayName}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            لوحة المتابعة العامة للعام المالي {CURRENT_FISCAL_YEAR_SHORT} ({CURRENT_FISCAL_YEAR_DISPLAY})
          </p>
        </div>
        <button
          onClick={() => navigate('/needs-request')}
          className="bg-[#0f2942] hover:bg-[#173b5c] text-white px-4 py-2 rounded-md font-semibold text-xs flex items-center gap-1.5 shrink-0 transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>طلب احتياج جديد</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-y md:divide-y-0 divide-x divide-x-reverse divide-slate-200 overflow-hidden">
        {statItems.map((item) => {
          const Tag = item.onClick ? 'button' : 'div';
          return (
            <Tag
              key={item.label}
              type={item.onClick ? 'button' : undefined}
              onClick={item.onClick}
              title={item.onClick ? 'عرض الطلبات المرفوضة' : undefined}
              className={`px-4 py-3.5 text-right transition-colors ${
                item.onClick ? 'cursor-pointer hover:bg-slate-50' : ''
              } ${item.active ? 'bg-rose-50/60' : ''}`}
            >
              <div className="text-[11px] font-medium text-slate-500 mb-1">
                {item.label}
              </div>
              <div className={`text-2xl font-bold tabular-nums leading-none ${item.tone}`}>
                {item.value}
              </div>
            </Tag>
          );
        })}
      </div>

      {/* Role-Based Charts & Admin Lifecycle Data Visualization */}
      <DashboardVisuals analytics={analytics} role={user?.role} />

      {/* Inline Toast Feedback */}
      {toast && (
        <div className={`px-4 py-2.5 rounded-md border text-xs font-medium flex items-center justify-between gap-3 modal-panel ${
          toast.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Needs Requests Table Panel */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
          <h3 className="font-bold text-slate-900 text-sm">
            طلبات الاحتياج وموقف الطرح والاعتماد
          </h3>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث سريع..."
                className="pr-8 pl-2.5 py-1 border border-slate-300 rounded-md text-xs w-44 outline-none focus:border-[#0f2942]"
              />
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1"
              title="تصدير الجدول إلى Excel (CSV)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير Excel</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between flex-wrap gap-2">
          {/* Filter Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md flex-wrap">
            {tabs.map((tab) => {
              const isActive = filterMode === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2.5 py-1 rounded text-xs transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-white text-slate-900 font-semibold border border-slate-200'
                      : 'text-slate-600 hover:text-slate-900 font-medium border border-transparent'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      tab.id === 'REJECTED' && tab.count > 0
                        ? 'text-rose-700 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-16 cursor-pointer select-none hover:text-slate-900" onClick={() => handleSort('RequestId')}>
                  # {sortBy === 'RequestId' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th className="px-4 py-2.5 cursor-pointer select-none hover:text-slate-900" onClick={() => handleSort('OperationName')}>
                  اسم العملية {sortBy === 'OperationName' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th className="px-4 py-2.5">النوع</th>
                <th className="px-4 py-2.5 cursor-pointer select-none hover:text-slate-900" onClick={() => handleSort('EstimatedValue')}>
                  القيمة التقديرية {sortBy === 'EstimatedValue' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th className="px-4 py-2.5">الجهة الطالبة</th>
                <th className="px-4 py-2.5 cursor-pointer select-none hover:text-slate-900" onClick={() => handleSort('FiscalYear')}>
                  العام المالي {sortBy === 'FiscalYear' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th className="px-4 py-2.5">حالة الاعتماد</th>
                <th className="px-4 py-2.5 text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingData ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    <td colSpan={8} className="px-4 py-3">
                      <div className="h-4 skeleton w-full"></div>
                    </td>
                  </tr>
                ))
              ) : sortedRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    <div className="space-y-2">
                      <div>لا توجد طلبات مطابقة للتصنيف أو البحث الحالي.</div>
                      <button
                        type="button"
                        onClick={() => navigate('/needs-request')}
                        className="px-3 py-1.5 bg-[#0f2942] text-white rounded-md text-xs font-medium hover:bg-[#173b5c]"
                      >
                        تسجيل طلب احتياج جديد
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedRequests.map((req) => {
                  const isRejected =
                    req.WorkflowStatus === 'مرفوض' || req.AuthorityApprovalStatus === 'مرفوض';
                  const isApproved =
                    (req.WorkflowStatus === 'معتمد' || req.AuthorityApprovalStatus === 'معتمد') &&
                    !isRejected;
                  const isTendered = req.Status === 'مطروح';

                  return (
                    <tr key={req.RequestId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">
                        {req.RequestId}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 text-[13px]">
                          {req.OperationName}
                        </div>
                        {req.FinancialOperationNumber && (
                          <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                            رقم العملية: {req.FinancialOperationNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">
                          {req.OperationType}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                        {req.EstimatedValue
                          ? `${Number(req.EstimatedValue).toLocaleString()} ج.م`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{req.RequestingDepartment}</td>
                      <td className="px-4 py-3 font-mono text-slate-500 tabular-nums">
                        {req.FiscalYear}
                      </td>
                      <td className="px-4 py-3">
                        {isRejected ? (
                          <div className="space-y-0.5">
                            <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1">
                              <XCircle className="w-3 h-3" />
                              <span>مرفوض</span>
                            </span>
                            {req.AuthorityRejectionReason && (
                              <div
                                className="text-[11px] text-rose-700/90 truncate max-w-[180px]"
                                title={req.AuthorityRejectionReason}
                              >
                                {req.AuthorityRejectionReason}
                              </div>
                            )}
                          </div>
                        ) : isApproved ? (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>معتمد</span>
                          </span>
                        ) : (
                          <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>قيد الاعتماد</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {isRejected ? (
                            <button
                              type="button"
                              onClick={() => setSelectedRejectedReq(req)}
                              className="bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-xs px-2.5 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors"
                              title="عرض تفاصيل وسبب الرفض"
                            >
                              <Info className="w-3.5 h-3.5" />
                              <span>التفاصيل</span>
                            </button>
                          ) : isTendered ? (
                            <span className="text-[11px] text-brand-700 bg-brand-50 border border-brand-100 px-2 py-1 rounded font-medium">
                              تم الطرح
                            </span>
                          ) : isApproved ? (
                            <Link
                              to={`/tenders?requestId=${req.RequestId}`}
                              className="bg-[#0f2942] hover:bg-[#173b5c] text-white text-xs px-3 py-1 rounded font-medium inline-flex items-center transition-colors"
                            >
                              طرح
                            </Link>
                          ) : (
                            <span className="text-[11px] text-slate-400">بانتظار الاعتماد</span>
                          )}

                          {canArchive && (
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveTarget(req);
                                setArchiveReason('');
                              }}
                              className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded transition-colors"
                              title="حذف ونقل للأرشيف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={filteredRequests.length}
          onPageChange={setPage}
        />
      </div>

      {/* Modal: Archive Confirmation (replaces native prompt/alert) */}
      {archiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                نقل طلب الاحتياج رقم {archiveTarget.RequestId} إلى الأرشيف
              </h3>
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmArchive} className="p-5 space-y-3 text-right">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-semibold text-slate-800">
                {archiveTarget.OperationName}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  سبب النقل للأرشيف
                </label>
                <textarea
                  rows={3}
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="اكتب سبب الحذف أو النقل للأرشيف..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setArchiveTarget(null)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded-md text-xs font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={archiving}
                  className="px-4 py-1.5 bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white rounded-md text-xs font-semibold"
                >
                  {archiving ? 'جاري النقل...' : 'تأكيد النقل للأرشيف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Rejection Details */}
      {selectedRejectedReq && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full border border-slate-200 overflow-hidden shadow-lg">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                <XCircle className="w-4 h-4" />
                <span>تفاصيل رفض طلب الاحتياج رقم {selectedRejectedReq.RequestId}</span>
              </div>
              <button
                onClick={() => setSelectedRejectedReq(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-slate-500 mb-0.5">اسم العملية</div>
                <div className="text-sm font-bold text-slate-900">
                  {selectedRejectedReq.OperationName}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500 mb-0.5">الجهة الطالبة</div>
                  <div className="font-semibold text-slate-800">
                    {selectedRejectedReq.RequestingDepartment}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="text-slate-500 mb-0.5">تاريخ الرفض</div>
                  <div className="font-semibold text-slate-800 font-mono tabular-nums">
                    {selectedRejectedReq.AuthorityApprovalDate ||
                      selectedRejectedReq.AuthorityReviewedAt ||
                      '—'}
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-md space-y-1.5">
                <div className="text-rose-800 font-semibold">
                  سبب الرفض المسجل من السلطة المختصة
                </div>
                <p className="text-slate-800 leading-relaxed bg-white p-3 rounded border border-rose-200">
                  {selectedRejectedReq.AuthorityRejectionReason || 'لم يتم تسجيل سبب تفصيلي.'}
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">الإجراء المتبع:</span> هذا الطلب
                مرفوض نهائياً ولا يتاح للطرح. يجب على الإدارة الطالبة إعداد طلب احتياج جديد وتقديمه
                من البداية.
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedRejectedReq(null)}
                className="px-4 py-1.5 bg-[#0f2942] text-white rounded-md text-xs font-semibold hover:bg-[#173b5c] transition-colors"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
