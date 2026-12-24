import {
  DAYS,
  DayOfWeek,
  GRADES,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  SpecialRoom,
  TimetableState,
} from './types.ts';
import { buildRealTimeBlocks, getLessonInterval, getLessonTimeBlockId } from './conflicts.ts';
import { WEEKTABLE_HEAD_XML, WEEKTABLE_SECDEF_XML, WEEKTABLE_TAIL_XML } from './hmlTemplate.ts';

export type HmlExportMode = 'rooms' | 'master' | 'teachers' | 'classes';
export type HmlPageLayout = '4up' | '2up' | '1up';
export type HmlRowMode = 'periods6' | 'blocks7';

export interface HmlExportOptions {
  mode: HmlExportMode;
  layout: HmlPageLayout;
  title: string;
  semesterLabel: string;
  includeSaturday: boolean;
  rowMode: HmlRowMode;
  subjectFilter: 'all' | 'science' | 'pe';
  showTeacher: boolean;
  showRoom: boolean;
  showSubject: boolean;
  showTime: boolean;
  selectedRoomIds: string[];
  selectedTeacherIds: string[];
  selectedClassLabels: string[];
}

export interface HmlCardRow {
  label: string;
  subLabel?: string;
  cells: string[][]; // each cell is an array of display lines
}

export interface HmlCardData {
  key: string;
  title: string;
  semesterLabel: string;
  rightLabel: string;
  headers: string[];
  rows: HmlCardRow[];
  dense?: boolean;
}

export interface HmlExportResult {
  xml: string;
  filename: string;
  cardCount: number;
  pageCount: number;
}

