import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Search,
  User,
  Activity,
  Eye,
  RefreshCw,
  X,
  Download,
  Server
} from 'lucide-react';
import { exportToCsv } from '../utils/exportCsv';
import Pagination from '../components/Pagination';

export default function AuditTrail() {
  const [logs, setLogs] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [health, setHealth] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedAction, setSelectedAction] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 20;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  useEffect(() => {
    axios.get('/api/users')
      .then(res => setUsersList(res.data || []))
      .catch(() => {});
    axios.get('/api/system/health')
      .then(res => setHealth(res.data || null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [selectedUser, selectedAction]);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (selectedUser) params.append('user', selectedUser);
      if (selectedAction) params.append('action', selectedAction);
      const qs = params.toString();
      const res = await axios.get(`/api/audit-logs${qs ? `?${qs}` : ''}`);
      setLogs(res.data || []);
    } catch (err) {
      setError(err.response?.data?.error || 'تعذر تحميل سجل متابعة الحركة.');
    } finally {
      setLoading(false);
    }
  };

  const filteredLogs = logs.filter(log => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.trim().toLowerCase();
    return (
      (log.Details || '').toLowerCase().includes(term) ||
      (log.Username || '').toLowerCase().includes(term) ||
      (log.Action || '').toLowerCase().includes(term) ||
      (log.EntityName || '').toLowerCase().includes(term) ||
      (log.IpAddress || '').toLowerCase().includes(term)
    );
  });

  const paginatedLogs = filteredLogs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, selectedUser, selectedAction]);

  const getActionBadge = (action = '') => {
    if (action.includes('حذف') || action.includes('أرشفة')) {
      return <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded font-medium text-[11px]">{action}</span>;
    }
    if (action.includes('شطب') || action.includes('محظور')) {
      return <span className="bg-rose-50 text-rose-800 border border-rose-200 px-2 py-0.5 rounded font-medium text-[11px]">{action}</span>;
    }
    if (action.includes('استرجاع') || action.includes('إلغاء الشطب')) {
      return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded font-medium text-[11px]">{action}</span>;
    }
    if (action.includes('دخول') || action.includes('كلمة')) {
      return <span className="bg-brand-50 text-brand-700 border border-brand-100 px-2 py-0.5 rounded font-medium text-[11px]">{action}</span>;
    }
    return <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded font-medium text-[11px]">{action}</span>;
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">متابعة الحركة وسجل الرقابة</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مخصص لقسم تقنية المعلومات (IT) — سجل كامل بكل العمليات المنفذة داخل النظام.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => exportToCsv('audit-trail', [
              { label: 'رقم السجل', key: 'LogId' },
              { label: 'المستخدم', key: 'Username' },
              { label: 'الصلاحية', key: 'UserRole' },
              { label: 'الإجراء', key: 'Action' },
              { label: 'الوحدة', key: 'EntityName' },
              { label: 'التفاصيل', key: 'Details' },
              { label: 'IP', key: 'IpAddress' },
              { label: 'التوقيت', key: 'Timestamp' },
            ], filteredLogs)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={fetchLogs}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث السجل</span>
          </button>
        </div>
      </div>

      {/* System Health Card (IT Only) */}
      {health && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3 pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <Server className="w-4 h-4 text-[#0f2942]" />
              <span>حالة النظام وقاعدة البيانات</span>
              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[10px] font-semibold">
                SQL Server متصل
              </span>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-500 font-mono tabular-nums">
              <span>Node {health.nodeVersion}</span>
              <span>RAM {health.memoryMB} MB</span>
              <span>Uptime {Math.floor((health.uptimeSeconds || 0) / 60)}m</span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {(health.tables || []).map(t => (
              <div key={t.table} className="bg-slate-50 border border-slate-200 rounded px-2.5 py-2 text-center">
                <div className="text-[10px] text-slate-500 truncate">{t.label}</div>
                <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                  {t.count === null ? '—' : t.count}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium rounded-md">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <User className="w-4 h-4 text-slate-400" />
            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 outline-none focus:border-[#0f2942] bg-white"
            >
              <option value="">جميع المستخدمين</option>
              {usersList.map(u => (
                <option key={u.UserId} value={u.Username}>
                  {u.FullName} ({u.Username})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-slate-400" />
            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 outline-none focus:border-[#0f2942] bg-white"
            >
              <option value="">جميع العمليات</option>
              <option value="دخول">تسجيل الدخول</option>
              <option value="كلمة">تغيير كلمة المرور</option>
              <option value="طرح">شاشة الطرح</option>
              <option value="عطاء">فض المظاريف والتفريغ</option>
              <option value="البت">لجنة البت</option>
              <option value="إسناد">شاشة الإسناد</option>
              <option value="شطب">سجل الشطب</option>
              <option value="أرشفة">عمليات الأرشفة</option>
              <option value="حذف">عمليات الحذف</option>
              <option value="استرجاع">عمليات الاسترجاع</option>
            </select>
          </div>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث بالتفاصيل، المستخدم، أو IP..."
            className="w-full pr-9 pl-3 py-1.5 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
          />
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-16">#</th>
                <th className="px-4 py-2.5">المستخدم</th>
                <th className="px-4 py-2.5">نوع الإجراء</th>
                <th className="px-4 py-2.5">الوحدة</th>
                <th className="px-4 py-2.5">التفاصيل</th>
                <th className="px-4 py-2.5">عنوان IP</th>
                <th className="px-4 py-2.5">التوقيت</th>
                <th className="px-4 py-2.5 text-center w-16">عرض</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    جاري تحميل سجل متابعة الحركة...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    لا توجد سجلات مطابقة لمعايير البحث.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log) => (
                  <tr key={log.LogId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">{log.LogId}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 font-mono text-[11px]">{log.Username}</div>
                      <div className="text-[11px] text-slate-500">{log.UserRole || '—'}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{getActionBadge(log.Action)}</td>
                    <td className="px-4 py-3 font-medium text-slate-700">{log.EntityName}</td>
                    <td className="px-4 py-3 max-w-sm text-slate-600 truncate">{log.Details}</td>
                    <td className="px-4 py-3 font-mono text-slate-500 text-[11px]">{log.IpAddress || '—'}</td>
                    <td className="px-4 py-3 font-mono text-slate-500 text-[11px] tabular-nums whitespace-nowrap">
                      {log.Timestamp ? new Date(log.Timestamp).toLocaleString('ar-EG') : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => setSelectedLog(log)}
                        className="p-1.5 hover:bg-slate-100 rounded text-slate-500 hover:text-slate-900"
                        title="عرض التفاصيل"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={filteredLogs.length}
          onPageChange={setPage}
        />
      </div>

      {/* Details Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-lg w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">تفاصيل السجل رقم {selectedLog.LogId}</h3>
                {getActionBadge(selectedLog.Action)}
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-md border border-slate-200">
                <div><span className="text-slate-500">المستخدم:</span> <strong className="font-mono">{selectedLog.Username}</strong></div>
                <div><span className="text-slate-500">الصلاحية:</span> <strong>{selectedLog.UserRole || '—'}</strong></div>
                <div><span className="text-slate-500">الوحدة:</span> <strong>{selectedLog.EntityName}</strong></div>
                <div><span className="text-slate-500">عنوان IP:</span> <strong className="font-mono">{selectedLog.IpAddress || '—'}</strong></div>
                <div className="col-span-2"><span className="text-slate-500">التوقيت:</span> <strong className="font-mono tabular-nums">{selectedLog.Timestamp ? new Date(selectedLog.Timestamp).toLocaleString('ar-EG') : '—'}</strong></div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-1.5">البيان الكامل</div>
                <div className="bg-slate-900 text-slate-100 p-3.5 rounded-md font-mono text-[11px] leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
                  {selectedLog.Details}
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-semibold"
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
