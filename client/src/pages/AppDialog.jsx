import React, { useState, useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, Trash2 } from 'lucide-react';

let emit = () => {};
const notify = (o) => new Promise((resolve) => emit({ ...o, resolve }));
const GENERIC = 'حدث خطأ غير متوقع أثناء تنفيذ العملية. يرجى المحاولة مرة أخرى، وفي حال استمرار المشكلة يُرجى التواصل مع الدعم الفني.';

export const showError = (e, title = 'تعذر إتمام العملية') => {
  const m = typeof e === 'string' ? e : e?.response?.data?.error || e?.message || '';
  return notify({ type: 'error', title, message: /[\u0600-\u06FF]/.test(m) ? m : GENERIC });
};
export const showSuccess = (message, title = 'تمت العملية بنجاح') => notify({ type: 'success', title, message });
export const confirmDialog = ({ title, message, confirmText = 'تأكيد', danger }) => notify({ type: 'confirm', title, message, confirmText, danger });

const STYLE = {
  error: { Icon: AlertTriangle, tone: 'bg-rose-100 text-rose-600' },
  success: { Icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-600' },
  confirm: { Icon: Trash2, tone: 'bg-amber-100 text-amber-600' },
  info: { Icon: Info, tone: 'bg-sky-100 text-sky-600' },
};

export function DialogHost() {
  const [d, setD] = useState(null);
  useEffect(() => { emit = setD; return () => { emit = () => {}; }; }, []);
  if (!d) return null;
  const { Icon, tone } = STYLE[d.type] || STYLE.info;
  const close = (v) => { d.resolve(v); setD(null); };
  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4" dir="rtl">
      <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl text-center space-y-4">
        <div className={`w-12 h-12 rounded-full mx-auto flex items-center justify-center ${tone}`}><Icon className="w-6 h-6" /></div>
        <h3 className="font-extrabold text-slate-800">{d.title}</h3>
        <p className="text-sm text-slate-600 leading-relaxed">{d.message}</p>
        <div className="flex justify-center gap-2 pt-1">
          {d.type === 'confirm' && <button onClick={() => close(false)} className="px-5 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200">إلغاء</button>}
          <button autoFocus onClick={() => close(true)} className={`px-6 py-2 rounded-xl text-xs font-bold text-white ${d.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-sky-600 hover:bg-sky-700'}`}>
            {d.type === 'confirm' ? d.confirmText : 'حسناً'}
          </button>
        </div>
      </div>
    </div>
  );
}
