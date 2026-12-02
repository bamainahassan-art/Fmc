import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeXlsxFile from 'write-excel-file/browser';

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
    '\n'
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportToExcel(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const schemaData = [
    headers.map((h) => ({ value: h, fontWeight: 'bold' as const })),
    ...rows.map((r) =>
      r.map((cell) => ({
        value: cell === null || cell === undefined ? '' : String(cell),
      }))
    ),
  ];

  await writeXlsxFile(schemaData).toFile(
    filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`
  );
}

export function exportToPdf(params: {
  filename: string;
  reportTitle: string;
  dateRange: string;
  authorizedOfficer: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFillColor(11, 42, 74); // Navy #0B2A4A
  doc.rect(0, 0, 297, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.text('FEDERAL MEDICAL CENTRE, BIRNIN KUDU', 14, 11);
  doc.setFontSize(9.5);
  doc.text('Jigawa State, Nigeria — Staff Attendance and Shift Management System', 14, 18);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(params.reportTitle, 14, 36);
  doc.setFontSize(9);
  doc.text(`Date Range: ${params.dateRange}    |    Generated: ${new Date().toLocaleString('en-NG')}`, 14, 42);

  autoTable(doc, {
    startY: 47,
    head: [params.headers],
    body: params.rows.map((r) => r.map((v) => String(v ?? ''))),
    theme: 'grid',
    headStyles: { fillColor: [11, 42, 74], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 140;
  const sigY = Math.min(180, finalY + 18);

  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 84, sigY);
  doc.line(115, sigY, 185, sigY);
  doc.line(215, sigY, 283, sigY);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Prepared By: ${params.authorizedOfficer}`, 14, sigY + 5);
  doc.text('Head of Department / Unit Signature & Date', 115, sigY + 5);
  doc.text('Director of Human Resources / CMD Stamp', 215, sigY + 5);

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}