export function createDefaultHmlOptions(
  state: TimetableState,
  mode: HmlExportMode = 'rooms',
): HmlExportOptions {
  const roomIds = [...state.rooms.map((r) => r.id), 'classroom'];
  const teacherIds = state.teachers.map((t) => t.id);
  const classLabels: string[] = [];
  for (const g of [6, 5, 4] as const) {
    const cnt = state.schedules[g]?.classCount ?? 0;
    for (let i = 1; i <= cnt; i++) classLabels.push(`${g}-${i}`);
  }
  return {
    mode,
    layout: mode === 'master' ? '1up' : '4up',
    title: '시 간 표',
    semesterLabel: `${state.year}학년도 1학기`,
    includeSaturday: false,
    rowMode: mode === 'master' ? 'blocks7' : 'periods6',
    subjectFilter: 'all',
    showTeacher: true,
    showRoom: mode === 'teachers' || mode === 'classes',
    showSubject: true,
    showTime: false,
    selectedRoomIds: roomIds,
    selectedTeacherIds: teacherIds,
    selectedClassLabels: classLabels,
  };
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getShortRoomCode(roomId: string | null, roomMap: Map<string, SpecialRoom>): string {
  if (!roomId) return '미배정';
  if (roomId === 'classroom') return '교실';
  switch (roomId) {
    case 'sci-1':
      return '과1';
    case 'sci-2':
      return '과2';
    case 'gym-1':
      return '체1';
    case 'gym-2':
      return '체2';
    case 'futsal-1':
      return '풋1';
    case 'futsal-2':
      return '풋2';
    case 'gym-2f':
      return '2다';
    case 'gym-4f':
      return '4다';
    case 'powercourt':
      return '파코';
    default:
      return roomMap.get(roomId)?.shortName ?? roomId;
  }
}

function formatLessonLines(
  lesson: Lesson,
  mode: HmlExportMode,
  options: HmlExportOptions,
  state: TimetableState,
  teacherMap: Map<string, string>,
  roomMap: Map<string, SpecialRoom>,
): string[] {
  const sub = lesson.subject === 'science' ? '과학' : '체육';
  const tName =
    lesson.teacherId === HOMEROOM_TEACHER_ID
      ? '담임'
      : lesson.teacherId
        ? (teacherMap.get(lesson.teacherId) ?? '')
        : '';
  const rName =
    lesson.roomId === 'classroom'
      ? '교실'
      : lesson.roomId
        ? (roomMap.get(lesson.roomId)?.shortName ?? lesson.roomId)
        : '미배정';
  const iv = options.showTime ? getLessonInterval(lesson, state.schedules) : null;
  const timeLine = iv && !iv.missingTime ? `${iv.startStr}~${iv.endStr}` : '';

  const lines: string[] = [];

  if (mode === 'classes') {
    lines.push(options.showSubject ? sub : lesson.classLabel);
    if (options.showRoom) lines.push(`(${rName})`);
    if (options.showTeacher && tName) lines.push(tName);
    if (timeLine) lines.push(timeLine);
    return lines;
  }

  // rooms / teachers: line 1 mirrors weektable.hml format "5-2-과학", extra info on clean lines below
  let main = lesson.classLabel;
  if (options.showSubject) main += `-${sub}`;
  lines.push(main);

  if (options.showRoom && mode !== 'rooms') lines.push(`(${rName})`);
  if (options.showTeacher && mode !== 'teachers' && tName) lines.push(tName);
  if (timeLine) lines.push(timeLine);
  return lines;
}

function getRowSpecs(state: TimetableState, rowMode: HmlRowMode) {
  if (rowMode === 'blocks7') {
    const blocks = buildRealTimeBlocks(state.schedules);
    return blocks.map((b) => ({
      id: b.id,
      period: b.period,
      label:
        b.slotKind === 'preLunch'
          ? '4교시(전)'
          : b.slotKind === 'postLunch'
            ? '4교시(후)'
            : `${b.period}교시`,
      subLabel: b.rangeLabel,
      matches: (l: Lesson) => getLessonTimeBlockId(l, state.schedules) === b.id,
    }));
  }
  return PERIODS.map((p) => ({
    id: `p${p}`,
    period: p,
    label: `${p}교시`,
    subLabel: undefined as string | undefined,
    matches: (l: Lesson) => l.period === p,
  }));
}

export function buildHmlCards(state: TimetableState, options: HmlExportOptions): HmlCardData[] {
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t.name]));
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const dayList: DayOfWeek[] = [...DAYS];
  const headers = options.includeSaturday
    ? [...dayList.map((d) => `${d}요일`), '토요일']
    : dayList.map((d) => `${d}요일`);
  const rowSpecs = getRowSpecs(state, options.rowMode);
  const filterLesson = (l: Lesson) =>
    options.subjectFilter === 'all' || l.subject === options.subjectFilter;

  const cards: HmlCardData[] = [];

  if (options.mode === 'rooms') {
    const orderedIds = [
      ...state.rooms.map((r) => r.id),
      'classroom',
    ].filter((id) => options.selectedRoomIds.includes(id));

    for (const roomId of orderedIds) {
      const room = roomId === 'classroom' ? null : roomMap.get(roomId);
      const roomLessons = state.lessons.filter((l) => l.roomId === roomId && filterLesson(l));
      const rightLabel =
        roomId === 'classroom'
          ? `교실 (각 반 · 주 ${roomLessons.length}시간)`
          : `${room?.name ?? roomId} (주 ${roomLessons.length}시간)`;

      const rows: HmlCardRow[] = rowSpecs.map((rs) => ({
        label: rs.label,
        subLabel: options.showTime ? rs.subLabel : undefined,
        cells: headers.map((_h, idx) => {
          if (idx >= dayList.length) return [];
          const d = dayList[idx];
          const matched = roomLessons
            .filter((l) => l.day === d && rs.matches(l))
            .sort(
              (a, b) =>
                getLessonInterval(a, state.schedules).startMin -
                getLessonInterval(b, state.schedules).startMin,
            );
          return matched.flatMap((l) =>
            formatLessonLines(l, 'rooms', options, state, teacherMap, roomMap),
          );
        }),
      }));

      cards.push({
        key: `room:${roomId}`,
        title: options.title,
        semesterLabel: options.semesterLabel,
        rightLabel,
        headers,
        rows,
        dense: roomId === 'classroom',
      });
    }
    return cards;
  }

  if (options.mode === 'master') {
    const orderedRoomIds = [
      'sci-1',
      'sci-2',
      'gym-1',
      'gym-2',
      'futsal-1',
      'futsal-2',
      'gym-2f',
      'gym-4f',
      'powercourt',
      ...state.rooms
        .map((r) => r.id)
        .filter(
          (id) =>
            ![
              'sci-1',
              'sci-2',
              'gym-1',
              'gym-2',
              'futsal-1',
              'futsal-2',
              'gym-2f',
              'gym-4f',
              'powercourt',
            ].includes(id),
        ),
      'classroom',
    ];
    const filteredLessons = state.lessons.filter(filterLesson);
    const subTag =
      options.subjectFilter === 'all'
        ? '전체'
        : options.subjectFilter === 'science'
          ? '과학'
          : '체육';

    const rows: HmlCardRow[] = rowSpecs.map((rs) => ({
      label: rs.label,
      subLabel: rs.subLabel,
      cells: headers.map((_h, idx) => {
        if (idx >= dayList.length) return [];
        const d = dayList[idx];
        const slotLessons = filteredLessons.filter((l) => l.day === d && rs.matches(l));
        const lines: string[] = [];

        for (const rid of orderedRoomIds) {
          const rLessons = slotLessons.filter((l) => l.roomId === rid);
          if (rLessons.length === 0) continue;
          const code = getShortRoomCode(rid, roomMap);
          if (rid === 'classroom') {
            const labels = rLessons.map((l) => {
              const tName = options.showTeacher
                ? l.teacherId === HOMEROOM_TEACHER_ID
                  ? '담임'
                  : l.teacherId
                    ? teacherMap.get(l.teacherId) ?? ''
                    : ''
                : '';
              const sTag = options.showSubject ? (l.subject === 'science' ? '과' : '체') : '';
              return `${l.classLabel}${sTag}${tName ? `/${tName}` : ''}`;
            });
            lines.push(`${code}: ${labels.join('·')}`);
          } else {
            const labels = rLessons.map((l) => {
              const tName = options.showTeacher
                ? l.teacherId === HOMEROOM_TEACHER_ID
                  ? ' 담임'
                  : l.teacherId
                    ? ` ${teacherMap.get(l.teacherId) ?? ''}`
                    : ''
                : '';
              return `${l.classLabel}${tName}`;
            });
            lines.push(`${code} ${labels.join('·')}`);
          }
        }
        return lines;
      }),
    }));

    cards.push({
      key: 'master',
      title: options.title,
      semesterLabel: options.semesterLabel,
      rightLabel: `특별실 통합 주간표 (${subTag} · 총 ${filteredLessons.length}시간)`,
      headers,
      rows,
      dense: true,
    });
    return cards;
  }

  if (options.mode === 'teachers') {
    const selectedTeachers = state.teachers.filter((t) =>
      options.selectedTeacherIds.includes(t.id),
    );
    for (const teacher of selectedTeachers) {
      const tLessons = state.lessons.filter(
        (l) => l.teacherId === teacher.id && filterLesson(l),
      );
      const subLabel = teacher.subject === 'science' ? '과학' : '체육';
      const rows: HmlCardRow[] = rowSpecs.map((rs) => ({
        label: rs.label,
        subLabel: options.showTime ? rs.subLabel : undefined,
        cells: headers.map((_h, idx) => {
          if (idx >= dayList.length) return [];
          const d = dayList[idx];
          return tLessons
            .filter((l) => l.day === d && rs.matches(l))
            .flatMap((l) =>
              formatLessonLines(l, 'teachers', options, state, teacherMap, roomMap),
            );
        }),
      }));

      cards.push({
        key: `teacher:${teacher.id}`,
        title: options.title,
        semesterLabel: options.semesterLabel,
        rightLabel: `${teacher.name} (${subLabel} · 주 ${tLessons.length}시간)`,
        headers,
        rows,
      });
    }
    return cards;
  }

  // classes mode
  const orderedClasses: string[] = [];
  for (const g of GRADES) {
    const cnt = state.schedules[g]?.classCount ?? 0;
    for (let i = 1; i <= cnt; i++) orderedClasses.push(`${g}-${i}`);
    if (g === 3 || g === 4) orderedClasses.push(`${g}-스강`);
  }
  const selected = orderedClasses.filter((c) => options.selectedClassLabels.includes(c));
  for (const cl of selected) {
    const cLessons = state.lessons.filter((l) => l.classLabel === cl && filterLesson(l));
    const m = cl.match(/^(\d+)-(\d+)$/);
    const prettyClass = m ? `${m[1]}학년 ${m[2]}반` : cl;
    const rows: HmlCardRow[] = rowSpecs.map((rs) => ({
      label: rs.label,
      subLabel: options.showTime ? rs.subLabel : undefined,
      cells: headers.map((_h, idx) => {
        if (idx >= dayList.length) return [];
        const d = dayList[idx];
        return cLessons
          .filter((l) => l.day === d && rs.matches(l))
          .flatMap((l) => formatLessonLines(l, 'classes', options, state, teacherMap, roomMap));
      }),
    }));

    cards.push({
      key: `class:${cl}`,
      title: options.title,
      semesterLabel: options.semesterLabel,
      rightLabel: prettyClass,
      headers,
      rows,
    });
  }
  return cards;
}

