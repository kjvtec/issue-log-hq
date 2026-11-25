import ExcelJS from 'exceljs';
import { KeyDevItem } from '@/types';

function formatDisplayDate(target: string): string {
  if (!target || target.toUpperCase() === 'TBD') return 'TBD';
  const d = new Date(target);
  if (Number.isNaN(d.getTime())) return target;
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export async function exportKeyDevToExcel(items: KeyDevItem[], scopeLabel = 'All Apps'): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Jiffy Issue & Key Dev Tracker';
  wb.created = new Date();

  const ws = wb.addWorksheet('Key DEV', {
    views: [{ state: 'frozen', ySplit: 2 }],
  });

  // Title Row
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `Key Development Items & Next Actions (JIFFY POS PROJECT) — ${scopeLabel}`;
  titleCell.font = { name: 'Tahoma', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0C2553' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  // Header Row
  const headers = [
    'No.',
    'App',
    'Function',
    'Application Source',
    'Next Action',
    'Status',
    'Target',
    'PIC',
    'Remark',
  ];
  const headerRow = ws.getRow(2);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF0C2553' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFCB06' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF0C2553' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  headerRow.height = 24;

  // Sort items by item_no, then step_order
  const sorted = [...items].sort((a, b) => {
    if (a.item_no !== b.item_no) return a.item_no - b.item_no;
    return a.step_order - b.step_order;
  });

  sorted.forEach((item, index) => {
    const rowIdx = index + 3;
    const row = ws.getRow(rowIdx);
    const values = [
      item.item_no,
      item.app,
      item.function_name,
      item.app_source,
      item.next_action,
      item.status,
      formatDisplayDate(item.target_date),
      item.pic || '-',
      item.remark || '',
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = { name: 'Tahoma', size: 10, color: { argb: 'FF1E293B' } };
      cell.alignment = {
        vertical: 'top',
        horizontal:
          colIdx === 0 || colIdx === 1 || colIdx === 3 || colIdx === 5 || colIdx === 6 || colIdx === 7
            ? 'center'
            : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      // Status cell badge color
      if (colIdx === 5) {
        if (item.status === 'Completed') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
          cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF065F46' } };
        } else if (item.status === 'In Progress') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
          cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF1E40AF' } };
        } else if (item.status === 'Testing / UAT') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
          cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF92400E' } };
        } else if (item.status === 'Blocked') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
          cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF991B1B' } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
          cell.font = { name: 'Tahoma', size: 10, color: { argb: 'FF475569' } };
        }
      }
    });
  });

  ws.columns = [
    { width: 7 },  // No.
    { width: 12 }, // App
    { width: 30 }, // Function
    { width: 16 }, // Application Source
    { width: 54 }, // Next Action
    { width: 16 }, // Status
    { width: 15 }, // Target
    { width: 16 }, // PIC
    { width: 38 }, // Remark
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  a.href = url;
  a.download = `JIFFY-Key_Dev_Items_Next_Actions_${today}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
