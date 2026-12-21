import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Printer, FileText, Pencil } from 'lucide-react';

export default function EvaluationReports({
  selectedTender,
  submissions,
  tenderItems,
  winnerSubmissionId,
  itemAwards,
  committeeChair,
  setCommitteeChair,
  committeeMembers,
  setCommitteeMembers,
  committeeRecommendation
}) {
  const [reportType, setReportType] = useState('ops_summary');
  const [opsSummary, setOpsSummary] = useState({ rows: [], totals: { underTechnical: 0, underFinancial: 0, total: 0 } });
  const [isEditingSheet, setIsEditingSheet] = useState(false);
  const [reportDay, setReportDay] = useState(new Date().toLocaleDateString('ar-EG', { weekday: 'long' }));
  const [reportDate, setReportDate] = useState(new Date().toLocaleDateString('ar-EG'));
  const [extraNote, setExtraNote] = useState('');

  const rawOpVal = Array.isArray(selectedTender?.OperationType)
    ? selectedTender.OperationType.find(Boolean)
    : selectedTender?.OperationType;
  const rawOpType = String(rawOpVal || 'توريدات').trim();
  const opType = rawOpType.includes('توريدات') ? 'توريدات' : rawOpType.includes('تعاقدات') ? 'تعاقدات' : rawOpType.includes('مقاولات') ? 'مقاولات' : rawOpType;
  const isSupplies = opType === 'توريدات';
  const isPointSystem =
    selectedTender?.TechnicalEvaluationMethod === 'نظام نقاط' ||
    selectedTender?.TechnicalEvaluationMethod === 'نظام النقاط';
  const totalEvalScore = parseFloat(selectedTender?.TotalEvaluationScore) || 100;
  const allowSplit = Boolean(
    selectedTender?.AllowSplitAwarding === true ||
    selectedTender?.AllowSplitAwarding === 1 ||
    selectedTender?.AllowSplitAwarding === '1' ||
    selectedTender?.AllowSplitAwarding === 'true'
  );

  useEffect(() => {
    loadSummary();
  }, [selectedTender?.TenderId]);

  const loadSummary = async () => {
    try {
      const res = await axios.get('/api/reports/evaluation-summary');
      setOpsSummary(res.data || { rows: [], totals: { underTechnical: 0, underFinancial: 0, total: 0 } });
    } catch (e) {
      console.error(e);
    }
  };

  const acceptedSubs = submissions.filter(s => (s.TechnicalStatus || '').startsWith('مقبول'));
  const winnerSub = submissions.find(s => String(s.SubmissionId) === String(winnerSubmissionId)) || acceptedSubs[0];

  const getBidEffectiveTotal = (sub) => {
    if (sub?.PracticeTotalAmount !== null && sub?.PracticeTotalAmount !== undefined && sub?.PracticeTotalAmount !== '') {
      return parseFloat(sub.PracticeTotalAmount) || 0;
    }
    return parseFloat(sub?.FinancialTotalAmount) || 0;
  };

  const getItemEffectiveUnit = (bi) => {
    if (bi?.PracticeUnitPrice !== null && bi?.PracticeUnitPrice !== undefined && bi?.PracticeUnitPrice !== '') {
      return parseFloat(bi.PracticeUnitPrice) || 0;
    }
    return parseFloat(bi?.UnitPrice ?? bi?.QuotedUnitPrice) || 0;
  };

  const reportTabs = [
    { id: 'ops_summary', label: 'تقرير عدد العمليات (فني / مالي)' },
    { id: 'award_prices', label: isSupplies ? 'تقرير أسعار البنود المرساة (توريدات)' : 'تقرير سعر الترسية والمسند إليه (تعاقدات)' },
    { id: 'tech_summary', label: 'التقرير الفني (ملخص)' },
    { id: 'tech_supplies', label: 'نموذج التقرير الفني - توريدات' },
    { id: 'tech_contracts', label: 'نموذج التقرير الفني - تعاقدات' },
    { id: 'tech_points', label: 'نموذج التقرير الفني - تعاقدات بالنقاط' },
  ];

  const formatDate = (d) => {
    if (!d) return '—';
    try {
      return new Date(d).toLocaleDateString('ar-EG');
    } catch {
      return String(d).slice(0, 10);
    }
  };

  const todayStr = new Date().toLocaleDateString('ar-EG');
  const dayName = new Date().toLocaleDateString('ar-EG', { weekday: 'long' });

  return (
    <div className="space-y-4" dir="rtl">
      {/* Report Controls (hidden when printing) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <FileText className="w-4 h-4 text-slate-600" />
            <span>تقارير</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditingSheet(prev => !prev)}
              className={`px-3 py-1.5 text-xs font-semibold rounded border flex items-center gap-1.5 ${
                isEditingSheet
                  ? 'bg-amber-50 text-amber-900 border-amber-400'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isEditingSheet ? 'إنهاء التعديل الحر' : 'تعديل حر داخل التقرير'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsEditingSheet(false);
                setTimeout(() => window.print(), 50);
              }}
              className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة التقرير</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {reportTabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors ${
                reportType === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Manual editable header & signature fields for reports */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <label className="block text-slate-600 font-semibold mb-1">اسم رئيس لجنة البت:</label>
            <input
              type="text"
              value={committeeChair}
              onChange={e => setCommitteeChair(e.target.value)}
              placeholder="م. ..."
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-slate-600 font-semibold mb-1">اسم العضو الفني:</label>
            <input
              type="text"
              value={committeeMembers}
              onChange={e => setCommitteeMembers(e.target.value)}
              placeholder="م. ..."
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-slate-600 font-semibold mb-1">اليوم:</label>
            <input
              type="text"
              value={reportDay}
              onChange={e => setReportDay(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
          <div>
            <label className="block text-slate-600 font-semibold mb-1">التاريخ:</label>
            <input
              type="text"
              value={reportDate}
              onChange={e => setReportDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-slate-600 font-semibold mb-1">إضافة نص أو ملاحظات يدوية أسفل التقرير:</label>
            <input
              type="text"
              value={extraNote}
              onChange={e => setExtraNote(e.target.value)}
              placeholder="اكتب أي تعديل أو ملاحظة تظهر عند الطباعة..."
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
            />
          </div>
        </div>
        {isEditingSheet && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
            وضع التعديل الحر مفعّل: يمكنك الضغط على أي نص داخل ورقة التقرير بالأسفل وتعديله مباشرةً قبل الطباعة.
          </div>
        )}
      </div>

      {/* Printable Sheet */}
      <div
        contentEditable={isEditingSheet}
        suppressContentEditableWarning={true}
        className={`bg-white border rounded-lg p-8 text-slate-900 text-xs leading-relaxed print:border-none print:p-0 print:rounded-none outline-none ${
          isEditingSheet ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-300'
        }`}
      >
        {/* Official Letterhead */}
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3 mb-5">
          <div className="space-y-0.5">
            <div className="font-bold text-sm">شركة الصرف الصحي بالإسكندرية</div>
            <div className="text-[11px] text-slate-600">الإدارة العامة للعقود والمشتريات — لجنة البت</div>
          </div>
          <div className="text-left text-[11px] space-y-0.5 font-mono">
            {selectedTender && reportType !== 'ops_summary' && (
              <>
                <div>رقم العملية: {selectedTender.TenderNumber}</div>
                <div>العام المالي: {selectedTender.FiscalYear || '2025/2026'}</div>
              </>
            )}
            <div>تاريخ الطباعة: {todayStr}</div>
          </div>
        </div>

        {/* Report 1: Operations count in technical & financial evaluation */}
        {reportType === 'ops_summary' && (
          <div className="space-y-4">
            <h3 className="text-center font-bold text-sm underline underline-offset-4">
              تقرير عدد العمليات في البت الفني والبت المالي
            </h3>
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 p-2 text-right">م</th>
                  <th className="border border-slate-400 p-2 text-right">رقم العملية</th>
                  <th className="border border-slate-400 p-2 text-right">اسم العملية</th>
                  <th className="border border-slate-400 p-2 text-center">تحت البت الفني</th>
                  <th className="border border-slate-400 p-2 text-center">تحت البت المالي</th>
                </tr>
              </thead>
              <tbody>
                {opsSummary.rows.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="border border-slate-400 p-4 text-center text-slate-500">
                      لا توجد عمليات مسجلة حالياً
                    </td>
                  </tr>
                ) : (
                  opsSummary.rows.map((r, i) => (
                    <tr key={r.TenderId}>
                      <td className="border border-slate-400 p-2 text-center font-mono">{i + 1}</td>
                      <td className="border border-slate-400 p-2 font-mono">{r.TenderNumber}</td>
                      <td className="border border-slate-400 p-2">{r.OperationName}</td>
                      <td className="border border-slate-400 p-2 text-center font-bold">{r.isUnderTechnical ? 'نعم (1)' : '—'}</td>
                      <td className="border border-slate-400 p-2 text-center font-bold">{r.isUnderFinancial ? 'نعم (1)' : '—'}</td>
                    </tr>
                  ))
                )}
                <tr className="bg-slate-50 font-bold">
                  <td colSpan="3" className="border border-slate-400 p-2 text-right">الإجمالي</td>
                  <td className="border border-slate-400 p-2 text-center font-mono">{opsSummary.totals.underTechnical}</td>
                  <td className="border border-slate-400 p-2 text-center font-mono">{opsSummary.totals.underFinancial}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Report 2: Award Prices Report (Supplies / Contracts) */}
        {reportType === 'award_prices' && selectedTender && (
          <div className="space-y-4">
            <h3 className="text-center font-bold text-sm underline underline-offset-4">
              {isSupplies
                ? 'تقرير بأسعار البنود المرساة — توريدات'
                : 'تقرير بسعر ترسية عملية والمسند له العملية — تعاقدات'}
            </h3>
            <div className="text-xs space-y-1">
              <div><strong>اسم العملية:</strong> {selectedTender.OperationName || selectedTender.TenderName}</div>
              <div><strong>رقم العملية:</strong> <span className="font-mono">{selectedTender.TenderNumber}</span></div>
              <div><strong>تاريخ جلسة فض المظاريف:</strong> {formatDate(selectedTender.EnvelopeOpeningDate)}</div>
            </div>

            {isSupplies ? (
              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-400 p-2 text-right">البنود</th>
                    <th className="border border-slate-400 p-2 text-right">المسند إليه</th>
                    <th className="border border-slate-400 p-2 text-center">سعر الترسية</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    let grandTotal = 0;
                    const activeItems = tenderItems.filter(it => !it.IsCancelled);
                    return (
                      <>
                        {activeItems.map((it, idx) => {
                          const awardSubId = allowSplit ? (itemAwards[it.ItemId] || it.AwardedSubmissionId || winnerSub?.SubmissionId) : winnerSub?.SubmissionId;
                          const awardSub = submissions.find(s => String(s.SubmissionId) === String(awardSubId));
                          const bidItem = awardSub?.items?.find(bi => String(bi.TenderItemId) === String(it.ItemId) || bi.ItemName === it.ItemDescription);
                          const unit = bidItem ? getItemEffectiveUnit(bidItem) : 0;
                          const qty = parseFloat(it.EstimatedQuantity || bidItem?.Quantity || 1);
                          const lineTotal = unit * qty;
                          grandTotal += lineTotal;
                          return (
                            <tr key={it.ItemId || idx}>
                              <td className="border border-slate-400 p-2">{it.ItemDescription}</td>
                              <td className="border border-slate-400 p-2">{awardSub?.CompanyName || '—'}</td>
                              <td className="border border-slate-400 p-2 text-center font-mono">{lineTotal.toLocaleString()} ج.م</td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-100 font-bold">
                          <td colSpan="2" className="border border-slate-400 p-2 text-center">إجمالي العملية</td>
                          <td className="border border-slate-400 p-2 text-center font-mono">{grandTotal.toLocaleString()} ج.م</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th colSpan="4" className="border border-slate-400 p-2 text-center">
                      المسند إليه: {winnerSub?.CompanyName || '—'}
                    </th>
                  </tr>
                  <tr className="bg-slate-50">
                    <th className="border border-slate-400 p-2 text-right">البند</th>
                    <th className="border border-slate-400 p-2 text-center">سعر البند</th>
                    <th className="border border-slate-400 p-2 text-center">الكمية</th>
                    <th className="border border-slate-400 p-2 text-center">إجمالي البند</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const items = winnerSub?.items || [];
                    const total = items.reduce((s, bi) => s + getItemEffectiveUnit(bi) * parseFloat(bi.Quantity || 0), 0);
                    return (
                      <>
                        {items.map((bi, idx) => {
                          const unit = getItemEffectiveUnit(bi);
                          const qty = parseFloat(bi.Quantity || 0);
                          return (
                            <tr key={bi.BidItemId || idx}>
                              <td className="border border-slate-400 p-2">{bi.ItemName}</td>
                              <td className="border border-slate-400 p-2 text-center font-mono">{unit.toLocaleString()}</td>
                              <td className="border border-slate-400 p-2 text-center font-mono">{qty}</td>
                              <td className="border border-slate-400 p-2 text-center font-mono">{(unit * qty).toLocaleString()}</td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-100 font-bold">
                          <td colSpan="3" className="border border-slate-400 p-2 text-center">إجمالي العملية</td>
                          <td className="border border-slate-400 p-2 text-center font-mono">{(total || getBidEffectiveTotal(winnerSub)).toLocaleString()} ج.م</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Report 3: Technical Summary Report */}
        {reportType === 'tech_summary' && selectedTender && (
          <div className="space-y-4">
            <h3 className="text-center font-bold text-sm underline underline-offset-4">
              التقرير الفني وبيان الترسية
            </h3>
            <div className="grid grid-cols-3 gap-3 text-xs border border-slate-300 p-3 bg-slate-50">
              <div><strong>اسم العملية:</strong> {selectedTender.OperationName || selectedTender.TenderName}</div>
              <div><strong>العام المالي:</strong> <span className="font-mono">{selectedTender.FiscalYear || '2025/2026'}</span></div>
              <div><strong>تاريخ جلسة فض المظاريف:</strong> {formatDate(selectedTender.EnvelopeOpeningDate)}</div>
            </div>

            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 p-2 text-right">اسم الشركة (مورد / مقاول)</th>
                  <th className="border border-slate-400 p-2 text-right">البند</th>
                  <th className="border border-slate-400 p-2 text-center">سعر البند</th>
                  <th className="border border-slate-400 p-2 text-center">الكمية</th>
                  <th className="border border-slate-400 p-2 text-center">إجمالي سعر البند</th>
                </tr>
              </thead>
              <tbody>
                {submissions.map(sub => {
                  const items = sub.items || [];
                  if (items.length === 0) {
                    return (
                      <tr key={sub.SubmissionId}>
                        <td className="border border-slate-400 p-2 font-semibold">{sub.CompanyName}</td>
                        <td className="border border-slate-400 p-2 text-slate-500">إجمالي العطاء ({sub.TechnicalStatus})</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">—</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">—</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">{getBidEffectiveTotal(sub).toLocaleString()}</td>
                      </tr>
                    );
                  }
                  return items.map((bi, idx) => {
                    const unit = getItemEffectiveUnit(bi);
                    const qty = parseFloat(bi.Quantity || 0);
                    return (
                      <tr key={`${sub.SubmissionId}-${bi.BidItemId || idx}`}>
                        <td className="border border-slate-400 p-2 font-semibold">{idx === 0 ? sub.CompanyName : ''}</td>
                        <td className="border border-slate-400 p-2">{bi.ItemName}</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">{unit.toLocaleString()}</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">{qty}</td>
                        <td className="border border-slate-400 p-2 text-center font-mono">{(unit * qty).toLocaleString()}</td>
                      </tr>
                    );
                  });
                })}
                <tr className="bg-slate-100 font-bold">
                  <td colSpan="4" className="border border-slate-400 p-2 text-center">إجمالي مبلغ الترسية</td>
                  <td className="border border-slate-400 p-2 text-center font-mono">{getBidEffectiveTotal(winnerSub).toLocaleString()} ج.م</td>
                </tr>
              </tbody>
            </table>
            {committeeRecommendation && (
              <div className="border border-slate-300 p-3 bg-slate-50">
                <strong>التوصية:</strong> {committeeRecommendation}
              </div>
            )}
          </div>
        )}

        {/* Report 4: Technical Report Template — Supplies */}
        {reportType === 'tech_supplies' && selectedTender && (
          <div className="space-y-5">
            <h3 className="text-center font-bold text-sm underline underline-offset-4">
              نموذج التقرير الفني — حالة التوريدات
            </h3>
            <div className="text-xs space-y-1">
              <div><strong>اسم العملية:</strong> {selectedTender.OperationName || selectedTender.TenderName}</div>
              <div><strong>رقم العملية:</strong> <span className="font-mono">{selectedTender.TenderNumber}</span></div>
            </div>

            {submissions.map(sub => (
              <div key={sub.SubmissionId} className="space-y-2 break-inside-avoid">
                <div className="font-bold text-xs bg-slate-100 border border-slate-400 px-3 py-1.5">
                  المورد: {sub.CompanyName} — عطاء رقم: {sub.BidFractionSerial}
                </div>
                <table className="w-full border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="border border-slate-400 p-2 w-16 text-center">رقم البند</th>
                      <th className="border border-slate-400 p-2 text-right">اسم البند</th>
                      <th className="border border-slate-400 p-2 text-center w-28">بلد المنشأ</th>
                      <th className="border border-slate-400 p-2 text-center w-36">(مقبول / مرفوض)</th>
                      <th className="border border-slate-400 p-2 text-right">سبب الرفض</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(sub.items || []).map((bi, idx) => {
                      const st = bi.TechnicalStatus || bi.TechnicalEvaluation || 'تحت التقييم';
                      const isRej = st.includes('مرفوض');
                      return (
                        <tr key={bi.BidItemId || idx}>
                          <td className="border border-slate-400 p-2 text-center font-mono">{idx + 1}</td>
                          <td className="border border-slate-400 p-2">{bi.ItemName}</td>
                          <td className="border border-slate-400 p-2 text-center">{bi.CountryOfOrigin || sub.CountryOfOrigin || '—'}</td>
                          <td className="border border-slate-400 p-2 text-center font-semibold">{st}</td>
                          <td className="border border-slate-400 p-2">{isRej ? (bi.RejectionReason || bi.Notes || st) : (bi.Notes || '—')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}

        {/* Report 5: Formal Technical Report Template — Contracts (exact PDF wording) */}
        {reportType === 'tech_contracts' && selectedTender && (
          <div className="space-y-5 text-sm leading-8">
            <h3 className="text-center font-bold text-base underline underline-offset-4">
              التقرير الفني
            </h3>
            <p>
              إنه في يوم <strong>{reportDay || dayName}</strong> الموافق <strong>{reportDate || todayStr}</strong> اجتمعت لجنة البت بشأن عملية رقم{' '}
              <strong className="font-mono">{selectedTender.TenderNumber}</strong> ({selectedTender.OperationName || selectedTender.TenderName}).
            </p>
            <div className="space-y-1">
              <div className="font-bold">في حضور كلاً من السادة الفنيين التالي أسمائهم:</div>
              <div>السيد المهندس / <strong>{committeeChair || '..............................'}</strong> (رئيس اللجنة)</div>
              <div>السيد المهندس / <strong>{committeeMembers || '..............................'}</strong> (عضو فني)</div>
            </div>

            <div className="space-y-1">
              <div>وقام السادة الفنيون بدراسة العروض الفنية المقدمة للعملية المذكورة عاليه لكل من الشركات أصحاب العطاءات وهم:</div>
              <ol className="list-decimal pr-6 space-y-0.5">
                {submissions.map(sub => (
                  <li key={sub.SubmissionId} className="font-semibold">{sub.CompanyName}</li>
                ))}
              </ol>
            </div>

            <div className="space-y-3 border-t border-slate-300 pt-3">
              {submissions.map(sub => (
                <div key={sub.SubmissionId} className="space-y-0.5">
                  <div className="font-bold underline">العرض الفني المقدم من: {sub.CompanyName}</div>
                  <div>
                    تم التقييم بناءً على العرض الفني المقدم: (<strong>{sub.TechnicalStatus || 'تحت التقييم'}</strong>)
                  </div>
                  {sub.TechnicalNotes && (
                    <div className="text-xs text-slate-600">ملاحظات: {sub.TechnicalNotes}</div>
                  )}
                </div>
              ))}
            </div>

            <p className="font-bold text-center pt-4">
              " وأقفل التقرير على النتائج المذكورة للأخذ بها في محضر البت الفني "
            </p>

            <div className="grid grid-cols-2 gap-8 pt-10 text-center font-bold">
              <div>
                <div>عضو فني</div>
                <div className="mt-8 text-xs font-normal">مهندس / {committeeMembers || '......................'}</div>
              </div>
              <div>
                <div>رئيس لجنة البت</div>
                <div className="mt-8 text-xs font-normal">مهندس / {committeeChair || '......................'}</div>
              </div>
            </div>
          </div>
        )}

        {/* Report 6: Technical Report — Contracts with Points System */}
        {reportType === 'tech_points' && selectedTender && (
          <div className="space-y-4">
            <h3 className="text-center font-bold text-sm underline underline-offset-4">
              نموذج التقرير الفني — حالة التعاقدات بنظام النقاط
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs border border-slate-300 p-3 bg-slate-50">
              <div><strong>العملية:</strong> {selectedTender.OperationName || selectedTender.TenderName}</div>
              <div><strong>رقم العملية:</strong> <span className="font-mono">{selectedTender.TenderNumber}</span></div>
              <div><strong>إجمالي درجة التقييم:</strong> <span className="font-mono">{totalEvalScore}</span></div>
              <div><strong>نسبة القبول الفني:</strong> <span className="font-mono">{selectedTender.MinPassingScore || 70}%</span></div>
            </div>

            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 p-2 text-center">الترتيب</th>
                  <th className="border border-slate-400 p-2 text-right">اسم الشركة</th>
                  <th className="border border-slate-400 p-2 text-center">القبول الفني</th>
                  <th className="border border-slate-400 p-2 text-center">الدرجة الفنية</th>
                  <th className="border border-slate-400 p-2 text-center">نتيجة التقييم الفني</th>
                  <th className="border border-slate-400 p-2 text-center">القيمة المالية</th>
                  <th className="border border-slate-400 p-2 text-center">المالي ÷ الفني</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const enriched = submissions.map(s => {
                    const raw = parseFloat(s.RawTechnicalScore ?? s.TechnicalScore ?? 0);
                    const pct = totalEvalScore > 0 ? (raw / totalEvalScore) * 100 : 0;
                    const fin = getBidEffectiveTotal(s);
                    const ratio = raw > 0 ? fin / raw : null;
                    const passed = (s.TechnicalStatus || '').startsWith('مقبول') && pct >= parseFloat(selectedTender.MinPassingScore || 70);
                    return { ...s, raw, pct, fin, ratio, passed };
                  });
                  enriched.sort((a, b) => {
                    if (a.passed && !b.passed) return -1;
                    if (!a.passed && b.passed) return 1;
                    if (a.passed && b.passed) return (a.ratio ?? Infinity) - (b.ratio ?? Infinity);
                    return 0;
                  });
                  return enriched.map((s, idx) => (
                    <tr key={s.SubmissionId} className={idx === 0 && s.passed ? 'bg-slate-50 font-bold' : ''}>
                      <td className="border border-slate-400 p-2 text-center font-mono">{s.passed ? idx + 1 : '—'}</td>
                      <td className="border border-slate-400 p-2">{s.CompanyName}</td>
                      <td className="border border-slate-400 p-2 text-center">{s.TechnicalStatus}</td>
                      <td className="border border-slate-400 p-2 text-center font-mono">{s.raw} / {totalEvalScore}</td>
                      <td className="border border-slate-400 p-2 text-center font-mono">{s.pct.toFixed(2)}%</td>
                      <td className="border border-slate-400 p-2 text-center font-mono">{s.fin.toLocaleString()} ج.م</td>
                      <td className="border border-slate-400 p-2 text-center font-mono">{s.ratio !== null && s.passed ? s.ratio.toFixed(2) : '—'}</td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-8 pt-10 text-center font-bold">
              <div>
                <div>عضو فني</div>
                <div className="mt-8 text-xs font-normal">مهندس / {committeeMembers || '......................'}</div>
              </div>
              <div>
                <div>رئيس لجنة البت</div>
                <div className="mt-8 text-xs font-normal">مهندس / {committeeChair || '......................'}</div>
              </div>
            </div>
          </div>
        )}
        {extraNote && (
          <div className="mt-5 border-t border-slate-300 pt-3 text-xs">
            <strong>ملاحظات:</strong> {extraNote}
          </div>
        )}
      </div>
    </div>
  );
}
