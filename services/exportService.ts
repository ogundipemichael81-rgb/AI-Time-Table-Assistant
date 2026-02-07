import ExcelJS from 'exceljs';
import { 
  Document, 
  Packer, 
  Paragraph, 
  Table, 
  TableCell, 
  TableRow, 
  WidthType, 
  TextRun, 
  HeadingLevel, 
  AlignmentType,
  BorderStyle,
  PageBreak
} from 'docx';
import saveAs from 'file-saver';
import { AppState, DAYS } from '../types';

const SCHOOL_TERM = "2024/2025 Session - First Term";

// --- EXCEL EXPORT ---

export const exportToExcel = async (state: AppState) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Parentyn AI Scheduler';
  workbook.created = new Date();

  // Helper to generate a timetable sheet
  const createTimetableSheet = (sheetName: string, title: string, subtitle: string, scheduleData: Record<string, any>) => {
    // Sanitize sheet name (max 31 chars, no invalid chars)
    const safeName = sheetName.replace(/[\\/?*[\]]/g, "").substring(0, 31);
    const sheet = workbook.addWorksheet(safeName, {
      views: [{ state: 'frozen', xSplit: 1, ySplit: 3 }] // Freeze first column (Day) and top headers
    });

    // 1. School Header
    sheet.mergeCells('A1:H1');
    const titleCell = sheet.getCell('A1');
    titleCell.value = state.config.name.toUpperCase();
    titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.alignment = { horizontal: 'center' };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } }; // Indigo 700

    // 2. Sub-Header (Class/Teacher Name + Term)
    sheet.mergeCells('A2:H2');
    const subTitleCell = sheet.getCell('A2');
    subTitleCell.value = `${title} | ${subtitle} | ${SCHOOL_TERM}`;
    subTitleCell.font = { name: 'Arial', size: 11, bold: true };
    subTitleCell.alignment = { horizontal: 'center' };
    subTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } }; // Indigo 50

    // 3. Grid Header (Periods)
    const headerRow = sheet.getRow(3);
    headerRow.values = ['Day', ...state.config.periods.map(p => `${p.label}\n${p.startTime}-${p.endTime}`)];
    headerRow.height = 30;
    headerRow.font = { name: 'Arial', size: 10, bold: true };
    headerRow.eachCell((cell, colNumber) => {
       cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } }; // Slate 300
       cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
       cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
    });

    // 4. Data Rows (Days)
    DAYS.forEach(day => {
        const rowValues: any[] = [day];
        state.config.periods.forEach(period => {
             if (period.isBreak) {
                 rowValues.push('BREAK');
             } else {
                 const entry = scheduleData[day]?.[period.id];
                 if (entry) {
                     // If we have an entry object, format it string
                     // This function receives pre-processed simplified data strings or raw entry objects?
                     // Let's assume we pass raw data structure and process here.
                     // But to be generic for Class/Teacher view, we'll pass a resolver or pre-processed map.
                     // Let's change param scheduleData to be the look-up function or map.
                     // Actually, simplified: pass a value map: Record<PeriodId, string>
                     rowValues.push(entry);
                 } else {
                     rowValues.push('');
                 }
             }
        });
        const row = sheet.addRow(rowValues);
        row.height = 40; // Adequate height for text
        
        // Style Data Cells
        row.eachCell((cell, colNumber) => {
            cell.alignment = { vertical: 'middle', wrapText: true, horizontal: 'center' };
            cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} };
            
            // First column (Day) Styling
            if (colNumber === 1) {
                cell.font = { bold: true };
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }; // Slate 100
            }
            // Break column styling
            if (cell.value === 'BREAK') {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEEEE' } };
                cell.font = { color: { argb: 'FF999999' }, size: 8 };
            }
        });
    });

    // Auto width columns (approximate)
    sheet.columns = [
        { width: 15 }, // Day
        ...state.config.periods.map(() => ({ width: 18 }))
    ];
  };

  // --- Generate Class Sheets ---
  state.classes.forEach(cls => {
     // Prepare data: Day -> PeriodId -> "Subject \n Teacher"
     const classData: Record<string, Record<number, string>> = {};
     DAYS.forEach(day => {
         classData[day] = {};
         state.config.periods.forEach(p => {
             const entry = state.timetable[cls.id]?.[day]?.[p.id];
             if (entry && entry.subjectId) {
                 const sub = state.subjects.find(s => s.id === entry.subjectId)?.name || 'Unknown';
                 const teacher = state.teachers.find(t => t.id === entry.teacherId)?.name || 'No Teacher';
                 classData[day][p.id] = `${sub}\n(${teacher})`;
             }
         });
     });
     createTimetableSheet(`C-${cls.name}`, cls.name, "Class Timetable", classData);
  });

  // --- Generate Teacher Sheets ---
  state.teachers.forEach(teacher => {
      const teacherData: Record<string, Record<number, string>> = {};
      DAYS.forEach(day => {
          teacherData[day] = {};
          // Search all classes for this teacher
          state.classes.forEach(cls => {
              state.config.periods.forEach(p => {
                  const entry = state.timetable[cls.id]?.[day]?.[p.id];
                  if (entry && entry.teacherId === teacher.id) {
                       const sub = state.subjects.find(s => s.id === entry.subjectId)?.name || 'Unknown';
                       // Store "Subject (Class)"
                       teacherData[day][p.id] = `${sub}\n[${cls.name}]`;
                  }
              });
          });
      });
      createTimetableSheet(`T-${teacher.name}`, teacher.name, "Teacher Timetable", teacherData);
  });

  // Download
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `Parentyn_Timetable_${Date.now()}.xlsx`);
};


