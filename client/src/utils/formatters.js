/**
 * Shared formatting and normalization helpers across the procurement system.
 */

export function unwrapValue(val) {
  if (Array.isArray(val)) {
    const found = val.find((v) => v !== null && v !== undefined && v !== '');
    return found !== undefined ? found : val[0];
  }
  return val;
}

export function normalizeOperationType(val, fallback = 'توريدات') {
  const unwrapped = unwrapValue(val);
  const str = String(unwrapped || fallback).trim();
  if (str.includes('توريدات')) return 'توريدات';
  if (str.includes('تعاقدات')) return 'تعاقدات';
  if (str.includes('مقاولات')) return 'مقاولات';
  if (str.includes('مزادات')) return 'مزادات';
  return str || fallback;
}

export function isTwoEnvelopesTender(tender) {
  const st = String(unwrapValue(tender?.SubmittalType) || '');
  return st === 'مظروفين' || st === 'مظروفيين';
}

export function isPointSystemTender(tender) {
  const m = String(unwrapValue(tender?.TechnicalEvaluationMethod) || '');
  return m === 'نظام نقاط' || m === 'نظام النقاط';
}

export function formatDateAr(value, fallback = '—') {
  if (!value) return fallback;
  try {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value).slice(0, 10);
    return dt.toLocaleDateString('ar-EG');
  } catch {
    return String(value).slice(0, 10);
  }
}

export function splitCurrency(num) {
  const val = Math.max(0, Number(num) || 0);
  const pounds = Math.floor(val);
  const piasters = Math.round((val - pounds) * 100);
  return {
    pounds,
    piasters: String(piasters).padStart(2, '0'),
  };
}

export function formatCurrency(num) {
  const val = Number(num) || 0;
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
