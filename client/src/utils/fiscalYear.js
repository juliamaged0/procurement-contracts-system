/**
 * Egyptian fiscal year starts on July 1 and ends on June 30.
 * Example: July 1, 2026 – June 30, 2027 => FY 2027 ("2026/2027").
 */
export function getCurrentFiscalYearInfo(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth(); // 0 = Jan ... 6 = Jul
  const startYear = month >= 6 ? year : year - 1;
  const endYear = startYear + 1;

  return {
    startYear,
    endYear,
    value: `${startYear}/${endYear}`,
    display: `${startYear} / ${endYear}`,
    shortName: String(endYear),
    startDateText: `01 / 07 / ${startYear}`,
    endDateText: `30 / 06 / ${endYear}`,
  };
}

const currentFY = getCurrentFiscalYearInfo();

export const CURRENT_FISCAL_YEAR = currentFY.value;
export const CURRENT_FISCAL_YEAR_DISPLAY = currentFY.display;
export const CURRENT_FISCAL_YEAR_SHORT = currentFY.shortName;
export const CURRENT_FISCAL_YEAR_END = currentFY.endDateText;
