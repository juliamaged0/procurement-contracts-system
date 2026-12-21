import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { Printer, Pencil, CheckCircle2, FileCheck, Calculator } from 'lucide-react';

const PAYMENT_METHODS = [
  'نقداً',
  'بشيك',
  'تطبيق انستاباى',
  'خطاب ضمان',
  'خصم من المستحقات'
];

const isInitialConvertible = (method) => {
  if (!method) return false;
  const m = String(method);
  return m.includes('نقد') || m.includes('شيك') || m.includes('انستا') || m.includes('إنستا');
};

const splitCurrency = (num) => {
  const val = Math.max(0, Number(num) || 0);
  const pounds = Math.floor(val);
  const piasters = Math.round((val - pounds) * 100);
  return { pounds, piasters: String(piasters).padStart(2, '0') };
};

export default function Awarding() {
  const [tenders, setTenders] = useState([]);
  const [selectedTenderId, setSelectedTenderId] = useState('');
  const [submissions, setSubmissions] = useState([]);
  const [tenderItems, setTenderItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // Step 2: Authority Approval Date -> Reservation Confirm -> Budget Source -> Date
  const [authorityApprovalDate, setAuthorityApprovalDate] = useState('');
  const [showReservationChoices, setShowReservationChoices] = useState(false);
  const [budgetSource, setBudgetSource] = useState(''); // 'موازنة الشركة' | 'مخطط عام'
  const [reservationConfirmDate, setReservationConfirmDate] = useState('');

  // Winner & Award Amount
  const [winnerSubmissionId, setWinnerSubmissionId] = useState('');
  const [awardedAmount, setAwardedAmount] = useState(0);
  const [numOfPages, setNumOfPages] = useState(10);

  // Final Guarantee Payment Method & Details
  const [finalGuaranteePaymentMethod, setFinalGuaranteePaymentMethod] = useState('نقداً');
  const [fgPaymentDate, setFgPaymentDate] = useState('');
  const [fgReceiptNo, setFgReceiptNo] = useState('');
  const [fgCheckNo, setFgCheckNo] = useState('');
  const [fgBankName, setFgBankName] = useState('');
  const [fgLetterNo, setFgLetterNo] = useState('');
  const [fgLetterIssueDate, setFgLetterIssueDate] = useState('');
  const [fgLetterExpiryDate, setFgLetterExpiryDate] = useState('');
  const [fgLetterDuration, setFgLetterDuration] = useState('');
  const [deductionNoteSource, setDeductionNoteSource] = useState('');
  const [instaPayRef, setInstaPayRef] = useState('');

  // Live Deductions from backend
  const [deductionsCalc, setDeductionsCalc] = useState({
    awardedAmount: 0,
    awardedAmountTafqeet: '',
    finalGuarantee: 0,
    finalGuaranteeTafqeet: '',
    engineeringStamp: 0,
    appliedStamp: 0,
    devStamp: 0,
    extensionStamp: 0,
    federationFee: 0,
    shaheedStamp: 5,
    tahyaMisrFund: 0,
    postalTransferFee: 0,
    totalDeductions: 5,
    netAwardAmount: 0
  });

  // Directive Template (إذن توجيه) editable header fields
  const [directiveNo, setDirectiveNo] = useState('');
  const [directiveSerial, setDirectiveSerial] = useState('');
  const [directiveCheckNo, setDirectiveCheckNo] = useState('');
  const [directiveDate, setDirectiveDate] = useState(new Date().toISOString().split('T')[0]);
  const [directiveReceiptNo, setDirectiveReceiptNo] = useState('');
  const [directiveReceiptDate, setDirectiveReceiptDate] = useState('');
  const [isEditingDirective, setIsEditingDirective] = useState(false);

  const [lastIssuedPO, setLastIssuedPO] = useState(null);

  useEffect(() => {
    fetchTenders();
  }, []);

  const fetchTenders = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/tenders');
      const list = (res.data || []).filter(t => t.Status === 'مبتوت' || t.Status === 'مسند' || t.Status === 'تحت البت المالي');
      setTenders(list);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTender = async (tenderId) => {
    setSelectedTenderId(String(tenderId));
    setStatusMessage('');
    setLastIssuedPO(null);
    setAuthorityApprovalDate('');
    setShowReservationChoices(false);
    setBudgetSource('');
    setReservationConfirmDate('');
    setIsEditingDirective(false);

    const t = tenders.find(x => String(x.TenderId) === String(tenderId));
    setDeductionNoteSource(t?.RequestingDepartment || '');

    try {
      setLoading(true);
      const [sRes, iRes] = await Promise.all([
        axios.get(`/api/tenders/${tenderId}/submissions`),
        axios.get(`/api/tenders/${tenderId}/items`)
      ]);
      const subs = sRes.data || [];
      setSubmissions(subs);
      setTenderItems(iRes.data || []);

      const preferred =
        subs.find(s => String(s.SubmissionId) === String(t?.WinnerSubmissionId)) ||
        subs.find(s => (s.TechnicalStatus || '').startsWith('مقبول')) ||
        subs[0];

      if (preferred) {
        setWinnerSubmissionId(String(preferred.SubmissionId));
        const effTotal = preferred.PracticeTotalAmount !== null && preferred.PracticeTotalAmount !== undefined && preferred.PracticeTotalAmount !== ''
          ? parseFloat(preferred.PracticeTotalAmount) || 0
          : parseFloat(preferred.FinancialTotalAmount) || 0;
        setAwardedAmount(effTotal);
        setDirectiveReceiptNo(preferred.ReceiptNumber || '');
        setDirectiveReceiptDate(preferred.ReceiptDate ? String(preferred.ReceiptDate).slice(0, 10) : '');
        setDirectiveCheckNo(preferred.CheckNumber || '');
      } else {
        setWinnerSubmissionId('');
        setAwardedAmount(0);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const selectedTender = tenders.find(t => String(t.TenderId) === String(selectedTenderId));
  const rawOpVal = Array.isArray(selectedTender?.OperationType)
    ? selectedTender.OperationType.find(Boolean)
    : selectedTender?.OperationType;
  const rawOpType = String(rawOpVal || 'توريدات').trim();
  const opType = rawOpType.includes('توريدات') ? 'توريدات' : rawOpType.includes('تعاقدات') ? 'تعاقدات' : rawOpType;
  const isSupplies = opType === 'توريدات';

  const selectedWinner = submissions.find(s => String(s.SubmissionId) === String(winnerSubmissionId));

  // Initial guarantee info from Envelope Opening
  const initialGuaranteeAmount = parseFloat(selectedWinner?.InitialInsuranceAmount) || 0;
  const initialGuaranteeMethod = selectedWinner?.GuaranteePaymentMethod || '';
  const shouldConvertByDirective =
    isInitialConvertible(initialGuaranteeMethod) ||
    isInitialConvertible(finalGuaranteePaymentMethod);

  // Live calculate deductions & 5% final guarantee
  useEffect(() => {
    if (!selectedTenderId) return;
    axios.post('/api/awardings/calculate-deductions', {
      awardedAmount,
      isSupply: isSupplies,
      numOfPages
    })
      .then(res => setDeductionsCalc(res.data || {}))
      .catch(err => console.error(err));
  }, [awardedAmount, selectedTenderId, numOfPages, isSupplies]);

  const finalGuaranteeAmount = parseFloat(deductionsCalc.finalGuarantee) || Math.round((parseFloat(awardedAmount) || 0) * 0.05 * 100) / 100;
  const guaranteeDiff = useMemo(() => {
    return Math.round((finalGuaranteeAmount - initialGuaranteeAmount) * 100) / 100;
  }, [finalGuaranteeAmount, initialGuaranteeAmount]);

  // Step completion flag: shows final guarantee & directive only after dates are completed
  const datesCompleted = Boolean(authorityApprovalDate && budgetSource && reservationConfirmDate);

  const handleIssueAwarding = async (e) => {
    e.preventDefault();
    if (!selectedTenderId || !winnerSubmissionId) {
      alert('يرجى اختيار العملية والمورد.');
      return;
    }
    if (!datesCompleted) {
      alert('يرجى استكمال تاريخ اعتماد السلطة المختصة وتاريخ تأكيد الحجز ومصدر التمويل أولاً.');
      return;
    }

    try {
      setSaving(true);
      const res = await axios.post('/api/awardings', {
        tenderId: selectedTenderId,
        winnerSubmissionId,
        awardedAmount,
        authorityApprovalDate,
        reservationConfirmDate,
        budgetSource,
        finalGuaranteePaymentMethod,
        numOfPages,
        finalGuaranteePaymentDate: fgPaymentDate || null,
        finalGuaranteeReceiptNo: fgReceiptNo || null,
        finalGuaranteeCheckNo: fgCheckNo || null,
        finalGuaranteeBankName: fgBankName || null,
        finalGuaranteeLetterNo: fgLetterNo || null,
        finalGuaranteeLetterIssueDate: fgLetterIssueDate || null,
        finalGuaranteeLetterExpiryDate: fgLetterExpiryDate || null,
        finalGuaranteeLetterDuration: fgLetterDuration || null,
        deductionNoteSource: deductionNoteSource || selectedTender?.RequestingDepartment || null,
        instaPayRef: instaPayRef || null,
        initialToFinalDiff: guaranteeDiff
      });

      setLastIssuedPO(res.data);
      setDirectiveNo(res.data.journalDirectiveNo || directiveNo);
      setStatusMessage(`تم إصدار الإسناد بنجاح — أمر التوريد: ${res.data.purchaseOrderNo} — إذن التوجيه: ${res.data.journalDirectiveNo}`);
      await fetchTenders();
    } catch (err) {
      alert('خطأ أثناء حفظ الإسناد: ' + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  const transferAmountForDirective = shouldConvertByDirective
    ? Math.min(initialGuaranteeAmount > 0 ? initialGuaranteeAmount : finalGuaranteeAmount, finalGuaranteeAmount)
    : finalGuaranteeAmount;
  const splitTransfer = splitCurrency(transferAmountForDirective);

  return (
    <div className="space-y-6" dir="rtl">
      {/* Page Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
          <FileCheck className="w-6 h-6 text-sky-600" />
          <span>الإسناد</span>
        </h2>
        <div className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-sky-100 text-sky-800 font-mono">
          العمليات المنتهية من البت: {tenders.length}
        </div>
      </div>

      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold px-4 py-3 rounded-2xl no-print flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage('')} className="text-emerald-700 underline text-[11px]">إغلاق</button>
        </div>
      )}

      {/* ==================== FIRST HALF: Operations Completed from Evaluation ==================== */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden no-print">
        <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-black text-slate-800 text-base">العمليات المنتهية من البت</h3>
          <span className="text-xs bg-sky-100 text-sky-800 px-3 py-1 rounded-xl font-mono font-bold">
            العدد: {tenders.length}
          </span>
        </div>

        <div className="p-5 space-y-4">
          {tenders.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 text-center">
              لا توجد عمليات منتهية من البت حالياً.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <th className="p-3 w-28 text-center font-bold">رقم العملية</th>
                    <th className="p-3 text-right font-bold">اسم العملية</th>
                    <th className="p-3 w-24 text-center font-bold">النوع</th>
                    <th className="p-3 w-32 text-center font-bold">الطريقة</th>
                    <th className="p-3 w-40 text-right font-bold">الجهة الطالبة</th>
                    <th className="p-3 w-28 text-center font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenders.map(t => {
                    const active = String(t.TenderId) === String(selectedTenderId);
                    const rType = Array.isArray(t.OperationType) ? t.OperationType.find(Boolean) : t.OperationType;
                    const cleanType = String(rType || 'توريدات').includes('توريدات') ? 'توريدات' : 'تعاقدات';
                    return (
                      <tr
                        key={t.TenderId}
                        onClick={() => handleSelectTender(t.TenderId)}
                        className={`cursor-pointer transition-colors ${active ? 'bg-sky-50 font-bold text-sky-900' : 'hover:bg-slate-50'}`}
                      >
                        <td className="p-3 text-center font-mono">{t.TenderNumber}</td>
                        <td className="p-3">{t.OperationName || t.TenderName}</td>
                        <td className="p-3 text-center">
                          <span className="bg-sky-100 text-sky-800 text-[11px] px-2 py-0.5 rounded-lg font-bold">{cleanType}</span>
                        </td>
                        <td className="p-3 text-center">{t.TenderMethod}</td>
                        <td className="p-3">{t.RequestingDepartment || '—'}</td>
                        <td className="p-3 text-center">
                          <span className="bg-slate-100 text-slate-700 text-[11px] px-2 py-0.5 rounded-lg font-bold">{t.Status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Passed Data Summary from Evaluation */}
          {selectedTender && (
            <div className="pt-2 space-y-2">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div className="border border-slate-200 bg-slate-50/70 p-3 rounded-2xl">
                  <div className="text-[11px] text-slate-500">رقم العملية</div>
                  <div className="font-mono font-bold text-slate-800 mt-0.5">{selectedTender.TenderNumber}</div>
                </div>
                <div className="border border-slate-200 bg-slate-50/70 p-3 rounded-2xl">
                  <div className="text-[11px] text-slate-500">نوع العملية</div>
                  <div className="font-bold text-slate-800 mt-0.5">{opType}</div>
                </div>
                <div className="border border-slate-200 bg-slate-50/70 p-3 rounded-2xl">
                  <div className="text-[11px] text-slate-500">الجهة الطالبة</div>
                  <div className="font-bold text-slate-800 mt-0.5">{selectedTender.RequestingDepartment || '—'}</div>
                </div>
                <div className="border border-slate-200 bg-slate-50/70 p-3 rounded-2xl">
                  <div className="text-[11px] text-slate-500">إجمالي الترسية</div>
                  <div className="font-mono font-bold text-emerald-700 mt-0.5">{(parseFloat(awardedAmount) || 0).toLocaleString()} ج.م</div>
                </div>
              </div>
              {selectedTender.CommitteeRecommendation && (
                <div className="border border-slate-200 bg-slate-50/70 p-3 rounded-2xl text-xs">
                  <span className="font-bold text-slate-700">توصية لجنة البت: </span>
                  <span className="text-slate-700">{selectedTender.CommitteeRecommendation}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ==================== SECOND HALF: Awarding Section (Matches Tenders.jsx layout & colors) ==================== */}
      {selectedTender && !loading && (
        <form onSubmit={handleIssueAwarding} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start no-print">
            {/* Main Form Column (lg:col-span-2 like Tenders.jsx) */}
            <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-black text-slate-800 text-base">بيانات الإسناد والتأمين النهائي</h3>
                <span className="text-xs bg-sky-100 text-sky-800 px-3 py-1 rounded-xl font-mono font-bold">
                  العام المالي {selectedTender.FiscalYear || '2025/2026'}
                </span>
              </div>

              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">المورد / المقاول المرسى عليه</label>
                    <select
                      value={winnerSubmissionId}
                      onChange={(e) => {
                        setWinnerSubmissionId(e.target.value);
                        const sub = submissions.find(s => String(s.SubmissionId) === String(e.target.value));
                        if (sub) {
                          const eff = sub.PracticeTotalAmount !== null && sub.PracticeTotalAmount !== undefined && sub.PracticeTotalAmount !== ''
                            ? parseFloat(sub.PracticeTotalAmount) || 0
                            : parseFloat(sub.FinancialTotalAmount) || 0;
                          setAwardedAmount(eff);
                          setDirectiveReceiptNo(sub.ReceiptNumber || '');
                          setDirectiveReceiptDate(sub.ReceiptDate ? String(sub.ReceiptDate).slice(0, 10) : '');
                          setDirectiveCheckNo(sub.CheckNumber || '');
                        }
                      }}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs bg-white font-semibold focus:ring-2 focus:ring-sky-500 outline-none"
                    >
                      {submissions.map(s => (
                        <option key={s.SubmissionId} value={s.SubmissionId}>
                          {s.CompanyName} — {(parseFloat(s.PracticeTotalAmount ?? s.FinancialTotalAmount) || 0).toLocaleString()} ج.م
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">إجمالي مبلغ الترسية (ج.م)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={awardedAmount}
                      onChange={(e) => setAwardedAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-mono font-bold bg-white focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>
                </div>

                {/* Required sequential boxes: تاريخ اعتماد السلطة المختصة + تاريخ تأكيد الحجز */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ اعتماد السلطة المختصة</label>
                    <input
                      type="date"
                      value={authorityApprovalDate}
                      onChange={(e) => setAuthorityApprovalDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-sky-500 outline-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">تاريخ تأكيد الحجز</label>
                    <button
                      type="button"
                      onClick={() => setShowReservationChoices(true)}
                      className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs text-right bg-slate-50 hover:bg-sky-50 hover:border-sky-300 font-semibold transition-colors"
                    >
                      {budgetSource && reservationConfirmDate
                        ? `${budgetSource} — ${reservationConfirmDate}`
                        : 'اضغط لاختيار موازنة الشركة أو مخطط عام'}
                    </button>

                    {showReservationChoices && (
                      <div className="border border-sky-200 rounded-2xl p-3 bg-sky-50/40 space-y-2.5">
                        <div className="flex items-center gap-4 text-xs">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                            <input
                              type="radio"
                              name="budgetSource"
                              checked={budgetSource === 'موازنة الشركة'}
                              onChange={() => setBudgetSource('موازنة الشركة')}
                            />
                            <span>موازنة الشركة</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer font-bold text-slate-700">
                            <input
                              type="radio"
                              name="budgetSource"
                              checked={budgetSource === 'مخطط عام'}
                              onChange={() => setBudgetSource('مخطط عام')}
                            />
                            <span>مخطط عام</span>
                          </label>
                        </div>

                        {budgetSource && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              تاريخ تأكيد الحجز ({budgetSource})
                            </label>
                            <input
                              type="date"
                              value={reservationConfirmDate}
                              onChange={(e) => setReservationConfirmDate(e.target.value)}
                              className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:ring-2 focus:ring-sky-500 outline-none"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Step 2: Final Guarantee (5%) & Payment Methods — shown once dates are completed */}
                {datesCompleted && (
                  <div className="space-y-4 pt-3 border-t border-slate-100">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">طريقة سداد التأمين النهائي</label>
                        <select
                          value={finalGuaranteePaymentMethod}
                          onChange={(e) => setFinalGuaranteePaymentMethod(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs bg-white font-semibold focus:ring-2 focus:ring-sky-500 outline-none"
                        >
                          {PAYMENT_METHODS.map(m => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">عدد أوراق مقدم العطاء</label>
                        <input
                          type="number"
                          min="1"
                          value={numOfPages}
                          onChange={(e) => setNumOfPages(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-mono bg-white focus:ring-2 focus:ring-sky-500 outline-none"
                        />
                      </div>
                    </div>

                    {/* Conditional payment method fields per PDF */}
                    {finalGuaranteePaymentMethod === 'نقداً' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50/70 border border-slate-200 p-4 rounded-2xl text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم القسيمة</label>
                          <input type="text" value={fgReceiptNo} onChange={e => setFgReceiptNo(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ السداد</label>
                          <input type="date" value={fgPaymentDate} onChange={e => setFgPaymentDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                      </div>
                    )}

                    {finalGuaranteePaymentMethod === 'بشيك' && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50/70 border border-slate-200 p-4 rounded-2xl text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم الشيك</label>
                          <input type="text" value={fgCheckNo} onChange={e => setFgCheckNo(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">البنك المصدر</label>
                          <input type="text" value={fgBankName} onChange={e => setFgBankName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ الإصدار</label>
                          <input type="date" value={fgPaymentDate} onChange={e => setFgPaymentDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                      </div>
                    )}

                    {finalGuaranteePaymentMethod === 'تطبيق انستاباى' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50/70 border border-slate-200 p-4 rounded-2xl text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم المرجع</label>
                          <input type="text" value={instaPayRef} onChange={e => setInstaPayRef(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ المعاملة</label>
                          <input type="date" value={fgPaymentDate} onChange={e => setFgPaymentDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                      </div>
                    )}

                    {finalGuaranteePaymentMethod === 'خطاب ضمان' && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-50/70 border border-slate-200 p-4 rounded-2xl text-xs">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">رقم خطاب الضمان</label>
                          <input type="text" value={fgLetterNo} onChange={e => setFgLetterNo(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ الإصدار</label>
                          <input type="date" value={fgLetterIssueDate} onChange={e => setFgLetterIssueDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ انتهاء السريان</label>
                          <input type="date" value={fgLetterExpiryDate} onChange={e => setFgLetterExpiryDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">مدة خطاب الضمان</label>
                          <input type="text" value={fgLetterDuration} onChange={e => setFgLetterDuration(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">البنك الصادر منه</label>
                          <input type="text" value={fgBankName} onChange={e => setFgBankName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white" />
                        </div>
                      </div>
                    )}

                    {finalGuaranteePaymentMethod === 'خصم من المستحقات' && (
                      <div className="bg-slate-50/70 border border-slate-200 p-4 rounded-2xl text-xs">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">مصدر المذكرة (الجهة الطالبة)</label>
                        <input
                          type="text"
                          value={deductionNoteSource}
                          onChange={e => setDeductionNoteSource(e.target.value)}
                          className="w-full md:w-2/3 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                        />
                      </div>
                    )}

                    <div className="flex justify-end pt-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="w-full md:w-auto px-6 py-3 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{saving ? 'جاري الحفظ...' : 'اعتماد الإسناد وإصدار أمر التوريد'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Sticky Calculator Column (Exact match to Tenders.jsx) */}
            <div className="lg:col-span-1">
              <div className="bg-slate-900 text-white p-5 rounded-3xl shadow-xl border border-slate-800 space-y-4 sticky top-6">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2 font-bold text-sm text-sky-400">
                    <Calculator className="w-4 h-4" />
                    <span>حسبة التأمين والدمغات</span>
                  </div>
                  <span className="text-[11px] font-mono bg-slate-800 text-emerald-400 px-2.5 py-0.5 rounded-lg font-bold">
                    5%
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">التأمين النهائي (5%)</span>
                    <span className="font-mono font-bold text-emerald-400">{finalGuaranteeAmount.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">التأمين الابتدائي المسدد</span>
                    <span className="font-mono text-slate-200">{initialGuaranteeAmount.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-700 font-bold">
                    <span className="text-slate-300">
                      {guaranteeDiff > 0 ? 'استكمال تأمين نهائي' : guaranteeDiff < 0 ? 'رد باقي الابتدائي' : 'الفرق'}
                    </span>
                    <span className="font-mono text-amber-300">{Math.abs(guaranteeDiff).toLocaleString()} ج.م</span>
                  </div>

                  <div className="flex justify-between py-1 border-b border-slate-800 pt-2">
                    <span className="text-slate-400">دمغة هندسية</span>
                    <span className="font-mono text-sky-300">{deductionsCalc.engineeringStamp} ج.م</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">دمغة تطبيقية</span>
                    <span className="font-mono text-sky-300">{deductionsCalc.appliedStamp} ج.م</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">دمغة تنمية</span>
                    <span className="font-mono text-sky-300">{deductionsCalc.devStamp} ج.م</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">دمغة اتساع (90%)</span>
                    <span className="font-mono text-sky-300">{deductionsCalc.extensionStamp} ج.م</span>
                  </div>
                  {!isSupplies && (
                    <>
                      <div className="flex justify-between py-1 border-b border-slate-800">
                        <span className="text-slate-400">اتحاد التشييد والبناء</span>
                        <span className="font-mono text-amber-300">{deductionsCalc.federationFee} ج.م</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-800">
                        <span className="text-slate-400">تحيا مصر (1%)</span>
                        <span className="font-mono text-amber-300">{deductionsCalc.tahyaMisrFund} ج.م</span>
                      </div>
                      <div className="flex justify-between py-1 border-b border-slate-800">
                        <span className="text-slate-400">الحوالة البريدية</span>
                        <span className="font-mono text-amber-300">{deductionsCalc.postalTransferFee} ج.م</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between py-1 border-b border-slate-800">
                    <span className="text-slate-400">طابع شهيد</span>
                    <span className="font-mono text-slate-300">{deductionsCalc.shaheedStamp} ج.م</span>
                  </div>
                </div>

                <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 text-center space-y-1.5">
                  <div className="text-[11px] text-slate-400">إجمالي الاستقطاعات والدمغات</div>
                  <div className="text-xl font-mono font-black text-rose-400">
                    {deductionsCalc.totalDeductions?.toLocaleString()} ج.م
                  </div>
                  <div className="text-xs text-slate-400 pt-2 border-t border-slate-800">
                    صافي العملية: <span className="font-mono font-bold text-emerald-400">{deductionsCalc.netAwardAmount?.toLocaleString()} ج.م</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ==================== PDF إذن توجيه Template (PDF Page 27 / printed 26) ==================== */}
          {datesCompleted && shouldConvertByDirective && (
            <div className="space-y-3">
                  <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 no-print">
                    <div className="text-xs font-bold text-slate-800">
                      إذن توجيه تحويل التأمين الابتدائي إلى تأمين نهائي
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingDirective(prev => !prev)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded border flex items-center gap-1 ${
                          isEditingDirective
                            ? 'bg-amber-50 text-amber-900 border-amber-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isEditingDirective ? 'إنهاء التعديل الحر' : 'تعديل حر'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingDirective(false);
                          setTimeout(() => window.print(), 50);
                        }}
                        className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded flex items-center gap-1"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>طباعة إذن التوجيه</span>
                      </button>
                    </div>
                  </div>

                  {/* Printable Sheet matching PDF page 27 */}
                  <div
                    contentEditable={isEditingDirective}
                    suppressContentEditableWarning={true}
                    className={`bg-white border rounded-lg p-8 text-slate-900 text-xs leading-relaxed print:border-none print:p-0 print:rounded-none outline-none ${
                      isEditingDirective ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between mb-6">
                      <div className="space-y-0.5 text-xs">
                        <div className="font-bold">شركة الصرف الصحي بالاسكندرية</div>
                        <div>شركة تابعة مساهمة مصرية (ش.ت.م.م)</div>
                        <div>تابعة للشركة القابضة لمياه الشرب والصرف الصحي</div>
                        <div>سجل تجاري : 46315</div>
                        <div>الإدارة العامة للشئون المالية</div>
                        <div>إدارة الحسابات</div>
                      </div>
                      <div className="text-left space-y-1 text-xs">
                        <div>رقم الشيك : <span className="font-mono">{fgCheckNo || directiveCheckNo || '............'}</span></div>
                        <div>التاريخ : <span className="font-mono">{fgPaymentDate || directiveDate || '............'}</span></div>
                      </div>
                    </div>

                    <div className="text-center font-bold text-sm mb-2">
                      إذن توجيه رقم <span className="font-mono">{directiveNo || '................'}</span>
                    </div>
                    <div className="text-right text-xs mb-3">
                      مسلسل ( <span className="font-mono">{directiveSerial || '   '}</span> )
                    </div>

                    <table className="w-full border-collapse border border-slate-700 text-xs">
                      <thead>
                        <tr>
                          <th colSpan="2" className="border border-slate-700 p-1.5 text-center w-36">منه</th>
                          <th colSpan="2" className="border border-slate-700 p-1.5 text-center w-36">له</th>
                          <th rowSpan="2" className="border border-slate-700 p-2 text-center">البيان</th>
                          <th rowSpan="2" className="border border-slate-700 p-2 text-center w-32">الدليل المحاسبي</th>
                        </tr>
                        <tr>
                          <th className="border border-slate-700 p-1 text-center">جنيه</th>
                          <th className="border border-slate-700 p-1 text-center">قرش</th>
                          <th className="border border-slate-700 p-1 text-center">جنيه</th>
                          <th className="border border-slate-700 p-1 text-center">قرش</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top">{splitTransfer.pounds.toLocaleString()}</td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top">{splitTransfer.piasters}</td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top"></td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top"></td>
                          <td className="border border-slate-700 p-3 leading-7">
                            <div className="font-bold">من حـ / حسابات دائنة أخري</div>
                            <div className="pr-4">حـ / تأمين إبتدائي</div>
                          </td>
                          <td className="border border-slate-700 p-2 text-center font-mono">218401</td>
                        </tr>
                        <tr>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top"></td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top"></td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top">{splitTransfer.pounds.toLocaleString()}</td>
                          <td className="border border-slate-700 p-2 text-center font-mono align-top">{splitTransfer.piasters}</td>
                          <td className="border border-slate-700 p-3 leading-7">
                            <div className="font-bold">الي حـ / حسابات دائنة أخري</div>
                            <div className="pr-4">حـ / تأمين نهائي</div>
                            <div className="mt-3">
                              تحويل تأمين إبتدائي إلي تأمين نهائي للمورد / <strong>{selectedWinner?.CompanyName || '....................'}</strong>
                            </div>
                            <div className="mt-1">
                              وذلك للمناقصة العامة / ممارسة عامة / ممارسة محدودة / ممارسة محلية / أمر مباشر رقم ({selectedTender.TenderNumber}) لسنة {selectedTender.FiscalYear || '2025/2026'} لعملية {selectedTender.OperationName || selectedTender.TenderName}
                            </div>
                            <div className="mt-2">
                              بموجب القسيمة رقم (<strong className="font-mono">{fgReceiptNo || fgCheckNo || instaPayRef || directiveReceiptNo || '................'}</strong>) بقيمة إجمالية قدرها (<strong className="font-mono">{(initialGuaranteeAmount > 0 ? initialGuaranteeAmount : finalGuaranteeAmount).toLocaleString()} ج.م</strong>) بتاريخ (<strong className="font-mono">{fgPaymentDate || directiveReceiptDate || directiveDate || '................'}</strong>)
                            </div>
                          </td>
                          <td className="border border-slate-700 p-2 text-center font-mono">218402</td>
                        </tr>
                        <tr>
                          <td colSpan="6" className="border border-slate-700 p-2.5 text-center font-bold">
                            (فقط وقدره {deductionsCalc.finalGuaranteeTafqeet || `${transferAmountForDirective.toLocaleString()} جنيها مصريا لا غير`})
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
          )}
        </form>
      )}
    </div>
  );
}
