import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Lock,
  User,
  Landmark,
  ChevronDown,
  ChevronUp,
  Check
} from 'lucide-react';
import {
  CURRENT_FISCAL_YEAR_DISPLAY,
  CURRENT_FISCAL_YEAR_SHORT
} from '../utils/fiscalYear';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || '/';

  const [username, setUsername] = useState('sa');
  const [password, setPassword] = useState('1');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);

  const demoAccounts = [
    { username: 'it_user', password: '1', role: 'مسؤول تقنية المعلومات (IT)' },
    { username: 'sa', password: '1', role: 'المشرف العام' },
    { username: 'tenders_user', password: '1', role: 'مسؤول الطرح والمواصفات' },
    { username: 'committee_user', password: '1', role: 'لجنة البت والتفريغ' },
    { username: 'finance_user', password: '1', role: 'المراجع المالي والإسناد' },
    { username: 'vendor_user', password: '1', role: 'مسؤول قيد الموردين' },
    { username: 'security_user', password: '1', role: 'المراجع الأمني والرقابي' }
  ];

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = await login(username, password);
    setLoading(false);

    if (result.success) {
      navigate(from, { replace: true });
    } else {
      setError(result.error);
    }
  };

  const handleSelectAccount = (acc) => {
    setUsername(acc.username);
    setPassword(acc.password);
    setError('');
  };

  return (
    <div className="min-h-screen bg-[#f4f5f7] flex flex-col justify-center items-center p-4 selection:bg-[#0f2942] selection:text-white">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg overflow-hidden">
        {/* Institutional Header Bar */}
        <div className="bg-[#0f2942] text-white px-6 py-5 flex items-center gap-3.5">
          <div className="w-10 h-10 rounded bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Landmark className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-[15px] leading-snug">
              شركة الصرف الصحي بالإسكندرية
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              نظام الدورة المستندية للعقود والمشتريات
            </p>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-6">
          <div className="mb-5">
            <h2 className="text-base font-bold text-slate-900">تسجيل الدخول</h2>
            <p className="text-xs text-slate-500 mt-1">
              يرجى إدخال اسم المستخدم وكلمة المرور للمتابعة.
            </p>
          </div>

          {error && (
            <div className="mb-4 px-3 py-2.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium rounded-md">
              {error}
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-4 text-right">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                اسم المستخدم
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="أدخل اسم المستخدم"
                  autoComplete="username"
                  className="w-full pr-9 pl-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 focus:border-[#0f2942] outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="أدخل كلمة المرور"
                  autoComplete="current-password"
                  className="w-full pr-9 pl-3 py-2 bg-white border border-slate-300 rounded-md text-sm text-slate-900 focus:border-[#0f2942] outline-none transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-[#0f2942] hover:bg-[#173b5c] disabled:opacity-60 text-white font-semibold text-sm rounded-md transition-colors"
            >
              {loading ? 'جاري التحقق...' : 'دخول إلى النظام'}
            </button>
          </form>

          {/* Compact Collapsible Test Accounts */}
          <div className="mt-5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowAccounts(prev => !prev)}
              className="w-full flex items-center justify-between text-xs text-slate-500 hover:text-slate-800 font-medium transition-colors"
            >
              <span>حسابات الاختبار التجريبية</span>
              {showAccounts ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {showAccounts && (
              <div className="mt-2.5 border border-slate-200 rounded-md divide-y divide-slate-100 overflow-hidden">
                {demoAccounts.map((acc) => {
                  const isSelected = username === acc.username;
                  return (
                    <button
                      key={acc.username}
                      type="button"
                      onClick={() => handleSelectAccount(acc)}
                      className={`w-full px-3 py-2 text-right flex items-center justify-between text-xs transition-colors ${
                        isSelected
                          ? 'bg-slate-100 text-[#0f2942] font-semibold'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{acc.role}</span>
                      <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                        {acc.username}
                        {isSelected && <Check className="w-3.5 h-3.5 text-[#0f2942]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>العام المالي {CURRENT_FISCAL_YEAR_SHORT} ({CURRENT_FISCAL_YEAR_DISPLAY})</span>
          <span className="font-mono">v2.0</span>
        </div>
      </div>
    </div>
  );
}
