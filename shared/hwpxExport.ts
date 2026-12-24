import { DAYS, TimetableState } from './types.ts';
import {
  HmlCardData,
  HmlExportOptions,
  buildHmlCards,
  generateTimetableHml,
} from './hmlExport.ts';
import {
  HWPX_CONTAINER_RDF,
  HWPX_CONTAINER_XML,
  HWPX_CONTENT_HPF,
  HWPX_HEADER_XML,
  HWPX_MANIFEST_XML,
  HWPX_SECPR_CTRL_XML,
  HWPX_SEC_OPEN_TAG,
  HWPX_SETTINGS_XML,
  HWPX_VERSION_XML,
} from './hwpxTemplate.ts';

export interface HwpxExportResult {
  bytes: Uint8Array;
  filename: string;
  cardCount: number;
  pageCount: number;
  sectionXml: string;
}

const textEncoder = new TextEncoder();

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Precomputed IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Pure TypeScript zero-dependency ZIP writer using STORE (method 0).
 * OPC/HWPX requires `mimetype` as the very first uncompressed entry with no extra field.
 */
function buildStoreZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32(data);
    const size = data.length;

    // Local file header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // method = STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date (2022-01-01)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra length
    local.set(nameBytes, 30);

    locals.push(local, data);

    // Central directory header (46 bytes + name)
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // method = STORE
    cv.setUint16(12, 0, true); // mod time
    cv.setUint16(14, 0x5421, true); // mod date
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // extra length
    cv.setUint16(32, 0, true); // comment length
    cv.setUint16(34, 0, true); // disk number start
    cv.setUint16(36, 0, true); // internal attrs
    cv.setUint32(38, 0, true); // external attrs
    cv.setUint32(42, offset, true); // local header offset
    central.set(nameBytes, 46);

    centrals.push(central);
    offset += local.length + data.length;
  }

  let cdSize = 0;
  for (const c of centrals) cdSize += c.length;

  // End of central directory record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const b of locals) {
    out.set(b, pos);
    pos += b.length;
  }
  for (const b of centrals) {
    out.set(b, pos);
    pos += b.length;
  }
  out.set(eocd, pos);
  return out;
}

function buildParagraphs(lines: string[], charPrId: number, paraPrId = 1): string {
  if (lines.length === 0) {
    return `<hp:p id="0" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPrId}"/></hp:p>`;
  }
  return lines
    .map(
      (line) =>
        `<hp:p id="0" paraPrIDRef="${paraPrId}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPrId}"><hp:t>${escapeXml(line)}</hp:t></hp:run></hp:p>`,
    )
    .join('');
}

function buildSubList(
  contentXml: string,
  vertAlign: 'TOP' | 'CENTER' = 'CENTER',
  lineWrap: 'BREAK' | 'SQUEEZE' = 'BREAK',
): string {
  return (
    `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="${lineWrap}" vertAlign="${vertAlign}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">` +
    contentXml +
    `</hp:subList>`
  );
}

function buildCell(params: {
  borderFillId: number;
  header: boolean;
  colAddr: number;
  rowAddr: number;
  colSpan?: number;
  rowSpan?: number;
  width: number;
  height: number;
  margin?: { left: number; right: number; top: number; bottom: number };
  subListXml: string;
}): string {
  const m = params.margin ?? { left: 28, right: 28, top: 0, bottom: 0 };
  const colSpan = params.colSpan ?? 1;
  const rowSpan = params.rowSpan ?? 1;
  return (
    `<hp:tc name="" header="${params.header ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${params.borderFillId}">` +
    params.subListXml +
    `<hp:cellAddr colAddr="${params.colAddr}" rowAddr="${params.rowAddr}"/>` +
    `<hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/>` +
    `<hp:cellSz width="${params.width}" height="${params.height}"/>` +
    `<hp:cellMargin left="${m.left}" right="${m.right}" top="${m.top}" bottom="${m.bottom}"/>` +
    `</hp:tc>`
  );
}

