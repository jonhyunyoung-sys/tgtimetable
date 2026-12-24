import { useMemo, useState } from 'react';
import { AlertTriangle, Sparkles, XCircle } from 'lucide-react';
import {
  Conflict,
  DAYS,
  DayOfWeek,
  GradeNumber,
  HOMEROOM_TEACHER_ID,
  Lesson,
  RoomId,
  SubjectType,
  TimetableState,
} from '../../shared/types.ts';
import {
  buildLessonConflictMap,
  checkLessonPlacement,
  formatMinutes,
  getLessonInterval,
  parseTimeToMinutes,
} from '../../shared/conflicts.ts';

interface TimelineViewProps {
  state: TimetableState;
  conflicts: Conflict[];
  selectedDay: DayOfWeek;
  onSelectDay: (day: DayOfWeek) => void;
  onEditLesson: (lesson: Lesson) => void;
  onAddAtRoom: (day: DayOfWeek, roomId: RoomId, subject: SubjectType) => void;
  onMoveLessons: (lessons: Lesson[], summary: string) => void;
  onBlockedAction: (message: string) => void;
  onAutoAssign: () => void;
}

const START_MIN = 8 * 60 + 55; // 08:55
const END_MIN = 14 * 60 + 45;  // 14:45

interface LaidOutBlock {
  lesson: Lesson;
  startMin: number;
  endMin: number;
  startStr: string;
  endStr: string;
  col: number;
  totalCols: number;
}

function layoutColumnBlocks(
  items: Array<{ lesson: Lesson; startMin: number; endMin: number; startStr: string; endStr: string }>,
): LaidOutBlock[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const result: LaidOutBlock[] = [];
  let cluster: typeof sorted = [];
  let clusterEnd = -1;

  const flush = () => {
    if (cluster.length === 0) return;
    const colEnds: number[] = [];
    const placed: Array<{ item: (typeof sorted)[number]; col: number }> = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const p of placed) {
      result.push({ ...p.item, col: p.col, totalCols });
    }
    cluster = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length === 0 || item.startMin < clusterEnd) {
      cluster.push(item);
      if (item.endMin > clusterEnd) clusterEnd = item.endMin;
    } else {
      flush();
      cluster.push(item);
      clusterEnd = item.endMin;
    }
  }
  flush();
  return result;
}

const RULER_GROUPS: Array<{
  label: string;
  grade: GradeNumber;
  headerClass: string;
  cellClass: string;
}> = [
  {
    label: '1학년',
    grade: 1,
    headerClass: 'bg-sky-100 text-sky-900 border-sky-300',
    cellClass: 'bg-sky-100/90 border-sky-300 border-l-[3px] border-l-sky-500 text-sky-950 hover:bg-sky-200/80',
  },
  {
    label: '2학년',
    grade: 2,
    headerClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    cellClass: 'bg-indigo-100/90 border-indigo-300 border-l-[3px] border-l-indigo-500 text-indigo-950 hover:bg-indigo-200/80',
  },
  {
    label: '3~4',
    grade: 3,
    headerClass: 'bg-teal-100 text-teal-900 border-teal-300',
    cellClass: 'bg-teal-100/90 border-teal-300 border-l-[3px] border-l-teal-500 text-teal-950 hover:bg-teal-200/80',
  },
  {
    label: '5~6',
    grade: 5,
    headerClass: 'bg-orange-100 text-orange-900 border-orange-300',
    cellClass: 'bg-orange-100/90 border-orange-300 border-l-[3px] border-l-orange-500 text-orange-950 hover:bg-orange-200/80',
  },
];

