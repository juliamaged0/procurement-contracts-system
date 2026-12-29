import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Archive as ArchiveIcon,
  RotateCcw,
  Search,
  CheckCircle2,
  RefreshCw,
  User,
  Download
} from 'lucide-react';
import { exportToCsv } from '../utils/exportCsv';

export default function Archive() {
  const [archivedList, setArchivedList] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    fetchArchive();
  }, []);

  const fetchArchive = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await axios.get('/api/archive');
      setArchivedList(res.data || []);
    } catch (err) {
      setError(err.response?.data?.error || 'تعذر تحميل سجل الأرشيف.');
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (archiveId, entityName) => {
    if (!window.confirm(`هل أنت متأكد من استرجاع (${entityName}) من الأرشيف وإعادته للنظام؟`)) {
      return;
    }

    try {
      setNotice('');
      setError('');
      const res = await axios.post('/api/archive/restore', { archiveId });
      setNotice(res.data?.message || 'تم استرجاع العنصر بنجاح.');
      fetchArchive();
    } catch (err) {
      setError(err.response?.data?.error || 'حدث خطأ أثناء الاسترجاع.');
    }
  };

  const archivedCount = archivedList.filter(i => !i.IsRestored).length;
  const restoredCount = archivedList.filter(i => i.IsRestored).length;

  const filteredItems = archivedList.filter(item => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = !q ||
      (item.EntityName || '').toLowerCase().includes(q) ||
      (item.DeletedBy || '').toLowerCase().includes(q) ||
      (item.DeletionReason || '').toLowerCase().includes(q);

    const matchesType = selectedType === 'ALL' ||
      item.EntityType === selectedType ||
      (selectedType === 'NeedsRequest' && item.EntityType === 'طلب احتياج');

    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'ARCHIVED' && !item.IsRestored) ||
      (statusFilter === 'RESTORED' && item.IsRestored);

    return matchesSearch && matchesType && matchesStatus;
  });

  const getEntityBadge = (type) => {
    switch (type) {
      case 'NeedsRequest':
      case 'طلب احتياج':
        return <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">طلب احتياج</span>;
      case 'Tender':
      case 'عملية مطروحة':
        return <span className="bg-brand-50 text-brand-700 border border-brand-100 px-2 py-0.5 rounded text-[11px] font-medium">عملية مطروحة</span>;
      case 'Vendor':
      case 'مورد':
        return <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-medium">مورد / مقاول</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">{type}</span>;
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">الأرشيف وسلة المحذوفات</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مخصص لقسم تقنية المعلومات (IT) — توثيق واسترجاع العناصر المحذوفة من النظام.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => exportToCsv('archive-log', [
              { label: 'رقم السجل', key: 'ArchiveId' },
              { label: 'النوع', key: 'EntityType' },
              { label: 'البيان', key: 'EntityName' },
              { label: 'القائم بالحذف', key: 'DeletedBy' },
              { label: 'تاريخ الحذف', key: 'DeletedAt' },
              { label: 'سبب الحذف', key: 'DeletionReason' },
              { label: 'مسترجع', value: (r) => r.IsRestored ? 'نعم' : 'لا' },
              { label: 'القائم بالاسترجاع', key: 'RestoredBy' },
            ], filteredItems)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={fetchArchive}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="px-4 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium rounded-md">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium rounded-md flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-3 divide-x divide-x-reverse divide-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`px-4 py-3 text-right hover:bg-slate-50 ${statusFilter === 'ALL' ? 'bg-slate-50' : ''}`}
        >
          <div className="text-[11px] font-medium text-slate-500">إجمالي السجلات</div>
          <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">{archivedList.length}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('ARCHIVED')}
          className={`px-4 py-3 text-right hover:bg-slate-50 ${statusFilter === 'ARCHIVED' ? 'bg-rose-50/50' : ''}`}
        >
          <div className="text-[11px] font-medium text-slate-500">مؤرشف حالياً</div>
          <div className="text-xl font-bold text-rose-700 tabular-nums mt-0.5">{archivedCount}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('RESTORED')}
          className={`px-4 py-3 text-right hover:bg-slate-50 ${statusFilter === 'RESTORED' ? 'bg-emerald-50/50' : ''}`}
        >
          <div className="text-[11px] font-medium text-slate-500">تم استرجاعه</div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">{restoredCount}</div>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-3.5 rounded-lg border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 outline-none focus:border-[#0f2942] bg-white"
          >
            <option value="ALL">جميع الأنواع</option>
            <option value="NeedsRequest">طلبات الاحتياج</option>
            <option value="Tender">العمليات المطروحة</option>
            <option value="Vendor">الموردين والمقاولين</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 outline-none focus:border-[#0f2942] bg-white"
          >
            <option value="ALL">كل الحالات</option>
            <option value="ARCHIVED">مؤرشف حالياً</option>
            <option value="RESTORED">تم الاسترجاع</option>
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث بالاسم، القائم بالحذف، أو السبب..."
            className="w-full pr-9 pl-3 py-1.5 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-16">#</th>
                <th className="px-4 py-2.5">النوع</th>
                <th className="px-4 py-2.5">بيان العنصر</th>
                <th className="px-4 py-2.5">القائم بالحذف</th>
                <th className="px-4 py-2.5">تاريخ الحذف</th>
                <th className="px-4 py-2.5">سبب الحذف</th>
                <th className="px-4 py-2.5">الحالة</th>
                <th className="px-4 py-2.5 text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    جاري تحميل سجل الأرشيف...
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <ArchiveIcon className="w-7 h-7 text-slate-300" />
                      <span>لا توجد عناصر مؤرشفة مطابقة للبحث.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.ArchiveId}
                    className={`hover:bg-slate-50/70 ${item.IsRestored ? 'bg-slate-50/40' : ''}`}
                  >
                    <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">{item.ArchiveId}</td>
                    <td className="px-4 py-3">{getEntityBadge(item.EntityType)}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 max-w-xs">{item.EntityName}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-slate-700">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>{item.DeletedBy}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 text-[11px] tabular-nums">
                      {item.DeletedAt ? new Date(item.DeletedAt).toLocaleString('ar-EG') : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{item.DeletionReason || 'غير محدد'}</td>
                    <td className="px-4 py-3">
                      {item.IsRestored ? (
                        <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>مسترجع ({item.RestoredBy || 'IT'})</span>
                        </span>
                      ) : (
                        <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[11px] font-medium">
                          مؤرشف
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {!item.IsRestored ? (
                        <button
                          onClick={() => handleRestore(item.ArchiveId, item.EntityName)}
                          className="px-2.5 py-1 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>استرجاع</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