function buildHwpxCardTable(
  card: HmlCardData,
  tableWidth: number,
  tableHeight: number,
  nextId: () => number,
  isEmbedded: boolean,
): string {
  const dayCount = card.headers.length;
  const colCount = 1 + dayCount;
  const rowCount = 3 + card.rows.length;

  const periodColW = Math.round(tableWidth * (isEmbedded ? 0.115 : 0.1));
  const dayColW = Math.floor((tableWidth - periodColW) / dayCount);
  const lastDayColW = tableWidth - periodColW - dayColW * (dayCount - 1);
  const dayWidths = Array.from({ length: dayCount }, (_, i) =>
    i === dayCount - 1 ? lastDayColW : dayColW,
  );

  const titleH = isEmbedded ? 1317 : 1900;
  const semH = isEmbedded ? 950 : 1250;
  const headerH = isEmbedded ? 2000 : 2200;
  const bodyTotalH = Math.max(8000, tableHeight - titleH - semH - headerH);
  const rowH = Math.floor(bodyTotalH / Math.max(1, card.rows.length));

  const leftSpan = Math.floor(colCount / 2);
  const rightSpan = colCount - leftSpan;
  const leftW = periodColW + dayWidths.slice(0, leftSpan - 1).reduce((s, w) => s + w, 0);
  const rightW = tableWidth - leftW;

  const bodyCharPr = card.dense ? 11 : 9;
  const periodCharPr = card.dense ? 6 : 8;
  const semCharPr = isEmbedded ? 5 : 6;

  const rowsXml: string[] = [];

  // R0: Title
  rowsXml.push(
    `<hp:tr>` +
      buildCell({
        borderFillId: 6,
        header: true,
        colAddr: 0,
        rowAddr: 0,
        colSpan: colCount,
        width: tableWidth,
        height: titleH,
        margin: { left: 0, right: 0, top: 0, bottom: 0 },
        subListXml: buildSubList(buildParagraphs([card.title], 10, 1), 'CENTER', 'BREAK'),
      }) +
      `</hp:tr>`,
  );

  // R1: Semester (left) + Target/Room/Teacher/Class (right)
  rowsXml.push(
    `<hp:tr>` +
      buildCell({
        borderFillId: 4,
        header: true,
        colAddr: 0,
        rowAddr: 1,
        colSpan: leftSpan,
        width: leftW,
        height: semH,
        subListXml: buildSubList(buildParagraphs([card.semesterLabel], semCharPr, 3), 'CENTER', 'BREAK'),
      }) +
      buildCell({
        borderFillId: 4,
        header: true,
        colAddr: leftSpan,
        rowAddr: 1,
        colSpan: rightSpan,
        width: rightW,
        height: semH,
        subListXml: buildSubList(buildParagraphs([card.rightLabel], semCharPr, 2), 'CENTER', 'BREAK'),
      }) +
      `</hp:tr>`,
  );

  // R2: Corner + Day headers (BorderFill 16, 7, 8 matching weektable.hml)
  let headerCells = buildCell({
    borderFillId: 16,
    header: true,
    colAddr: 0,
    rowAddr: 2,
    width: periodColW,
    height: headerH,
    margin: { left: 141, right: 141, top: 141, bottom: 141 },
    subListXml: buildSubList(buildParagraphs([], 6, 3), 'CENTER', 'BREAK'),
  });
  card.headers.forEach((h, i) => {
    headerCells += buildCell({
      borderFillId: i === dayCount - 1 ? 8 : 7,
      header: true,
      colAddr: 1 + i,
      rowAddr: 2,
      width: dayWidths[i],
      height: headerH,
      margin: { left: 100, right: 100, top: 0, bottom: 0 },
      subListXml: buildSubList(buildParagraphs([h], 7, 1), 'CENTER', 'BREAK'),
    });
  });
  rowsXml.push(`<hp:tr>${headerCells}</hp:tr>`);

  // R3..: Body rows
  card.rows.forEach((row, ri) => {
    const rowAddr = 3 + ri;
    const isFirst = ri === 0;
    const isLast = ri === card.rows.length - 1;
    const periodBf = isFirst ? 13 : isLast ? 15 : 14;
    const periodLines = row.subLabel ? [row.label, row.subLabel] : [row.label];

    let rowCells = buildCell({
      borderFillId: periodBf,
      header: false,
      colAddr: 0,
      rowAddr,
      width: periodColW,
      height: rowH,
      subListXml: buildSubList(buildParagraphs(periodLines, periodCharPr, 1), 'CENTER', 'BREAK'),
    });

    row.cells.forEach((lines, ci) => {
      const isLastCol = ci === dayCount - 1;
      let cellBf = 3;
      if (isFirst && isLastCol) cellBf = 11;
      else if (isFirst) cellBf = 5;
      else if (isLast && isLastCol) cellBf = 9;
      else if (isLast) cellBf = 10;
      else if (isLastCol) cellBf = 12;

      const paraAlign = card.dense ? 3 : 1;
      rowCells += buildCell({
        borderFillId: cellBf,
        header: false,
        colAddr: 1 + ci,
        rowAddr,
        width: dayWidths[ci],
        height: rowH,
        margin: { left: 56, right: 56, top: 28, bottom: 28 },
        subListXml: buildSubList(buildParagraphs(lines, bodyCharPr, paraAlign), 'CENTER', 'BREAK'),
      });
    });

    rowsXml.push(`<hp:tr>${rowCells}</hp:tr>`);
  });

  const outMargin = isEmbedded
    ? `<hp:outMargin left="283" right="283" top="283" bottom="283"/>`
    : `<hp:outMargin left="0" right="0" top="0" bottom="0"/>`;
  const textWrap = isEmbedded ? 'SQUARE' : 'TOP_AND_BOTTOM';
  const zOrder = isEmbedded ? 1 : 0;

  return (
    `<hp:tbl id="${nextId()}" zOrder="${zOrder}" numberingType="TABLE" textWrap="${textWrap}" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCount}" colCnt="${colCount}" cellSpacing="0" borderFillIDRef="3" noAdjust="0">` +
    `<hp:sz width="${tableWidth}" widthRelTo="ABSOLUTE" height="${tableHeight}" heightRelTo="ABSOLUTE" protect="0"/>` +
    `<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>` +
    outMargin +
    `<hp:inMargin left="0" right="0" top="0" bottom="0"/>` +
    rowsXml.join('') +
    `</hp:tbl>`
  );
}

