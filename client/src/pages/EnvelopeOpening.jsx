import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Printer, X, StickyNote, Paperclip } from 'lucide-react';
import { DialogHost, showError, showSuccess } from './AppDialog';

const UNITS = ['طقم', 'عدد', 'متر', 'علبة', 'كيلة', 'طن', 'مقطوعية', 'لتر', 'باكت'];
const METHODS = ['نقداً', 'شيك', 'خطاب ضمان', 'خصم من مستحقاته'];
const DOCS = [['hasEInvoiceModel', 'نموذج الفاتورة الإلكترونية'], ['hasPaymentsModel', 'نموذج الدفعات'], ['hasPreviousWorks', 'سابقات أعمال'], ['hasVATCert', 'شهادة القيمة المضافة سارية'], ['hasCatalog', 'كتالوج'], ['hasAdvancePaymentCert', 'شهادة الدفعات المقدمة'], ['hasCert14S', 'شهادة 14 س'], ['hasCert4S', 'شهادة 4 س'], ['hasApprovalCert', 'شهادة الاعتماد']];
const today = () => new Date().toLocaleDateString('en-CA');
const day = (d) => (d ? String(d).split('T')[0] : '');
const num = (n) => Number(n || 0).toLocaleString('en-US');
const opName = (t) => t?.OperationName || t?.TenderName || '—';
const two = (t) => ['مظروفين', 'مظروفيين'].includes(t?.SubmittalType);
const box = 'bg-white rounded-2xl border border-slate-200 p-4 space-y-3';
const inp = 'w-full bg-white px-2 py-1.5 border border-slate-300 rounded-lg read-only:bg-slate-100';
const td = 'border border-slate-300 p-2';

function F({ label, ...p }) {
  return <label className="block font-bold text-slate-600">{label}<input className={inp} {...p} /></label>;
}

