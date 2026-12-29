/**
 * Export an array of rows as a UTF-8 BOM CSV file that opens cleanly
 * with Arabic characters in Microsoft Excel.
 */
export function exportToCsv(filename, columns, rows) {
  const escapeCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val).replace(/\r?\n/g, ' ');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.map((c) => escapeCell(c.label)).join(',');
  const body = (rows || []).map((row) =>
    columns.map((c) => escapeCell(typeof c.value === 'function' ? c.value(row) : row[c.key])).join(',')
  );

  // \uFEFF BOM ensures Excel treats the CSV as UTF-8
  const csvContent = '\uFEFF' + [header, ...body].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
