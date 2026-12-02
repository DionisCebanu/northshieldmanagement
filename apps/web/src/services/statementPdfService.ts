// Dependency-free PDF layout. All coordinates are in US Letter points.
export type StatementDocument = {
  heading: string;
  title: string;
  rows: { date: string; description: string; amount: string; balance: string }[];
  opening?: string;
  closing?: string;
  accountNumber?: string;
  transitNumber?: string;
};

function pdfText(value: string): string {
  return value.replace(/•/g, '*').replace(/[–—−]/g, '-')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
    .replace(/[\\()]/g, '\\$&');
}

export function buildStatementPdf(document: StatementDocument): Uint8Array {
  const objects = ['', '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'];
  const pages: number[] = [];
  const balanceOnly = document.title === 'Proof of balance';
  const lines = document.rows.flatMap(row => {
    const parts = row.description.match(/.{1,38}/g) ?? [''];
    return parts.map((description, index) => ({
      date: index === 0 ? row.date : '', description,
      amount: index === 0 ? row.amount : '', balance: index === 0 ? row.balance : '',
    }));
  });
  const chunks: typeof lines[] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += 22) {
    chunks.push(lines.slice(i, i + 22));
  }
  chunks.forEach((chunk, index) => {
    const commands: string[] = [];
    const navy = '0.06 0.18 0.31';
    const muted = '0.32 0.39 0.47';
    function text(value: string, x: number, y: number, size = 10, font = 'F1', color = navy) {
      commands.push(`${color} rg BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfText(value)}) Tj ET`);
    }
    function rect(x: number, y: number, w: number, h: number, color: string) {
      commands.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
    }
    function right(value: string, x: number, y: number) {
      text(value, x - pdfText(value).length * 5.4, y, 9, 'F3');
    }
    // Shield mark matches the workspace's shield branding.
    rect(0, 706, 612, 86, navy);
    commands.push('1 1 1 RG 2 w 42 767 m 57 773 l 72 767 l 72 751 l 67 741 l 57 735 l 47 741 l 42 751 l h S');
    text('NorthShield Bank', 86, 752, 23, 'F2', '1 1 1');
    text('PERSONAL BANKING  /  DEMONSTRATION', 87, 733, 9, 'F1', '0.82 0.88 0.95');
    text(document.title, 40, 678, 18, 'F2');
    const headingLines = document.heading.match(/.{1,85}/g) ?? [];
    headingLines.slice(0, 3).forEach((line, i) => text(line, 40, 657 - i * 13, 10, 'F1', muted));
    if (index === 0 && document.opening) {
      rect(40, 586, 532, 28, '0.91 0.95 0.98');
      text('Opening balance', 50, 596, 11, 'F2');
      right(document.opening, 560, 596);
    }
    rect(40, 551, 532, 24, navy);
    text('Date', 50, 559, 10, 'F2', '1 1 1');
    text('Description', 125, 559, 10, 'F2', '1 1 1');
    if (!balanceOnly) text('Amount', 385, 559, 10, 'F2', '1 1 1');
    text('Balance', 515, 559, 10, 'F2', '1 1 1');
    chunk.forEach((row, i) => {
      const y = 535 - i * 19;
      if (i % 2 === 0) rect(40, y - 6, 532, 19, '0.95 0.97 0.98');
      text(row.date, 50, y, 9);
      text(row.description, 125, y, 9);
      if (!balanceOnly) right(row.amount, 460, y);
      right(row.balance, 560, y);
    });
    if (!chunk.length) text('No matching transactions.', 50, 535, 10, 'F1', muted);
    if (index === chunks.length - 1 && document.closing) {
      const y = 520 - chunk.length * 19;
      rect(40, y - 7, 532, 28, '0.91 0.95 0.98');
      text('Closing balance', 50, y + 3, 11, 'F2');
      right(document.closing, 560, y + 3);
    }
    rect(40, 76, 532, 1, '0.75 0.81 0.87');
    text(`Account: ${document.accountNumber ?? 'Not recorded'}   |   Transit: ${document.transitNumber ?? 'Not recorded'}`, 40, 59, 10, 'F2');
    text('Fictional banking document - not valid as financial evidence.', 40, 42, 9, 'F1', muted);
    text(`Page ${index + 1} of ${chunks.length}`, 510, 42, 9, 'F1', muted);
    const stream = commands.join('\n');
    const pageId = objects.length + 1;
    pages.push(pageId);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${pageId + 1} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map(id => `${id} 0 R`).join(' ')}] >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(pdf, char => char.charCodeAt(0));
}

export function downloadStatement(document: StatementDocument, filename: string): void {
  const bytes = buildStatementPdf(document);
  const buffer = new ArrayBuffer(bytes.byteLength);
const pdfBytes = new Uint8Array(buffer);

pdfBytes.set(bytes);

// Create the PDF file.
const blob = new Blob([buffer], {
    type: 'application/pdf'
});

// Create the download URL.
const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