function buildTextParagraphs(
  lines: string[],
  charShapeId: number,
  paraShapeId = 1,
): string {
  if (lines.length === 0) {
    return `<P ParaShape="${paraShapeId}" Style="0"><TEXT CharShape="${charShapeId}"/></P>`;
  }
  return lines
    .map(
      (line) =>
        `<P ParaShape="${paraShapeId}" Style="0"><TEXT CharShape="${charShapeId}"><CHAR>${escapeXml(line)}</CHAR></TEXT></P>`,
    )
    .join('');
}

function buildInnerCardTable(
  card: HmlCardData,
  tableWidth: number,
  tableHeight: number,
  nextInstId: () => number,
  isEmbedded: boolean,
): string {
  const dayCount = card.headers.length;
  const colCount = 1 + dayCount; // col 0 = period, cols 1..dayCount = days
  const rowCount = 3 + card.rows.length; // title + semester + header + body rows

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

  const bodyCharShape = card.dense ? 11 : 9;
  const periodCharShape = card.dense ? 6 : 8;

  const rowsXml: string[] = [];

  // R0: Title ("시 간 표")
  rowsXml.push(
    `<ROW><CELL BorderFill="6" ColAddr="0" ColSpan="${colCount}" Dirty="false" Editable="false" HasMargin="true" Header="true" Height="${titleH}" Protect="false" RowAddr="0" RowSpan="1" Width="${tableWidth}"><CELLMARGIN Bottom="0" Left="0" Right="0" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center"><P ParaShape="1" Style="0"><TEXT CharShape="10"><CHAR>${escapeXml(card.title)}</CHAR></TEXT></P></PARALIST></CELL></ROW>`,
  );

  // R1: Semester (left) + Target/Room/Teacher/Class (right)
  rowsXml.push(
    `<ROW>` +
      `<CELL BorderFill="4" ColAddr="0" ColSpan="${leftSpan}" Dirty="false" Editable="false" HasMargin="true" Header="true" Height="${semH}" Protect="false" RowAddr="1" RowSpan="1" Width="${leftW}"><CELLMARGIN Bottom="0" Left="28" Right="28" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center"><P ParaShape="3" Style="0"><TEXT CharShape="${isEmbedded ? 5 : 6}"><CHAR>${escapeXml(card.semesterLabel)}</CHAR></TEXT></P></PARALIST></CELL>` +
      `<CELL BorderFill="4" ColAddr="${leftSpan}" ColSpan="${rightSpan}" Dirty="false" Editable="false" HasMargin="true" Header="true" Height="${semH}" Protect="false" RowAddr="1" RowSpan="1" Width="${rightW}"><CELLMARGIN Bottom="0" Left="28" Right="28" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center"><P ParaShape="2" Style="0"><TEXT CharShape="${isEmbedded ? 5 : 6}"><CHAR>${escapeXml(card.rightLabel)}</CHAR></TEXT></P></PARALIST></CELL>` +
      `</ROW>`,
  );

  // R2: Corner + Day headers (BorderFill 16, 7, 8 matching weektable.hml)
  let headerCells = `<CELL BorderFill="16" ColAddr="0" ColSpan="1" Dirty="false" Editable="false" HasMargin="false" Header="true" Height="${headerH}" Protect="false" RowAddr="2" RowSpan="1" Width="${periodColW}"><CELLMARGIN Bottom="141" Left="141" Right="141" Top="141"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center"><P ParaShape="3" Style="0"><TEXT CharShape="6"/></P></PARALIST></CELL>`;
  card.headers.forEach((h, i) => {
    const bf = i === dayCount - 1 ? 8 : 7;
    headerCells += `<CELL BorderFill="${bf}" ColAddr="${1 + i}" ColSpan="1" Dirty="false" Editable="false" HasMargin="true" Header="true" Height="${headerH}" Protect="false" RowAddr="2" RowSpan="1" Width="${dayWidths[i]}"><CELLMARGIN Bottom="0" Left="100" Right="100" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center"><P ParaShape="1" Style="0"><TEXT CharShape="7"><CHAR>${escapeXml(h)}</CHAR></TEXT></P></PARALIST></CELL>`;
  });
  rowsXml.push(`<ROW>${headerCells}</ROW>`);

  // R3..: Body rows
  card.rows.forEach((row, ri) => {
    const rowAddr = 3 + ri;
    const isFirst = ri === 0;
    const isLast = ri === card.rows.length - 1;
    const periodBf = isFirst ? 13 : isLast ? 15 : 14;
    const periodLines = row.subLabel ? [row.label, row.subLabel] : [row.label];
    let rowCells = `<CELL BorderFill="${periodBf}" ColAddr="0" ColSpan="1" Dirty="false" Editable="false" HasMargin="true" Header="false" Height="${rowH}" Protect="false" RowAddr="${rowAddr}" RowSpan="1" Width="${periodColW}"><CELLMARGIN Bottom="0" Left="28" Right="28" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center">${buildTextParagraphs(periodLines, periodCharShape, 1)}</PARALIST></CELL>`;

    row.cells.forEach((lines, ci) => {
      const isLastCol = ci === dayCount - 1;
      let cellBf = 3;
      if (isFirst && isLastCol) cellBf = 11;
      else if (isFirst) cellBf = 5;
      else if (isLast && isLastCol) cellBf = 9;
      else if (isLast) cellBf = 10;
      else if (isLastCol) cellBf = 12;

      const paraAlign = card.dense ? 3 : 1; // left align dense master cells, center normal cards
      rowCells += `<CELL BorderFill="${cellBf}" ColAddr="${1 + ci}" ColSpan="1" Dirty="false" Editable="false" HasMargin="true" Header="false" Height="${rowH}" Protect="false" RowAddr="${rowAddr}" RowSpan="1" Width="${dayWidths[ci]}"><CELLMARGIN Bottom="28" Left="56" Right="56" Top="28"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center">${buildTextParagraphs(lines, bodyCharShape, paraAlign)}</PARALIST></CELL>`;
    });

    rowsXml.push(`<ROW>${rowCells}</ROW>`);
  });

  const posXml = isEmbedded
    ? `<POSITION AffectLSpacing="false" AllowOverlap="false" FlowWithText="true" HoldAnchorAndSO="false" HorzAlign="Center" HorzOffset="0" HorzRelTo="Column" TreatAsChar="false" VertAlign="Top" VertOffset="0" VertRelTo="Para"/><OUTSIDEMARGIN Bottom="283" Left="283" Right="283" Top="283"/>`
    : `<POSITION AffectLSpacing="false" AllowOverlap="false" FlowWithText="true" HoldAnchorAndSO="false" HorzAlign="Center" HorzOffset="0" HorzRelTo="Column" TreatAsChar="false" VertAlign="Top" VertOffset="0" VertRelTo="Para"/><OUTSIDEMARGIN Bottom="0" Left="0" Right="0" Top="0"/>`;

  return (
    `<TABLE BorderFill="3" CellSpacing="0" ColCount="${colCount}" PageBreak="Cell" RepeatHeader="true" RowCount="${rowCount}">` +
    `<SHAPEOBJECT InstId="${nextInstId()}" Lock="false" NumberingType="Table" TextFlow="BothSides" TextWrap="${isEmbedded ? 'Square' : 'TopAndBottom'}" ZOrder="${isEmbedded ? 1 : 0}">` +
    `<SIZE Height="${tableHeight}" HeightRelTo="Absolute" Protect="false" Width="${tableWidth}" WidthRelTo="Absolute"/>` +
    posXml +
    `</SHAPEOBJECT><INSIDEMARGIN Bottom="0" Left="0" Right="0" Top="0"/>` +
    rowsXml.join('') +
    `</TABLE>`
  );
}

