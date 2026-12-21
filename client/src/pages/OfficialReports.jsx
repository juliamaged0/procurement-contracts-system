import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Printer, Pencil, FileText } from 'lucide-react';

const splitCurrency = (num) => {
  const val = Math.max(0, Number(num) || 0);
  const pounds = Math.floor(val);
  const piasters = Math.round((val - pounds) * 100);
  return { pounds, piasters: String(piasters).padStart(2, '0') };
};

const fmtDate = (d) => {
  if (!d) return '................';
  try {
    return new Date(d).toLocaleDateString('ar-EG');
  } catch {
    return String(d).slice(0, 10);
  }
};

export default function OfficialReports() {
  const [activeReport, setActiveReport] = useState('directive');
  const [tenders, setTenders] = useState([]);
  const [selectedTenderId, setSelectedTenderId] = useState('');
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isEditingSheet, setIsEditingSheet] = useState(false);

  // Editable manual fields before printing
  const [taxRegion, setTaxRegion] = useState('منطقة ضرائب الإسكندرية');
  const [taxAddress, setTaxAddress] = useState('');
  const [deliveryPlace, setDeliveryPlace] = useState('مخازن الشركة المركزية بالإسكندرية');
  const [reportDate, setReportDate] = useState(new Date().toLocaleDateString('ar-EG'));
  const [subFileTarget, setSubFileTarget] = useState('warehouse'); // 'warehouse' | 'dept' | 'finance'

  // Six terms for PO / Award notification (PDF p.28-29)
  const [terms, setTerms] = useState({
    payment: '',
    receiving: '',
    duration: '',
    prices: '',
    warranty: '',
    other: ''
  });

  useEffect(() => {
    fetchTenders();
  }, []);

  useEffect(() => {
    if (selectedTenderId) {
      fetchReportData(selectedTenderId);
    }
  }, [selectedTenderId]);

  const fetchTenders = async () => {
    try {
      const res = await axios.get('/api/tenders');
      const list = res.data || [];
      setTenders(list);
      if (list.length > 0) {
        setSelectedTenderId(String(list[0].TenderId));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchReportData = async (tenderId) => {
    try {
      setLoading(true);
      const res = await axios.get(`/api/reports/official-letters/${tenderId}`);
      const d = res.data || null;
      setReportData(d);
      if (d?.ExecutionDuration) {
        setTerms(prev => ({ ...prev, duration: d.ExecutionDuration }));
      }
    } catch (err) {
      console.error(err);
      setReportData(null);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    setIsEditingSheet(false);
    setTimeout(() => window.print(), 50);
  };

  const isSupplies = String(reportData?.OperationType || 'توريدات').includes('توريدات');
  const awardedAmount = parseFloat(reportData?.AwardedAmount || 0);
  const initAmount = parseFloat(reportData?.initialGuarantee?.amount || reportData?.TenderInitialGuarantee || 0);
  const finalGuarantee = parseFloat(reportData?.FinalGuaranteeAmount || (awardedAmount * 0.05) || 0);
  const transferAmount = initAmount > 0 ? Math.min(initAmount, finalGuarantee || initAmount) : finalGuarantee;
  const splitTransfer = splitCurrency(transferAmount);

  const receiptOrCheckNo =
    reportData?.FinalGuaranteeReceiptNo ||
    reportData?.FinalGuaranteeCheckNo ||
    reportData?.InstaPayRef ||
    reportData?.initialGuarantee?.receiptNo ||
    reportData?.initialGuarantee?.checkNo ||
    '................';

  const receiptOrCheckDate = fmtDate(
    reportData?.FinalGuaranteePaymentDate ||
    reportData?.initialGuarantee?.receiptDate ||
    reportData?.AwardDate
  );

  const reportTabs = [
    { id: 'directive', label: 'إذن توجيه حسابي' },
    { id: 'po', label: 'إخطار إسناد وأمر توريد' },
    { id: 'insurance', label: 'مذكرة التأمينات الاجتماعية' },
    { id: 'tax', label: 'نموذج مصلحة الضرائب' },
    { id: 'manpower', label: 'نموذج القوى العاملة' },
    { id: 'warehouse', label: 'تسليم الملف الفرعي' }
  ];

  const itemsList = reportData?.items || [];
  const itemsGrandTotal = itemsList.reduce((s, it) => s + (parseFloat(it.totalPrice) || 0), 0);

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header (exact Tenders.jsx style, short clean title) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <h2 className="text-xl font-black text-slate-800 flex items-center gap-2">
          <FileText className="w-6 h-6 text-sky-600" />
          <span>التقارير والنماذج</span>
        </h2>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsEditingSheet(prev => !prev)}
            className={`px-4 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
              isEditingSheet
                ? 'bg-amber-50 text-amber-900 border-amber-400'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Pencil className="w-4 h-4" />
            <span>{isEditingSheet ? 'إنهاء التعديل الحر' : 'تعديل حر داخل النموذج'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-2"
          >
            <Printer className="w-4 h-4 text-sky-400" />
            <span>طباعة</span>
          </button>
        </div>
      </div>

      {/* Controls Card */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden no-print">
        <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1">
            <label className="text-xs font-bold text-slate-700 shrink-0">العملية:</label>
            <select
              value={selectedTenderId}
              onChange={(e) => setSelectedTenderId(e.target.value)}
              className="px-3.5 py-2 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 bg-white focus:ring-2 focus:ring-sky-500 outline-none w-full md:w-[420px]"
            >
              {tenders.map((t) => (
                <option key={t.TenderId} value={t.TenderId}>
                  [{t.TenderNumber}] {t.OperationName || t.TenderName}
                </option>
              ))}
            </select>
          </div>
          {reportData && (
            <span className="text-xs bg-sky-100 text-sky-800 px-3 py-1 rounded-xl font-bold font-mono">
              {reportData.OperationType} — {reportData.FiscalYear || '2025/2026'}
            </span>
          )}
        </div>

        <div className="p-5 space-y-4">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2">
            {reportTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveReport(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeReport === tab.id
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Contextual editable fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">تاريخ النموذج</label>
              <input
                type="text"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              />
            </div>

            {activeReport === 'tax' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">منطقة الضرائب</label>
                  <input
                    type="text"
                    value={taxRegion}
                    onChange={(e) => setTaxRegion(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">عنوان منطقة الضرائب</label>
                  <input
                    type="text"
                    value={taxAddress}
                    onChange={(e) => setTaxAddress(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  />
                </div>
              </>
            )}

            {activeReport === 'insurance' && (
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">مكان التسليم</label>
                <input
                  type="text"
                  value={deliveryPlace}
                  onChange={(e) => setDeliveryPlace(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>
            )}

            {activeReport === 'warehouse' && (
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">جهة تسليم الملف الفرعي</label>
                <select
                  value={subFileTarget}
                  onChange={(e) => setSubFileTarget(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-semibold"
                >
                  <option value="warehouse">الإدارة العامة للمخازن (توريدات)</option>
                  <option value="dept">الجهة الطالبة / قطاع المشروعات (تعاقدات)</option>
                  <option value="finance">إدارة التنسيق الخارجي والتسويات المالية</option>
                </select>
              </div>
            )}

            {activeReport === 'po' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">1. الدفع</label>
                  <input type="text" value={terms.payment} onChange={e => setTerms(p => ({ ...p, payment: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">2. الاستلام</label>
                  <input type="text" value={terms.receiving} onChange={e => setTerms(p => ({ ...p, receiving: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">3. مدة التوريد</label>
                  <input type="text" value={terms.duration} onChange={e => setTerms(p => ({ ...p, duration: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">4. الأسعار</label>
                  <input type="text" value={terms.prices} onChange={e => setTerms(p => ({ ...p, prices: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">5. الضمان</label>
                  <input type="text" value={terms.warranty} onChange={e => setTerms(p => ({ ...p, warranty: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">6. شروط أخرى</label>
                  <input type="text" value={terms.other} onChange={e => setTerms(p => ({ ...p, other: e.target.value }))} className="w-full px-3 py-1.5 border border-slate-200 rounded-xl bg-white" />
                </div>
              </>
            )}
          </div>

          {isEditingSheet && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-semibold">
              وضع التعديل الحر مفعّل: يمكنك الضغط على أي نص داخل ورقة النموذج بالأسفل وتعديله مباشرةً قبل الطباعة.
            </div>
          )}
        </div>
      </div>

      {/* Printable Official Document */}
      <div
        contentEditable={isEditingSheet}
        suppressContentEditableWarning={true}
        className={`bg-white rounded-3xl border shadow-sm p-8 max-w-4xl mx-auto min-h-[700px] text-slate-900 print:shadow-none print:border-none print:p-0 print:rounded-none outline-none ${
          isEditingSheet ? 'border-amber-400 ring-2 ring-amber-200' : 'border-slate-300'
        }`}
      >
        {loading && (
          <div className="text-center text-xs text-slate-500 py-4 no-print">جاري تحميل بيانات العملية...</div>
        )}

        <>
            {/* Official Letterhead */}
            <div className="border-b-2 border-slate-900 pb-4 mb-6 flex justify-between items-start text-xs">
              <div className="space-y-0.5 font-bold">
                <div>شركة الصرف الصحي بالإسكندرية</div>
                <div>شركة تابعة مساهمة مصرية (ش.ت.م.م)</div>
                <div>تابعة للشركة القابضة لمياه الشرب والصرف الصحي</div>
                <div>سجل تجاري: 46315</div>
                <div>الإدارة العامة للعقود والمشتريات</div>
              </div>
              <div className="text-left space-y-0.5 font-mono">
                <div>التاريخ: {reportDate}</div>
                <div>العام المالي: {reportData?.FiscalYear || '2025/2026'}</div>
                <div>رقم العملية: {reportData?.TenderNumber || '................'}</div>
              </div>
            </div>

            {/* 1. إذن توجيه حسابي (PDF p.26) */}
            {activeReport === 'directive' && (
              <div className="space-y-5 text-xs">
                <div className="text-center font-bold text-sm">
                  إذن توجيه رقم <span className="font-mono">{reportData?.JournalDirectiveNo || '................'}</span>
                </div>
                <table className="w-full border-collapse border border-slate-800 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-center font-bold">
                      <th colSpan="2" className="border border-slate-800 p-1.5 w-32">منه</th>
                      <th colSpan="2" className="border border-slate-800 p-1.5 w-32">له</th>
                      <th rowSpan="2" className="border border-slate-800 p-2">البيان</th>
                      <th rowSpan="2" className="border border-slate-800 p-2 w-28">الدليل المحاسبي</th>
                    </tr>
                    <tr className="bg-slate-50 text-center text-[11px]">
                      <th className="border border-slate-800 p-1">جنيه</th>
                      <th className="border border-slate-800 p-1">قرش</th>
                      <th className="border border-slate-800 p-1">جنيه</th>
                      <th className="border border-slate-800 p-1">قرش</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-800 p-2 text-center font-mono">{splitTransfer.pounds.toLocaleString()}</td>
                      <td className="border border-slate-800 p-2 text-center font-mono">{splitTransfer.piasters}</td>
                      <td className="border border-slate-800 p-2"></td>
                      <td className="border border-slate-800 p-2"></td>
                      <td className="border border-slate-800 p-3 leading-7">
                        <div className="font-bold">من حـ / حسابات دائنة أخرى</div>
                        <div className="pr-4">حـ / تأمين ابتدائي</div>
                      </td>
                      <td className="border border-slate-800 p-2 text-center font-mono">218401</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-800 p-2"></td>
                      <td className="border border-slate-800 p-2"></td>
                      <td className="border border-slate-800 p-2 text-center font-mono">{splitTransfer.pounds.toLocaleString()}</td>
                      <td className="border border-slate-800 p-2 text-center font-mono">{splitTransfer.piasters}</td>
                      <td className="border border-slate-800 p-3 leading-7">
                        <div className="font-bold">إلى حـ / حسابات دائنة أخرى</div>
                        <div className="pr-4">حـ / تأمين نهائي</div>
                        <div className="mt-2">
                          تحويل تأمين ابتدائي إلى تأمين نهائي للمورد / <strong>{reportData?.WinnerCompanyName || '....................'}</strong>
                        </div>
                        <div className="mt-1">
                          وذلك لعملية ({reportData?.TenderMethod || '................'}) رقم ({reportData?.TenderNumber || '................'}) لسنة {reportData?.FiscalYear || '2025/2026'} — {reportData?.OperationName || '....................'}
                        </div>
                        <div className="mt-1">
                          بموجب القسيمة رقم (<strong className="font-mono">{receiptOrCheckNo}</strong>) بقيمة إجمالية قدرها (<strong className="font-mono">{(initAmount > 0 ? initAmount : finalGuarantee).toLocaleString()} ج.م</strong>) بتاريخ (<strong className="font-mono">{receiptOrCheckDate}</strong>)
                        </div>
                      </td>
                      <td className="border border-slate-800 p-2 text-center font-mono">218402</td>
                    </tr>
                    <tr>
                      <td colSpan="6" className="border border-slate-800 p-2.5 text-center font-bold">
                        (فقط وقدره {reportData?.FinalGuaranteeTafqeet || `${transferAmount.toLocaleString()} جنيهاً مصرياً لا غير`})
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className="grid grid-cols-3 gap-4 pt-12 text-center font-bold">
                  <div>منظم الإذن<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                  <div>المراجع المالي<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                  <div>مدير عام العقود والمشتريات<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                </div>
              </div>
            )}

            {/* 2. إخطار إسناد وأمر توريد (PDF p.28-29) */}
            {activeReport === 'po' && (
              <div className="space-y-4 text-xs">
                <div className="text-center font-bold text-sm underline underline-offset-4">
                  إذن توريد / إخطار إسناد رقم <span className="font-mono">{reportData?.PurchaseOrderNo || '................'}</span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs border border-slate-300 p-3 bg-slate-50">
                  <div><strong>شركة /</strong> {reportData?.WinnerCompanyName || '....................'}</div>
                  <div><strong>العنوان /</strong> {reportData?.WinnerAddress || '....................'}</div>
                  <div><strong>الجهة الطالبة /</strong> {reportData?.RequestingDepartment || '....................'}</div>
                  <div><strong>عن توريد /</strong> {reportData?.OperationName || '....................'}</div>
                  <div><strong>تاريخ الاعتماد /</strong> {fmtDate(reportData?.AwardDate)}</div>
                  <div><strong>القيد /</strong> {reportData?.ReservationType || 'موازنة الشركة'}</div>
                </div>

                <table className="w-full border-collapse border border-slate-700 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-center font-bold">
                      <th rowSpan="2" className="border border-slate-700 p-1.5 w-10">البند</th>
                      <th rowSpan="2" className="border border-slate-700 p-1.5 text-right">الصنف</th>
                      <th rowSpan="2" className="border border-slate-700 p-1.5 w-16">الوحدة</th>
                      <th rowSpan="2" className="border border-slate-700 p-1.5 w-16">الكمية</th>
                      <th colSpan="2" className="border border-slate-700 p-1 w-28">سعر الوحدة</th>
                      <th colSpan="2" className="border border-slate-700 p-1 w-28">الإجمالي</th>
                      <th rowSpan="2" className="border border-slate-700 p-1.5 w-28">ملاحظات</th>
                    </tr>
                    <tr className="bg-slate-50 text-center text-[11px]">
                      <th className="border border-slate-700 p-1">قرش</th>
                      <th className="border border-slate-700 p-1">جنيه</th>
                      <th className="border border-slate-700 p-1">قرش</th>
                      <th className="border border-slate-700 p-1">جنيه</th>
                    </tr>
                  </thead>
                  <tbody>
                    {itemsList.length === 0 ? (
                      <tr>
                        <td colSpan="9" className="border border-slate-700 p-3 text-center text-slate-500">لا توجد بنود</td>
                      </tr>
                    ) : (
                      itemsList.map((it) => {
                        const su = splitCurrency(it.unitPrice);
                        const st = splitCurrency(it.totalPrice);
                        return (
                          <tr key={it.index}>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{it.index}</td>
                            <td className="border border-slate-700 p-1.5">{it.name}</td>
                            <td className="border border-slate-700 p-1.5 text-center">{it.unit}</td>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{it.quantity}</td>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{su.piasters}</td>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{su.pounds.toLocaleString()}</td>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{st.piasters}</td>
                            <td className="border border-slate-700 p-1.5 text-center font-mono">{st.pounds.toLocaleString()}</td>
                            <td className="border border-slate-700 p-1.5">{it.notes}</td>
                          </tr>
                        );
                      })
                    )}
                    <tr className="bg-slate-50 font-bold">
                      <td colSpan="6" className="border border-slate-700 p-2 text-center">إجمالي</td>
                      <td className="border border-slate-700 p-2 text-center font-mono">
                        {splitCurrency(itemsGrandTotal || awardedAmount).piasters}
                      </td>
                      <td className="border border-slate-700 p-2 text-center font-mono">
                        {splitCurrency(itemsGrandTotal || awardedAmount).pounds.toLocaleString()}
                      </td>
                      <td className="border border-slate-700 p-2"></td>
                    </tr>
                  </tbody>
                </table>

                <div className="space-y-1 text-xs pt-2">
                  <div className="font-bold underline">وذلك بالشروط الآتية:</div>
                  <div>1- الدفع: {terms.payment || '..............................'}</div>
                  <div>2- الاستلام: {terms.receiving || '..............................'}</div>
                  <div>3- مدة التوريد: {terms.duration || '..............................'}</div>
                  <div>4- الأسعار: {terms.prices || '..............................'}</div>
                  <div>5- الضمان: {terms.warranty || '..............................'}</div>
                  <div>6- شروط أخرى: {terms.other || '..............................'}</div>
                </div>

                <p className="text-[11px] leading-relaxed border-t border-slate-300 pt-3">
                  وعليكم إيداع التأمين النهائي المستحق بنسبة <strong>5%</strong> من القيمة الإجمالية لمشمول هذا الإخطار في موعد أقصاه (10) عشرة أيام تبدأ من تاريخ اليوم التالي لهذا الإخطار — كما أنه يتعين عليكم الحضور خلال هذه الفترة لتوقيع العقد، ويخضع هذا التعاقد لكافة الشروط والأحكام المقررة بلائحة المشتريات الخاصة بتنظيم المناقصات.
                </p>

                <div className="grid grid-cols-2 gap-4 pt-10 text-center font-bold">
                  <div>إدارة المشتريات والتوريدات<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                  <div>يعتمد، رئيس مجلس الإدارة<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                </div>
              </div>
            )}

            {/* 3. مذكرة للتأمينات الاجتماعية (PDF p.35) */}
            {activeReport === 'insurance' && (
              <div className="space-y-5 text-sm leading-8">
                <div className="text-center font-bold text-base underline underline-offset-4">
                  " مــذكــرة لـلـتـأمـيـنـات "
                </div>
                <div className="text-xs space-y-0.5">
                  <div className="font-bold">السيد / الهيئة العامة للتأمينات الاجتماعية</div>
                  <div>قسم التوريدات</div>
                  <div>22 شارع السبع بنات — المنشية — الإسكندرية</div>
                </div>
                <p>
                  تحية طيبة وبعد،،،<br />
                  يرجى الإحاطة بأن شركة الصرف الصحي لمحافظة الإسكندرية قد أسندت العملية الآتي بيانها إلى:
                </p>
                <div className="border border-slate-300 p-4 bg-slate-50 space-y-1.5 text-xs">
                  <div><strong>المورد / المقاول:</strong> {reportData?.WinnerCompanyName || '....................'}</div>
                  <div><strong>بتاريخ:</strong> {fmtDate(reportData?.AwardDate)}</div>
                  <div><strong>عنوانه:</strong> {reportData?.WinnerAddress || '....................'}</div>
                  <div><strong>عملية:</strong> {reportData?.OperationName || '....................'} ({reportData?.TenderNumber || '................'})</div>
                  <div><strong>وذلك بمبلغ إجمالي:</strong> {awardedAmount.toLocaleString()} ج.م ({reportData?.AwardedAmountTafqeet || '—'})</div>
                  <div><strong>على أن تنتهي العملية في خلال:</strong> {reportData?.ExecutionDuration || '....................'}</div>
                  <div><strong>والتسليم:</strong> {deliveryPlace}</div>
                </div>
                <p className="text-xs">
                  برجاء الإحاطة بالنسب المطلوب خصمها لحساب الهيئة من مستحقات المورد.<br />
                  مرفق طيه صورة من أمر التوريد ومواصفات وشروط العملية والسجل التجاري.
                </p>
                <div className="pt-12 text-left text-xs font-bold pl-8">
                  <div>مدير عام العقود والمشتريات</div>
                  <div className="mt-6 text-slate-400 font-normal">........................</div>
                </div>
              </div>
            )}

            {/* 4. نموذج مصلحة الضرائب (PDF p.36) */}
            {activeReport === 'tax' && (
              <div className="space-y-5 text-sm leading-8">
                <div className="text-center font-bold text-base underline underline-offset-4">
                  نموذج مصلحة الضرائب
                </div>
                <div className="text-xs space-y-0.5">
                  <div className="font-bold">السادة / مصلحة الضرائب — {taxRegion}</div>
                  <div>العنوان: {taxAddress || '....................'}</div>
                </div>
                <p>
                  تحية طيبة وبعد،،،<br />
                  يرجى الإحاطة بأن شركة الصرف الصحي لمحافظة الإسكندرية قد أسندت العملية الآتي بيانها إلى:
                </p>
                <div className="border border-slate-300 p-4 bg-slate-50 space-y-1.5 text-xs">
                  <div><strong>المورد / المقاول:</strong> {reportData?.WinnerCompanyName || '....................'}</div>
                  <div><strong>بتاريخ:</strong> {fmtDate(reportData?.AwardDate)}</div>
                  <div><strong>عنوانه:</strong> {reportData?.WinnerAddress || '....................'}</div>
                  <div><strong>عملية:</strong> {reportData?.OperationName || '....................'} ({reportData?.TenderNumber || '................'})</div>
                  <div><strong>وذلك بمبلغ إجمالي:</strong> {awardedAmount.toLocaleString()} ج.م</div>
                  <div><strong>رقم البطاقة الضريبية:</strong> <span className="font-mono">{reportData?.WinnerTaxCardNo || '....................'}</span></div>
                </div>
                <div className="pt-12 text-left text-xs font-bold pl-8">
                  <div>مدير عام العقود والمشتريات</div>
                  <div className="mt-6 text-slate-400 font-normal">........................</div>
                </div>
              </div>
            )}

            {/* 5. نموذج القوى العاملة (PDF p.36) */}
            {activeReport === 'manpower' && (
              <div className="space-y-5 text-sm leading-8">
                <div className="text-xs text-slate-700 border-b border-slate-300 pb-2">
                  <div>شركة الصرف الصحي بالإسكندرية</div>
                  <div>أمام 21 شارع محمد شفيق غربال — الشاطبي — رقم بريدي 21525</div>
                </div>
                <div className="text-xs space-y-0.5">
                  <div className="font-bold">السادة / مديرية القوى العاملة والهجرة</div>
                  <div>(وحدة متابعة تشغيل العمالة غير المنتظمة)</div>
                  <div>شارع مصطفى كامل — خلف نقابة الأطباء — كليوباترا — الإسكندرية</div>
                </div>
                <p>
                  تحية طيبة وبعد،،،<br />
                  يرجى الإحاطة بأن شركة الصرف الصحي لمحافظة الإسكندرية قد أسندت إلى:
                </p>
                <div className="border border-slate-300 p-4 bg-slate-50 space-y-1.5 text-xs">
                  <div><strong>المقاول:</strong> {reportData?.WinnerCompanyName || '....................'}</div>
                  <div><strong>بتاريخ:</strong> {fmtDate(reportData?.AwardDate)}</div>
                  <div><strong>عنوانه:</strong> {reportData?.WinnerAddress || '....................'}</div>
                  <div><strong>عملية:</strong> {reportData?.OperationName || '....................'} ({reportData?.TenderNumber || '................'})</div>
                  <div>
                    <strong>بقيمة إجمالية:</strong> {awardedAmount.toLocaleString()} جنيهاً (فقط وقدره {reportData?.AwardedAmountTafqeet || '....................'})
                  </div>
                </div>
                <p className="text-xs">
                  برجاء الإحاطة والتنبيه باللازم،،،<br />
                  وتفضلوا بقبول فائق الاحترام،،،
                </p>
                <div className="pt-10 flex justify-between text-xs font-bold">
                  <div>تحريراً في: {reportDate}</div>
                  <div>مدير عام العقود والمشتريات</div>
                </div>
              </div>
            )}

            {/* 6. تسليم الملف الفرعي (PDF p.31-33) */}
            {activeReport === 'warehouse' && (
              <div className="space-y-4 text-xs leading-7">
                <div className="text-center font-bold text-sm underline underline-offset-4">
                  {subFileTarget === 'warehouse'
                    ? 'نموذج تسليم الملف الفرعي للإدارة العامة للمخازن'
                    : subFileTarget === 'dept'
                    ? 'نموذج تسليم الملف الفرعي للجهة الطالبة أو قطاع المشروعات'
                    : 'نموذج تسليم الملف الفرعي لإدارة التنسيق الخارجي والتسويات المالية'}
                </div>

                <div className="font-bold">
                  {subFileTarget === 'warehouse'
                    ? 'السيد المحاسب / مدير عام المخازن العامة.'
                    : subFileTarget === 'dept'
                    ? 'السيد المحاسب / مدير عام الشئون الإدارية، مدير عام الشئون المالية، قطاع المشروعات، الجهة الطالبة.'
                    : 'السيد المحاسب / مدير عام التنسيق الخارجي والتسويات المالية.'}
                </div>

                <p>
                  تحية طيبة وبعد،،<br />
                  بالإشارة إلى ({reportData?.TenderMethod || '................'}) لعملية (<strong>{reportData?.OperationName || '....................'}</strong>) رقم (<strong className="font-mono">{reportData?.TenderNumber || '................'}</strong>)،
                  نحيط سيادتكم علماً بأنه تم إسناد العملية إلى:
                </p>

                <div className="border border-slate-300 bg-slate-50 p-3">
                  {isSupplies ? 'المورد' : 'المقاول'} / <strong>{reportData?.WinnerCompanyName || '....................'}</strong> بقيمة إجمالية قدرها{' '}
                  <strong className="font-mono">{awardedAmount.toLocaleString()}</strong> جنيه (فقط وقدره {reportData?.AwardedAmountTafqeet || '....................'}).
                </div>

                <div className="font-bold underline">مرفق لسيادتكم الملف الفرعي الخاص بالعملية ويشمل ما يلي:</div>
                <ol className="list-decimal pr-6 space-y-1">
                  <li>موافقة الرئاسة على الطرح.</li>
                  <li>عروض {isSupplies ? 'الموردين' : 'المقاولين'}.</li>
                  {subFileTarget !== 'dept' && <li>محضر فتح المظاريف وكشف التفريغ.</li>}
                  {subFileTarget !== 'warehouse' && <li>الأوراق القانونية (السجل التجاري / البطاقة الضريبية / شهادة القيمة المضافة).</li>}
                  {subFileTarget !== 'warehouse' && <li>المقايسة التثمينية{subFileTarget === 'dept' ? ' وبيان الأعمال' : ' والتقرير الفني'}.</li>}
                  <li>موافقة الرئاسة على محضر لجنة البت.</li>
                  <li>مذكرة حجز العملية من المخطط العام أو الموازنة.</li>
                  <li>إخطار قبول العطاء.</li>
                  {subFileTarget !== 'dept' && (
                    <li>أمر التوريد رقم (<span className="font-mono">{reportData?.PurchaseOrderNo || '..........'}</span>).</li>
                  )}
                  <li>
                    {subFileTarget === 'dept'
                      ? 'تأمينات — ضرائب — قوى عاملة.'
                      : 'الإضافة المخزنية أو خطاب الضمان النهائي أو قسيمة سداد قيمة التأمين النهائي.'}
                  </li>
                </ol>

                <p className="pt-2">لذا يرجى التكرم بالإحاطة والتنبيه باللازم،،، وتفضلوا بقبول فائق الاحترام.</p>

                <div className="grid grid-cols-2 gap-4 pt-12 text-center font-bold">
                  <div>المستلم<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                  <div>المسلّم (العقود والمشتريات)<div className="mt-6 text-slate-400 font-normal">...................</div></div>
                </div>
              </div>
            )}
        </>
      </div>
    </div>
  );
}