export function TimelineView({
  state,
  conflicts,
  selectedDay,
  onSelectDay,
  onEditLesson,
  onAddAtRoom,
  onMoveLessons,
  onBlockedAction,
  onAutoAssign,
}: TimelineViewProps) {
  const [filter, setFilter] = useState<'all' | 'science' | 'pe'>('all');
  const [density, setDensity] = useState<'compact' | 'expanded'>('compact');
  const [hoverTeacherId, setHoverTeacherId] = useState<string | null>(null);
  const [hoveredBand, setHoveredBand] = useState<{ startMin: number; endMin: number; label: string } | null>(null);
  const [dragLessonId, setDragLessonId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const [dragOverDay, setDragOverDay] = useState<DayOfWeek | null>(null);

  const pxPerMin = density === 'compact' ? 1.48 : 2.1;
  const canvasHeight = Math.round((END_MIN - START_MIN) * pxPerMin);

  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const conflictMap = useMemo(() => buildLessonConflictMap(conflicts), [conflicts]);

  const dayConflictCounts = useMemo(() => {
    const map = new Map<DayOfWeek, { errors: number; warnings: number }>();
    for (const d of DAYS) map.set(d, { errors: 0, warnings: 0 });
    for (const c of conflicts) {
      const cur = map.get(c.day);
      if (!cur) continue;
      if (c.severity === 'error') cur.errors += 1;
      else cur.warnings += 1;
    }
    return map;
  }, [conflicts]);

  const visibleRooms = useMemo(() => {
    if (filter === 'all') return state.rooms;
    return state.rooms.filter((r) => r.category === filter);
  }, [state.rooms, filter]);

  const dayLessons = useMemo(
    () =>
      state.lessons
        .filter((l) => l.day === selectedDay)
        .filter((l) => filter === 'all' || l.subject === filter)
        .map((lesson) => ({ lesson, iv: getLessonInterval(lesson, state.schedules) }))
        .filter((x) => !x.iv.missingTime),
    [state.lessons, state.schedules, selectedDay, filter],
  );

  const roomBlocks = useMemo(() => {
    const map = new Map<string, LaidOutBlock[]>();
    for (const r of visibleRooms) {
      const items = dayLessons
        .filter((x) => x.lesson.roomId === r.id)
        .map((x) => ({
          lesson: x.lesson,
          startMin: x.iv.startMin,
          endMin: x.iv.endMin,
          startStr: x.iv.startStr,
          endStr: x.iv.endStr,
        }));
      map.set(r.id, layoutColumnBlocks(items));
    }
    return map;
  }, [visibleRooms, dayLessons]);

  const overflowSegmentsByRoom = useMemo(() => {
    const map = new Map<string, Conflict[]>();
    for (const c of conflicts) {
      if (c.day !== selectedDay || c.type !== 'room_overflow' || !c.roomId) continue;
      if (!map.has(c.roomId)) map.set(c.roomId, []);
      map.get(c.roomId)!.push(c);
    }
    return map;
  }, [conflicts, selectedDay]);

  const unassignedBlocks = useMemo(() => {
    const items = dayLessons
      .filter((x) => x.lesson.roomId === null || x.lesson.roomId === 'classroom')
      .map((x) => ({
        lesson: x.lesson,
        startMin: x.iv.startMin,
        endMin: x.iv.endMin,
        startStr: x.iv.startStr,
        endStr: x.iv.endStr,
      }));
    return layoutColumnBlocks(items);
  }, [dayLessons]);

  const timeTicks = useMemo(() => {
    const ticks: Array<{ min: number; isHour: boolean }> = [];
    for (let m = 9 * 60; m <= 14 * 60 + 30; m += 30) {
      ticks.push({ min: m, isHour: m % 60 === 0 });
    }
    return ticks;
  }, []);

  const findNearestValidPeriod = (grade: GradeNumber, day: DayOfWeek, dropMin: number): number => {
    const sched = state.schedules[grade];
    const maxP = sched?.maxPeriods[day] ?? 6;
    let bestP = 1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let p = 1; p <= maxP; p++) {
      const iv = getLessonInterval({ day, grade, period: p }, state.schedules);
      if (iv.missingTime || iv.outOfBounds) continue;
      const mid = (iv.startMin + iv.endMin) / 2;
      const dist = Math.abs(dropMin - mid);
      if (dist < bestDist) {
        bestDist = dist;
        bestP = p;
      }
    }
    return bestP;
  };

  const handleDropToRoom = (
    targetRoomId: RoomId,
    label: string,
    e: React.DragEvent<HTMLDivElement>,
  ) => {
    if (!dragLessonId) return;
    const lesson = state.lessons.find((l) => l.id === dragLessonId);
    setDragLessonId(null);
    setDragOverColId(null);
    if (!lesson) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const dropMin = START_MIN + (e.clientY - rect.top) / pxPerMin;
    const targetPeriod = findNearestValidPeriod(lesson.grade, selectedDay, dropMin);

    if (lesson.roomId === targetRoomId && lesson.period === targetPeriod) return;

    // Atomic swap if dropping onto an occupied single-capacity special room
    if (targetRoomId !== null && targetRoomId !== 'classroom') {
      const targetRoom = state.rooms.find((r) => r.id === targetRoomId);
      const targetIv = getLessonInterval(
        { day: selectedDay, grade: lesson.grade, period: targetPeriod },
        state.schedules,
      );
      const overlapping = state.lessons.filter((l) => {
        if (l.id === lesson.id || l.day !== selectedDay || l.roomId !== targetRoomId) return false;
        const iv = getLessonInterval(l, state.schedules);
        return !iv.missingTime && iv.startMin < targetIv.endMin && iv.endMin > targetIv.startMin;
      });
      if (targetRoom && targetRoom.capacity === 1 && overlapping.length === 1) {
        const occ = overlapping[0];
        const movedSrc: Lesson = { ...lesson, roomId: targetRoomId, period: targetPeriod };
        const movedOcc: Lesson = { ...occ, roomId: lesson.roomId, period: lesson.period };
        const swapCheck = checkLessonPlacement(state, [movedSrc, movedOcc], [lesson.id, occ.id]);
        if (!swapCheck.ok) {
          onBlockedAction(
            `맞바꾸기 불가 — ${swapCheck.blocking[0].message}: ${swapCheck.blocking[0].detail}`,
          );
          return;
        }
        onMoveLessons(
          [movedSrc, movedOcc],
          `${lesson.classLabel}(${lesson.period}교시) ↔ ${occ.classLabel}(${occ.period}교시) 맞바꾸기`,
        );
        return;
      }
    }

    const candidate: Lesson = { ...lesson, roomId: targetRoomId, period: targetPeriod };
    if (targetRoomId !== null) {
      const check = checkLessonPlacement(state, [candidate], [lesson.id]);
      if (!check.ok) {
        onBlockedAction(`배정 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`);
        return;
      }
    } else {
      const iv = getLessonInterval(candidate, state.schedules);
      const sched = state.schedules[candidate.grade];
      if (iv.missingTime || iv.outOfBounds) {
        onBlockedAction(
          `이동 불가 — ${candidate.grade}학년 ${selectedDay} ${targetPeriod}교시는 운영하지 않습니다.`,
        );
        return;
      }
      if (sched?.lunch) {
        const ls = parseTimeToMinutes(sched.lunch.start);
        const le = parseTimeToMinutes(sched.lunch.end);
        if (le > ls && iv.startMin < le && iv.endMin > ls) {
          onBlockedAction(
            `이동 불가 — ${candidate.grade}학년 점심시간(${sched.lunch.start}~${sched.lunch.end})과 겹칩니다.`,
          );
          return;
        }
      }
    }
    const tName = teacherMap.get(lesson.teacherId)?.name ?? '';
    onMoveLessons(
      [candidate],
      `${tName ? `${tName} ` : ''}${lesson.classLabel} → ${selectedDay} ${targetPeriod}교시 (${label})`,
    );
  };

  const handleDropToDayTab = (targetDay: DayOfWeek) => {
    setDragOverDay(null);
    if (!dragLessonId) return;
    const lesson = state.lessons.find((l) => l.id === dragLessonId);
    setDragLessonId(null);
    setDragOverColId(null);
    if (!lesson || lesson.day === targetDay) return;

    const candidate: Lesson = { ...lesson, day: targetDay };
    const check = checkLessonPlacement(state, [candidate], [lesson.id]);
    if (!check.ok) {
      onBlockedAction(`요일 이동 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`);
      return;
    }
    onMoveLessons(
      [candidate],
      `${lesson.classLabel} ${lesson.day}${lesson.period} → ${targetDay}${lesson.period} 요일 이동`,
    );
    onSelectDay(targetDay);
  };

  return (
    <div className="flex h-full flex-col gap-2">
      {/* Condensed top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-1.5 shadow-2xs">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5">
          {DAYS.map((d) => {
            const cnt = dayConflictCounts.get(d)!;
            const active = selectedDay === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDay(d)}
                onDragOver={(e) => {
                  if (!dragLessonId) return;
                  e.preventDefault();
                  setDragOverDay(d);
                }}
                onDragLeave={() => setDragOverDay((cur) => (cur === d ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropToDayTab(d);
                }}
                className={`relative flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-bold transition sm:text-sm ${
                  dragOverDay === d
                    ? 'bg-teal-100 text-teal-900 ring-2 ring-teal-500'
                    : active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{d}</span>
                {cnt.errors > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {cnt.errors}
                  </span>
                ) : cnt.warnings > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                    {cnt.warnings}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Density toggle */}
          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setDensity('compact')}
              className={`rounded-md px-2.5 py-1 transition ${
                density === 'compact' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              한눈에
            </button>
            <button
              type="button"
              onClick={() => setDensity('expanded')}
              className={`rounded-md px-2.5 py-1 transition ${
                density === 'expanded' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              크게
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            {([
              ['all', '전체'],
              ['science', '과학실만'],
              ['pe', '체육공간만'],
            ] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`rounded-md px-2.5 py-1 transition ${
                  filter === val ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onAutoAssign}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-2xs hover:bg-teal-700"
          >
            <Sparkles className="h-3.5 w-3.5" /> 미배정 자동배정
          </button>
        </div>
      </div>

      {/* Single compact legend strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 py-0.5 text-[11px] text-slate-500">
        <span>
          좌측 시정표·수업에 마우스를 올리면 동일 시간대 가로 기준선이 표시됩니다. 카드를 드래그해 특별실을 변경하세요.
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-teal-500" /> 과학</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> 체육</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> 정원 초과/중복</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> 교체 주의/미배정</span>
        </div>
      </div>

      {/* Main timeline grid */}
      <div className="flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="min-w-[980px]">
          {/* Sticky Header Row */}
          <div className="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs">
            {/* Bell ruler header: 2 zones (224px 4 grades left + 52px actual clock axis between ruler & rooms = 276px) */}
            <div className="flex w-[276px] shrink-0 border-r border-slate-200">
              <div className="flex flex-1 flex-col justify-center px-1.5 py-1.5">
                <div className="mb-1 text-[10px] font-bold tracking-tight text-slate-500">
                  학년군별 시정표 (클릭·호버 기준선)
                </div>
                <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-extrabold">
                  {RULER_GROUPS.map((g) => (
                    <div
                      key={g.label}
                      className={`rounded border px-0.5 py-0.5 ${g.headerClass}`}
                    >
                      {g.label}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex w-[52px] shrink-0 flex-col items-center justify-center border-l border-slate-200 bg-white px-1 py-1.5 text-[10px] font-extrabold text-slate-700">
                <span>실제</span>
                <span>시간</span>
              </div>
            </div>

            {/* Room headers */}
            <div className="flex flex-1">
              {visibleRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex flex-1 min-w-[128px] flex-col justify-between border-r border-slate-200 px-2.5 py-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: room.color }}
                    />
                    <span className="truncate text-xs font-bold text-slate-900">{room.name}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] font-medium text-slate-500">
                    <span>{room.floor} · 수용 {room.capacity}반</span>
                    <button
                      type="button"
                      onClick={() => onAddAtRoom(selectedDay, room.id, room.category)}
                      className="rounded px-1.5 py-0.5 font-semibold text-slate-600 hover:bg-slate-200"
                    >
                      + 추가
                    </button>
                  </div>
                </div>
              ))}

              {/* Unassigned / classroom column */}
              <div className="flex flex-1 min-w-[128px] flex-col justify-between bg-slate-100/70 px-2.5 py-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400" />
                  <span className="truncate text-xs font-bold text-slate-700">미배정 · 교실</span>
                </div>
                <div className="mt-0.5 text-[10px] font-medium text-slate-500">
                  {unassignedBlocks.length}개 수업 (드래그 배정)
                </div>
              </div>
            </div>
          </div>

          {/* Canvas Row */}
          <div className="relative flex" style={{ height: canvasHeight }}>
            {/* Cross-timeline horizontal hover guide */}
            {hoveredBand && (
              <div
                className="pointer-events-none absolute left-0 right-0 z-[15] border-y border-indigo-400/60 bg-indigo-500/[0.07]"
                style={{
                  top: (hoveredBand.startMin - START_MIN) * pxPerMin,
                  height: Math.max(12, (hoveredBand.endMin - hoveredBand.startMin) * pxPerMin),
                }}
              >
                <span className="sticky left-[282px] float-right mr-1 mt-0.5 rounded bg-indigo-600/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white shadow-2xs">
                  {hoveredBand.label}
                </span>
              </div>
            )}

            {/* Left Bell-Schedule Ruler (Grade groups LEFT + Actual Clock Axis BETWEEN ruler and room columns) */}
            <div className="relative flex w-[276px] shrink-0 border-r border-slate-200">
              {/* Zone A: 4 Grade Timing Columns (224px) */}
              <div className="relative flex-1 bg-slate-50/50">
                {/* Horizontal guide lines */}
                {timeTicks.map(({ min, isHour }) => (
                  <div
                    key={min}
                    className={`pointer-events-none absolute left-0 right-0 border-t ${
                      isHour ? 'border-slate-300/70' : 'border-slate-200/40 border-dashed'
                    }`}
                    style={{ top: (min - START_MIN) * pxPerMin }}
                  />
                ))}

                <div className="absolute bottom-0 left-0 right-0 top-0 grid grid-cols-4 gap-1 px-1.5">
                  {RULER_GROUPS.map((g) => {
                    const sched = state.schedules[g.grade];
                    const maxP = sched.maxPeriods[selectedDay] ?? 5;
                    const lunchStart = parseTimeToMinutes(sched.lunch.start);
                    const lunchEnd = parseTimeToMinutes(sched.lunch.end);
                    const lunchHeight = (lunchEnd - lunchStart) * pxPerMin;

                    return (
                      <div key={g.label} className="relative">
                        {/* Lunch band */}
                        <div
                          onMouseEnter={() =>
                            setHoveredBand({
                              startMin: lunchStart,
                              endMin: lunchEnd,
                              label: `${g.label} 점심 ${sched.lunch.start}~${sched.lunch.end}`,
                            })
                          }
                          onMouseLeave={() => setHoveredBand(null)}
                          className="absolute left-0 right-0 flex flex-col items-center justify-center rounded border border-dashed border-amber-400 bg-amber-100/90 px-0.5 text-center leading-tight text-amber-900"
                          style={{
                            top: (lunchStart - START_MIN) * pxPerMin + 1,
                            height: Math.max(20, lunchHeight - 2),
                          }}
                          title={`${g.label} 점심시간 (${sched.lunch.start}~${sched.lunch.end})`}
                        >
                          <span className="text-[10px] font-extrabold leading-none">점심</span>
                          <span className="mt-0.5 font-mono text-[8.5px] font-semibold leading-none tracking-tight text-amber-800">
                            {sched.lunch.start}
                          </span>
                          {density === 'expanded' && (
                            <span className="font-mono text-[8.5px] font-semibold leading-none tracking-tight text-amber-800">
                              ~{sched.lunch.end}
                            </span>
                          )}
                        </div>

                        {/* Periods */}
                        {Array.from({ length: maxP }, (_, i) => i + 1).map((p) => {
                          const pt = sched.periods[p];
                          if (!pt) return null;
                          const s = parseTimeToMinutes(pt.start);
                          const e = parseTimeToMinutes(pt.end);
                          return (
                            <div
                              key={p}
                              onMouseEnter={() =>
                                setHoveredBand({
                                  startMin: s,
                                  endMin: e,
                                  label: `${g.label} ${p}교시 ${pt.start}~${pt.end}`,
                                })
                              }
                              onMouseLeave={() => setHoveredBand(null)}
                              className={`absolute left-0 right-0 flex cursor-default flex-col items-center justify-center rounded border px-0.5 text-center transition-colors ${g.cellClass}`}
                              style={{
                                top: (s - START_MIN) * pxPerMin + 1,
                                height: Math.max(18, (e - s) * pxPerMin - 2),
                              }}
                              title={`${g.label} ${p}교시 (${pt.start}~${pt.end})`}
                            >
                              <span className="text-[11px] font-extrabold leading-none">
                                {p}교시
                              </span>
                              {density === 'expanded' && (
                                <>
                                  <span className="mt-0.5 font-mono text-[9px] font-semibold leading-none tracking-tight opacity-85">
                                    {pt.start}
                                  </span>
                                  <span className="mt-0.5 font-mono text-[8.5px] font-medium leading-none opacity-75">
                                    ~{pt.end}
                                  </span>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Zone B: Dedicated Actual Clock Axis (52px) between bell schedule & room grid */}
              <div className="relative w-[52px] shrink-0 border-l border-slate-200 bg-white">
                {timeTicks.map(({ min, isHour }) => (
                  <div
                    key={min}
                    className={`pointer-events-none absolute left-0 right-0 flex justify-center ${
                      isHour ? 'border-t border-slate-300' : 'border-t border-slate-100'
                    }`}
                    style={{ top: (min - START_MIN) * pxPerMin }}
                  >
                    <span
                      className={`-mt-2 bg-white px-0.5 font-mono leading-none ${
                        isHour
                          ? 'text-[11px] font-bold text-slate-800'
                          : 'text-[9.5px] font-medium text-slate-400'
                      }`}
                    >
                      {formatMinutes(min)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Room Columns */}
            <div className="relative flex flex-1">
              {visibleRooms.map((room) => {
                const blocks = roomBlocks.get(room.id) ?? [];
                const overflows = overflowSegmentsByRoom.get(room.id) ?? [];
                const isOver = dragOverColId === room.id;

                return (
                  <div
                    key={room.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverColId(room.id);
                    }}
                    onDragLeave={() => setDragOverColId((cur) => (cur === room.id ? null : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropToRoom(room.id, room.shortName, e);
                    }}
                    className={`relative flex-1 min-w-[128px] border-r border-slate-200 transition-colors ${
                      isOver ? 'bg-teal-50/70 ring-2 ring-inset ring-teal-400' : ''
                    }`}
                  >
                    {/* Horizontal guide lines */}
                    {timeTicks.map(({ min, isHour }) => (
                      <div
                        key={min}
                        className={`pointer-events-none absolute left-0 right-0 border-t ${
                          isHour ? 'border-slate-200/80' : 'border-slate-100 border-dashed'
                        }`}
                        style={{ top: (min - START_MIN) * pxPerMin }}
                      />
                    ))}

                    {/* Overflow hazard bands */}
                    {overflows.map((ov) =>
                      ov.startMin !== undefined && ov.endMin !== undefined ? (
                        <div
                          key={ov.id}
                          className="hazard-stripe pointer-events-none absolute left-0 right-0 z-10 border-y-2 border-rose-500"
                          style={{
                            top: (ov.startMin - START_MIN) * pxPerMin,
                            height: Math.max(14, (ov.endMin - ov.startMin) * pxPerMin),
                          }}
                        >
                          <span className="float-right m-0.5 rounded bg-rose-600 px-1 py-0.2 text-[9px] font-bold text-white shadow-2xs">
                            초과! {ov.endMin - ov.startMin}분
                          </span>
                        </div>
                      ) : null,
                    )}

                    {/* Lesson blocks */}
                    {blocks.map((b) => {
                      const teacher = teacherMap.get(b.lesson.teacherId);
                      const lConflicts = conflictMap.get(b.lesson.id) ?? [];
                      const hasError = lConflicts.some((c) => c.severity === 'error');
                      const hasWarn = !hasError && lConflicts.some((c) => c.severity === 'warning');
                      const dimmed = hoverTeacherId && hoverTeacherId !== b.lesson.teacherId;
                      const widthPct = 100 / b.totalCols;
                      const leftPct = widthPct * b.col;

                      return (
                        <button
                          key={b.lesson.id}
                          type="button"
                          draggable
                          onDragStart={() => setDragLessonId(b.lesson.id)}
                          onDragEnd={() => {
                            setDragLessonId(null);
                            setDragOverColId(null);
                          }}
                          onMouseEnter={() => {
                            if (b.lesson.teacherId && b.lesson.teacherId !== HOMEROOM_TEACHER_ID) {
                              setHoverTeacherId(b.lesson.teacherId);
                            }
                            setHoveredBand({
                              startMin: b.startMin,
                              endMin: b.endMin,
                              label: `${b.lesson.classLabel} · ${b.startStr}~${b.endStr}`,
                            });
                          }}
                          onMouseLeave={() => {
                            setHoverTeacherId(null);
                            setHoveredBand(null);
                          }}
                          onClick={() => onEditLesson(b.lesson)}
                          className={`group absolute z-10 flex cursor-grab flex-col justify-center overflow-hidden rounded-lg border px-1.5 py-0.5 text-left shadow-2xs transition hover:z-30 hover:shadow-md active:cursor-grabbing ${
                            hasError
                              ? 'border-rose-500 bg-rose-50 text-rose-950 ring-1 ring-rose-400'
                              : hasWarn
                                ? 'border-amber-400 bg-amber-50 text-amber-950'
                                : b.lesson.subject === 'science'
                                  ? 'border-teal-300 bg-teal-50 text-teal-950 hover:border-teal-500'
                                  : 'border-orange-300 bg-orange-50 text-orange-950 hover:border-orange-500'
                          } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                          style={{
                            top: (b.startMin - START_MIN) * pxPerMin + 1,
                            height: Math.max(24, (b.endMin - b.startMin) * pxPerMin - 2),
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                        >
                          <div className="flex w-full items-center justify-between gap-1 leading-tight">
                            <span className="truncate text-[11.5px] font-extrabold">{b.lesson.classLabel}</span>
                            {hasError ? (
                              <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                            ) : hasWarn ? (
                              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                            ) : (
                              <span className="font-mono text-[9px] font-semibold opacity-70">
                                {b.lesson.period}교시
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex w-full items-center justify-between gap-1 text-[10px] leading-tight">
                            <span className="truncate font-medium opacity-90">
                              {b.lesson.teacherId === HOMEROOM_TEACHER_ID
                                ? '담임'
                                : (teacher?.name ?? '')}
                            </span>
                            <span className="shrink-0 font-mono text-[9px] opacity-65">
                              {b.startStr}~{b.endStr}
                            </span>
                          </div>
                          {density === 'expanded' && b.lesson.note && (
                            <div className="mt-0.5 truncate text-[9px] opacity-70">{b.lesson.note}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}

              {/* Unassigned / Classroom column */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverColId('__unassigned');
                }}
                onDragLeave={() => setDragOverColId((cur) => (cur === '__unassigned' ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropToRoom(null, '미배정', e);
                }}
                className={`relative flex-1 min-w-[128px] bg-slate-50/70 transition-colors ${
                  dragOverColId === '__unassigned' ? 'bg-amber-50 ring-2 ring-inset ring-amber-400' : ''
                }`}
              >
                {timeTicks.map(({ min, isHour }) => (
                  <div
                    key={min}
                    className={`pointer-events-none absolute left-0 right-0 border-t ${
                      isHour ? 'border-slate-200/80' : 'border-slate-200/40 border-dashed'
                    }`}
                    style={{ top: (min - START_MIN) * pxPerMin }}
                  />
                ))}

                {unassignedBlocks.map((b) => {
                  const teacher = teacherMap.get(b.lesson.teacherId);
                  const isClassroom = b.lesson.roomId === 'classroom';
                  const widthPct = 100 / b.totalCols;
                  const leftPct = widthPct * b.col;

                  return (
                    <button
                      key={b.lesson.id}
                      type="button"
                      draggable
                      onDragStart={() => setDragLessonId(b.lesson.id)}
                      onDragEnd={() => {
                        setDragLessonId(null);
                        setDragOverColId(null);
                      }}
                      onMouseEnter={() =>
                        setHoveredBand({
                          startMin: b.startMin,
                          endMin: b.endMin,
                          label: `${b.lesson.classLabel} · ${b.startStr}~${b.endStr}`,
                        })
                      }
                      onMouseLeave={() => setHoveredBand(null)}
                      onClick={() => onEditLesson(b.lesson)}
                      className={`absolute z-10 flex cursor-grab flex-col justify-center overflow-hidden rounded-lg border px-1.5 py-0.5 text-left shadow-2xs transition hover:z-30 hover:shadow-md active:cursor-grabbing ${
                        isClassroom
                          ? 'border-slate-300 bg-white text-slate-700'
                          : 'border-dashed border-amber-400 bg-amber-50 text-amber-950'
                      }`}
                      style={{
                        top: (b.startMin - START_MIN) * pxPerMin + 1,
                        height: Math.max(24, (b.endMin - b.startMin) * pxPerMin - 2),
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                    >
                      <div className="flex w-full items-center justify-between gap-1 leading-tight">
                        <span className="truncate text-[11.5px] font-extrabold">{b.lesson.classLabel}</span>
                        <span
                          className={`shrink-0 rounded px-1 text-[9px] font-bold ${
                            b.lesson.subject === 'science'
                              ? 'bg-teal-100 text-teal-900'
                              : 'bg-orange-100 text-orange-900'
                          }`}
                        >
                          {b.lesson.subject === 'science' ? '과학' : '체육'}·{isClassroom ? '교실' : '미배정'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex w-full items-center justify-between text-[10px] leading-tight">
                        <span className="truncate font-medium">
                          {b.lesson.teacherId === HOMEROOM_TEACHER_ID
                            ? '담임'
                            : (teacher?.name ?? '교사 미정')}
                        </span>
                        <span className="shrink-0 font-mono text-[9px] opacity-65">{b.startStr}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
