import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { useNavigate } from 'react-router-dom';
import {
  LogOut,
  Landmark,
  KeyRound,
  X,
  CheckCircle2,
  Bell,
  RefreshCw,
  CheckCheck,
  AlertTriangle,
  Info,
  Check,
  Settings,
  Search,
  Menu
} from 'lucide-react';
import { fixMojibake } from '../utils/fixMojibake';

const QUICK_ROUTES = [
  { to: '/', label: 'لوحة المتابعة العامة', roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
  { to: '/needs-request', label: 'طلب الاحتياج والاعتماد', roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
  { to: '/tenders', label: 'الطرح وكراسة الشروط', roles: ['IT', 'Admin', 'TenderOfficer'] },
  { to: '/envelope-opening', label: 'فض المظاريف والتفريغ', roles: ['IT', 'Admin', 'CommitteeMember'] },
  { to: '/evaluation', label: 'البت الفني والمالي', roles: ['IT', 'Admin', 'CommitteeMember'] },
  { to: '/awarding', label: 'أوامر الإسناد والترسية', roles: ['IT', 'Admin', 'FinancialAuditor'] },
  { to: '/vendors', label: 'سجل الموردين والمقاولين', roles: ['IT', 'Admin', 'VendorManager'] },
  { to: '/sub-files', label: 'توزيع وأرشفة الملفات', roles: ['IT', 'Admin', 'TenderOfficer', 'FinancialAuditor'] },
  { to: '/reports', label: 'النماذج والتقارير الرسمية', roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
  { to: '/archive', label: 'الأرشيف وسلة المحذوفات (IT)', roles: ['IT'] },
  { to: '/audit-trail', label: 'متابعة الحركة والرقابة (IT)', roles: ['IT'] },
  { to: '/users', label: 'إدارة المستخدمين والصلاحيات', roles: ['IT', 'Admin'] },
  { to: '/settings', label: 'الإعدادات الشخصية', roles: ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'] },
];

export default function Navbar({ onToggleSidebar }) {
  const { user, logout } = useAuth();
  const { settings } = useSettings();
  const navigate = useNavigate();

  // Password modal state
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Notifications state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const notifRef = useRef(null);

  // Quick Jump Palette (Ctrl+K) with live global search
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState('');
  const [searchResults, setSearchResults] = useState({ requests: [], tenders: [], vendors: [] });
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!jumpOpen || jumpQuery.trim().length < 2) {
      setSearchResults({ requests: [], tenders: [], vendors: [] });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setSearching(true);
        const res = await axios.get(`/api/search?q=${encodeURIComponent(jumpQuery.trim())}`);
        setSearchResults(res.data || { requests: [], tenders: [], vendors: [] });
      } catch {
        setSearchResults({ requests: [], tenders: [], vendors: [] });
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [jumpOpen, jumpQuery]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setJumpOpen((prev) => !prev);
        setJumpQuery('');
      } else if (e.key === 'Escape') {
        setJumpOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const allowedQuickRoutes = QUICK_ROUTES.filter((r) => {
    if (user?.role === 'IT') return true;
    return r.roles.includes(user?.role);
  }).filter((r) => !jumpQuery.trim() || r.label.includes(jumpQuery.trim()));

  const readStorageKey = `procurement_read_notifs_${user?.username || 'guest'}`;
  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`procurement_read_notifs_${user?.username || 'guest'}`) || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      setReadIds(JSON.parse(localStorage.getItem(readStorageKey) || '[]'));
    } catch {
      setReadIds([]);
    }
    if (user) {
      axios.get('/api/notifications/reads')
        .then((res) => {
          const serverIds = res.data?.readIds;
          if (Array.isArray(serverIds) && serverIds.length > 0) {
            setReadIds((prev) => {
              const merged = Array.from(new Set([...prev, ...serverIds]));
              try {
                localStorage.setItem(readStorageKey, JSON.stringify(merged));
              } catch {}
              return merged;
            });
          }
        })
        .catch(() => {});
    }
  }, [readStorageKey, user]);

  const fetchNotifications = async () => {
    if (!user) return;
    try {
      setNotifLoading(true);
      const res = await axios.get('/api/notifications');
      setNotifications(res.data?.items || []);
    } catch {
      // silent fail
    } finally {
      setNotifLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 60000);
    return () => clearInterval(timer);
  }, [user?.username, user?.role]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notifOpen]);

  const persistReadIds = (ids) => {
    setReadIds(ids);
    try {
      localStorage.setItem(readStorageKey, JSON.stringify(ids));
    } catch {
      // ignore
    }
  };

  const unreadCount = notifications.filter(n => !readIds.includes(n.id)).length;

  const handleOpenNotif = (item) => {
    if (!readIds.includes(item.id)) {
      persistReadIds([...readIds, item.id]);
      axios.post('/api/notifications/read', { id: item.id }).catch(() => {});
    }
    setNotifOpen(false);
    if (item.route) {
      navigate(item.route);
    }
  };

  const handleMarkAllRead = () => {
    const newIds = notifications.map(n => n.id);
    const allIds = Array.from(new Set([...readIds, ...newIds]));
    persistReadIds(allIds);
    axios.post('/api/notifications/read-all', { ids: newIds }).catch(() => {});
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const resetPwdModal = () => {
    setShowPwdModal(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwdError('');
    setPwdSuccess('');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    setPwdSuccess('');

    if (newPassword.length < 4) {
      setPwdError('يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('كلمة المرور الجديدة وتأكيدها غير متطابقين.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await axios.put('/api/auth/change-password', {
        currentPassword,
        newPassword
      });
      setPwdSuccess(res.data?.message || 'تم تغيير كلمة المرور بنجاح.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => resetPwdModal(), 1400);
    } catch (err) {
      setPwdError(err.response?.data?.error || 'حدث خطأ أثناء تغيير كلمة المرور.');
    } finally {
      setSubmitting(false);
    }
  };

  const getRoleLabel = (role) => {
    switch (role) {
      case 'IT': return 'مسؤول تقنية المعلومات (IT)';
      case 'Admin': return 'المشرف العام';
      case 'TenderOfficer': return 'مسؤول الطرح';
      case 'CommitteeMember': return 'لجنة البت والتفريغ';
      case 'FinancialAuditor': return 'المراجع المالي والإسناد';
      case 'VendorManager': return 'مسؤول الموردين';
      case 'Auditor': return 'المراجع الرقابي';
      default: return role || 'مستخدم النظام';
    }
  };

  const displayName = user?.username === 'sa'
    ? 'المشرف العام'
    : (fixMojibake(user?.fullName) || 'المستخدم');

  const initial = displayName?.trim()?.charAt(0) || 'م';

  const getSeverityIcon = (severity) => {
    if (severity === 'warning') {
      return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />;
    }
    if (severity === 'success') {
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />;
    }
    return <Info className="w-4 h-4 text-brand-600 shrink-0 mt-0.5" />;
  };

  return (
    <>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 no-print">
        <div className="px-5 h-[56px] flex items-center justify-between">
          {/* System Identity */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                aria-label="فتح القائمة"
                className="lg:hidden p-1.5 text-slate-600 hover:text-[#0f2942] hover:bg-slate-100 rounded border border-slate-200"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}
            <div className="w-8 h-8 rounded bg-[#0f2942] flex items-center justify-center text-white shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-bold text-slate-900 text-sm leading-none">
                الإدارة العامة للعقود والمشتريات
              </h1>
              <span className="hidden sm:inline-block h-4 w-px bg-slate-200" aria-hidden="true"></span>
              <p className="hidden sm:block text-xs text-slate-500 font-medium leading-none">
                شركة الصرف الصحي بالإسكندرية
              </p>
            </div>
          </div>

          {/* User Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setJumpOpen(true);
                setJumpQuery('');
              }}
              title="بحث سريع في الشاشات (Ctrl+K)"
              className="hidden md:flex items-center gap-2 px-2.5 py-1.5 text-slate-500 hover:text-[#0f2942] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-xs"
            >
              <Search className="w-3.5 h-3.5" />
              <span>انتقال سريع...</span>
              <span className="font-mono text-[10px] text-slate-400 bg-white border border-slate-200 px-1 rounded">Ctrl+K</span>
            </button>

            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) fetchNotifications();
                }}
                title="الإشعارات والتنبيهات"
                className="relative p-2 text-slate-600 hover:text-[#0f2942] hover:bg-slate-100 rounded border border-transparent hover:border-slate-200"
              >
                <Bell className="w-4 h-4" />
                {settings.showNotifBadge && unreadCount > 0 && (
                  <span className="absolute -top-0.5 -left-0.5 min-w-[17px] h-[17px] px-1 bg-rose-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums leading-none">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute left-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-50 modal-panel text-right">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">الإشعارات</span>
                      {unreadCount > 0 && (
                        <span className="text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded tabular-nums">
                          {unreadCount} جديد
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          title="تعليم الكل كمقروء"
                          className="text-[11px] text-slate-600 hover:text-[#0f2942] px-1.5 py-1 rounded hover:bg-slate-200/70 flex items-center gap-1"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          <span>قراءة الكل</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={fetchNotifications}
                        title="تحديث"
                        className="p-1 text-slate-500 hover:text-[#0f2942] rounded hover:bg-slate-200/70"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${notifLoading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-400">
                        لا توجد إشعارات أو مهام معلقة حالياً.
                      </div>
                    ) : (
                      notifications.map((item) => {
                        const isUnread = !readIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleOpenNotif(item)}
                            className={`w-full px-4 py-3 text-right flex items-start gap-2.5 hover:bg-slate-50 ${
                              isUnread ? 'bg-brand-50/40' : 'bg-white'
                            }`}
                          >
                            {getSeverityIcon(item.severity)}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-xs truncate ${isUnread ? 'font-bold text-slate-900' : 'font-medium text-slate-700'}`}>
                                  {item.title}
                                </span>
                                {isUnread ? (
                                  <span className="w-2 h-2 rounded-full bg-brand-600 shrink-0" />
                                ) : (
                                  <Check className="w-3 h-3 text-slate-300 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2 leading-snug">
                                {item.subtitle}
                              </p>
                              <div className="flex items-center justify-between mt-1">
                                <span className="text-[10px] font-medium text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                                  {item.category}
                                </span>
                                {item.timestamp && (
                                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                                    {new Date(item.timestamp).toLocaleDateString('ar-EG')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 pl-3 border-l border-slate-200 pr-2 border-r border-slate-200">
              <div className="w-8 h-8 rounded bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0f2942] text-xs font-bold shrink-0">
                {initial}
              </div>
              <div className="text-right leading-tight">
                <div className="text-xs font-semibold text-slate-900">
                  {displayName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {getRoleLabel(user?.role)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigate('/settings')}
              title="الإعدادات الشخصية"
              className="p-2 text-slate-600 hover:text-[#0f2942] hover:bg-slate-100 rounded border border-transparent hover:border-slate-200"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={() => setShowPwdModal(true)}
              title="تغيير كلمة المرور"
              className="px-2.5 py-1.5 text-slate-600 hover:text-[#0f2942] hover:bg-slate-100 rounded border border-transparent hover:border-slate-200 flex items-center gap-1.5 text-xs font-medium"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">كلمة المرور</span>
            </button>

            <button
              onClick={handleLogout}
              title="تسجيل الخروج من النظام"
              className="px-2.5 py-1.5 text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded border border-transparent hover:border-rose-200 flex items-center gap-1.5 text-xs font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Quick Navigation Palette (Ctrl+K) */}
      {jumpOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-start justify-center pt-20 p-4 modal-backdrop"
          onClick={() => setJumpOpen(false)}
        >
          <div
            className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-lg overflow-hidden modal-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                placeholder="ابحث عن أي شاشة في النظام..."
                className="flex-1 text-xs outline-none bg-transparent text-slate-900"
              />
              <button
                type="button"
                onClick={() => setJumpOpen(false)}
                className="text-[10px] font-mono text-slate-400 border border-slate-200 px-1.5 py-0.5 rounded hover:bg-slate-50"
              >
                ESC
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {allowedQuickRoutes.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 bg-slate-50 text-[10px] font-semibold text-slate-500">الشاشات</div>
                  {allowedQuickRoutes.map((route) => (
                    <button
                      key={route.to}
                      type="button"
                      onClick={() => {
                        setJumpOpen(false);
                        navigate(route.to);
                      }}
                      className="w-full px-4 py-2 text-right text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0f2942] flex items-center justify-between"
                    >
                      <span>{route.label}</span>
                      <span className="text-[10px] font-mono text-slate-400">{route.to}</span>
                    </button>
                  ))}
                </div>
              )}

              {searching && (
                <div className="px-4 py-3 text-center text-[11px] text-slate-400">
                  جاري البحث في قاعدة البيانات...
                </div>
              )}

              {searchResults.requests?.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 bg-slate-50 text-[10px] font-semibold text-slate-500">طلبات الاحتياج</div>
                  {searchResults.requests.map((r) => (
                    <button
                      key={`req-${r.RequestId}`}
                      type="button"
                      onClick={() => {
                        setJumpOpen(false);
                        navigate('/needs-request');
                      }}
                      className="w-full px-4 py-2 text-right text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-800 truncate">{r.OperationName}</span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">#{r.RequestId}</span>
                    </button>
                  ))}
                </div>
              )}

              {searchResults.tenders?.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 bg-slate-50 text-[10px] font-semibold text-slate-500">العمليات المطروحة</div>
                  {searchResults.tenders.map((t) => (
                    <button
                      key={`ten-${t.TenderId}`}
                      type="button"
                      onClick={() => {
                        setJumpOpen(false);
                        navigate('/tenders');
                      }}
                      className="w-full px-4 py-2 text-right text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-800 truncate">{t.TenderName}</span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">{t.TenderNumber || `#${t.TenderId}`}</span>
                    </button>
                  ))}
                </div>
              )}

              {searchResults.vendors?.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 bg-slate-50 text-[10px] font-semibold text-slate-500">الموردين والمقاولين</div>
                  {searchResults.vendors.map((v) => (
                    <button
                      key={`ven-${v.VendorId}`}
                      type="button"
                      onClick={() => {
                        setJumpOpen(false);
                        navigate('/vendors');
                      }}
                      className="w-full px-4 py-2 text-right text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                    >
                      <span className="font-medium text-slate-800 truncate">{v.CompanyName}</span>
                      <span className={`text-[10px] shrink-0 ${v.IsBlacklisted ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>
                        {v.IsBlacklisted ? 'مشطوب' : v.VendorType}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {!searching &&
                allowedQuickRoutes.length === 0 &&
                !searchResults.requests?.length &&
                !searchResults.tenders?.length &&
                !searchResults.vendors?.length && (
                  <div className="px-4 py-6 text-center text-xs text-slate-400">
                    لا توجد نتائج مطابقة للبحث.
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {showPwdModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-sm w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <KeyRound className="w-4 h-4 text-[#0f2942]" />
                <span>تغيير كلمة المرور</span>
              </div>
              <button
                onClick={resetPwdModal}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-5 space-y-3.5 text-right">
              {pwdError && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium rounded-md">
                  {pwdError}
                </div>
              )}

              {pwdSuccess && (
                <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-md flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{pwdSuccess}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  كلمة المرور الحالية
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={resetPwdModal}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded-md text-xs font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] disabled:opacity-60 text-white rounded-md text-xs font-semibold"
                >
                  {submitting ? 'جاري الحفظ...' : 'حفظ التغيير'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
