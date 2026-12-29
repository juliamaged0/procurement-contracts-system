import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  UserPlus,
  KeyRound,
  X,
  CheckCircle2,
  Pencil,
  Download
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { exportToCsv } from '../utils/exportCsv';

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const isIT = currentUser?.role === 'IT';
  const [users, setUsers] = useState([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', role: '', department: '', isActive: true });
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [newUser, setNewUser] = useState({
    username: '',
    password: '',
    fullName: '',
    role: 'TenderOfficer',
    department: 'الإدارة العامة للعقود والمشتريات'
  });

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/users');
      setUsers(res.data || []);
    } catch (err) {
      setError(err.response?.data?.error || 'تعذر تحميل قائمة المستخدمين.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await axios.post('/api/users', newUser);
      setNotice('تم إضافة المستخدم بنجاح وتعيين صلاحياته.');
      setShowAddModal(false);
      setNewUser({
        username: '',
        password: '',
        fullName: '',
        role: 'TenderOfficer',
        department: 'الإدارة العامة للعقود والمشتريات'
      });
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.error || 'حدث خطأ أثناء إضافة المستخدم.');
    }
  };

  const handleOpenEdit = (u) => {
    setEditTarget(u);
    setEditForm({
      fullName: u.FullName || '',
      role: u.Role || 'TenderOfficer',
      department: u.Department || '',
      isActive: Boolean(u.IsActive)
    });
    setError('');
    setNotice('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setError('');
    setNotice('');
    try {
      const res = await axios.put(`/api/users/${editTarget.UserId}`, editForm);
      setNotice(res.data?.message || 'تم تحديث بيانات المستخدم بنجاح.');
      setEditTarget(null);
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.error || 'حدث خطأ أثناء تحديث بيانات المستخدم.');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (resetPwd.length < 4) {
      setError('يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل.');
      return;
    }
    if (resetPwd !== resetConfirm) {
      setError('كلمة المرور وتأكيدها غير متطابقين.');
      return;
    }

    try {
      const res = await axios.put(`/api/users/${resetTarget.UserId}/password`, {
        newPassword: resetPwd
      });
      setNotice(res.data?.message || 'تم تحديث كلمة المرور بنجاح.');
      setResetTarget(null);
      setResetPwd('');
      setResetConfirm('');
    } catch (err) {
      setError(err.response?.data?.error || 'حدث خطأ أثناء تحديث كلمة المرور.');
    }
  };

  const getRoleBadge = (role) => {
    switch (role) {
      case 'IT':
        return <span className="bg-[#0f2942] text-white px-2 py-0.5 rounded text-[11px] font-semibold">مسؤول تقنية المعلومات (IT)</span>;
      case 'Admin':
        return <span className="bg-brand-50 text-brand-700 border border-brand-100 px-2 py-0.5 rounded text-[11px] font-semibold">المشرف العام</span>;
      case 'TenderOfficer':
        return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-medium">مسؤول الطرح</span>;
      case 'CommitteeMember':
        return <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-medium">لجنة البت والتفريغ</span>;
      case 'FinancialAuditor':
        return <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">المراجع المالي والإسناد</span>;
      case 'VendorManager':
        return <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">مسؤول قيد الموردين</span>;
      case 'Auditor':
        return <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[11px] font-medium">المراجع الرقابي</span>;
      default:
        return <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded text-[11px] font-medium">{role}</span>;
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">إدارة المستخدمين والصلاحيات</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            إضافة مستخدمين جدد وتعيين الأدوار وإعادة تعيين كلمات المرور.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => exportToCsv('system-users', [
              { label: 'ID', key: 'UserId' },
              { label: 'اسم المستخدم', key: 'Username' },
              { label: 'الاسم الكامل', key: 'FullName' },
              { label: 'الدور', key: 'Role' },
              { label: 'الإدارة', key: 'Department' },
              { label: 'الحالة', value: (r) => r.IsActive ? 'نشط' : 'معطل' },
            ], users)}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة مستخدم جديد</span>
          </button>
        </div>
      </div>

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

      {/* Users Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 w-14">#</th>
                <th className="px-4 py-2.5">اسم المستخدم</th>
                <th className="px-4 py-2.5">الاسم الكامل</th>
                <th className="px-4 py-2.5">الدور الوظيفي</th>
                <th className="px-4 py-2.5">الإدارة</th>
                <th className="px-4 py-2.5">تاريخ الإنشاء</th>
                <th className="px-4 py-2.5">الحالة</th>
                <th className="px-4 py-2.5 text-center">كلمة المرور</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    جاري تحميل قائمة المستخدمين...
                  </td>
                </tr>
              ) : users.map((u) => (
                <tr key={u.UserId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">{u.UserId}</td>
                  <td className="px-4 py-3 font-semibold font-mono text-brand-700">{u.Username}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{u.FullName}</td>
                  <td className="px-4 py-3">{getRoleBadge(u.Role)}</td>
                  <td className="px-4 py-3 text-slate-600">{u.Department}</td>
                  <td className="px-4 py-3 font-mono text-slate-500 text-[11px] tabular-nums">
                    {u.CreatedAt ? new Date(u.CreatedAt).toLocaleDateString('ar-EG') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {u.IsActive ? (
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-medium">
                        نشط
                      </span>
                    ) : (
                      <span className="bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded text-[11px] font-medium">
                        معطل
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      {(isIT || u.Role !== 'IT') && (
                        <button
                          onClick={() => handleOpenEdit(u)}
                          className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-medium inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>تعديل</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setResetTarget(u);
                          setResetPwd('');
                          setResetConfirm('');
                          setError('');
                          setNotice('');
                        }}
                        className="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>كلمة السر</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Add User */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">إضافة مستخدم جديد</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-700 p-1 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5 space-y-3 text-right">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم المستخدم (بالإنجليزي)</label>
                <input
                  type="text"
                  required
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  placeholder="مثال: ahmed_tenders"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                  placeholder="مثال: أحمد مصطفى السعيد"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الدور الوظيفي</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-medium outline-none focus:border-[#0f2942] bg-white"
                >
                  <option value="TenderOfficer">مسؤول الطرح والمواصفات</option>
                  <option value="CommitteeMember">لجنة البت والتفريغ</option>
                  <option value="FinancialAuditor">المراجع المالي والإسناد</option>
                  <option value="VendorManager">مسؤول قيد الموردين والشطب</option>
                  <option value="Auditor">المراجع الرقابي</option>
                  <option value="Admin">المشرف العام (بدون الأرشيف ومتابعة الحركة)</option>
                  <option value="IT">مسؤول تقنية المعلومات (IT — كامل الصلاحيات)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الإدارة / القسم</label>
                <input
                  type="text"
                  value={newUser.department}
                  onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة المرور المبدئية</label>
                <input
                  type="password"
                  required
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-mono outline-none focus:border-[#0f2942]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded-md text-xs font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-semibold"
                >
                  حفظ المستخدم
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit User */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-md w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">تعديل بيانات المستخدم ({editTarget.Username})</h3>
              <button onClick={() => setEditTarget(null)} className="text-slate-400 hover:text-slate-700 p-1 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-3 text-right">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الاسم الكامل</label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الدور الوظيفي</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs font-medium outline-none focus:border-[#0f2942] bg-white"
                >
                  <option value="TenderOfficer">مسؤول الطرح والمواصفات</option>
                  <option value="CommitteeMember">لجنة البت والتفريغ</option>
                  <option value="FinancialAuditor">المراجع المالي والإسناد</option>
                  <option value="VendorManager">مسؤول قيد الموردين والشطب</option>
                  <option value="Auditor">المراجع الرقابي</option>
                  <option value="Admin">المشرف العام (بدون الأرشيف ومتابعة الحركة)</option>
                  {isIT && <option value="IT">مسؤول تقنية المعلومات (IT)</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الإدارة / القسم</label>
                <input
                  type="text"
                  value={editForm.department}
                  onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <label className="flex items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md cursor-pointer">
                <span className="text-xs font-medium text-slate-800">الحساب نشط ومسموح له بالدخول</span>
                <input
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                  className="w-4 h-4 accent-[#0f2942]"
                />
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded-md text-xs font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-semibold"
                >
                  حفظ التعديلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset User Password (IT) */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 modal-backdrop">
          <div className="bg-white rounded-lg max-w-sm w-full border border-slate-200 shadow-lg overflow-hidden modal-panel">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">تغيير كلمة المرور</h3>
              <button onClick={() => setResetTarget(null)} className="text-slate-400 hover:text-slate-700 p-1 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="p-5 space-y-3 text-right">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
                <div className="text-slate-500">المستخدم</div>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {resetTarget.FullName} <span className="font-mono text-slate-500">({resetTarget.Username})</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تأكيد كلمة المرور الجديدة</label>
                <input
                  type="password"
                  required
                  value={resetConfirm}
                  onChange={(e) => setResetConfirm(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-1.5 text-slate-600 hover:bg-slate-100 rounded-md text-xs font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-semibold"
                >
                  تحديث كلمة المرور
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
