import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Check, X } from 'lucide-react';

/**
 * Normalize Arabic and English text for forgiving search matching:
 * - Unifies alef variants (أ إ آ ٱ -> ا)
 * - Unifies taa marbuta / haa (ة -> ه)
 * - Unifies ya / alef maqsura (ى -> ي)
 * - Strips Arabic diacritics (tashkeel) and tatweel
 */
function normalizeSearch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function setNativeSelectValue(selectEl, value) {
  const valueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value'
  )?.set;
  if (valueSetter) {
    valueSetter.call(selectEl, value);
  } else {
    selectEl.value = value;
  }
  selectEl.dispatchEvent(new Event('input', { bubbles: true }));
  selectEl.dispatchEvent(new Event('change', { bubbles: true }));
}

export default function GlobalSearchableSelect() {
  const [target, setTarget] = useState(null); // { el, rect, options, currentValue }
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const panelRef = useRef(null);
  const inputRef = useRef(null);

  const openForSelect = (selectEl) => {
    if (!selectEl || selectEl.disabled || selectEl.multiple) return;
    if (selectEl.hasAttribute('data-no-search')) return;
    const rawOptions = Array.from(selectEl.options || []);
    if (rawOptions.length < 2) return;

    const options = rawOptions.map((opt) => ({
      value: opt.value,
      label: opt.textContent?.trim() || opt.label || opt.value,
      disabled: opt.disabled,
    }));

    const rect = selectEl.getBoundingClientRect();
    setTarget({
      el: selectEl,
      rect,
      options,
      currentValue: selectEl.value,
    });
    setQuery('');
    const currentIdx = options.findIndex((o) => o.value === selectEl.value);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
  };

  useEffect(() => {
    const handleMouseDown = (e) => {
      const sel = e.target?.closest?.('select');
      if (!sel) return;
      if (sel.disabled || sel.multiple || sel.hasAttribute('data-no-search')) return;
      if ((sel.options?.length || 0) < 2) return;
      // Prevent native OS popup and open searchable menu
      e.preventDefault();
      sel.focus();
      openForSelect(sel);
    };

    const handleKeyDown = (e) => {
      const active = document.activeElement;
      if (!target && active && active.tagName === 'SELECT') {
        if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
          if (!active.disabled && !active.multiple && !active.hasAttribute('data-no-search') && (active.options?.length || 0) >= 2) {
            e.preventDefault();
            openForSelect(active);
          }
        }
      }
    };

    const handleScrollOrResize = (e) => {
      if (!target) return;
      if (panelRef.current && panelRef.current.contains(e.target)) return;
      setTarget(null);
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [target]);

  useEffect(() => {
    if (target) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onOutside = (e) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        e.target !== target.el
      ) {
        setTarget(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [target]);

  const filtered = useMemo(() => {
    if (!target) return [];
    const nq = normalizeSearch(query);
    if (!nq) return target.options;
    const terms = nq.split(' ').filter(Boolean);
    return target.options.filter((opt) => {
      const hay = normalizeSearch(`${opt.label} ${opt.value}`);
      return terms.every((t) => hay.includes(t));
    });
  }, [target, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleChoose = (opt) => {
    if (!target || opt.disabled) return;
    setNativeSelectValue(target.el, opt.value);
    const el = target.el;
    setTarget(null);
    el.focus();
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      const el = target?.el;
      setTarget(null);
      el?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[activeIndex]) {
        handleChoose(filtered[activeIndex]);
      }
    }
  };

  if (!target) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(Math.max(target.rect.width, 260), vw - 16);
  const maxHeight = 300;
  const spaceBelow = vh - target.rect.bottom;
  const openUp = spaceBelow < 240 && target.rect.top > spaceBelow;

  // Align right edge with the select in RTL, clamped inside viewport
  let left = target.rect.right - width;
  if (left < 8) left = 8;
  if (left + width > vw - 8) left = vw - width - 8;

  const style = openUp
    ? { left, bottom: vh - target.rect.top + 4, width, maxHeight }
    : { left, top: target.rect.bottom + 4, width, maxHeight };

  return (
    <div
      ref={panelRef}
      dir="rtl"
      style={style}
      className="fixed z-[9999] bg-white border border-slate-300 rounded-md shadow-lg flex flex-col overflow-hidden modal-panel no-print"
    >
      <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder="ابحث بأي كلمة أو رقم..."
          className="flex-1 bg-transparent text-xs text-slate-900 placeholder:text-slate-400 outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
            title="مسح البحث"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
        {filtered.length === 0 ? (
          <div className="px-3 py-5 text-center text-xs text-slate-400">
            لا توجد نتائج مطابقة للبحث.
          </div>
        ) : (
          filtered.map((opt, idx) => {
            const isSelected = opt.value === target.currentValue;
            const isActive = idx === activeIndex;
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                disabled={opt.disabled}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleChoose(opt)}
                className={`w-full px-3 py-2 text-right text-xs flex items-center justify-between gap-2 transition-colors ${
                  opt.disabled
                    ? 'text-slate-300 cursor-not-allowed'
                    : isSelected
                    ? 'bg-brand-50 text-[#0f2942] font-semibold'
                    : isActive
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#0f2942] shrink-0" />}
              </button>
            );
          })
        )}
      </div>

      <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-400 flex items-center justify-between shrink-0">
        <span className="tabular-nums">{filtered.length} من {target.options.length} خيار</span>
        <span>↑↓ للتنقل • Enter للاختيار</span>
      </div>
    </div>
  );
}