export default function EnvelopeOpening() {
  const [tenders, setTenders] = useState([]);
  const [parties, setParties] = useState([]);
  const [accounts, setAccounts] = useState({});
  const [selectedTenderId, setTenderId] = useState('');
  const [submissions, setSubmissions] = useState([]);
  const [tenderItems, setTenderItems] = useState([]);
  const [openingDate, setOpeningDate] = useState(today());
  const [newName, setNewName] = useState('');
  const [bid, setBid] = useState(null);      // العطاء المختار
  const [opened, setOpened] = useState(false); // المظروف مفتوح
  const [popup, setPopup] = useState(null);  // { key, type }
  const [showMinutesModal, setShowMinutesModal] = useState(false);

  const selectedTender = tenders.find((t) => String(t.TenderId) === String(selectedTenderId));
  const isTwoEnvelopes = two(selectedTender);
  const sessionPhase = 'financial';
  const isContract = /تعاقد|مقاول|أعمال/.test(selectedTender?.OperationType || '');
  const required = Number(selectedTender?.InitialGuaranteeAmount || 0);

  const loadAccounts = async () => {
    try {
      const { data } = await axios.get('/api/party-accounts');
      if (Array.isArray(data)) {
        setAccounts(Object.fromEntries(data.map((a) => [a.CompanyName, Number(a.AccountBalance) || 0])));
      }
    } catch (e) {
      console.warn('party-accounts load skipped:', e?.response?.data?.error || e.message);
    }
  };

  useEffect(() => {
    (async () => {
      const [tRes, sRes, cRes] = await Promise.allSettled([
        axios.get('/api/tenders'),
        axios.get('/api/registry/supply'),
        axios.get('/api/registry/contracts'),
      ]);

      if (tRes.status === 'fulfilled') {
        setTenders(Array.isArray(tRes.value.data) ? tRes.value.data : []);
      } else {
        console.error('tenders load error:', tRes.reason);
      }

      const supplyList = sRes.status === 'fulfilled' && Array.isArray(sRes.value.data) ? sRes.value.data : [];
      const contractList = cRes.status === 'fulfilled' && Array.isArray(cRes.value.data) ? cRes.value.data : [];
      if (sRes.status === 'rejected') console.warn('registry/supply load skipped:', sRes.reason?.response?.data?.error || sRes.reason?.message);
      if (cRes.status === 'rejected') console.warn('registry/contracts load skipped:', cRes.reason?.response?.data?.error || cRes.reason?.message);

      setParties([
        ...supplyList.flatMap((g) => (g.vendors || []).map((v) => ({ ...v, type: 'مورد' }))),
        ...contractList.flatMap((g) => (g.subGroups || []).flatMap((sg) => (sg.contractors || []).map((x) => ({ ...x, type: 'مقاول', branch: x.FederationBranch, grade: x.FederationGrade })))),
      ]);

      await loadAccounts();

      if (tRes.status === 'rejected') {
        showError(tRes.reason, 'تعذر تحميل العمليات');
      }
    })();
  }, []);

  const loadTender = async (id) => {
    setBid(null); setSubmissions([]); setTenderItems([]);
    if (!id) return;
    const [s, i] = await Promise.all([axios.get(`/api/tenders/${id}/submissions`), axios.get(`/api/tenders/${id}/items`)]);
    setSubmissions(s.data || []); setTenderItems(i.data || []);
  };

  const pickTender = (id) => {
    setTenderId(id);
    setOpeningDate(day(tenders.find((t) => String(t.TenderId) === id)?.EnvelopeOpeningDate) || today());
    loadTender(id);
  };

  const saveDate = async (value) => {
    setOpeningDate(value);
    await axios.put(`/api/tenders/${selectedTenderId}/opening-date`, { envelopeOpeningDate: value || null });
    setTenders((list) => list.map((t) => (String(t.TenderId) === String(selectedTenderId) ? { ...t, EnvelopeOpeningDate: value } : t)));
  };

  const makeBid = (sub, name) => {
    let x = {};
    try { x = JSON.parse(sub?.ExtrasJson || '{}'); } catch { x = {}; }
    const saved = sub?.items || [];
    const rows = saved.length
      ? saved.map((r) => ({ tenderItemId: r.TenderItemId, itemName: r.ItemName, unitType: r.UnitType, quantity: r.Quantity, unitPrice: r.UnitPrice, notes: r.Notes || '', technicalStatus: r.TechnicalStatus }))
      : tenderItems.map((r) => ({ tenderItemId: r.ItemId, itemName: r.ItemDescription, unitType: r.Unit || 'عدد', quantity: r.EstimatedQuantity || 1, unitPrice: '', notes: '' }));
    return {
      sub, name, items: rows,
      paid: sub?.InitialInsuranceAmount ?? '',
      method: sub?.GuaranteePaymentMethod || 'نقداً',
      f: {
        receiptNumber: sub?.ReceiptNumber || '', receiptDate: day(sub?.ReceiptDate), checkNumber: sub?.CheckNumber || '', bankName: sub?.BankName || '', checkDate: day(sub?.CheckDate),
        guaranteeLetterNo: sub?.GuaranteeLetterNo || '', guaranteeLetterIssueDate: day(sub?.GuaranteeLetterIssueDate), guaranteeLetterExpiryDate: day(sub?.GuaranteeLetterExpiryDate), deductionNoteDate: day(sub?.DeductionNoteDate),
      },
      x: { docs: {}, samples: [], ...x },
    };
  };

  const select = (b) => { setBid(b); setOpened(false); };
  const setF = (k, v) => setBid((b) => ({ ...b, f: { ...b.f, [k]: v } }));
  const setX = (k, v) => setBid((b) => ({ ...b, x: { ...b.x, [k]: v } }));
  const setDoc = (k, patch) => setBid((b) => ({ ...b, x: { ...b.x, docs: { ...b.x.docs, [k]: { ...b.x.docs[k], ...patch } } } }));
  const setRow = (list, i, k, v) => list.map((r, j) => (j === i ? { ...r, [k]: v } : r));
  const F2 = (label, key, type = 'text') => <F label={label} type={type} value={bid.f[key]} onChange={(e) => setF(key, e.target.value)} />;
  const X = (label, key, type = 'text') => <F label={label} type={type} value={bid.x[key] || ''} onChange={(e) => setX(key, e.target.value)} />;

  const balance = bid ? accounts[bid.name] || 0 : 0;
  // الخصم المحفوظ قبل كده على نفس العطاء يتحسب من المتاح
  const available = balance + (bid?.sub?.GuaranteePaymentMethod === METHODS[3] ? Number(bid.sub.InitialInsuranceAmount) : 0);
  const diff = Number(bid?.paid || 0) - required;
  const party = bid && parties.find((p) => p.CompanyName === bid.name);

  const save = async () => {
    if (bid.method === METHODS[3] && Number(bid.paid || 0) > available) return showError('لا يمكن إتمام الخصم: المبلغ المطلوب خصمه أكبر من رصيد حساب المورد.', 'رصيد غير كافٍ');
    try {
      const { data: link } = await axios.post('/api/party-link', { companyName: bid.name, vendorType: party?.type });
      const d = bid.x.docs;
      const payload = {
        tenderId: selectedTenderId, vendorId: link.VendorId,
        initialInsuranceAmount: Number(bid.paid || 0), guaranteePaymentMethod: bid.method, ...bid.f,
        ...Object.fromEntries(DOCS.map(([k]) => [k, !!d[k]?.on])),
        hasCommercialRegister: !!bid.x.crNo, commercialRegisterNo: bid.x.crNo, commercialRegisterValidUntil: bid.x.crUntil,
        hasTaxCard: !!bid.x.taxNo, taxCardNo: bid.x.taxNo, taxCardValidUntil: bid.x.taxUntil,
        hasFederationCert: isContract && !!party?.branch, federationGrade: party?.grade,
        sampleSubmitted: !!bid.x.hasSample,
        technicalStatus: bid.sub?.TechnicalStatus || 'مقبول أساسي', technicalScore: bid.sub?.TechnicalScore ?? 100,
        envelopeStage: 'مكتمل', financialEnvelopeOpened: !isTwoEnvelopes || bid.items.some((r) => Number(r.unitPrice) > 0),
        items: bid.items, extras: bid.x,
      };
      if (bid.sub) await axios.put(`/api/submissions/${bid.sub.SubmissionId}`, payload);
      else await axios.post('/api/submissions', payload);
      await axios.put(`/api/tenders/${selectedTenderId}/opening-date`, { envelopeOpeningDate: openingDate });
      await loadAccounts(); setNewName(''); await loadTender(selectedTenderId);
      showSuccess('تم حفظ بيانات العطاء بنجاح.');
    } catch (e) { showError(e, 'تعذر حفظ العطاء'); }
  };

  const cards = [...submissions.map((s) => ({ key: s.SubmissionId, name: s.CompanyName, sub: s })), ...(newName ? [{ key: 'new', name: newName }] : [])];

  const technical = bid && (
    <section className={box}>
      <h3 className="font-extrabold text-sm">المظروف الفني</h3>
      {isContract && (
        <div className="grid grid-cols-3 gap-2">
          <F label="مقيد بالاتحاد المصري للتشييد والبناء" readOnly value={party?.branch ? 'نعم' : 'لا'} />
          <F label="الشعبة" readOnly value={party?.branch || '—'} />
          <F label="الفئة" readOnly value={party?.branch ? party?.grade : '—'} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">{X('رقم السجل التجاري', 'crNo')}{X('تاريخ الإصدار', 'crIssue', 'date')}{X('ساري حتى', 'crUntil', 'date')}</div>
      <div className="grid grid-cols-2 gap-2">{X('رقم البطاقة الضريبية', 'taxNo')}{X('سارية حتى', 'taxUntil', 'date')}</div>
      <div className="grid grid-cols-1 gap-y-1.5">
        {DOCS.map(([k, label]) => {
          const d = bid.x.docs[k] || {};
          const btn = (active) => `inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-bold ${active ? 'bg-sky-100 border-sky-400 text-sky-700' : 'text-slate-500 hover:bg-slate-50'}`;
          return (
            <div key={k} className="flex items-center gap-4 py-1.5 border-b border-slate-100">
              <label className="flex items-center gap-2 flex-1 min-w-0 font-bold text-slate-700"><input type="checkbox" checked={!!d.on} onChange={(ev) => setDoc(k, { on: ev.target.checked })} />{label}</label>
              <button type="button" onClick={() => setPopup({ key: k, type: 'note', label })} className={btn(d.note) + ' w-20 justify-center'}><StickyNote className="w-3 h-3" />ملاحظة</button>
              <button type="button" onClick={() => setPopup({ key: k, type: 'file', label })} className={btn(d.file) + ' w-20 justify-center'}><Paperclip className="w-3 h-3" />ملف</button>
            </div>
          );
        })}
      </div>
      {!isContract && (
        <>
          <label className="flex items-center gap-2 font-bold"><input type="checkbox" checked={!!bid.x.hasSample}
            onChange={(e) => setBid({ ...bid, x: { ...bid.x, hasSample: e.target.checked, samples: bid.x.samples.length ? bid.x.samples : [{}] } })} />عينة</label>
          {bid.x.hasSample && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead><tr>{['المورد', 'العملية', 'البند', 'رقم العينة', 'تاريخ الاستلام', 'ملاحظات'].map((h) => <th key={h} className={td}>{h}</th>)}</tr></thead>
                <tbody>{bid.x.samples.map((r, i) => (
                  <tr key={i}>
                    <td className={td}>{bid.name}</td><td className={td}>{opName(selectedTender)}</td>
                    {[['item', 'text'], ['no', 'text'], ['date', 'date'], ['notes', 'text']].map(([k, type]) => (
                      <td key={k} className={td}><input type={type} className={inp} value={r[k] || ''} onChange={(e) => setX('samples', setRow(bid.x.samples, i, k, e.target.value))} /></td>
                    ))}
                  </tr>
                ))}</tbody>
              </table>
              <button type="button" onClick={() => setX('samples', [...bid.x.samples, {}])} className="text-sky-700 font-bold mt-1">+ عينة</button>
            </div>
          )}
        </>
      )}
    </section>
  );

  const financial = bid && (
    <section className={box}>
      <h3 className="font-extrabold text-sm">المظروف المالي</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead><tr>{['اسم البند', 'الوحدة', 'سعر الوحدة', 'الكمية', 'الإجمالي', 'ملاحظات'].map((h) => <th key={h} className={td}>{h}</th>)}</tr></thead>
          <tbody>{bid.items.map((r, i) => {
            const cell = (k, type) => <input type={type} className={inp} value={r[k] ?? ''} onChange={(e) => setBid({ ...bid, items: setRow(bid.items, i, k, e.target.value) })} />;
            return (
              <tr key={i}>
                <td className={td}>{cell('itemName', 'text')}</td>
                <td className={td}><select className={inp} value={r.unitType} onChange={(e) => setBid({ ...bid, items: setRow(bid.items, i, 'unitType', e.target.value) })}>
                  {[...new Set([r.unitType, ...UNITS])].map((u) => <option key={u}>{u}</option>)}</select></td>
                <td className={td}>{cell('unitPrice', 'number')}</td><td className={td}>{cell('quantity', 'number')}</td>
                <td className={td + ' font-bold'}>{num(r.quantity * r.unitPrice)}</td><td className={td}>{cell('notes', 'text')}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <div className="flex justify-between font-bold">
        <button type="button" onClick={() => setBid({ ...bid, items: [...bid.items, { itemName: '', unitType: 'عدد', quantity: 1, unitPrice: '', notes: '' }] })} className="text-sky-700">+ بند</button>
        <span>إجمالي العطاء: {num(bid.items.reduce((s, r) => s + r.quantity * r.unitPrice, 0))} ج.م</span>
      </div>
    </section>
  );

  return (
    <div className="space-y-5 text-xs" dir="rtl">
      <div className="flex justify-between items-center border-b pb-3">
        <h2 className="text-xl font-bold text-slate-800">فض المظاريف</h2>
        {selectedTender && <button onClick={() => setShowMinutesModal(true)} className="bg-slate-800 text-white font-bold rounded-xl px-4 py-2">محضر فتح المظاريف</button>}
      </div>

      <div className={box + ' overflow-x-auto'}>
        <h3 className="font-extrabold text-sm">العمليات المحولة من الطرح</h3>
        <table className="w-full border-collapse text-right">
          <thead className="bg-slate-100"><tr>{['رقم العملية', 'اسم العملية', 'الجهة الطالبة', 'نوع الطرح', 'تاريخ التحويل'].map((h) => <th key={h} className={td}>{h}</th>)}</tr></thead>
          <tbody>{tenders.map((t) => (
            <tr key={t.TenderId}>
              <td className={td}>{t.TenderNumber}</td><td className={td}>{opName(t)}</td><td className={td}>{t.RequestingDepartment || '—'}</td>
              <td className={td}>{two(t) ? 'مظروفين' : 'مظروف واحد'}</td><td className={td}>{day(t.TransferredAt || t.CreatedAt) || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      <div className={box}>
        <select className={inp + ' font-bold'} value={selectedTenderId} onChange={(e) => pickTender(e.target.value)}>
          <option value="">اختر العملية</option>
          {tenders.map((t) => <option key={t.TenderId} value={t.TenderId}>{t.TenderNumber} — {opName(t)}</option>)}
        </select>
        {selectedTender && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {[['رقم العملية', selectedTender.TenderNumber], ['اسم العملية', opName(selectedTender)], ['الجهة الطالبة', selectedTender.RequestingDepartment], ['نوع الطرح', isTwoEnvelopes ? 'مظروفين' : 'مظروف واحد'], ['تاريخ التحويل', day(selectedTender.TransferredAt || selectedTender.CreatedAt)], ['التأمين الابتدائي المطلوب', num(required)], ['بنود الكراسة', tenderItems.length]].map(([l, v]) => <F key={l} label={l} readOnly value={v || '—'} />)}
            <F label="تاريخ جلسة فض المظاريف" type="date" value={openingDate} onChange={(e) => saveDate(e.target.value)} />
            <div className="col-span-full"><b>ملاحظات شاشة الطرح: </b>{selectedTender.TechnicalCriteriaNotes || selectedTender.AdDetails || '—'}</div>
          </div>
        )}
      </div>

      {selectedTender && (
        <div className={box}>
          <div className="flex flex-wrap justify-between gap-2 items-center">
            <b className="text-sm">عدد المظاريف والعطاءات المقدمة: {cards.length}</b>
            <select className={inp + ' !w-72'} value={newName} onChange={(e) => { setNewName(e.target.value); if (e.target.value) select(makeBid(null, e.target.value)); else setBid(null); }}>
              <option value="">+ إضافة عطاء (اختر الشركة / المورد)</option>
              {parties.filter((p) => (isContract ? p.type === 'مقاول' : p.type === 'مورد') && !submissions.some((s) => s.CompanyName === p.CompanyName)).map((p) => (
                <option key={p.type + (p.VendorId || p.ContractorId)} value={p.CompanyName} disabled={p.Status === 'RED'}>{p.CompanyName}{p.Status === 'RED' ? ' (مشطوب)' : ''}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {cards.map((c, i) => {
              const on = bid && bid.name === c.name;
              return (
                <div key={c.key} onClick={() => !on && select(makeBid(c.sub, c.name))} className={`cursor-pointer border-2 rounded-2xl p-4 flex items-center gap-4 ${on ? 'border-blue-900 shadow-lg shadow-blue-900/30 bg-blue-50/40' : 'border-slate-300'}`}>
                  <div className="text-center font-extrabold text-lg"><div className="border-b-2 border-slate-700 px-2">{i + 1}</div><div>{cards.length}</div></div>
                  <div className="flex-1 font-bold text-sm">{c.name}</div>
                  <button type="button" onClick={(e) => { e.stopPropagation(); if (!on) setBid(makeBid(c.sub, c.name)); setOpened(true); }} className="bg-slate-800 text-white rounded-lg px-3 py-1.5 font-bold">فض المظروف</button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {bid && opened && (
        <div className="space-y-4">
          <div className={box}>
            <b className="text-sm">صاحب العطاء: {bid.name}</b>
            <div className="grid grid-cols-3 gap-2">
              <F label="التأمين المطلوب" readOnly value={required} />
              <F label="المبلغ المدفوع" type="number" value={bid.paid} onChange={(e) => setBid({ ...bid, paid: e.target.value })} />
              <label className="block font-bold text-slate-600">الفرق (ناقص / زيادة)
                <input readOnly dir="ltr" className={`${inp} font-bold ${diff < 0 ? '!text-rose-600' : '!text-emerald-600'}`} value={diff > 0 ? `+${diff}` : diff} />
              </label>
            </div>
            <label className="block font-bold text-slate-600">طريقة سداد التأمين
              <select className={inp} value={bid.method} onChange={(e) => setBid({ ...bid, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select>
            </label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {bid.method === METHODS[0] && <>{F2('رقم الإيصال', 'receiptNumber')}{F2('تاريخ الإيصال', 'receiptDate', 'date')}</>}
              {bid.method === METHODS[1] && <>{F2('رقم الشيك', 'checkNumber')}{F2('البنك', 'bankName')}<F label="تاريخ إصدار الشيك" type="date" value={bid.x.checkIssueDate || ''} onChange={(e) => setX('checkIssueDate', e.target.value)} />{F2('تاريخ الاستحقاق', 'checkDate', 'date')}</>}
              {bid.method === METHODS[2] && <>{F2('رقم الخطاب', 'guaranteeLetterNo')}{F2('البنك المصدر', 'bankName')}{F2('تاريخ إصدار الخطاب', 'guaranteeLetterIssueDate', 'date')}{F2('تاريخ انتهاء السريان', 'guaranteeLetterExpiryDate', 'date')}</>}
              {bid.method === METHODS[3] && <>
                <F label="حسابه في الشركة" readOnly value={balance} />
                <F label="المبلغ المخصوم" type="number" value={bid.paid} onChange={(e) => setBid({ ...bid, paid: e.target.value })}
                  onBlur={() => { if (Number(bid.paid) > available) { showError('لا يمكن إتمام الخصم: المبلغ المطلوب خصمه أكبر من رصيد حساب المورد.', 'رصيد غير كافٍ'); setBid({ ...bid, paid: '' }); } }} />
                {F2('تاريخ المذكرة', 'deductionNoteDate', 'date')}
              </>}
            </div>
          </div>
          <div className={isTwoEnvelopes ? 'grid xl:grid-cols-2 gap-4 items-start' : 'max-w-4xl mx-auto space-y-4'}>
            {isTwoEnvelopes ? <>{technical}{financial}</> : <section className={box}>{technical}{financial}</section>}
          </div>
          <button onClick={save} className="bg-sky-600 text-white font-bold rounded-xl px-8 py-2.5">حفظ</button>
        </div>
      )}

      {submissions.length > 0 && (() => {
        const names = [...new Set(submissions.flatMap((s) => s.items.map((r) => r.ItemName)))];
        return (
          <>
          <div className={box + ' overflow-x-auto'}>
            <table className="w-full border-collapse">
              <tbody>
                <tr>{['رقم العملية', 'اسم العملية', 'عدد العطاءات', 'عدد البنود'].map((h) => <th key={h} className={td}>{h}</th>)}</tr>
                <tr>{[selectedTender.TenderNumber, opName(selectedTender), submissions.length, names.length].map((v, i) => <td key={i} className={td + ' text-center'}>{v}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <div className="h-3 bg-slate-300 rounded-full my-8" />
          <div className={box + ' overflow-x-auto'}>
            <div className="text-center"><h3 className="font-extrabold text-base">{opName(selectedTender)}</h3><p>تاريخ فض المظاريف: {openingDate}</p></div>
            <table className="w-full border-collapse text-center">
              <thead className="bg-slate-100">
                <tr>
                  {['البنود', 'الوحدة', 'الكمية'].map((h) => <th key={h} rowSpan={2} className={td}>{h}</th>)}
                  {submissions.map((s, i) => <th key={s.SubmissionId} colSpan={3} className={td}>عطاء {i + 1}: {s.CompanyName}</th>)}
                </tr>
                <tr>{submissions.map((s) => ['سعر الوحدة', 'الإجمالي', 'ملاحظات'].map((h) => <th key={s.SubmissionId + h} className={td}>{h}</th>))}</tr>
              </thead>
              <tbody>{names.map((n) => {
                const first = submissions.flatMap((s) => s.items).find((r) => r.ItemName === n);
                return (
                  <tr key={n}>
                    <td className={td}>{n}</td><td className={td}>{first.UnitType}</td><td className={td}>{num(first.Quantity)}</td>
                    {submissions.map((s) => {
                      const r = s.items.find((x) => x.ItemName === n);
                      return <React.Fragment key={s.SubmissionId}><td className={td}>{r ? num(r.UnitPrice) : '—'}</td><td className={td}>{r ? num(r.TotalPrice) : '—'}</td><td className={td}>{r?.Notes || ''}</td></React.Fragment>;
                    })}
                  </tr>
                );
              })}</tbody>
              <tfoot><tr className="font-bold"><td colSpan={3} className={td}>الإجمالي</td>{submissions.map((s) => <td key={s.SubmissionId} colSpan={3} className={td}>{num(s.FinancialTotalAmount)}</td>)}</tr></tfoot>
            </table>
          </div>
          </>
        );
      })()}

      <DialogHost />
      {popup && bid && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className={box + ' w-full max-w-md'}>
            <b>{popup.label}</b>
            {popup.type === 'note'
              ? <textarea rows={5} className={inp} value={bid.x.docs[popup.key]?.note || ''} onChange={(e) => setDoc(popup.key, { note: e.target.value })} />
              : <input type="file" accept="image/*,.pdf,.doc,.docx" onChange={(e) => {
                  const file = e.target.files[0];
                  if (!file) return;
                  if (file.size > 3 * 1024 * 1024) return showError('حجم الملف يتجاوز الحد المسموح به (3 ميجابايت). يرجى اختيار ملف أصغر.', 'ملف كبير الحجم');
                  const reader = new FileReader();
                  reader.onload = () => setDoc(popup.key, { file: reader.result, fileName: file.name });
                  reader.readAsDataURL(file);
                }} />}
            {popup.type === 'file' && bid.x.docs[popup.key]?.file && <a className="text-sky-700 underline block" download={bid.x.docs[popup.key].fileName} href={bid.x.docs[popup.key].file}>{bid.x.docs[popup.key].fileName}</a>}
            <button onClick={() => setPopup(null)} className="bg-sky-600 text-white rounded-lg px-5 py-1.5 font-bold">تم</button>
          </div>
        </div>
      )}

      {/* Official Opening Minutes Modal (محضر فتح المظاريف الرسمي) */}
      {showMinutesModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto" dir="rtl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Printer className="w-5 h-5 text-sky-600" />
                <span>محضر جلسة لجنة فتح المظاريف الرسمية (قانون 182 لسنة 2018)</span>
              </h3>
              <button onClick={() => setShowMinutesModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Document Sheet */}
            <div className="border border-slate-300 rounded-xl p-8 bg-white space-y-6 text-slate-800 text-xs leading-relaxed font-sans shadow-sm print:border-none print:shadow-none">
              
              {/* Official Letterhead */}
              <div className="flex items-center justify-between border-b-2 border-slate-800 pb-4">
                <div className="space-y-1">
                  <div className="font-extrabold text-sm">وزارة الإسكان والمرافق والمجتمعات العمرانية</div>
                  <div className="font-bold text-xs">الشركة القابضة لمياه الشرب والصرف الصحي</div>
                  <div className="font-bold text-xs text-sky-900">شركة الصرف الصحي بالإسكندرية (ش.م.ت.م)</div>
                  <div className="text-[11px] text-slate-600">الإدارة العامة للعقود والمشتريات</div>
                </div>
                <div className="text-left space-y-1">
                  <div className="font-bold">رقم العملية: <span className="font-mono">{selectedTender?.TenderNumber}</span></div>
                  <div>تاريخ الجلسة: <span className="font-mono">{selectedTender?.EnvelopeOpeningDate ? new Date(selectedTender.EnvelopeOpeningDate).toLocaleDateString('ar-EG') : '---'}</span></div>
                  <div>نظام الطرح: <span className="font-bold">{isTwoEnvelopes ? 'مظروفين (فني ومالي)' : 'مظروف واحد'}</span></div>
                </div>
              </div>

              {/* Title */}
              <div className="text-center space-y-1 my-4">
                <h2 className="text-base font-extrabold underline decoration-2 underline-offset-4">
                  محضر جلسة فتح المظاريف {isTwoEnvelopes ? (sessionPhase === 'financial' ? 'المالية' : 'الفنية') : 'الفنية والمالية'}
                </h2>
                <p className="text-xs text-slate-600">
                  عن عملية: <span className="font-bold">{selectedTender?.OperationName || selectedTender?.TenderName}</span>
                </p>
              </div>

              {/* Legal Text */}
              <p>
                إنه في يوم الموفق انعقدت لجنة فتح المظاريف المشكلة بالقرار الإداري رقم (....) الصادر من السلطة المختصة، برئاسة السيد/ رئيس اللجنة وعضوية الأعضاء الفني والمالي والقانوني، وقامت اللجنة بفحص وتفريغ العطاءات المقدمة لعملية ({selectedTender?.OperationName}) وفقاً لأحكام قانون تنظيم التعاقدات العامة رقم 182 لسنة 2018 ولائحته التنفيذية، وبيانها كالتالي:
              </p>

              {/* Submissions Table in Minutes */}
              <table className="w-full text-right border-collapse border border-slate-300 text-[11px]">
                <thead className="bg-slate-100 font-bold">
                  <tr>
                    <th className="border border-slate-300 p-2 text-center">رقم العطاء</th>
                    <th className="border border-slate-300 p-2">اسم الشركة المتقدمة</th>
                    <th className="border border-slate-300 p-2">التأمين الابتدائي وطريقة سداده</th>
                    <th className="border border-slate-300 p-2">استيفاء المستندات الفنية</th>
                    {(!isTwoEnvelopes || sessionPhase === 'financial') && (
                      <th className="border border-slate-300 p-2">إجمالي القيمة المالية للعطاء</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {submissions.map((sub, i) => (
                    <tr key={i}>
                      <td className="border border-slate-300 p-2 text-center font-mono font-bold">{`${i + 1}/${submissions.length}`}</td>
                      <td className="border border-slate-300 p-2 font-bold">{sub.CompanyName}</td>
                      <td className="border border-slate-300 p-2 font-mono">{sub.InitialInsuranceAmount?.toLocaleString()} ج.م ({sub.GuaranteePaymentMethod})</td>
                      <td className="border border-slate-300 p-2">
                        {sub.HasTaxCard && sub.HasCommercialRegister ? 'مستوفى السجل والبطاقة والتأمين' : 'غير مستوفى'}
                      </td>
                      {(!isTwoEnvelopes || sessionPhase === 'financial') && (
                        <td className="border border-slate-300 p-2 font-mono font-bold text-emerald-900">
                          {sub.FinancialTotalAmount?.toLocaleString()} ج.م
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Committee Signatures */}
              <div className="pt-8 grid grid-cols-4 gap-4 text-center text-xs font-bold border-t mt-8">
                <div>
                  <div>عضو اللجنة الفني</div>
                  <div className="mt-8">........................</div>
                </div>
                <div>
                  <div>عضو اللجنة المالي</div>
                  <div className="mt-8">........................</div>
                </div>
                <div>
                  <div>عضو اللجنة القانوني</div>
                  <div className="mt-8">........................</div>
                </div>
                <div>
                  <div>رئيس لجنة فتح المظاريف</div>
                  <div className="mt-8">........................</div>
                </div>
              </div>

            </div>

            <div className="flex justify-end gap-3 pt-3 border-t">
              <button
                onClick={() => window.print()}
                className="px-6 py-2.5 bg-slate-900 text-white font-bold rounded-xl text-xs flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة المحضر</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}