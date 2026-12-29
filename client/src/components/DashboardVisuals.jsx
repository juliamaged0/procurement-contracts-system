import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, TrendingUp, Activity, Layers, Building2, ShieldAlert } from 'lucide-react';

function formatCompactMoney(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} م.ج`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)} ألف ج.م`;
  return `${n.toLocaleString()} ج.م`;
}

/* Crisp SVG Donut Chart with interactive hover state */
function DonutChart({ title, subtitle, data = [], centerLabel = 'الإجمالي' }) {
  const [hovered, setHovered] = useState(null);
  const cleanData = data.filter(d => d.value > 0);
  const total = cleanData.reduce((s, d) => s + d.value, 0);

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  let offsetAcc = 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
          لا توجد بيانات مسجلة لعرضها حالياً.
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5 flex-1">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 148 148" className="w-full h-full -rotate-90">
              <circle
                cx="74"
                cy="74"
                r={radius}
                fill="none"
                stroke="#eef1f5"
                strokeWidth={strokeWidth}
              />
              {cleanData.map((item, idx) => {
                const frac = item.value / total;
                const dash = frac * circumference;
                const dashOffset = -offsetAcc;
                offsetAcc += dash;
                const isActive = hovered === idx;
                return (
                  <circle
                    key={item.name}
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={isActive ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHovered(idx)}
                    onMouseLeave={() => setHovered(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
              <span className="text-xl font-bold text-slate-900 tabular-nums leading-none">
                {hovered !== null ? cleanData[hovered].value : total}
              </span>
              <span className="text-[10px] text-slate-500 mt-1 max-w-[78px] truncate">
                {hovered !== null ? cleanData[hovered].name : centerLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {data.map((item) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              const activeIdx = cleanData.findIndex(d => d.name === item.name);
              const isHighlighted = activeIdx !== -1 && hovered === activeIdx;
              return (
                <div
                  key={item.name}
                  onMouseEnter={() => activeIdx !== -1 && setHovered(activeIdx)}
                  onMouseLeave={() => setHovered(null)}
                  className={`flex items-center justify-between gap-2 px-2 py-1 rounded text-xs cursor-default transition-colors ${
                    isHighlighted ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-slate-700 truncate">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="font-semibold text-slate-900">{item.value}</span>
                    <span className="text-[11px] text-slate-400 w-9 text-left">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* Horizontal Bar Chart for departments / methods / types */
function HorizontalBarChart({ title, subtitle, items = [], valueKey = 'count', formatValue, barColor = '#0f2942' }) {
  const max = Math.max(...items.map(i => Number(i[valueKey]) || 0), 1);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
          لا توجد بيانات مسجلة لعرضها حالياً.
        </div>
      ) : (
        <div className="space-y-3 flex-1">
          {items.map((item) => {
            const val = Number(item[valueKey]) || 0;
            const widthPct = Math.max(val > 0 ? 4 : 0, Math.round((val / max) * 100));
            return (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 font-medium truncate">{item.name}</span>
                  <span className="text-slate-900 font-semibold tabular-nums shrink-0">
                    {formatValue ? formatValue(val, item) : val}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="h-full rounded-sm transition-all duration-300"
                    style={{ width: `${widthPct}%`, backgroundColor: barColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* Signature Admin Visualization: End-to-End Procurement Lifecycle Flow */
function LifecycleFlowPanel({ funnel = [], totalSubmissions = 0, archivedCount = 0, onNavigate }) {
  const maxCount = Math.max(...funnel.map(s => s.count), 1);

  return (
    <div className="bg-[#0f2942] text-white rounded-lg p-5 border border-[#0a1c2e]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5 pb-3.5 border-b border-white/10">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-300" />
            <h3 className="text-sm font-bold">خريطة تدفق الدورة المستندية</h3>
          </div>
          <p className="text-[11px] text-slate-300 mt-1">
            رؤية شاملة لتحول العمليات عبر المراحل الخمس ونسب الإنجاز بين كل مرحلة والتي تليها. اضغط على أي مرحلة للانتقال إليها.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs shrink-0">
          <div className="bg-white/10 px-3 py-1.5 rounded border border-white/10">
            <span className="text-slate-300 ml-1.5">العطاءات المستلمة:</span>
            <span className="font-bold tabular-nums">{totalSubmissions}</span>
          </div>
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('/archive')}
              className="bg-white/10 hover:bg-white/15 px-3 py-1.5 rounded border border-white/10 flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-300" />
              <span className="tabular-nums font-semibold">{archivedCount} مؤرشف</span>
            </button>
          )}
        </div>
      </div>

      {/* Connected Stage Flow */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
        {funnel.map((stage, idx) => {
          const prevCount = idx > 0 ? funnel[idx - 1].count : stage.count;
          const convPct = idx === 0
            ? 100
            : (prevCount > 0 ? Math.min(100, Math.round((stage.count / prevCount) * 100)) : 0);
          const barHeight = Math.max(stage.count > 0 ? 18 : 6, Math.round((stage.count / maxCount) * 100));

          return (
            <div key={stage.key} className="relative flex flex-col">
              <button
                type="button"
                onClick={() => onNavigate(stage.route)}
                className="group bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-sky-300/60 rounded-md p-3.5 text-right flex flex-col justify-between h-full transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[11px] font-medium text-sky-200">{stage.label}</span>
                  <span className="text-[10px] font-mono text-slate-300 tabular-nums">
                    {idx === 0 ? 'البداية' : `${convPct}%`}
                  </span>
                </div>

                {/* Proportional vertical meter */}
                <div className="h-14 flex items-end gap-2 mb-2">
                  <div className="w-2.5 h-full bg-white/10 rounded-sm overflow-hidden flex items-end shrink-0">
                    <div
                      className="w-full bg-sky-300 rounded-sm transition-all duration-300"
                      style={{ height: `${barHeight}%` }}
                    />
                  </div>
                  <div className="leading-none">
                    <div className="text-2xl font-bold tabular-nums text-white">{stage.count}</div>
                    <div className="text-[10px] text-slate-400 mt-1">
                      {idx === 0 ? 'إجمالي مسجل' : 'عملية منتقلة'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-400 pt-2 border-t border-white/10 group-hover:text-sky-200">
                  <span>فتح الشاشة</span>
                  <ArrowLeft className="w-3 h-3" />
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* Financial Flow Comparison Panel (Estimated vs Tendered vs Awarded) */
function FinancialComparisonPanel({ financial = {} }) {
  const est = Number(financial.totalEstimatedValue) || 0;
  const ten = Number(financial.totalTenderedValue) || 0;
  const awd = Number(financial.totalAwardedValue) || 0;
  const savings = Number(financial.savings) || 0;
  const maxVal = Math.max(est, ten, awd, 1);
  const savingsPct = est > 0 && awd > 0 ? Math.round((savings / est) * 100) : 0;

  const bars = [
    { label: 'إجمالي القيمة التقديرية للطلبات', value: est, color: '#64748b' },
    { label: 'إجمالي العمليات المطروحة', value: ten, color: '#144972' },
    { label: 'إجمالي الترسية والإسناد الفعلي', value: awd, color: '#059669' },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#0f2942]" />
            <h3 className="text-sm font-bold text-slate-900">التحليل المالي ومؤشر الوفر</h3>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            مقارنة الموازنة التقديرية بقيمة الطرح والإسناد الفعلي
          </p>
        </div>
        {savings > 0 && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded text-[11px] font-semibold tabular-nums shrink-0">
            وفر {savingsPct}%
          </div>
        )}
      </div>

      <div className="space-y-3.5">
        {bars.map((b) => {
          const pct = Math.max(b.value > 0 ? 4 : 0, Math.round((b.value / maxVal) * 100));
          return (
            <div key={b.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="text-slate-600">{b.label}</span>
                <span className="font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  {formatCompactMoney(b.value)}
                </span>
              </div>
              <div className="h-3 bg-slate-100 rounded-sm overflow-hidden">
                <div
                  className="h-full rounded-sm transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: b.color }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="text-slate-500">عدد أوامر الإسناد الصادرة</span>
        <span className="font-bold text-slate-900 tabular-nums">{financial.awardedCount || 0}</span>
      </div>
    </div>
  );
}

/* 7-day IT Audit Activity Bar Chart */
function AuditActivityChart({ days = [] }) {
  const max = Math.max(...days.map(d => d.count), 1);
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
      <div className="mb-4">
        <div className="flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-[#0f2942]" />
          <h3 className="text-sm font-bold text-slate-900">نبض نشاط النظام</h3>
        </div>
        <p className="text-[11px] text-slate-500 mt-0.5">
          عدد العمليات المسجلة في سجل الرقابة خلال آخر 7 أيام نشطة
        </p>
      </div>

      {days.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
          لا توجد حركات مسجلة مؤخراً.
        </div>
      ) : (
        <div className="flex items-end justify-between gap-2 h-36 pt-4 px-1 flex-1">
          {days.map((d) => {
            const hPct = Math.max(d.count > 0 ? 12 : 4, Math.round((d.count / max) * 100));
            return (
              <div key={d.day} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group">
                <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
                  {d.count}
                </span>
                <div className="w-full max-w-[36px] flex-1 flex items-end bg-slate-100 rounded-sm overflow-hidden">
                  <div
                    className="w-full bg-[#144972] group-hover:bg-[#0f2942] rounded-sm transition-all duration-300"
                    style={{ height: `${hPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {String(d.day || '').slice(5)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function DashboardVisuals({ analytics, role }) {
  const navigate = useNavigate();

  if (!analytics) return null;

  const isIT = role === 'IT';
  const isAdmin = role === 'Admin' || isIT;
  const vendorsDonut = [
    { name: 'موردين ومقاولين نشطين', value: analytics.vendorsSummary?.active || 0, color: '#059669' },
    { name: 'مدرجين بسجل الشطب', value: analytics.vendorsSummary?.blacklisted || 0, color: '#e11d48' },
  ];

  // ADMIN (المشرف العام) & IT: Complete Executive Visualization
  if (isAdmin) {
    return (
      <div className="space-y-4">
        <LifecycleFlowPanel
          funnel={analytics.funnel}
          totalSubmissions={analytics.totalSubmissions}
          archivedCount={isIT ? analytics.archivedCount : 0}
          onNavigate={navigate}
        />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <FinancialComparisonPanel financial={analytics.financialSummary} />
          <DonutChart
            title="حالة طلبات الاحتياج"
            subtitle="توزيع كافة الطلبات المسجلة"
            data={analytics.requestsByStatus}
            centerLabel="إجمالي الطلبات"
          />
          <DonutChart
            title="توزيع العمليات المطروحة"
            subtitle="موقف الطرح والبت والإسناد"
            data={analytics.tendersByStatus}
            centerLabel="إجمالي العمليات"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <HorizontalBarChart
            title="أعلى الإدارات الطالبة"
            subtitle="مرتبة حسب القيمة التقديرية"
            items={analytics.requestsByDepartment}
            valueKey="value"
            formatValue={(v, item) => `${formatCompactMoney(v)} (${item.count})`}
            barColor="#0f2942"
          />
          <HorizontalBarChart
            title="توزيع طرق الطرح"
            subtitle="حسب أسلوب التعاقد والطرح"
            items={analytics.tendersByMethod}
            valueKey="count"
            barColor="#144972"
          />
          {isIT ? (
            <AuditActivityChart days={analytics.auditDaily} />
          ) : (
            <DonutChart
              title="حالة سجل الموردين والمقاولين"
              subtitle={`إجمالي المسجلين: ${analytics.vendorsSummary?.total || 0}`}
              data={vendorsDonut}
              centerLabel="الشركات"
            />
          )}
        </div>
      </div>
    );
  }

  // TENDER OFFICER
  if (role === 'TenderOfficer') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <DonutChart
          title="موقف طلبات الاحتياج"
          subtitle="الطلبات الجاهزة للطرح مقابل المراجعة"
          data={analytics.requestsByStatus}
          centerLabel="الطلبات"
        />
        <HorizontalBarChart
          title="توزيع طرق الطرح"
          subtitle="عدد العمليات لكل أسلوب طرح"
          items={analytics.tendersByMethod}
          valueKey="count"
          barColor="#144972"
        />
        <HorizontalBarChart
          title="تصنيف العمليات"
          subtitle="توريدات مقابل تعاقدات"
          items={analytics.requestsByType}
          valueKey="count"
          barColor="#0f2942"
        />
      </div>
    );
  }

  // COMMITTEE MEMBER
  if (role === 'CommitteeMember') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DonutChart
          title="حالات العمليات للبت والمظاريف"
          subtitle={`إجمالي العطاءات المسجلة: ${analytics.totalSubmissions || 0}`}
          data={analytics.tendersByStatus}
          centerLabel="العمليات"
        />
        <HorizontalBarChart
          title="توزيع طرق الطرح"
          subtitle="العمليات حسب نوع المناقصة أو الممارسة"
          items={analytics.tendersByMethod}
          valueKey="count"
          barColor="#0f2942"
        />
      </div>
    );
  }

  // FINANCIAL AUDITOR
  if (role === 'FinancialAuditor') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <FinancialComparisonPanel financial={analytics.financialSummary} />
        <DonutChart
          title="موقف الاعتماد المالي للطلبات"
          subtitle="توزيع الطلبات حسب حالة المراجعة"
          data={analytics.requestsByStatus}
          centerLabel="الطلبات"
        />
        <HorizontalBarChart
          title="أعلى الإدارات قيمةً"
          subtitle="أكبر الإدارات من حيث القيمة التقديرية"
          items={analytics.requestsByDepartment}
          valueKey="value"
          formatValue={(v) => formatCompactMoney(v)}
          barColor="#059669"
        />
      </div>
    );
  }

  // VENDOR MANAGER
  if (role === 'VendorManager') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DonutChart
          title="حالة سجل الموردين والمقاولين"
          subtitle={`إجمالي المسجلين: ${analytics.vendorsSummary?.total || 0}`}
          data={vendorsDonut}
          centerLabel="الشركات"
        />
        <HorizontalBarChart
          title="توزيع الشركات حسب النوع"
          subtitle="مورد، مقاول، أو مؤدي خدمة"
          items={analytics.vendorsSummary?.byType || []}
          valueKey="count"
          barColor="#0f2942"
        />
      </div>
    );
  }

  // AUDITOR / DEFAULT
  return (
    <div className="space-y-4">
      <LifecycleFlowPanel
        funnel={analytics.funnel}
        totalSubmissions={analytics.totalSubmissions}
        archivedCount={0}
        onNavigate={navigate}
      />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <FinancialComparisonPanel financial={analytics.financialSummary} />
        <DonutChart
          title="توزيع العمليات المطروحة"
          subtitle="ملخص رقابي لموقف العمليات"
          data={analytics.tendersByStatus}
          centerLabel="العمليات"
        />
      </div>
    </div>
  );
}