// --- WORD EXPORT ---

export const exportToWord = async (state: AppState) => {
    
    const children: any[] = [];

    // Helper to create a timetable table for docx
    const createDocxTable = (title: string, subtitle: string, getData: (day: string, pId: number) => string) => {
        
        // Header Row
        const headerCells = [
            new TableCell({
                children: [new Paragraph({ text: "Day", run: { bold: true } })],
                width: { size: 15, type: WidthType.PERCENTAGE },
                shading: { fill: "E2E8F0" }, // Slate 200
            }),
            ...state.config.periods.map(p => new TableCell({
                children: [new Paragraph({ text: p.label, alignment: AlignmentType.CENTER, run: { size: 16 } })], // size is half-points, 16=8pt
                width: { size: 85 / state.config.periods.length, type: WidthType.PERCENTAGE },
                shading: { fill: "F1F5F9" },
            }))
        ];

        const rows = [
            new TableRow({ children: headerCells, tableHeader: true })
        ];

        // Data Rows
        DAYS.forEach(day => {
            const cells = [
                new TableCell({
                    children: [new Paragraph({ text: day, run: { bold: true } })],
                    shading: { fill: "F8FAFC" }
                })
            ];

            state.config.periods.forEach(p => {
                if (p.isBreak) {
                    cells.push(new TableCell({
                        children: [new Paragraph({ text: "BREAK", alignment: AlignmentType.CENTER, run: { size: 14, color: "94A3B8" } })],
                        shading: { fill: "F1F5F9" }
                    }));
                } else {
                    const content = getData(day, p.id);
                    cells.push(new TableCell({
                        children: [new Paragraph({ text: content, alignment: AlignmentType.CENTER, run: { size: 18 } })],
                    }));
                }
            });

            rows.push(new TableRow({ children: cells }));
        });

        return [
            new Paragraph({
                text: `${state.config.name} - ${SCHOOL_TERM}`,
                heading: HeadingLevel.HEADING_2,
                alignment: AlignmentType.CENTER,
                spacing: { before: 200, after: 100 }
            }),
            new Paragraph({
                text: `${title} - ${subtitle}`,
                heading: HeadingLevel.HEADING_3,
                alignment: AlignmentType.CENTER,
                spacing: { after: 300 }
            }),
            new Table({
                rows: rows,
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                    top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                    bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                    left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                    right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                    insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                    insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                }
            }),
            new Paragraph({ text: "", pageBreakBefore: true }) // Page break after each table
        ];
    };

    // 1. Generate Class Tables
    state.classes.forEach(cls => {
        children.push(...createDocxTable(cls.name, "Class Timetable", (day, pId) => {
            const entry = state.timetable[cls.id]?.[day]?.[pId];
            if (!entry || !entry.subjectId) return "";
            const sub = state.subjects.find(s => s.id === entry.subjectId)?.name || '';
            const t = state.teachers.find(t => t.id === entry.teacherId)?.name || '';
            return `${sub}\n(${t})`;
        }));
    });

    // 2. Generate Teacher Tables (Optional, but useful)
    state.teachers.forEach(teacher => {
         children.push(...createDocxTable(teacher.name, "Teacher Timetable", (day, pId) => {
             // Find class
             let content = "";
             state.classes.forEach(cls => {
                const entry = state.timetable[cls.id]?.[day]?.[pId];
                if (entry && entry.teacherId === teacher.id) {
                    const sub = state.subjects.find(s => s.id === entry.subjectId)?.name || '';
                    content = `${sub}\n[${cls.name}]`;
                }
             });
             return content;
         }));
    });

    const doc = new Document({
        creator: "Parentyn AI",
        sections: [{
            properties: {},
            children: children
        }]
    });

    const blob = await Packer.toBlob(doc);
    saveAs(blob, `Parentyn_Printable_${Date.now()}.docx`);
};