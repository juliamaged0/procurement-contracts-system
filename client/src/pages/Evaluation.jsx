import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { Printer, Save, RotateCcw, Plus, FileText, CheckCircle2 } from 'lucide-react';
import EvaluationReports from '../components/EvaluationReports';

const DEFAULT_SUPPLY_STATUSES = [
  'مقبول',
  'مقبول أساسي',
  'مقبول مرادف',
  'مقبول مرادف 1',
  'مقبول مرادف 2',
  'مقبول مرادف 3',
  'مرفوض بلد منشأ',
  'مرفوض فنيا لعدم التوافق مع أعمال الصرف الصحي',
  'مرفوض فنيا لعدم إثبات كفاءة سابقا',
  'مرفوض مخالف لكراسة الشروط و المواصفات'
];

const CONTRACT_ACCEPTANCE_OPTIONS = [
  'مقبول',
  'مقبول مرادف',
  'مقبول أساسي',
  'مقبول مرادف 1',
  'مرفوض فنيا'
];

const isAcceptedText = (val) => typeof val === 'string' && val.startsWith('مقبول');
const isRejectedText = (val) => typeof val === 'string' && val.includes('مرفوض');
const isDecided = (val) => isAcceptedText(val) || isRejectedText(val);

export default function Evaluation() {
  const [tenders, setTenders] = useState([]);
  const [selectedTenderId, setSelectedTenderId] = useState('');
  const [submissions, setSubmissions] = useState([]);
  const [tenderItems, setTenderItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  // Main tabs: 'technical' | 'financial' | 'reports'
  const [activeTab, setActiveTab] = useState('technical');

  // Selected bid for technical inspection
  const [activeBidId, setActiveBidId] = useState(null);

  // Custom supply rejection reasons (editable & saved in DB)
  const [customReasons, setCustomReasons] = useState([]);
  const [newReasonText, setNewReasonText] = useState('');

  // Cancelled supply item IDs selected by user to return to NeedsRequests
  const [cancelledSupplyItemIds, setCancelledSupplyItemIds] = useState([]);
  const [cancelReason, setCancelReason] = useState('');

  // Split awarding map: { [tenderItemId]: submissionId }
  const [itemAwards, setItemAwards] = useState({});

  // Final decision state
  const [winnerSubmissionId, setWinnerSubmissionId] = useState('');
  const [committeeRecommendation, setCommitteeRecommendation] = useState('');
  const [committeeChair, setCommitteeChair] = useState('');
  const [committeeMembers, setCommitteeMembers] = useState('');

  // Practice mode (ممارسات)
  const [practiceEnabled, setPracticeEnabled] = useState(false);
  const [practiceDate, setPracticeDate] = useState('');

  useEffect(() => {
    fetchTenders();
  }, []);

  useEffect(() => {
    if (selectedTenderId) {
      loadTenderDetails(selectedTenderId);
    }
  }, [selectedTenderId]);

  const fetchTenders = async () => {
    try {
      setLoading(true);
      const res = await axios.get('/api/tenders');
      const list = res.data || [];
      setTenders(list);
      if (list.length > 0 && !selectedTenderId) {
        setSelectedTenderId(String(list[0].TenderId));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadTenderDetails = async (tenderId) => {
    try {
      setLoading(true);
      setStatusMessage('');
      const [sRes, iRes] = await Promise.all([
        axios.get(`/api/tenders/${tenderId}/submissions`),
        axios.get(`/api/tenders/${tenderId}/items`)
      ]);

      const subs = sRes.data || [];
      const items = iRes.data || [];
      setSubmissions(subs);
      setTenderItems(items);
      setCancelledSupplyItemIds([]);

      const currentTender = tenders.find(t => String(t.TenderId) === String(tenderId));
      setCommitteeRecommendation(currentTender?.CommitteeRecommendation || '');
      setWinnerSubmissionId(currentTender?.WinnerSubmissionId ? String(currentTender.WinnerSubmissionId) : '');
      setCommitteeChair(currentTender?.TechnicalCommitteeChair || '');
      setCommitteeMembers(currentTender?.TechnicalCommitteeMembers || '');
      setPracticeDate(currentTender?.PracticeDate ? String(currentTender.PracticeDate).slice(0, 10) : '');

      const isPracticeTender = (currentTender?.TenderMethod || '').includes('ممارسة');
      setPracticeEnabled(Boolean(currentTender?.PracticeApplied) || isPracticeTender);

      // Parse custom rejection reasons
      let parsedReasons = [];
      if (currentTender?.CustomRejectionReasons) {
        try {
          parsedReasons = typeof currentTender.CustomRejectionReasons === 'string'
            ? JSON.parse(currentTender.CustomRejectionReasons)
            : currentTender.CustomRejectionReasons;
        } catch {
          parsedReasons = [];
        }
      }
      setCustomReasons(Array.isArray(parsedReasons) ? parsedReasons : []);

      // Load existing split item awards
      const awardsMap = {};
      items.forEach(it => {
        if (it.AwardedSubmissionId) {
          awardsMap[it.ItemId] = String(it.AwardedSubmissionId);
        }
      });
      setItemAwards(awardsMap);

      setActiveBidId(subs.length > 0 ? subs[0].SubmissionId : null);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Tenders completed from التفريغ (have submissions or opening session recorded)
  const completedFromOpeningTenders = useMemo(() => {
    return tenders.filter(t => (parseInt(t.SubmissionsCount || 0, 10) > 0) || t.OpeningSessionType === 'مكتمل' || t.OpeningSessionType === 'مالي');
  }, [tenders]);

  const selectedTender = tenders.find(t => String(t.TenderId) === String(selectedTenderId));
  // Normalize OperationType safely (handles string or array from node-mssql duplicate alias)
  const rawOpVal = Array.isArray(selectedTender?.OperationType)
    ? selectedTender.OperationType.find(Boolean)
    : selectedTender?.OperationType;
  const rawOpType = String(rawOpVal || 'توريدات').trim();
  const opType = rawOpType.includes('توريدات')
    ? 'توريدات'
    : rawOpType.includes('تعاقدات')
    ? 'تعاقدات'
    : rawOpType.includes('مقاولات')
    ? 'مقاولات'
    : rawOpType.includes('مزادات')
    ? 'مزادات'
    : rawOpType;
  const isSupplies = opType === 'توريدات';
  const isContracts = !isSupplies;
  const isPointSystem =
    selectedTender?.TechnicalEvaluationMethod === 'نظام نقاط' ||
    selectedTender?.TechnicalEvaluationMethod === 'نظام النقاط';
  const isPracticeMethod = (selectedTender?.TenderMethod || '').includes('ممارسة');
  const allowSplit = Boolean(
    selectedTender?.AllowSplitAwarding === true ||
    selectedTender?.AllowSplitAwarding === 1 ||
    selectedTender?.AllowSplitAwarding === '1' ||
    selectedTender?.AllowSplitAwarding === 'true'
  );
  const totalEvalScore = parseFloat(selectedTender?.TotalEvaluationScore) || 100;
  const minPassingScore = parseFloat(selectedTender?.MinPassingScore) || 70;

  const activeBid = submissions.find(s => s.SubmissionId === activeBidId);

  // Supply dropdown options including user-added custom reasons
  const allSupplyStatusOptions = useMemo(() => {
    const merged = [...DEFAULT_SUPPLY_STATUSES];
    customReasons.forEach(r => {
      if (r && !merged.includes(r)) merged.push(r);
    });
    return merged;
  }, [customReasons]);

  const handleAddCustomReason = async () => {
    const trimmed = newReasonText.trim();
    if (!trimmed) {
      setStatusMessage('اكتب السبب أولاً ثم اضغط إضافة.');
      return;
    }
    if (allSupplyStatusOptions.includes(trimmed)) {
      setStatusMessage(`السبب "${trimmed}" موجود بالفعل في قائمة القبول الفني.`);
      setNewReasonText('');
      return;
    }
    const nextList = [...customReasons, trimmed];
    setCustomReasons(nextList);
    setNewReasonText('');
    setStatusMessage(`تم إضافة السبب "${trimmed}" وأصبح متاحاً في قائمة القبول الفني.`);
    if (selectedTenderId) {
      try {
        await axios.put(`/api/tenders/${selectedTenderId}/custom-reasons`, { reasons: nextList });
      } catch (e) {
        console.error('Failed to persist custom reason:', e);
      }
    }
  };

  const handleRemoveCustomReason = async (reason) => {
    const nextList = customReasons.filter(r => r !== reason);
    setCustomReasons(nextList);
    if (selectedTenderId) {
      try {
        await axios.put(`/api/tenders/${selectedTenderId}/custom-reasons`, { reasons: nextList });
      } catch (e) {
        console.error('Failed to remove custom reason:', e);
      }
    }
  };

  // Estimated Cost Table total (المقايسة التثمينية)
  const estimatedCostTotal = useMemo(() => {
    return tenderItems
      .filter(it => !it.IsCancelled)
      .reduce((sum, it) => sum + (parseFloat(it.EstimatedUnitPrice) || 0) * (parseFloat(it.EstimatedQuantity) || 0), 0);
  }, [tenderItems]);

  const handleEstimatedPriceChange = (itemId, unitPriceVal) => {
    setTenderItems(prev => prev.map(it => {
      if (it.ItemId === itemId) {
        return { ...it, EstimatedUnitPrice: unitPriceVal };
      }
      return it;
    }));
  };

  const handleSaveEstimatedCost = async () => {
    if (!selectedTenderId) return;
    try {
      setSaving(true);
      const res = await axios.put(`/api/tenders/${selectedTenderId}/estimated-items`, {
        items: tenderItems.map(it => ({
          itemId: it.ItemId,
          estimatedUnitPrice: parseFloat(it.EstimatedUnitPrice) || 0,
          estimatedQuantity: parseFloat(it.EstimatedQuantity) || 0,
          IsCancelled: it.IsCancelled
        }))
      });
      setTenders(prev => prev.map(t => String(t.TenderId) === String(selectedTenderId) ? { ...t, EstimatedValue: res.data.totalEstimated } : t));
      setStatusMessage(`تم حفظ المقايسة التثمينية بإجمالي ${Number(res.data.totalEstimated || 0).toLocaleString()} ج.م`);
    } catch (err) {
      alert('خطأ أثناء حفظ المقايسة التثمينية: ' + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  // Helper: compute supply acceptance summary for a bid
  // ONLY reads explicit TechnicalStatus (never falls back to legacy default TechnicalEvaluation = 'مقبول أساسي')
  const getSupplyAcceptanceSummary = (sub) => {
    const items = (sub?.items || []).filter(it => !it.IsCancelled);
    const total = items.length;
    if (total === 0) return { accepted: 0, rejected: 0, undecided: 0, total: 0, percent: 0 };
    const accepted = items.filter(it => isAcceptedText(it.TechnicalStatus)).length;
    const rejected = items.filter(it => isRejectedText(it.TechnicalStatus)).length;
    const undecided = total - accepted - rejected;
    const percent = Math.round((accepted / total) * 1000) / 10;
    return { accepted, rejected, undecided, total, percent };
  };

  // Update supply item technical acceptance
  const handleSupplyItemStatusChange = (submissionId, bidItemId, newStatus) => {
    setSubmissions(prev => prev.map(s => {
      if (s.SubmissionId !== submissionId) return s;
      const updatedItems = (s.items || []).map(it => {
        if (it.BidItemId === bidItemId) {
          return {
            ...it,
            TechnicalStatus: newStatus,
            TechnicalEvaluation: newStatus,
            RejectionReason: isRejectedText(newStatus) ? newStatus : ''
          };
        }
        return it;
      });
      const activeItems = updatedItems.filter(it => !it.IsCancelled);
      const acceptedCount = activeItems.filter(it => isAcceptedText(it.TechnicalStatus)).length;
      const rejectedCount = activeItems.filter(it => isRejectedText(it.TechnicalStatus)).length;
      const undecidedCount = activeItems.length - acceptedCount - rejectedCount;

      // Only decide overall status when ALL active items have been explicitly evaluated
      let overallStatus = 'تحت التقييم';
      if (activeItems.length > 0 && undecidedCount === 0) {
        if (acceptedCount > 0 && rejectedCount === 0) overallStatus = 'مقبول';
        else if (acceptedCount > 0 && rejectedCount > 0) overallStatus = 'مقبول جزئيا';
        else if (rejectedCount > 0 && acceptedCount === 0) overallStatus = 'مرفوض فنيا';
      }

      const pct = activeItems.length > 0 ? Math.round((acceptedCount / activeItems.length) * 1000) / 10 : 0;
      return {
        ...s,
        items: updatedItems,
        TechnicalStatus: overallStatus,
        AcceptedItemsCount: acceptedCount,
        TotalItemsCount: activeItems.length,
        TechnicalAcceptancePercent: pct
      };
    }));
  };

  const handleBidItemFieldChange = (submissionId, bidItemId, field, value) => {
    setSubmissions(prev => prev.map(s => {
      if (s.SubmissionId !== submissionId) return s;
      const updatedItems = (s.items || []).map(it => {
        if (it.BidItemId === bidItemId) {
          const next = { ...it, [field]: value };
          if (field === 'PracticeUnitPrice') {
            const qty = parseFloat(it.Quantity || 0);
            next.PracticeTotalPrice = value === '' ? null : Math.round((parseFloat(value) || 0) * qty * 100) / 100;
          }
          return next;
        }
        return it;
      });

      if (field === 'PracticeUnitPrice') {
        const hasAnyPractice = updatedItems.some(it => it.PracticeUnitPrice !== null && it.PracticeUnitPrice !== undefined && it.PracticeUnitPrice !== '');
        const pTotal = hasAnyPractice
          ? updatedItems.reduce((sum, it) => {
              const unit = it.PracticeUnitPrice !== null && it.PracticeUnitPrice !== undefined && it.PracticeUnitPrice !== ''
                ? parseFloat(it.PracticeUnitPrice) || 0
                : parseFloat(it.UnitPrice ?? it.QuotedUnitPrice) || 0;
              return sum + unit * (parseFloat(it.Quantity) || 0);
            }, 0)
          : null;
        return { ...s, items: updatedItems, PracticeTotalAmount: pTotal !== null ? Math.round(pTotal * 100) / 100 : null };
      }

      return { ...s, items: updatedItems };
    }));
  };

  // Contracts overall acceptance change (checkbox exclusive style)
  const handleContractAcceptanceChange = (submissionId, newStatus) => {
    setSubmissions(prev => prev.map(s => {
      if (s.SubmissionId !== submissionId) return s;
      return {
        ...s,
        TechnicalStatus: s.TechnicalStatus === newStatus ? 'تحت التقييم' : newStatus
      };
    }));
  };

  // Contracts raw technical score change (auto-computes result = raw / totalEvalScore)
  const handleContractScoreChange = (submissionId, rawVal) => {
    setSubmissions(prev => prev.map(s => {
      if (s.SubmissionId !== submissionId) return s;
      const num = rawVal === '' ? '' : parseFloat(rawVal);
      const ratio = num !== '' && !isNaN(num) && totalEvalScore > 0 ? num / totalEvalScore : null;
      const pct = ratio !== null ? Math.round(ratio * 10000) / 100 : null;
      return {
        ...s,
        RawTechnicalScore: rawVal,
        TechnicalScoreResult: ratio !== null ? Math.round(ratio * 10000) / 10000 : null,
        TechnicalScore: pct
      };
    }));
  };

  // Effective financial value for a bid (uses final practice price if entered)
  const getBidEffectiveTotal = (sub) => {
    if (practiceEnabled && sub?.PracticeTotalAmount !== null && sub?.PracticeTotalAmount !== undefined && sub?.PracticeTotalAmount !== '') {
      return parseFloat(sub.PracticeTotalAmount) || 0;
    }
    return parseFloat(sub?.FinancialTotalAmount) || 0;
  };

  const getItemEffectiveUnit = (bi) => {
    if (practiceEnabled && bi?.PracticeUnitPrice !== null && bi?.PracticeUnitPrice !== undefined && bi?.PracticeUnitPrice !== '') {
      return parseFloat(bi.PracticeUnitPrice) || 0;
    }
    return parseFloat(bi?.UnitPrice ?? bi?.QuotedUnitPrice) || 0;
  };

  // Accepted & ranked bids for Financial Evaluation
  const rankedFinancialBids = useMemo(() => {
    const est = estimatedCostTotal > 0 ? estimatedCostTotal : parseFloat(selectedTender?.EstimatedValue || 0);

    const eligible = submissions.filter(s => {
      const accepted = isAcceptedText(s.TechnicalStatus);
      if (!accepted) return false;
      if (isPointSystem) {
        const raw = parseFloat(s.RawTechnicalScore ?? s.TechnicalScore ?? 0);
        const pct = totalEvalScore > 0 ? (raw / totalEvalScore) * 100 : 0;
        return pct >= minPassingScore;
      }
      return true;
    }).map(s => {
      const fin = getBidEffectiveTotal(s);
      const raw = parseFloat(s.RawTechnicalScore ?? s.TechnicalScore ?? 0);
      const techPct = totalEvalScore > 0 ? (raw / totalEvalScore) * 100 : 0;
      const finToTechRatio = raw > 0 ? fin / raw : null;
      const withinEstimate = est > 0 ? fin <= est : true;
      const diffPct = est > 0 ? Math.round(((fin - est) / est) * 1000) / 10 : 0;
      return {
        ...s,
        effectiveTotal: fin,
        rawScoreVal: raw,
        techPct,
        finToTechRatio,
        withinEstimate,
        diffPct
      };
    });

    if (isPointSystem) {
      // PDF rule: sort ASC by (Financial / Technical) ratio
      eligible.sort((a, b) => (a.finToTechRatio ?? Infinity) - (b.finToTechRatio ?? Infinity));
    } else {
      eligible.sort((a, b) => a.effectiveTotal - b.effectiveTotal);
    }

    return eligible;
  }, [submissions, isPointSystem, totalEvalScore, minPassingScore, estimatedCostTotal, selectedTender, practiceEnabled]);

  const toggleCancelSupplyItem = (itemId) => {
    setCancelledSupplyItemIds(prev =>
      prev.includes(itemId) ? prev.filter(id => id !== itemId) : [...prev, itemId]
    );
  };

  // Cancel & return to NeedsRequests
  const handleCancelAndReturn = async () => {
    if (!selectedTenderId) return;
    if (isContracts) {
      const ok = window.confirm('هل أنت متأكد من إلغاء هذه العملية بالكامل وإعادتها إلى شاشة طلب الاحتياج كمطلب بداية مرة أخرى؟');
      if (!ok) return;
      try {
        setSaving(true);
        const res = await axios.post(`/api/tenders/${selectedTenderId}/cancel-return`, {
          mode: 'whole',
          reason: cancelReason || 'إلغاء العملية من شاشة البت'
        });
        setStatusMessage(res.data.message);
        await fetchTenders();
      } catch (err) {
        alert('خطأ أثناء إلغاء العملية: ' + (err.response?.data?.error || err.message));
      } finally {
        setSaving(false);
      }
    } else {
      if (cancelledSupplyItemIds.length === 0) {
        alert('يرجى تحديد بند واحد على الأقل لإلغائه وإعادته إلى طلب الاحتياج.');
        return;
      }
      const ok = window.confirm(`هل أنت متأكد من إلغاء (${cancelledSupplyItemIds.length}) بنود وإعادتها إلى شاشة طلب الاحتياج كمطلب بداية مرة أخرى؟`);
      if (!ok) return;
      try {
        setSaving(true);
        const res = await axios.post(`/api/tenders/${selectedTenderId}/cancel-return`, {
          mode: 'items',
          itemIds: cancelledSupplyItemIds,
          reason: cancelReason || 'إلغاء بنود من شاشة البت'
        });
        setStatusMessage(res.data.message);
        await loadTenderDetails(selectedTenderId);
      } catch (err) {
        alert('خطأ أثناء إلغاء البنود: ' + (err.response?.data?.error || err.message));
      } finally {
        setSaving(false);
      }
    }
  };

  // Save evaluation (draft or final)
  const handleSaveEvaluation = async (finalize = false) => {
    if (!selectedTenderId) return;
    try {
      setSaving(true);

      const rankMap = {};
      rankedFinancialBids.forEach((b, i) => {
        rankMap[b.SubmissionId] = i + 1;
      });

      const evaluations = submissions.map(s => {
        const supplySum = getSupplyAcceptanceSummary(s);
        const raw = s.RawTechnicalScore !== undefined && s.RawTechnicalScore !== '' && s.RawTechnicalScore !== null
          ? parseFloat(s.RawTechnicalScore)
          : null;
        const resultRatio = raw !== null && totalEvalScore > 0 ? Math.round((raw / totalEvalScore) * 10000) / 10000 : s.TechnicalScoreResult;
        const fin = getBidEffectiveTotal(s);
        const ratio = raw && raw > 0 ? Math.round((fin / raw) * 10000) / 10000 : null;

        return {
          submissionId: s.SubmissionId,
          technicalStatus: s.TechnicalStatus || 'تحت التقييم',
          technicalScore: isContracts && resultRatio !== null ? Math.round(resultRatio * 10000) / 100 : (isSupplies ? supplySum.percent : s.TechnicalScore),
          rawTechnicalScore: raw,
          technicalScoreResult: resultRatio,
          financialToTechnicalRatio: ratio,
          countryOfOrigin: s.CountryOfOrigin || null,
          practiceTotalAmount: s.PracticeTotalAmount !== undefined ? s.PracticeTotalAmount : null,
          acceptedItemsCount: isSupplies ? supplySum.accepted : null,
          totalItemsCount: isSupplies ? supplySum.total : null,
          technicalAcceptancePercent: isSupplies ? supplySum.percent : null,
          rejectionReason: isRejectedText(s.TechnicalStatus) ? s.TechnicalStatus : null,
          technicalNotes: s.TechnicalNotes || null,
          financialNotes: s.FinancialNotes || null,
          financialRank: rankMap[s.SubmissionId] || null,
          finalRank: rankMap[s.SubmissionId] || null,
          items: (s.items || []).map(it => ({
            ...it,
            IsAwarded: allowSplit && isSupplies ? String(itemAwards[it.TenderItemId]) === String(s.SubmissionId) : false
          }))
        };
      });

      const awardsPayload = Object.entries(itemAwards).map(([itemId, subId]) => {
        const tItem = tenderItems.find(x => String(x.ItemId) === String(itemId));
        const sub = submissions.find(x => String(x.SubmissionId) === String(subId));
        const bi = sub?.items?.find(x => String(x.TenderItemId) === String(itemId) || x.ItemName === tItem?.ItemDescription);
        const unit = bi ? getItemEffectiveUnit(bi) : 0;
        const qty = parseFloat(tItem?.EstimatedQuantity || bi?.Quantity || 0);
        return {
          itemId: parseInt(itemId, 10),
          submissionId: parseInt(subId, 10),
          unitPrice: unit,
          totalPrice: Math.round(unit * qty * 100) / 100
        };
      });

      const payload = {
        evaluations,
        committeeRecommendation,
        winnerSubmissionId: winnerSubmissionId || (rankedFinancialBids[0]?.SubmissionId || null),
        evaluationPhase: activeTab === 'financial' ? 'البت المالي' : 'البت الفني',
        customRejectionReasons: customReasons,
        technicalCommitteeChair: committeeChair,
        technicalCommitteeMembers: committeeMembers,
        practiceApplied: practiceEnabled,
        practiceDate: practiceDate || null,
        itemAwards: isSupplies && allowSplit ? awardsPayload : [],
        finalize
      };

      const res = await axios.post(`/api/tenders/${selectedTenderId}/evaluate`, payload);
      setStatusMessage(res.data.message);
      await fetchTenders();
      await loadTenderDetails(selectedTenderId);
    } catch (err) {
      alert('خطأ أثناء حفظ البت: ' + (err.response?.data?.error || err.message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 text-slate-800" dir="rtl">
      {/* Page Title */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 no-print">
        <div>
          <h1 className="text-lg font-bold text-slate-900">البت</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving || !selectedTenderId}
            onClick={() => handleSaveEvaluation(false)}
            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ التعديلات</span>
          </button>
          <button
            type="button"
            disabled={saving || !selectedTenderId}
            onClick={() => handleSaveEvaluation(true)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded flex items-center gap-1.5 disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>اعتماد محضر البت</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-semibold px-4 py-2 rounded no-print flex items-center justify-between">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage('')} className="text-emerald-700 underline text-[11px]">إغلاق</button>
        </div>
      )}

      {/* Operations Counter & Selector (PDF Page 22) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 no-print">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3 border border-slate-300 rounded p-2.5 bg-slate-50">
            <div className="text-[11px] text-slate-500 font-semibold">عدد العمليات المنتهية من مرحلة التفريغ</div>
            <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
              {completedFromOpeningTenders.length}
            </div>
          </div>

          <div className="md:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">اسم العملية</label>
            <select
              value={selectedTenderId}
              onChange={(e) => setSelectedTenderId(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs font-semibold bg-white focus:border-slate-500 outline-none"
            >
              {tenders.map(t => (
                <option key={t.TenderId} value={t.TenderId}>
                  {t.OperationName || t.TenderName} ({t.TenderNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">رقم العملية</label>
            <div className="px-3 py-2 border border-slate-200 rounded text-xs font-mono font-bold bg-slate-50 text-slate-800">
              {selectedTender?.TenderNumber || '—'}
            </div>
          </div>
        </div>

        {selectedTender && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 pt-2 border-t border-slate-100 text-[11px]">
            <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
              <span className="text-slate-500">نوع العملية: </span>
              <span className="font-bold text-slate-800">{opType}</span>
            </div>
            <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
              <span className="text-slate-500">طريقة الطرح: </span>
              <span className="font-bold text-slate-800">{selectedTender.TenderMethod}</span>
            </div>
            <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
              <span className="text-slate-500">التقييم الفني: </span>
              <span className="font-bold text-slate-800">
                {isPointSystem ? `نظام النقاط (إجمالي ${totalEvalScore} / قبول ${minPassingScore}%)` : 'تقرير فني'}
              </span>
            </div>
            <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
              <span className="text-slate-500">التجزئة: </span>
              <span className="font-bold text-slate-800">{allowSplit ? 'قابلة للتجزئة' : 'غير قابلة للتجزئة'}</span>
            </div>
            <div className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded">
              <span className="text-slate-500">الحالة: </span>
              <span className="font-bold text-slate-800">{selectedTender.Status || '—'}</span>
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveTab('technical')}
            className={`px-4 py-1.5 rounded text-xs font-semibold border ${
              activeTab === 'technical'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            العطاء الفني ({submissions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('financial')}
            className={`px-4 py-1.5 rounded text-xs font-semibold border ${
              activeTab === 'financial'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            الجزء المالي والمقايسة التثمينية
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-1.5 rounded text-xs font-semibold border flex items-center gap-1.5 ${
              activeTab === 'reports'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>تقارير</span>
          </button>
        </div>
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
          جاري تحميل بيانات العملية...
        </div>
      )}

      {/* ==================== TAB 1: TECHNICAL PART ==================== */}
      {!loading && activeTab === 'technical' && selectedTender && (
        <div className="space-y-4 no-print">
          {/* Bid Cards Row — NO mark/icon/color until accepted or rejected is explicitly determined! */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="text-xs font-bold text-slate-700 border-b border-slate-100 pb-2">
              العطاءات المقدمة (اختر العطاء لعرضه في الجزء الفني)
            </div>

            {submissions.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">
                لا توجد عطاءات مسجلة لهذه العملية بعد من شاشة فض المظاريف والتفريغ.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {submissions.map((sub, idx) => {
                  const isSelected = activeBidId === sub.SubmissionId;
                  // For Supplies: ONLY show status badge after ALL active items are explicitly evaluated
                  let displayStatus = null;
                  if (isSupplies) {
                    const sum = getSupplyAcceptanceSummary(sub);
                    if (sum.total > 0 && sum.undecided === 0) {
                      if (sum.accepted > 0 && sum.rejected === 0) displayStatus = 'مقبول';
                      else if (sum.accepted > 0 && sum.rejected > 0) displayStatus = 'مقبول جزئيا';
                      else if (sum.rejected > 0 && sum.accepted === 0) displayStatus = 'مرفوض فنيا';
                    }
                  } else {
                    if (isDecided(sub.TechnicalStatus)) {
                      displayStatus = sub.TechnicalStatus;
                    }
                  }
                  const accepted = isAcceptedText(displayStatus);
                  const rejected = isRejectedText(displayStatus);

                  return (
                    <button
                      key={sub.SubmissionId}
                      type="button"
                      onClick={() => setActiveBidId(sub.SubmissionId)}
                      className={`text-right p-3 rounded border transition-colors ${
                        isSelected
                          ? 'border-slate-800 bg-slate-50'
                          : 'border-slate-200 bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[11px] text-slate-500">
                          عطاء {sub.BidFractionSerial || `${idx + 1}/${submissions.length}`}
                        </span>
                        {/* Show NOTHING next to card until all items are finished & accepted/rejected is determined */}
                        {displayStatus && (
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                            accepted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : rejected
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : ''
                          }`}>
                            {displayStatus}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900 truncate">{sub.CompanyName}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Bid Technical Evaluation */}
          {activeBid && isSupplies && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    التقييم الفني — توريدات — شركة: {activeBid.CompanyName}
                  </h2>
                  <div className="text-[11px] text-slate-500">عطاء رقم: {activeBid.BidFractionSerial}</div>
                </div>

                {/* Add custom rejection reason */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newReasonText}
                      onChange={(e) => setNewReasonText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomReason();
                        }
                      }}
                      placeholder="إضافة سبب قبول / رفض آخر..."
                      className="px-2.5 py-1.5 border border-slate-300 rounded text-xs w-56 outline-none focus:border-slate-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomReason}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white border border-slate-800 rounded text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة</span>
                    </button>
                  </div>
                  {customReasons.length > 0 && (
                    <div className="flex flex-wrap gap-1 justify-end">
                      {customReasons.map(r => (
                        <span
                          key={r}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px] text-slate-700"
                        >
                          <span>{r}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomReason(r)}
                            className="text-slate-500 hover:text-rose-700 font-bold leading-none"
                            title="حذف السبب"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 p-2 w-10 text-center">م</th>
                      <th className="border border-slate-300 p-2 text-right">البنود</th>
                      <th className="border border-slate-300 p-2 w-32 text-center">بلد المنشأ</th>
                      <th className="border border-slate-300 p-2 min-w-[260px] text-right">القبول الفني</th>
                      <th className="border border-slate-300 p-2 w-56 text-right">ملاحظات</th>
                      <th className="border border-slate-300 p-2 w-20 text-center">إلغاء البند</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeBid.items || []).map((bi, idx) => {
                      const tItem = tenderItems.find(x => String(x.ItemId) === String(bi.TenderItemId) || x.ItemDescription === bi.ItemName);
                      const isCancelledDb = Boolean(tItem?.IsCancelled || bi.IsCancelled);
                      const isCheckedCancel = tItem ? cancelledSupplyItemIds.includes(tItem.ItemId) : false;
                      const rawStatus = bi.TechnicalStatus || '';
                      const currentStatus = allSupplyStatusOptions.includes(rawStatus) ? rawStatus : 'تحت التقييم';

                      return (
                        <tr key={bi.BidItemId || idx} className={isCancelledDb ? 'bg-slate-100 line-through opacity-60' : ''}>
                          <td className="border border-slate-300 p-2 text-center font-mono">{idx + 1}</td>
                          <td className="border border-slate-300 p-2 font-semibold">
                            {bi.ItemName}
                            {isCancelledDb && <span className="mr-2 text-[10px] text-rose-700 font-bold no-underline">(ملغى ومعاد للاحتياج)</span>}
                          </td>
                          <td className="border border-slate-300 p-1.5">
                            <input
                              type="text"
                              value={bi.CountryOfOrigin || ''}
                              onChange={(e) => handleBidItemFieldChange(activeBid.SubmissionId, bi.BidItemId, 'CountryOfOrigin', e.target.value)}
                              placeholder="بلد المنشأ"
                              className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                            />
                          </td>
                          <td className="border border-slate-300 p-1.5">
                            <select
                              disabled={isCancelledDb}
                              value={currentStatus}
                              onChange={(e) => handleSupplyItemStatusChange(activeBid.SubmissionId, bi.BidItemId, e.target.value)}
                              className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs bg-white outline-none focus:border-slate-500"
                            >
                              <option value="تحت التقييم">— اختر القرار الفني —</option>
                              {allSupplyStatusOptions.map(opt => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </td>
                          <td className="border border-slate-300 p-1.5">
                            <input
                              type="text"
                              value={bi.Notes || ''}
                              onChange={(e) => handleBidItemFieldChange(activeBid.SubmissionId, bi.BidItemId, 'Notes', e.target.value)}
                              placeholder="ملاحظات أو أسباب أخرى"
                              className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                            />
                          </td>
                          <td className="border border-slate-300 p-2 text-center">
                            {tItem && !isCancelledDb && (
                              <input
                                type="checkbox"
                                checked={isCheckedCancel}
                                onChange={() => toggleCancelSupplyItem(tItem.ItemId)}
                                className="w-4 h-4 cursor-pointer"
                                title="تحديد لإلغاء البند وإعادته لطلب الاحتياج"
                              />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {/* Footer Row: إجمالي القبول الفني (PDF Page 22) */}
                    {(() => {
                      const sum = getSupplyAcceptanceSummary(activeBid);
                      return (
                        <tr className="bg-slate-50 font-bold">
                          <td colSpan="2" className="border border-slate-300 p-2.5 text-right">
                            إجمالي القبول الفني
                          </td>
                          <td colSpan="4" className="border border-slate-300 p-2.5 text-right font-mono">
                            نسبة عدد البنود المقبولة على إجمالي البنود: {sum.accepted} / {sum.total} ({sum.percent}%)
                          </td>
                        </tr>
                      );
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Partial Cancel & Return to NeedsRequest (Supplies) */}
              {cancelledSupplyItemIds.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex-1 min-w-[220px]">
                    <div className="text-xs font-bold text-amber-900 mb-1">
                      تم تحديد ({cancelledSupplyItemIds.length}) بند للإلغاء وإعادتها إلى شاشة طلب الاحتياج
                    </div>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={e => setCancelReason(e.target.value)}
                      placeholder="سبب إلغاء البنود (اختياري)"
                      className="w-full px-2.5 py-1.5 border border-amber-300 rounded text-xs bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelAndReturn}
                    disabled={saving}
                    className="px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إلغاء البنود وإعادتها للاحتياج</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Active Bid Technical Evaluation — CONTRACTS (PDF Page 23) */}
          {activeBid && isContracts && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {isPointSystem ? 'التقييم الفني (نظام النقاط)' : 'التقرير الفني'} — تعاقدات — شركة: {activeBid.CompanyName}
                  </h2>
                  <div className="text-[11px] text-slate-500">
                    عطاء رقم: {activeBid.BidFractionSerial}
                    {isPointSystem ? ` — إجمالي درجة التقييم المستدعاة: ${totalEvalScore} — نسبة القبول الفني: ${minPassingScore}%` : ''}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 p-2 w-10 text-center">م</th>
                      <th className="border border-slate-300 p-2 text-right">البنود</th>
                      <th className="border border-slate-300 p-2 w-24 text-center">الوحدة</th>
                      <th className="border border-slate-300 p-2 w-24 text-center">الكمية</th>
                      <th className="border border-slate-300 p-2 w-56 text-right">
                        {isPointSystem ? 'نظام النقاط / ملاحظات البند' : 'التقييم الفني / ملاحظات البند'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeBid.items || []).map((bi, idx) => (
                      <tr key={bi.BidItemId || idx}>
                        <td className="border border-slate-300 p-2 text-center font-mono">{idx + 1}</td>
                        <td className="border border-slate-300 p-2 font-semibold">{bi.ItemName}</td>
                        <td className="border border-slate-300 p-2 text-center">{bi.UnitType}</td>
                        <td className="border border-slate-300 p-2 text-center font-mono">{bi.Quantity}</td>
                        <td className="border border-slate-300 p-1.5">
                          <input
                            type="text"
                            value={bi.Notes || ''}
                            onChange={(e) => handleBidItemFieldChange(activeBid.SubmissionId, bi.BidItemId, 'Notes', e.target.value)}
                            placeholder={isPointSystem ? 'ملاحظات نظام النقاط' : 'ملاحظات التقييم الفني'}
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Footer: القبول الفني لإجمالي بنود الأعمال + درجة التقييم الفني + نتيجة التقييم الفني */}
              <div className="border border-slate-300 rounded p-4 bg-slate-50 space-y-4">
                <div>
                  <div className="text-xs font-bold text-slate-800 mb-2">القبول الفني (لإجمالي بنود الأعمال):</div>
                  <div className="flex flex-wrap gap-3">
                    {CONTRACT_ACCEPTANCE_OPTIONS.map(opt => {
                      const checked = activeBid.TechnicalStatus === opt;
                      return (
                        <label key={opt} className="inline-flex items-center gap-1.5 text-xs cursor-pointer bg-white border border-slate-300 px-3 py-1.5 rounded">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleContractAcceptanceChange(activeBid.SubmissionId, opt)}
                            className="w-4 h-4"
                          />
                          <span className={checked ? 'font-bold text-slate-900' : 'text-slate-700'}>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">درجة التقييم الفني (إدخال يدوي)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max={totalEvalScore}
                      value={activeBid.RawTechnicalScore ?? ''}
                      onChange={(e) => handleContractScoreChange(activeBid.SubmissionId, e.target.value)}
                      placeholder={`من ${totalEvalScore}`}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded text-xs font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">إجمالي درجة التقييم (من طلب الاحتياج)</label>
                    <div className="px-3 py-1.5 border border-slate-200 rounded text-xs font-mono bg-slate-100 text-slate-700">
                      {totalEvalScore}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">نتيجة التقييم الفني (المدخل ÷ الإجمالي)</label>
                    <div className="px-3 py-1.5 border border-slate-300 rounded text-xs font-mono font-bold bg-white text-slate-900">
                      {activeBid.RawTechnicalScore !== null && activeBid.RawTechnicalScore !== undefined && activeBid.RawTechnicalScore !== ''
                        ? `${((parseFloat(activeBid.RawTechnicalScore) / totalEvalScore)).toFixed(4)} (${((parseFloat(activeBid.RawTechnicalScore) / totalEvalScore) * 100).toFixed(2)}%)`
                        : '—'}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ملاحظات فنية عامة على العطاء</label>
                  <textarea
                    rows="2"
                    value={activeBid.TechnicalNotes || ''}
                    onChange={(e) => setSubmissions(prev => prev.map(s => s.SubmissionId === activeBid.SubmissionId ? { ...s, TechnicalNotes: e.target.value } : s))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-xs bg-white"
                    placeholder="ملاحظات اللجنة الفنية..."
                  />
                </div>
              </div>

              {/* Cancel Entire Contract Operation & Return to NeedsRequest */}
              <div className="border border-rose-200 bg-rose-50 rounded p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[220px]">
                  <div className="text-xs font-bold text-rose-900 mb-1">إلغاء العملية بالكامل وإعادتها إلى شاشة طلب الاحتياج (مطلب البداية)</div>
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={e => setCancelReason(e.target.value)}
                    placeholder="سبب الإلغاء..."
                    className="w-full px-2.5 py-1.5 border border-rose-200 rounded text-xs bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCancelAndReturn}
                  disabled={saving}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold rounded flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إلغاء وإعادة للاحتياج</span>
                </button>
              </div>
            </div>
          )}

          {/* Recommendation Box (Always visible in all cases) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <label className="block text-xs font-bold text-slate-800">التوصية</label>
            <textarea
              rows="3"
              value={committeeRecommendation}
              onChange={(e) => setCommitteeRecommendation(e.target.value)}
              placeholder="اكتب التوصية (حروف وأرقام)..."
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs outline-none focus:border-slate-500"
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 2: FINANCIAL PART ==================== */}
      {!loading && activeTab === 'financial' && selectedTender && (
        <div className="space-y-4 no-print">
          {/* Estimated Cost Box (المقايسة التثمينية) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <h2 className="text-sm font-bold text-slate-900">المقايسة التثمينية</h2>
              <button
                type="button"
                onClick={handleSaveEstimatedCost}
                disabled={saving}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded disabled:opacity-50"
              >
                حفظ المقايسة التثمينية
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 p-2 w-10 text-center">م</th>
                    <th className="border border-slate-300 p-2 text-right">البند</th>
                    <th className="border border-slate-300 p-2 w-24 text-center">الوحدة</th>
                    <th className="border border-slate-300 p-2 w-24 text-center">الكمية</th>
                    <th className="border border-slate-300 p-2 w-36 text-center">سعر الوحدة</th>
                    <th className="border border-slate-300 p-2 w-36 text-center">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {tenderItems.filter(it => !it.IsCancelled).map((it, idx) => {
                    const qty = parseFloat(it.EstimatedQuantity) || 0;
                    const unit = parseFloat(it.EstimatedUnitPrice) || 0;
                    return (
                      <tr key={it.ItemId || idx}>
                        <td className="border border-slate-300 p-2 text-center font-mono">{idx + 1}</td>
                        <td className="border border-slate-300 p-2 font-semibold">{it.ItemDescription}</td>
                        <td className="border border-slate-300 p-2 text-center">{it.Unit}</td>
                        <td className="border border-slate-300 p-2 text-center font-mono">{qty}</td>
                        <td className="border border-slate-300 p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={it.EstimatedUnitPrice ?? ''}
                            onChange={(e) => handleEstimatedPriceChange(it.ItemId, e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono text-center"
                          />
                        </td>
                        <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                          {(qty * unit).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-bold">
                    <td colSpan="5" className="border border-slate-300 p-2 text-left">إجمالي المقايسة التثمينية</td>
                    <td className="border border-slate-300 p-2 text-center font-mono">
                      {estimatedCostTotal.toLocaleString()} ج.م
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Practice Mode (الممارسات) — Re-enter final prices */}
          {(isPracticeMethod || practiceEnabled) && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={practiceEnabled}
                      onChange={(e) => setPracticeEnabled(e.target.checked)}
                      className="w-4 h-4"
                    />
                    <span>أسعار نهائية بعد الممارسة</span>
                  </label>
                </div>
                {practiceEnabled && (
                  <div className="flex items-center gap-2 text-xs">
                    <label className="text-slate-600 font-semibold">تاريخ الممارسة:</label>
                    <input
                      type="date"
                      value={practiceDate}
                      onChange={e => setPracticeDate(e.target.value)}
                      className="px-2 py-1 border border-slate-300 rounded text-xs"
                    />
                  </div>
                )}
              </div>

              {practiceEnabled && (
                <div className="space-y-4">
                  {rankedFinancialBids.map(sub => (
                    <div key={sub.SubmissionId} className="border border-slate-300 rounded overflow-hidden">
                      <div className="bg-slate-100 px-3 py-1.5 text-xs font-bold flex items-center justify-between">
                        <span>{sub.CompanyName} (عطاء {sub.BidFractionSerial})</span>
                        <span className="font-mono">
                          الإجمالي بعد الممارسة: {getBidEffectiveTotal(sub).toLocaleString()} ج.م
                        </span>
                      </div>
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-300">
                            <th className="p-2 text-right">البند</th>
                            <th className="p-2 w-20 text-center">الكمية</th>
                            <th className="p-2 w-28 text-center">السعر الأصلي</th>
                            <th className="p-2 w-36 text-center">السعر النهائي بعد الممارسة</th>
                            <th className="p-2 w-32 text-center">الإجمالي النهائي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(sub.items || []).filter(bi => !bi.IsCancelled).map(bi => {
                            const qty = parseFloat(bi.Quantity) || 0;
                            const orig = parseFloat(bi.UnitPrice ?? bi.QuotedUnitPrice) || 0;
                            const finalUnit = bi.PracticeUnitPrice !== null && bi.PracticeUnitPrice !== undefined && bi.PracticeUnitPrice !== ''
                              ? parseFloat(bi.PracticeUnitPrice)
                              : orig;
                            return (
                              <tr key={bi.BidItemId} className="border-b border-slate-200">
                                <td className="p-2">{bi.ItemName}</td>
                                <td className="p-2 text-center font-mono">{qty}</td>
                                <td className="p-2 text-center font-mono text-slate-500">{orig.toLocaleString()}</td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={bi.PracticeUnitPrice ?? ''}
                                    placeholder={String(orig)}
                                    onChange={(e) => handleBidItemFieldChange(sub.SubmissionId, bi.BidItemId, 'PracticeUnitPrice', e.target.value)}
                                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono text-center"
                                  />
                                </td>
                                <td className="p-2 text-center font-mono font-bold">
                                  {(finalUnit * qty).toLocaleString()}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Comparison Table: Whole Bid (Contracts OR Non-Split Supplies) */}
          {(isContracts || !allowSplit) && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="border-b border-slate-200 pb-2">
                <h2 className="text-sm font-bold text-slate-900">
                  تقييم العطاءات المقبولة فنياً — {isPointSystem ? 'نظام النقاط (ترتيب تصاعدي حسب المالي ÷ الفني)' : 'ترتيب حسب الأقل سعراً'}
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 p-2 w-14 text-center">الترتيب</th>
                      <th className="border border-slate-300 p-2 text-right">اسم الشركة</th>
                      <th className="border border-slate-300 p-2 text-center">القبول الفني</th>
                      {isPointSystem && (
                        <>
                          <th className="border border-slate-300 p-2 text-center">الدرجة الفنية</th>
                          <th className="border border-slate-300 p-2 text-center">نتيجة التقييم</th>
                        </>
                      )}
                      <th className="border border-slate-300 p-2 text-center">القيمة المالية</th>
                      {isPointSystem && (
                        <th className="border border-slate-300 p-2 text-center">المالي ÷ الفني</th>
                      )}
                      <th className="border border-slate-300 p-2 text-center">المقارنة بالمقايسة</th>
                      <th className="border border-slate-300 p-2 w-20 text-center">ترسية</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rankedFinancialBids.length === 0 ? (
                      <tr>
                        <td colSpan={isPointSystem ? 9 : 6} className="border border-slate-300 p-6 text-center text-slate-500">
                          لا توجد عطاءات مقبولة فنياً {isPointSystem ? `ومجتازة لنسبة القبول (${minPassingScore}%)` : ''} حتى الآن.
                        </td>
                      </tr>
                    ) : (
                      rankedFinancialBids.map((sub, idx) => {
                        const isWin = String(winnerSubmissionId) === String(sub.SubmissionId) || (!winnerSubmissionId && idx === 0);
                        return (
                          <tr key={sub.SubmissionId} className={isWin ? 'bg-emerald-50 font-semibold' : ''}>
                            <td className="border border-slate-300 p-2 text-center font-mono font-bold">{idx + 1}</td>
                            <td className="border border-slate-300 p-2">{sub.CompanyName}</td>
                            <td className="border border-slate-300 p-2 text-center">{sub.TechnicalStatus}</td>
                            {isPointSystem && (
                              <>
                                <td className="border border-slate-300 p-2 text-center font-mono">{sub.rawScoreVal} / {totalEvalScore}</td>
                                <td className="border border-slate-300 p-2 text-center font-mono">{sub.techPct.toFixed(2)}%</td>
                              </>
                            )}
                            <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                              {sub.effectiveTotal.toLocaleString()} ج.م
                            </td>
                            {isPointSystem && (
                              <td className="border border-slate-300 p-2 text-center font-mono font-bold">
                                {sub.finToTechRatio !== null ? sub.finToTechRatio.toFixed(2) : '—'}
                              </td>
                            )}
                            <td className="border border-slate-300 p-2 text-center font-mono">
                              {estimatedCostTotal > 0 ? (
                                sub.withinEstimate
                                  ? <span className="text-emerald-700">أقل / مطابق ({sub.diffPct}%)</span>
                                  : <span className="text-rose-700">أعلى من المقايسة (+{sub.diffPct}%)</span>
                              ) : '—'}
                            </td>
                            <td className="border border-slate-300 p-2 text-center">
                              <input
                                type="radio"
                                name="winnerRadio"
                                checked={isWin}
                                onChange={() => setWinnerSubmissionId(String(sub.SubmissionId))}
                                className="w-4 h-4 cursor-pointer"
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Split-Awarding Comparison Table (Supplies & قابلة للتجزئة) */}
          {isSupplies && allowSplit && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="border-b border-slate-200 pb-2">
                <h2 className="text-sm font-bold text-slate-900">
                  تقييم العطاءات بالبنود — توريدات (عملية قابلة للتجزئة)
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 p-2 w-10 text-center">م</th>
                      <th className="border border-slate-300 p-2 text-right">البند</th>
                      <th className="border border-slate-300 p-2 w-20 text-center">الكمية</th>
                      <th className="border border-slate-300 p-2 w-28 text-center">المقايسة (الإجمالي)</th>
                      {submissions.map(sub => (
                        <th key={sub.SubmissionId} className="border border-slate-300 p-2 text-center min-w-[130px]">
                          {sub.CompanyName}
                        </th>
                      ))}
                      <th className="border border-slate-300 p-2 w-44 text-center">المرسى عليه البند</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tenderItems.filter(it => !it.IsCancelled).map((it, idx) => {
                      const qty = parseFloat(it.EstimatedQuantity) || 0;
                      const estTotal = (parseFloat(it.EstimatedUnitPrice) || 0) * qty;
                      return (
                        <tr key={it.ItemId || idx}>
                          <td className="border border-slate-300 p-2 text-center font-mono">{idx + 1}</td>
                          <td className="border border-slate-300 p-2 font-semibold">{it.ItemDescription}</td>
                          <td className="border border-slate-300 p-2 text-center font-mono">{qty}</td>
                          <td className="border border-slate-300 p-2 text-center font-mono">{estTotal.toLocaleString()}</td>
                          {submissions.map(sub => {
                            const bi = sub.items?.find(x => String(x.TenderItemId) === String(it.ItemId) || x.ItemName === it.ItemDescription);
                            const acceptedItem = bi && isAcceptedText(bi.TechnicalStatus || bi.TechnicalEvaluation);
                            const unit = bi ? getItemEffectiveUnit(bi) : 0;
                            const total = unit * qty;
                            return (
                              <td key={sub.SubmissionId} className={`border border-slate-300 p-2 text-center font-mono ${acceptedItem ? '' : 'bg-slate-50 text-slate-400'}`}>
                                {acceptedItem ? total.toLocaleString() : 'غير مقبول فنياً'}
                              </td>
                            );
                          })}
                          <td className="border border-slate-300 p-1.5">
                            <select
                              value={itemAwards[it.ItemId] || ''}
                              onChange={e => setItemAwards(prev => ({ ...prev, [it.ItemId]: e.target.value }))}
                              className="w-full px-2 py-1 border border-slate-300 rounded text-xs bg-white"
                            >
                              <option value="">— اختر المرسى عليه —</option>
                              {submissions.map(sub => {
                                const bi = sub.items?.find(x => String(x.TenderItemId) === String(it.ItemId) || x.ItemName === it.ItemDescription);
                                if (!bi || !isAcceptedText(bi.TechnicalStatus || bi.TechnicalEvaluation)) return null;
                                return (
                                  <option key={sub.SubmissionId} value={sub.SubmissionId}>
                                    {sub.CompanyName}
                                  </option>
                                );
                              })}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Recommendation Box (Always visible in all cases) */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <label className="block text-xs font-bold text-slate-800">التوصية</label>
            <textarea
              rows="3"
              value={committeeRecommendation}
              onChange={(e) => setCommitteeRecommendation(e.target.value)}
              placeholder="اكتب التوصية (حروف وأرقام)..."
              className="w-full px-3 py-2 border border-slate-300 rounded text-xs outline-none focus:border-slate-500"
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 3: REPORTS ==================== */}
      {!loading && activeTab === 'reports' && (
        <EvaluationReports
          selectedTender={selectedTender}
          submissions={submissions}
          tenderItems={tenderItems}
          winnerSubmissionId={winnerSubmissionId}
          itemAwards={itemAwards}
          committeeChair={committeeChair}
          setCommitteeChair={setCommitteeChair}
          committeeMembers={committeeMembers}
          setCommitteeMembers={setCommitteeMembers}
          committeeRecommendation={committeeRecommendation}
        />
      )}
    </div>
  );
}
