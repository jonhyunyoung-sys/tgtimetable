import { useMemo, useState } from 'react';
import { AlertTriangle, Sparkles, XCircle } from 'lucide-react';
import {
  Conflict,
  DAYS,
  DayOfWeek,
  GradeNumber,
  Lesson,
  RoomId,
  SubjectType,
  TimetableState,
} from '../../shared/types.ts';
import {
  buildLessonConflictMap,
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
  onMoveLessonRoom: (lessonId: string, roomId: RoomId, summary: string) => void;
  onAutoAssign: () => void;
}

const START_MIN = 8 * 60 + 50; // 08:50
const END_MIN = 14 * 60 + 50;  // 14:50
const PX_PER_MIN = 2.2;
const CANVAS_HEIGHT = (END_MIN - START_MIN) * PX_PER_MIN;

interface LaidOutBlock {
  lesson: Lesson;
  startMin: number;
  endMin: number;
  startStr: string;
  endStr: string;
  col: number;
  totalCols: number;
}

function layoutColumnBlocks(items: Array<{ lesson: Lesson; startMin: number; endMin: number; startStr: string; endStr: string }>): LaidOutBlock[] {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  // Group connected overlapping clusters so width splits evenly within each cluster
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

const RULER_GROUPS: Array<{ label: string; grade: GradeNumber; accent: string }> = [
  { label: '1학년', grade: 1, accent: 'bg-sky-50 text-sky-800 border-sky-200' },
  { label: '2학년', grade: 2, accent: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { label: '3~4', grade: 3, accent: 'bg-teal-50 text-teal-800 border-teal-200' },
  { label: '5~6', grade: 5, accent: 'bg-orange-50 text-orange-800 border-orange-200' },
];

export function TimelineView({
  state,
  conflicts,
  selectedDay,
  onSelectDay,
  onEditLesson,
  onAddAtRoom,
  onMoveLessonRoom,
  onAutoAssign,
}: TimelineViewProps) {
  const [filter, setFilter] = useState<'all' | 'science' | 'pe'>('all');
  const [hoverTeacherId, setHoverTeacherId] = useState<string | null>(null);
  const [dragLessonId, setDragLessonId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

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
    const ticks: number[] = [];
    for (let m = 9 * 60; m <= 14 * 60 + 40; m += 30) ticks.push(m);
    return ticks;
  }, []);

  const handleDropToRoom = (targetRoomId: RoomId, label: string) => {
    if (!dragLessonId) return;
    const lesson = state.lessons.find((l) => l.id === dragLessonId);
    setDragLessonId(null);
    setDragOverColId(null);
    if (!lesson || lesson.roomId === targetRoomId) return;
    const tName = teacherMap.get(lesson.teacherId)?.name ?? '';
    onMoveLessonRoom(
      lesson.id,
      targetRoomId,
      `${tName} ${lesson.day} ${lesson.period}교시(${lesson.classLabel}) → ${label}`,
    );
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          {DAYS.map((d) => {
            const cnt = dayConflictCounts.get(d)!;
            const active = selectedDay === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDay(d)}
                className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-bold transition ${
                  active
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-teal-700"
          >
            <Sparkles className="h-3.5 w-3.5" /> 미배정 자동배정
          </button>
        </div>
      </div>

      {/* Hint bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
        <span>
          학년별 실제 종례·점심 시정표(분 단위)로 그려집니다. 수업 카드를 다른 특별실 열로{' '}
          <strong className="text-slate-700">드래그</strong>해 배정을 바꿀 수 있습니다.
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-teal-500" /> 과학</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> 체육</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> 정원 초과/중복</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> 5분 미만 교체/미배정</span>
        </div>
      </div>

      {/* Main timeline grid */}
      <div className="flex-1 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="min-w-[920px]">
          {/* Sticky Header Row */}
          <div className="sticky top-0 z-20 flex border-b border-slate-200 bg-slate-50/95 backdrop-blur-xs">
            {/* Bell ruler header */}
            <div className="w-[216px] shrink-0 border-r border-slate-200 px-2 py-2">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                학년별 실제 시정표 ({selectedDay})
              </div>
              <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-bold text-slate-700">
                {RULER_GROUPS.map((g) => (
                  <div key={g.label} className="rounded bg-white px-1 py-0.5 ring-1 ring-slate-200">
                    {g.label}
                  </div>
                ))}
              </div>
            </div>

            {/* Room headers */}
            <div className="flex flex-1">
              {visibleRooms.map((room) => (
                <div
                  key={room.id}
                  className="flex flex-1 min-w-[132px] flex-col justify-between border-r border-slate-200 px-2.5 py-2"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: room.color }}
                    />
                    <span className="truncate text-xs font-bold text-slate-900">{room.name}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-medium text-slate-500">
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
              <div className="flex flex-1 min-w-[132px] flex-col justify-between bg-slate-100/70 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400" />
                  <span className="truncate text-xs font-bold text-slate-700">미배정 · 교실</span>
                </div>
                <div className="mt-1 text-[10px] font-medium text-slate-500">
                  {unassignedBlocks.length}개 수업 (드래그해 배정)
                </div>
              </div>
            </div>
          </div>

          {/* Canvas Row */}
          <div className="relative flex" style={{ height: CANVAS_HEIGHT }}>
            {/* Left Bell-Schedule Ruler */}
            <div className="relative w-[216px] shrink-0 border-r border-slate-200 bg-slate-50/40">
              {/* Time horizontal lines & labels */}
              {timeTicks.map((m) => (
                <div
                  key={m}
                  className="pointer-events-none absolute left-0 right-0 border-t border-slate-200/70"
                  style={{ top: (m - START_MIN) * PX_PER_MIN }}
                >
                  <span className="absolute -top-2 left-1 rounded bg-white/90 px-1 font-mono text-[9px] font-semibold text-slate-400">
                    {formatMinutes(m)}
                  </span>
                </div>
              ))}

              {/* 4 Grade timing strips */}
              <div className="absolute bottom-0 left-0 right-0 top-0 grid grid-cols-4 gap-1 px-2">
                {RULER_GROUPS.map((g) => {
                  const sched = state.schedules[g.grade];
                  const maxP = sched.maxPeriods[selectedDay] ?? 5;
                  const lunchStart = parseTimeToMinutes(sched.lunch.start);
                  const lunchEnd = parseTimeToMinutes(sched.lunch.end);
                  return (
                    <div key={g.label} className="relative">
                      {/* Lunch band */}
                      <div
                        className="absolute left-0 right-0 flex items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50/75 text-[9px] font-bold text-amber-700"
                        style={{
                          top: (lunchStart - START_MIN) * PX_PER_MIN,
                          height: Math.max(18, (lunchEnd - lunchStart) * PX_PER_MIN),
                        }}
                      >
                        점심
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
                            className={`absolute left-0 right-0 flex flex-col items-center justify-center rounded border text-[9px] leading-tight ${g.accent}`}
                            style={{
                              top: (s - START_MIN) * PX_PER_MIN,
                              height: (e - s) * PX_PER_MIN,
                            }}
                            title={`${g.label} ${p}교시 (${pt.start}~${pt.end})`}
                          >
                            <span className="font-bold">{p}</span>
                            <span className="font-mono text-[8px] opacity-80">{pt.start}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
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
                      handleDropToRoom(room.id, room.shortName);
                    }}
                    className={`relative flex-1 min-w-[132px] border-r border-slate-200 transition-colors ${
                      isOver ? 'bg-teal-50/70 ring-2 ring-inset ring-teal-400' : ''
                    }`}
                  >
                    {/* Horizontal guide lines */}
                    {timeTicks.map((m) => (
                      <div
                        key={m}
                        className="pointer-events-none absolute left-0 right-0 border-t border-slate-100"
                        style={{ top: (m - START_MIN) * PX_PER_MIN }}
                      />
                    ))}

                    {/* Overflow hazard bands */}
                    {overflows.map((ov) =>
                      ov.startMin !== undefined && ov.endMin !== undefined ? (
                        <div
                          key={ov.id}
                          className="hazard-stripe pointer-events-none absolute left-0 right-0 z-10 border-y-2 border-rose-500"
                          style={{
                            top: (ov.startMin - START_MIN) * PX_PER_MIN,
                            height: Math.max(14, (ov.endMin - ov.startMin) * PX_PER_MIN),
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
                          onMouseEnter={() => setHoverTeacherId(b.lesson.teacherId)}
                          onMouseLeave={() => setHoverTeacherId(null)}
                          onClick={() => onEditLesson(b.lesson)}
                          className={`group absolute z-10 overflow-hidden rounded-lg border px-1.5 py-1 text-left shadow-2xs transition hover:z-30 hover:shadow-md ${
                            hasError
                              ? 'border-rose-500 bg-rose-50 text-rose-950 ring-1 ring-rose-400'
                              : hasWarn
                                ? 'border-amber-400 bg-amber-50 text-amber-950'
                                : b.lesson.subject === 'science'
                                  ? 'border-teal-300 bg-teal-50 text-teal-950 hover:border-teal-500'
                                  : 'border-orange-300 bg-orange-50 text-orange-950 hover:border-orange-500'
                          } ${dimmed ? 'opacity-40' : 'opacity-100'}`}
                          style={{
                            top: (b.startMin - START_MIN) * PX_PER_MIN + 1,
                            height: Math.max(24, (b.endMin - b.startMin) * PX_PER_MIN - 2),
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-extrabold">{b.lesson.classLabel}</span>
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
                          <div className="mt-0.5 flex items-center justify-between text-[10px] leading-tight">
                            <span className="truncate font-medium opacity-90">{teacher?.name ?? ''}</span>
                            <span className="font-mono text-[9px] opacity-65">
                              {b.startStr}~{b.endStr}
                            </span>
                          </div>
                          {b.lesson.note && (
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
                  handleDropToRoom(null, '미배정');
                }}
                className={`relative flex-1 min-w-[132px] bg-slate-50/70 transition-colors ${
                  dragOverColId === '__unassigned' ? 'bg-amber-50 ring-2 ring-inset ring-amber-400' : ''
                }`}
              >
                {timeTicks.map((m) => (
                  <div
                    key={m}
                    className="pointer-events-none absolute left-0 right-0 border-t border-slate-200/60"
                    style={{ top: (m - START_MIN) * PX_PER_MIN }}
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
                      onClick={() => onEditLesson(b.lesson)}
                      className={`absolute z-10 overflow-hidden rounded-lg border px-1.5 py-1 text-left shadow-2xs transition hover:z-30 hover:shadow-md ${
                        isClassroom
                          ? 'border-slate-300 bg-white text-slate-700'
                          : 'border-dashed border-amber-400 bg-amber-50 text-amber-950'
                      }`}
                      style={{
                        top: (b.startMin - START_MIN) * PX_PER_MIN + 1,
                        height: Math.max(24, (b.endMin - b.startMin) * PX_PER_MIN - 2),
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-extrabold">{b.lesson.classLabel}</span>
                        <span className="rounded bg-white/80 px-1 text-[9px] font-bold">
                          {isClassroom ? '교실' : '미배정'}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px]">
                        <span className="truncate font-medium">{teacher?.name ?? ''}</span>
                        <span className="font-mono text-[9px] opacity-65">{b.startStr}</span>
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