export function generateTimetableHml(
  state: TimetableState,
  options: HmlExportOptions,
): HmlExportResult {
  const cards = buildHmlCards(state, options);
  const effectiveCards =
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
            rows: getRowSpecs(state, options.rowMode).map((rs) => ({
              label: rs.label,
              subLabel: options.showTime ? rs.subLabel : undefined,
              cells: (options.includeSaturday ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4]).map(() => []),
            })),
          },
        ];

  let instCounter = 1899474264;
  const nextInstId = () => ++instCounter;

  const perPage = options.layout === '4up' ? 4 : options.layout === '2up' ? 2 : 1;
  const pages: HmlCardData[][] = [];
  for (let i = 0; i < effectiveCards.length; i += perPage) {
    pages.push(effectiveCards.slice(i, i + perPage));
  }

  const sectionParas = pages.map((pageCards, pageIdx) => {
    const prefix = pageIdx === 0 ? `${WEEKTABLE_SECDEF_XML}` : '';
    const pageBreak = pageIdx === 0 ? 'false' : 'true';
    let bodyContent = '';

    if (options.layout === '1up') {
      bodyContent = buildInnerCardTable(pageCards[0], 77952, 51500, nextInstId, false);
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
          const inner = card
            ? `<P ParaShape="5" Style="0"><TEXT CharShape="1">${buildInnerCardTable(card, innerW, innerH, nextInstId, true)}<CHAR/></TEXT></P>`
            : `<P ParaShape="1" Style="0"><TEXT CharShape="1"/></P>`;
          cellsXml += `<CELL BorderFill="18" ColAddr="${c}" ColSpan="1" Dirty="false" Editable="false" HasMargin="true" Header="false" Height="${cellH}" Protect="false" RowAddr="${r}" RowSpan="1" Width="${cellW}"><CELLMARGIN Bottom="0" Left="0" Right="0" Top="0"/><PARALIST LineWrap="Break" LinkListID="0" LinkListIDNext="0" TextDirection="0" VertAlign="Center">${inner}</PARALIST></CELL>`;
        }
        outerRowsXml.push(`<ROW>${cellsXml}</ROW>`);
      }

      bodyContent =
        `<TABLE BorderFill="3" CellSpacing="0" ColCount="${outerCols}" PageBreak="Cell" RepeatHeader="true" RowCount="${outerRows}">` +
        `<SHAPEOBJECT InstId="${nextInstId()}" Lock="false" NumberingType="Table" TextWrap="TopAndBottom" ZOrder="0">` +
        `<SIZE Height="52466" HeightRelTo="Absolute" Protect="false" Width="77952" WidthRelTo="Absolute"/>` +
        `<POSITION AffectLSpacing="false" AllowOverlap="false" FlowWithText="true" HoldAnchorAndSO="false" HorzAlign="Left" HorzOffset="0" HorzRelTo="Column" TreatAsChar="false" VertAlign="Top" VertOffset="0" VertRelTo="Para"/>` +
        `<OUTSIDEMARGIN Bottom="0" Left="0" Right="0" Top="0"/>` +
        `</SHAPEOBJECT><INSIDEMARGIN Bottom="0" Left="0" Right="0" Top="0"/>` +
        outerRowsXml.join('') +
        `</TABLE>`;
    }

    return `<P ColumnBreak="false" PageBreak="${pageBreak}" ParaShape="0" Style="0"><TEXT CharShape="1">${prefix}${bodyContent}<CHAR/></TEXT></P>`;
  });

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>` +
    `<HWPML Style="embed" SubVersion="10.0.0.0" Version="2.91">` +
    WEEKTABLE_HEAD_XML +
    `<BODY><SECTION Id="0">${sectionParas.join('')}</SECTION></BODY>` +
    WEEKTABLE_TAIL_XML +
    `</HWPML>`;

  const modeKo =
    options.mode === 'rooms'
      ? '실별'
      : options.mode === 'master'
        ? '통합'
        : options.mode === 'teachers'
          ? '교사별'
          : '학급별';

  return {
    xml,
    filename: `퇴계초_${state.year}_${modeKo}_시간표.hml`,
    cardCount: effectiveCards.length,
    pageCount: pages.length,
  };
}
