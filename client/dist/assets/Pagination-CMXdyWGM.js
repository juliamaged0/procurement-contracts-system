import{c as a,j as s}from"./index-rS3SILrA.js";/**
 * @license lucide-react v0.359.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=a("Activity",[["path",{d:"M22 12h-4l-3 9L9 3l-3 9H2",key:"d5dnw9"}]]);/**
 * @license lucide-react v0.359.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const i=a("ChevronLeft",[["path",{d:"m15 18-6-6 6-6",key:"1wnfg3"}]]);/**
 * @license lucide-react v0.359.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const o=a("ChevronRight",[["path",{d:"m9 18 6-6-6-6",key:"mthhwq"}]]);function b({page:e,pageSize:t,totalItems:n,onPageChange:r}){const l=Math.max(1,Math.ceil(n/t));if(n<=t)return null;const d=(e-1)*t+1,c=Math.min(n,e*t);return s.jsxs("div",{className:"px-4 py-2.5 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs text-slate-600 no-print",children:[s.jsxs("div",{className:"tabular-nums",children:["عرض ",s.jsxs("strong",{className:"text-slate-900",children:[d,"–",c]})," من ",s.jsx("strong",{className:"text-slate-900",children:n})]}),s.jsxs("div",{className:"flex items-center gap-1.5",children:[s.jsxs("button",{type:"button",disabled:e<=1,onClick:()=>r(e-1),className:"px-2.5 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1",children:[s.jsx(o,{className:"w-3.5 h-3.5"}),s.jsx("span",{children:"السابق"})]}),s.jsxs("span",{className:"px-2 tabular-nums font-medium text-slate-700",children:[e," / ",l]}),s.jsxs("button",{type:"button",disabled:e>=l,onClick:()=>r(e+1),className:"px-2.5 py-1 bg-white border border-slate-200 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1",children:[s.jsx("span",{children:"التالي"}),s.jsx(i,{className:"w-3.5 h-3.5"})]})]})]})}export{x as A,b as P};
