'use strict';
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, HeadingLevel,
  BorderStyle, ShadingType,
} = require('docx');
const fmt = require('../lib/format');
const { TYPES } = require('./exam');

const BRAND = '4F46E5';

function cell(text, { bold = false, fill = null, align = AlignmentType.LEFT, color = '1E293B' } = {}) {
  return new TableCell({
    children: [new Paragraph({ alignment: align, children: [new TextRun({ text: String(text), bold, color, size: 20 })] })],
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
  });
}

function table(headers, rows, widths) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: widths,
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((h) => cell(h, { bold: true, fill: 'EEF2FF', color: BRAND })) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, { align: i === 0 ? AlignmentType.LEFT : AlignmentType.CENTER })) })),
    ],
  });
}

function heading(text) {
  return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 320, after: 140 }, children: [new TextRun({ text, color: BRAND, bold: true })] });
}

async function buildDocx({ user, m, exams, subs, siteName }) {
  const name = user.full_name || user.username;
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [new TextRun({ text: `${siteName} platformasi`, color: BRAND, bold: true, size: 22 })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.TITLE,
      spacing: { after: 240 },
      children: [new TextRun({ text: "O'quv natijalari hisoboti", bold: true, size: 40 })],
    }),
    new Paragraph({ children: [new TextRun({ text: 'Talaba: ', bold: true }), new TextRun(name)] }),
    new Paragraph({ children: [new TextRun({ text: 'Login: ', bold: true }), new TextRun(user.username)] }),
    ...(user.group_name ? [new Paragraph({ children: [new TextRun({ text: 'Guruh: ', bold: true }), new TextRun(user.group_name)] })] : []),
    new Paragraph({ children: [new TextRun({ text: 'Sana: ', bold: true }), new TextRun(fmt.dateTime(new Date()))] }),

    heading("Nazorat ko'rsatkichlari"),
    table(
      ['Nazorat turi', 'Natija'],
      [
        ['Joriy nazorat (amaliy topshiriqlar)', `${m.joriy_ball} ball`],
        ["Oraliq nazorat (o'quv modullari)", `${m.oraliq_ball} ball`],
        ['Yakuniy nazorat (test sinovlari)', `${m.yakuniy_ball} ball`],
        ["UMUMIY O'ZLASHTIRISH DARAJASI", `${m.total_mastery}%`],
      ],
      [6500, 2500],
    ),
    new Paragraph({
      spacing: { before: 120 },
      children: [
        new TextRun({
          text: `Formula: ((Oraliq + Joriy) / 2) × ${100 - m.final_weight}% + Yakuniy × ${m.final_weight}%. Sertifikat chegarasi: ${m.threshold}%.`,
          italics: true, size: 18, color: '64748B',
        }),
      ],
    }),

    heading("O'quv modullari bo'yicha progress"),
    table(
      ['Modul', 'Bajarildi', 'Foiz'],
      [
        ['Elementar kurslar', `${m.e_done} / ${m.e_total}`, `${m.e_percent}%`],
        ['Adaptive kurslar', `${m.a_done} / ${m.a_total}`, `${m.a_percent}%`],
        ["Neyrotarmoq (tayanch elementlar)", `${m.n_done} / ${m.n_total}`, `${m.n_percent}%`],
      ],
      [5000, 2000, 2000],
    ),
  ];

  if (exams.length) {
    children.push(
      heading('Test sinovlari'),
      table(
        ['Fan', 'Turi', "To'g'ri", 'Natija', 'Baho', 'Sana'],
        exams.map((e) => [
          e.subject_name, (TYPES[e.exam_type] || {}).name || e.exam_type, `${e.correct_answers}/${e.total_questions}`,
          `${Math.round(e.score)}%`, e.final_grade || '—', fmt.shortDate(e.finished_at),
        ]),
        [2600, 1600, 1100, 1100, 900, 1300],
      ),
    );
  }
  if (subs.length) {
    children.push(
      heading('Amaliy topshiriqlar'),
      table(
        ['Topshiriq', 'Holat', 'Baho', 'Topshirilgan'],
        subs.map((s) => [s.title, s.is_graded ? 'Baholangan' : 'Tekshirilmoqda', s.is_graded ? String(s.grade) : '—', fmt.shortDate(s.submitted_at)]),
        [4400, 1800, 1200, 1600],
      ),
    );
  }

  const doc = new Document({
    creator: siteName,
    title: `O'quv natijalari — ${name}`,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children }],
  });
  return Packer.toBuffer(doc);
}

module.exports = { buildDocx };
