import React, { useEffect } from 'react';
import { X, Download, FileText } from 'lucide-react';

export default function FilePreviewModal({ isOpen, onClose, title, url, mimeType }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !url) return null;

  const lower = String(url).toLowerCase();
  const isImage =
    (mimeType && mimeType.startsWith('image/')) ||
    /\.(png|jpe?g|webp|gif)(\?|$)/.test(lower);
  const isPdf =
    mimeType === 'application/pdf' || /\.pdf(\?|$)/.test(lower);

  return (
    <div
      className="fixed inset-0 z-[9998] bg-slate-950/60 flex items-center justify-center p-4 modal-backdrop"
      onClick={onClose}
      dir="rtl"
    >
      <div
        className="bg-white rounded-lg w-full max-w-4xl h-[85vh] flex flex-col border border-slate-200 shadow-lg overflow-hidden modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#0f2942] shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 truncate">
              {title || 'معاينة المستند'}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={url}
              download
              className="px-3 py-1.5 bg-[#0f2942] hover:bg-[#173b5c] text-white rounded-md text-xs font-medium flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-3">
          {isImage ? (
            <img
              src={url}
              alt={title || 'معاينة'}
              className="max-w-full max-h-full object-contain rounded border border-slate-200 bg-white"
            />
          ) : isPdf ? (
            <iframe
              src={url}
              title={title || 'PDF'}
              className="w-full h-full rounded border border-slate-200 bg-white"
            />
          ) : (
            <div className="text-center space-y-3 p-6 bg-white rounded-lg border border-slate-200 max-w-sm">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-xs text-slate-600">
                لا يمكن معاينة هذا النوع من الملفات مباشرة داخل المتصفح. يمكنك تحميله لفتحه.
              </p>
              <a
                href={url}
                download
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0f2942] text-white rounded-md text-xs font-medium hover:bg-[#173b5c]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تحميل الملف</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