export function generateTimetableHwpx(
  state: TimetableState,
  options: HmlExportOptions,
): HwpxExportResult {
  const cards = buildHmlCards(state, options);
  const fallbackMeta = generateTimetableHml(state, options);
  const effectiveCards: HmlCardData[] =
    cards.length > 0
      ? cards
      : [
          {
            key: 'empty',
            title: options.title,
            semesterLabel: options.semesterLabel,
            rightLabel: '(선택된 항목 없음)',
            headers: options.includeSaturday
              ? [...DAYS.map((d) => `${d}요일`), '토요일']
              : DAYS.map((d) => `${d}요일`),
            rows: [],
          },
        ];

  let tblId = 1899474264;
  const nextId = () => ++tblId;

  const perPage = options.layout === '4up' ? 4 : options.layout === '2up' ? 2 : 1;
  const pages: HmlCardData[][] = [];
  for (let i = 0; i < effectiveCards.length; i += perPage) {
    pages.push(effectiveCards.slice(i, i + perPage));
  }

  const pageParas = pages.map((pageCards, pageIdx) => {
    const isFirstPage = pageIdx === 0;
    const secRun = isFirstPage ? `<hp:run charPrIDRef="1">${HWPX_SECPR_CTRL_XML}</hp:run>` : '';

    let tableXml = '';
    if (options.layout === '1up') {
      tableXml = buildHwpxCardTable(pageCards[0], 77952, 51500, nextId, false);
    } else {
      const outerRows = options.layout === '4up' ? 2 : 1;
      const outerCols = 2;
      const cellW = 38976;
      const cellH = options.layout === '4up' ? 26233 : 52466;
      const innerW = 36152;
      const innerH = options.layout === '4up' ? 22800 : 46000;

      const outerRowsXml: string[] = [];
      for (let r = 0; r < outerRows; r++) {
        let cellsXml = '';
        for (let c = 0; c < outerCols; c++) {
          const card = pageCards[r * outerCols + c];
          const innerContent = card
            ? `<hp:p id="0" paraPrIDRef="5" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="1">${buildHwpxCardTable(card, innerW, innerH, nextId, true)}<hp:t/></hp:run></hp:p>`
            : `<hp:p id="0" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="1"/></hp:p>`;

          cellsXml += buildCell({
            borderFillId: 18,
            header: false,
            colAddr: c,
            rowAddr: r,
            width: cellW,
            height: cellH,
            margin: { left: 0, right: 0, top: 0, bottom: 0 },
            subListXml: buildSubList(innerContent, 'CENTER', 'BREAK'),
          });
        }
        outerRowsXml.push(`<hp:tr>${cellsXml}</hp:tr>`);
      }

      tableXml =
        `<hp:tbl id="${nextId()}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${outerRows}" colCnt="${outerCols}" cellSpacing="0" borderFillIDRef="3" noAdjust="0">` +
        `<hp:sz width="77952" widthRelTo="ABSOLUTE" height="52466" heightRelTo="ABSOLUTE" protect="0"/>` +
        `<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>` +
        `<hp:outMargin left="0" right="0" top="0" bottom="0"/>` +
        `<hp:inMargin left="0" right="0" top="0" bottom="0"/>` +
        outerRowsXml.join('') +
        `</hp:tbl>`;
    }

    return `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="${isFirstPage ? 0 : 1}" columnBreak="0" merged="0">${secRun}<hp:run charPrIDRef="1">${tableXml}<hp:t/></hp:run></hp:p>`;
  });

  const sectionXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>` +
    HWPX_SEC_OPEN_TAG +
    pageParas.join('') +
    `</hs:sec>`;

  const prvText = effectiveCards
    .slice(0, 8)
    .map((c) => `${c.title} - ${c.semesterLabel} - ${c.rightLabel}`)
    .join('\r\n');

  const bytes = buildStoreZip([
    { name: 'mimetype', data: textEncoder.encode('application/hwp+zip') },
    { name: 'version.xml', data: textEncoder.encode(HWPX_VERSION_XML) },
    { name: 'Contents/header.xml', data: textEncoder.encode(HWPX_HEADER_XML) },
    { name: 'Contents/section0.xml', data: textEncoder.encode(sectionXml) },
    { name: 'Preview/PrvText.txt', data: textEncoder.encode(prvText) },
    { name: 'settings.xml', data: textEncoder.encode(HWPX_SETTINGS_XML) },
    { name: 'META-INF/container.rdf', data: textEncoder.encode(HWPX_CONTAINER_RDF) },
    { name: 'Contents/content.hpf', data: textEncoder.encode(HWPX_CONTENT_HPF) },
    { name: 'META-INF/container.xml', data: textEncoder.encode(HWPX_CONTAINER_XML) },
    { name: 'META-INF/manifest.xml', data: textEncoder.encode(HWPX_MANIFEST_XML) },
  ]);

  const filename = fallbackMeta.filename.replace(/\.hml$/i, '.hwpx');

  return {
    bytes,
    filename,
    cardCount: effectiveCards.length,
    pageCount: pages.length,
    sectionXml,
  };
}
