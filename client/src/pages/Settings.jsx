import React, { useState } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { fixMojibake } from '../utils/fixMojibake';
import {
  KeyRound,
  User,
  Sliders,
  CheckCircle2,
  RotateCcw,
  Bell
} from 'lucide-react';

const ROLE_LABELS = {
  IT: 'مسؤول تقنية المعلومات (IT)',
  Admin: 'المشرف العام',
  TenderOfficer: 'مسؤول الطرح',
  CommitteeMember: 'لجنة البت والتفريغ',
  FinancialAuditor: 'المراجع المالي والإسناد',
  VendorManager: 'مسؤول الموردين',
  Auditor: 'المراجع الرقابي',
};

export default function Settings() {
  const { user } = useAuth();
  const { settings, updateSetting, resetSettings } = useSettings();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const displayName = user?.username === 'sa'
    ? 'المشرف العام'
    : (fixMojibake(user?.fullName) || 'المستخدم');

  const handlePasswordSubmit = async (e) => {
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
      setSavingPwd(true);
      const res = await axios.put('/api/auth/change-password', {
        currentPassword,
        newPassword
      });
      setPwdSuccess(res.data?.message || 'تم تغيير كلمة المرور بنجاح.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwdError(err.response?.data?.error || 'حدث خطأ أثناء تغيير كلمة المرور.');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">الإعدادات الشخصية</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            تخصيص المظهر وتفضيلات العرض والإشعارات وتغيير كلمة المرور لحسابك.
          </p>
        </div>

        <button
          type="button"
          onClick={resetSettings}
          className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-medium flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>استعادة الافتراضي</span>
        </button>
      </div>

      {/* Account Info */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-200">
          <User className="w-4 h-4 text-[#0f2942]" />
          <h3 className="text-sm font-bold text-slate-900">بيانات الحساب</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-slate-500 mb-0.5">الاسم الكامل</div>
            <div className="font-semibold text-slate-900">{displayName}</div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-slate-500 mb-0.5">اسم المستخدم</div>
            <div className="font-semibold font-mono text-slate-900">{user?.username || '—'}</div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-slate-500 mb-0.5">الدور الوظيفي</div>
            <div className="font-semibold text-slate-900">{ROLE_LABELS[user?.role] || user?.role || '—'}</div>
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-slate-500 mb-0.5">الإدارة</div>
            <div className="font-semibold text-slate-900 truncate">{user?.department || 'العقود والمشتريات'}</div>
          </div>
        </div>
      </div>

      {/* Display Preferences */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
          <Sliders className="w-4 h-4 text-[#0f2942]" />
          <h3 className="text-sm font-bold text-slate-900">تفضيلات العرض</h3>
        </div>

        {/* Font Scale */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-slate-900">حجم الخط</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              يتحكم في حجم النصوص في جميع صفحات النظام.
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-md border border-slate-200 self-start sm:self-auto">
            {[
              { id: 'sm', label: 'صغير' },
              { id: 'md', label: 'عادي' },
              { id: 'lg', label: 'كبير' },
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSetting('fontSize', opt.id)}
                className={`px-3 py-1.5 rounded text-xs ${
                  settings.fontSize === opt.id
                    ? 'bg-white text-slate-900 border border-slate-200 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 font-medium'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table Density */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs font-semibold text-slate-900">كثافة الجداول</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              عرض صفوف أكثر في الشاشة الواحدة عند تفعيل الوضع المدمج.
            </div>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-md border border-slate-200 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => updateSetting('density', 'normal')}
              className={`px-3 py-1.5 rounded text-xs ${
                settings.density === 'normal'
                  ? 'bg-white text-slate-900 border border-slate-200 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
              }`}
            >
              عادي
            </button>
            <button
              type="button"
              onClick={() => updateSetting('density', 'compact')}
              className={`px-3 py-1.5 rounded text-xs ${
                settings.density === 'compact'
                  ? 'bg-white text-slate-900 border border-slate-200 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 font-medium'
              }`}
            >
              مدمج
            </button>
          </div>
        </div>

        {/* Toggles */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 mb-2">
            <Bell className="w-3.5 h-3.5 text-[#0f2942]" />
            <span>الإشعارات والحركة</span>
          </div>

          <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
            <div>
              <div className="text-xs font-medium text-slate-900">إظهار عداد الإشعارات غير المقروءة</div>
              <div className="text-[11px] text-slate-500">عرض الرقم الأحمر أعلى أيقونة الجرس في الشريط العلوي.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.showNotifBadge}
              onChange={(e) => updateSetting('showNotifBadge', e.target.checked)}
              className="w-4 h-4 accent-[#0f2942]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
            <div>
              <div className="text-xs font-medium text-slate-900">رسالة الترحيب عند تسجيل الدخول</div>
              <div className="text-[11px] text-slate-500">إظهار شريط "مرحباً بك" تلقائياً بعد الدخول للنظام.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.showWelcomeBanner}
              onChange={(e) => updateSetting('showWelcomeBanner', e.target.checked)}
              className="w-4 h-4 accent-[#0f2942]"
            />
          </label>

          <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
            <div>
              <div className="text-xs font-medium text-slate-900">تقليل الحركة والانتقالات</div>
              <div className="text-[11px] text-slate-500">إيقاف الأنيميشن عند التنقل بين الصفحات والنوافذ.</div>
            </div>
            <input
              type="checkbox"
              checked={settings.reduceMotion}
              onChange={(e) => updateSetting('reduceMotion', e.target.checked)}
              className="w-4 h-4 accent-[#0f2942]"
            />
          </label>
        </div>
      </div>

      {/* Change Password */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-200">
          <KeyRound className="w-4 h-4 text-[#0f2942]" />
          <h3 className="text-sm font-bold text-slate-900">تغيير كلمة المرور</h3>
        </div>

        <form onSubmit={handlePasswordSubmit} className="space-y-3.5 max-w-md text-right">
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة المرور الحالية</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">كلمة المرور الجديدة</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">تأكيد كلمة المرور</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-xs outline-none focus:border-[#0f2942]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingPwd}
            className="px-4 py-2 bg-[#0f2942] hover:bg-[#173b5c] disabled:opacity-60 text-white rounded-md text-xs font-semibold"
          >
            {savingPwd ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
          </button>
        </form>
      </div>
    </div>
  );
}
