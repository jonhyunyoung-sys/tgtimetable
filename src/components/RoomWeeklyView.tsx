import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  LayoutList,
  Plus,
  RotateCcw,
  Sparkles,
  Table2,
  XCircle,
} from 'lucide-react';
import {
  Conflict,
  DAYS,
  DayOfWeek,
  GradeNumber,
  Lesson,
  PresenceState,
  RoomId,
  TimeBlock,
  TimetableState,
} from '../../shared/types.ts';
import {
  buildLessonConflictMap,
  buildRealTimeBlocks,
  checkLessonPlacement,
  computeBlockAutoFill,
  getLessonInterval,
  getLessonTimeBlockId,
  isOffsetGradePeriod,
} from '../../shared/conflicts.ts';
import { PeriodBatchAssignModal } from './PeriodBatchAssignModal.tsx';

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
    cellClass: 'bg-sky-100/90 border-sky-300 border-l-[3px] border-l-sky-500 text-sky-950',
  },
  {
    label: '2학년',
    grade: 2,
    headerClass: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    cellClass: 'bg-indigo-100/90 border-indigo-300 border-l-[3px] border-l-indigo-500 text-indigo-950',
  },
  {
    label: '3~4',
    grade: 3,
    headerClass: 'bg-teal-100 text-teal-900 border-teal-300',
    cellClass: 'bg-teal-100/90 border-teal-300 border-l-[3px] border-l-teal-500 text-teal-950',
  },
  {
    label: '5~6',
    grade: 5,
    headerClass: 'bg-orange-100 text-orange-900 border-orange-300',
    cellClass: 'bg-orange-100/90 border-orange-300 border-l-[3px] border-l-orange-500 text-orange-950',
  },
];

interface RoomWeeklyViewProps {
  state: TimetableState;
  conflicts: Conflict[];
  presences: PresenceState[];
  currentUserId: string;
  onEditLesson: (lesson: Lesson) => void;
  onAddAtRoomPeriod: (
    day: DayOfWeek,
    period: number,
    roomId: RoomId,
    defaultGrade?: GradeNumber,
    block?: TimeBlock,
  ) => void;
  onMoveLesson: (lesson: Lesson, summary: string) => void;
  onBlockedAction: (message: string) => void;
  onSyncPeriodLessons: (upserts: Lesson[], deleteIds: string[], summary: string) => void;
  onAutoAssign: () => void;
  onLoad2026Data: () => void;
}

export function RoomWeeklyView({
  state,
  conflicts,
  presences,
  currentUserId,
  onEditLesson,
  onAddAtRoomPeriod,
  onMoveLesson,
  onBlockedAction,
  onSyncPeriodLessons,
  onAutoAssign,
  onLoad2026Data,
}: RoomWeeklyViewProps) {
  const [mode, setMode] = useState<'master' | 'perRoom'>('master');
  const [filter, setFilter] = useState<'all' | 'science' | 'pe'>('all');
  const [batchSlot, setBatchSlot] = useState<{ day: DayOfWeek; block: TimeBlock } | null>(null);
  const [dragLesson, setDragLesson] = useState<Lesson | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);

  const timeBlocks = useMemo(() => buildRealTimeBlocks(state.schedules), [state.schedules]);
  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const conflictMap = useMemo(() => buildLessonConflictMap(conflicts), [conflicts]);

  const visibleRooms = useMemo(() => {
    if (filter === 'all') return state.rooms;
    return state.rooms.filter((r) => r.category === filter);
  }, [state.rooms, filter]);

  const lessonsByRoomDayBlock = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of state.lessons) {
      if (!l.roomId || l.roomId === 'classroom') continue;
      const bId = getLessonTimeBlockId(l, state.schedules);
      const key = `${l.roomId}:${l.day}:${bId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(l);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          getLessonInterval(a, state.schedules).startMin -
          getLessonInterval(b, state.schedules).startMin,
      );
    }
    return map;
  }, [state.lessons, state.schedules]);

  const unassignedByDayBlock = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of state.lessons) {
      if (l.roomId !== null) continue;
      const bId = getLessonTimeBlockId(l, state.schedules);
      const key = `${l.day}:${bId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(l);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          getLessonInterval(a, state.schedules).startMin -
          getLessonInterval(b, state.schedules).startMin,
      );
    }
    return map;
  }, [state.lessons, state.schedules]);

  const classroomByDayBlock = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of state.lessons) {
      if (l.roomId !== 'classroom') continue;
      const bId = getLessonTimeBlockId(l, state.schedules);
      const key = `${l.day}:${bId}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(l);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          getLessonInterval(a, state.schedules).startMin -
          getLessonInterval(b, state.schedules).startMin,
      );
    }
    return map;
  }, [state.lessons, state.schedules]);

  const hoursByRoom = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of state.lessons) {
      if (!l.roomId || l.roomId === 'classroom') continue;
      map.set(l.roomId, (map.get(l.roomId) ?? 0) + 1);
    }
    return map;
  }, [state.lessons]);

  const classroomHours = useMemo(
    () => state.lessons.filter((l) => l.roomId === 'classroom').length,
    [state.lessons],
  );

  const remoteFocusByRoomSlot = useMemo(() => {
    const map = new Map<string, PresenceState[]>();
    for (const p of presences) {
      if (p.id === currentUserId || !p.focus?.roomId || !p.focus.day || !p.focus.period) continue;
      const key = `${p.focus.roomId}:${p.focus.day}:${p.focus.period}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return map;
  }, [presences, currentUserId]);

  const handleQuickFillBlock = (day: DayOfWeek, block: TimeBlock) => {
    const filled = computeBlockAutoFill(state, day, block);
    if (filled.length === 0) return;
    onSyncPeriodLessons(
      filled,
      [],
      `${day} ${block.rangeLabel} 미배정 빈 실 자동채우기 (${filled.length}건)`,
    );
  };

  const handleDropToRoomBlock = (targetRoomId: RoomId, targetDay: DayOfWeek, block: TimeBlock) => {
    setDragOverCell(null);
    if (!dragLesson) return;
    const targetPeriod = block.period;
    if (
      dragLesson.roomId === targetRoomId &&
      dragLesson.day === targetDay &&
      dragLesson.period === targetPeriod
    ) {
      setDragLesson(null);
      return;
    }
    const candidate: Lesson = {
      ...dragLesson,
      roomId: targetRoomId,
      day: targetDay,
      period: targetPeriod,
    };
    if (targetRoomId !== null) {
      const check = checkLessonPlacement(state, [candidate], [dragLesson.id], block);
      if (!check.ok) {
        onBlockedAction(`배정 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`);
        setDragLesson(null);
        return;
      }
    } else if (block.lunchGrades.includes(dragLesson.grade)) {
      const sched = state.schedules[dragLesson.grade];
      const lunchRange = sched?.lunch ? `${sched.lunch.start}~${sched.lunch.end}` : '점심시간';
      onBlockedAction(
        `배정 불가 — ${dragLesson.grade}학년 점심시간(${lunchRange})과 겹치는 시간대(${block.rangeLabel})입니다.`,
      );
      setDragLesson(null);
      return;
    }
    const tName = teacherMap.get(dragLesson.teacherId)?.name ?? '';
    const rName =
      targetRoomId === 'classroom'
        ? '교실(일반)'
        : targetRoomId === null
          ? '미배정'
          : (roomMap.get(targetRoomId)?.shortName ?? targetRoomId);
    onMoveLesson(
      candidate,
      `${tName} ${dragLesson.classLabel} → ${rName} (${targetDay} ${block.rangeLabel})`,
    );
    setDragLesson(null);
  };

  const pickDefaultGrade = (block: TimeBlock): GradeNumber => {
    if (block.slotKind === 'preLunch' && block.activeGrades.includes(5)) return 5;
    if (block.slotKind === 'postLunch' && block.activeGrades.includes(4)) return 4;
    return block.activeGrades[0] ?? 5;
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('master')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                mode === 'master'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" /> 통합 주간표 (한 시간대 실 전체)
            </button>
            <button
              type="button"
              onClick={() => setMode('perRoom')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                mode === 'perRoom'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" /> 실별 주간표 (특별실별)
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
            {([
              ['all', '전체'],
              ['science', '과학실'],
              ['pe', '체육공간'],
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
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (
                confirm(
                  '올해(2026) 실제 기준(과학실 우선권·체육관1·2·풋살장1·2 분리)으로 복원할까요?\n(현재 상태는 변경 이력에서 되돌릴 수 있습니다.)',
                )
              ) {
                onLoad2026Data();
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-500 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 올해(2026) 자료 반영
          </button>
          <button
            type="button"
            onClick={onAutoAssign}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-teal-700"
          >
            <Sparkles className="h-3.5 w-3.5" /> 미배정 전체 자동배정
          </button>
        </div>
      </div>

      <p className="px-1 text-[11px] text-slate-500">
        {mode === 'master'
          ? '각 행은 실제 시간대 기준이며, 점심시간과 4교시는 오전(11:20~12:10)과 오후(12:10~13:00) 두 블럭으로 분리되어 있습니다.'
          : '특별실별·교실별 일주일 시간표입니다. 각 행은 실제 시간대 기준이며 카드를 다른 실·요일·시간대로 드래그해 이동할 수 있습니다.'}
      </p>

      {/* Mode A: Master Weekly Grid (Real-Time Blocks) */}
      {mode === 'master' ? (
        <div className="overflow-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <table className="w-full min-w-[1080px] table-fixed border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-700">
                <th className="w-[144px] border-r border-slate-200 px-1.5 py-2 text-center align-middle">
                  <div className="text-[11px] font-extrabold text-slate-800">학년군별 시정표</div>
                  <div className="text-[9px] font-semibold text-slate-400">교시수 · 점심</div>
                </th>
                <th className="w-[92px] border-r border-slate-200 bg-white px-1 py-2 text-center align-middle">
                  <div className="text-[11px] font-extrabold text-slate-800">실제 시간</div>
                  <div className="text-[9px] font-semibold text-slate-400">시작~종료</div>
                </th>
                {DAYS.map((d) => (
                  <th key={d} className="border-r border-slate-200 py-2 text-center last:border-r-0">
                    {d}요일
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {timeBlocks.map((block) => {
                const isLunchSplit = block.slotKind !== 'regular';
                const isUnifiedAll =
                  !isLunchSplit &&
                  RULER_GROUPS.every((g) => Boolean(state.schedules[g.grade]?.periods[block.period])) &&
                  new Set(
                    RULER_GROUPS.map((g) => {
                      const pt = state.schedules[g.grade].periods[block.period]!;
                      return `${pt.start}-${pt.end}`;
                    }),
                  ).size === 1;

                return (
                  <tr
                    key={block.id}
                    className={`border-b border-slate-200 last:border-b-0 ${
                      isLunchSplit ? 'bg-amber-50/20' : ''
                    }`}
                  >
                    {/* Col 1: Vertically stacked grade-group periods / explicit lunch */}
                    <td
                      className={`border-r border-slate-200 px-1.5 py-1.5 align-middle ${
                        isLunchSplit ? 'bg-amber-50/40' : 'bg-slate-50/40'
                      }`}
                    >
                      <div className="flex flex-col gap-1">
                        {RULER_GROUPS.map((g) => {
                          const sched = state.schedules[g.grade];
                          const isLunch = block.lunchGrades.includes(g.grade);
                          const pt = sched?.periods[block.period];

                          if (isLunch) {
                            return (
                              <div
                                key={g.label}
                                className="flex h-[24px] items-center justify-between rounded border border-dashed border-amber-400 bg-amber-100/90 px-1.5 text-[10px] leading-none text-amber-900"
                                title={`${g.label} 점심시간 (${sched.lunch.start}~${sched.lunch.end})`}
                              >
                                <span className="font-bold">{g.label}</span>
                                <span className="font-extrabold">점심</span>
                              </div>
                            );
                          }

                          if (!pt) {
                            return (
                              <div
                                key={g.label}
                                className="flex h-[24px] items-center justify-between rounded border border-dashed border-slate-200 bg-slate-100/70 px-1.5 text-[10px] text-slate-400"
                              >
                                <span className="font-bold">{g.label}</span>
                                <span className="text-[9px] font-semibold">미운영</span>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={g.label}
                              className={`flex h-[24px] items-center justify-between rounded border px-1.5 text-[10px] leading-none ${g.cellClass}`}
                              title={`${g.label} ${block.period}교시 (${pt.start}~${pt.end})`}
                            >
                              <span className="font-bold">{g.label}</span>
                              <span className="font-extrabold">{block.period}교시</span>
                            </div>
                          );
                        })}
                      </div>
                    </td>

                    {/* Col 2: Actual clock times aligned 1:1 with stacked grade rows */}
                    <td className="border-r border-slate-200 bg-white px-1.5 py-1.5 text-center align-middle">
                      {isUnifiedAll ? (
                        <div className="flex flex-col items-center justify-center leading-tight">
                          <span className="font-mono text-xs font-extrabold text-slate-900">
                            {block.rangeLabel.split('~')[0]}
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-slate-500">
                            ~{block.rangeLabel.split('~')[1]}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {RULER_GROUPS.map((g) => {
                            const sched = state.schedules[g.grade];
                            const isLunch = block.lunchGrades.includes(g.grade);
                            const pt = sched?.periods[block.period];

                            if (isLunch) {
                              return (
                                <div
                                  key={g.label}
                                  className="flex h-[24px] items-center justify-center rounded border border-dashed border-amber-300 bg-amber-50 px-1 font-mono text-[9.5px] font-extrabold leading-none text-amber-800"
                                  title={`${g.label} 점심시간`}
                                >
                                  {sched.lunch.start}~{sched.lunch.end}
                                </div>
                              );
                            }

                            if (!pt) {
                              return (
                                <div
                                  key={g.label}
                                  className="flex h-[24px] items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50 font-mono text-[10px] text-slate-300"
                                >
                                  -
                                </div>
                              );
                            }

                            return (
                              <div
                                key={g.label}
                                className="flex h-[24px] items-center justify-center rounded border border-slate-200 bg-slate-50 px-1 font-mono text-[9.5px] font-extrabold leading-none text-slate-800"
                                title={`${g.label} ${block.period}교시 실제 시간`}
                              >
                                {pt.start}~{pt.end}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>

                    {DAYS.map((d) => {
                      const occupiedRooms = visibleRooms.filter(
                        (r) => (lessonsByRoomDayBlock.get(`${r.id}:${d}:${block.id}`)?.length ?? 0) > 0,
                      ).length;
                      const unassigned = unassignedByDayBlock.get(`${d}:${block.id}`) ?? [];
                      const classroomLessons = (classroomByDayBlock.get(`${d}:${block.id}`) ?? []).filter(
                        (l) => filter === 'all' || l.subject === filter,
                      );
                      const filteredUnassigned = unassigned.filter(
                        (l) => filter === 'all' || l.subject === filter,
                      );
                      const dragBlocked = Boolean(dragLesson && !block.activeGrades.includes(dragLesson.grade));

                      return (
                        <td
                          key={d}
                          className={`border-r border-slate-200 p-1.5 align-top last:border-r-0 ${
                            dragBlocked ? 'bg-amber-50/50 opacity-70' : ''
                          }`}
                        >
                          {/* Cell header */}
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-bold text-slate-500">
                              {occupiedRooms}/{visibleRooms.length}실
                            </span>
                            <button
                              type="button"
                              onClick={() => setBatchSlot({ day: d, block })}
                              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                            >
                              <Plus className="h-2.5 w-2.5" /> 실 전체 배정
                            </button>
                          </div>

                          {/* Room rows inside cell */}
                          <div className="space-y-1">
                            {visibleRooms.map((room) => {
                              const cellKey = `${room.id}:${d}:${block.id}`;
                              const lessons = lessonsByRoomDayBlock.get(cellKey) ?? [];
                              const isOver = dragOverCell === `m:${cellKey}`;

                              return (
                                <div
                                  key={room.id}
                                  onDragOver={(e) => {
                                    e.preventDefault();
                                    setDragOverCell(`m:${cellKey}`);
                                  }}
                                  onDragLeave={() =>
                                    setDragOverCell((cur) => (cur === `m:${cellKey}` ? null : cur))
                                  }
                                  onDrop={(e) => {
                                    e.preventDefault();
                                    handleDropToRoomBlock(room.id, d, block);
                                  }}
                                  className={`flex items-start gap-1 rounded-md border px-1 py-0.5 transition ${
                                    isOver
                                      ? dragBlocked
                                        ? 'border-rose-400 bg-rose-100/70 ring-1 ring-rose-400'
                                        : 'border-teal-500 bg-teal-50 ring-1 ring-teal-400'
                                      : lessons.length === 0
                                        ? 'border-dashed border-slate-200 bg-slate-50/40'
                                        : 'border-slate-200/80 bg-white'
                                  }`}
                                >
                                  <span
                                    className="mt-1 h-2 w-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: room.color }}
                                    title={room.name}
                                  />
                                  <span className="w-[46px] shrink-0 truncate pt-0.5 text-[9.5px] font-bold text-slate-600">
                                    {room.shortName}
                                  </span>

                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    {lessons.length === 0 ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onAddAtRoomPeriod(
                                            d,
                                            block.period,
                                            room.id,
                                            pickDefaultGrade(block),
                                            block,
                                          )
                                        }
                                        className="block w-full rounded px-1 py-0.5 text-left text-[9.5px] text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700"
                                      >
                                        빈 실 +
                                      </button>
                                    ) : (
                                      lessons.map((l) => {
                                        const t = teacherMap.get(l.teacherId);
                                        const iv = getLessonInterval(l, state.schedules);
                                        const lc = conflictMap.get(l.id) ?? [];
                                        const hasErr = lc.some((c) => c.severity === 'error');
                                        const hasWarn = !hasErr && lc.some((c) => c.severity === 'warning');
                                        const showTime =
                                          lessons.length > 1 ||
                                          isOffsetGradePeriod(l.grade, l.period, state.schedules);
                                        return (
                                          <button
                                            key={l.id}
                                            type="button"
                                            draggable
                                            onDragStart={() => setDragLesson(l)}
                                            onDragEnd={() => {
                                              setDragLesson(null);
                                              setDragOverCell(null);
                                            }}
                                            onClick={() => onEditLesson(l)}
                                            className={`flex w-full items-center justify-between gap-1 rounded px-1 py-0.5 text-left text-[10px] leading-tight transition hover:opacity-90 ${
                                              hasErr
                                                ? 'bg-rose-100 font-bold text-rose-900 ring-1 ring-rose-400'
                                                : hasWarn
                                                  ? 'bg-amber-100 text-amber-950'
                                                  : l.subject === 'science'
                                                    ? 'bg-teal-50 text-teal-950'
                                                    : 'bg-orange-50 text-orange-950'
                                            }`}
                                          >
                                            <span className="truncate font-extrabold">
                                              {l.classLabel}
                                              <span className="ml-1 font-normal opacity-80">
                                                {t?.name}
                                              </span>
                                            </span>
                                            {hasErr ? (
                                              <XCircle className="h-3 w-3 shrink-0 text-rose-600" />
                                            ) : hasWarn ? (
                                              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                            ) : showTime ? (
                                              <span className="shrink-0 font-mono text-[8.5px] font-semibold opacity-70">
                                                {iv.startStr}
                                              </span>
                                            ) : null}
                                          </button>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Classroom (general) row — ALWAYS shown, unlimited teachers */}
                          <div
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverCell(`m:classroom:${d}:${block.id}`);
                            }}
                            onDragLeave={() =>
                              setDragOverCell((cur) => (cur === `m:classroom:${d}:${block.id}` ? null : cur))
                            }
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDropToRoomBlock('classroom', d, block);
                            }}
                            className={`mt-1 flex items-start gap-1 rounded-md border px-1 py-0.5 transition ${
                              dragOverCell === `m:classroom:${d}:${block.id}`
                                ? dragBlocked
                                  ? 'border-rose-400 bg-rose-100/70 ring-1 ring-rose-400'
                                  : 'border-slate-500 bg-slate-200/80 ring-1 ring-slate-400'
                                : classroomLessons.length === 0
                                  ? 'border-dashed border-slate-200 bg-slate-50/40'
                                  : 'border-slate-300/80 bg-slate-100/70'
                            }`}
                          >
                            <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-slate-400" title="교실(상한 없음)" />
                            <span
                              className="w-[46px] shrink-0 truncate pt-0.5 text-[9.5px] font-bold text-slate-600"
                              title="각 반 교실 (배치 선생님 상한 없음)"
                            >
                              교실∞
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              {classroomLessons.map((l) => {
                                const t = teacherMap.get(l.teacherId);
                                const iv = getLessonInterval(l, state.schedules);
                                return (
                                  <button
                                    key={l.id}
                                    type="button"
                                    draggable
                                    onDragStart={() => setDragLesson(l)}
                                    onDragEnd={() => {
                                      setDragLesson(null);
                                      setDragOverCell(null);
                                    }}
                                    onClick={() => onEditLesson(l)}
                                    className="flex w-full items-center justify-between gap-1 rounded bg-white px-1 py-0.5 text-left text-[10px] leading-tight text-slate-800 hover:bg-slate-50"
                                  >
                                    <span className="truncate font-extrabold">
                                      {l.classLabel}
                                      <span className="ml-1 font-normal opacity-75">{t?.name}</span>
                                    </span>
                                    <span className="shrink-0 font-mono text-[8.5px] opacity-60">
                                      {iv.startStr}
                                    </span>
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() =>
                                  onAddAtRoomPeriod(
                                    d,
                                    block.period,
                                    'classroom',
                                    pickDefaultGrade(block),
                                    block,
                                  )
                                }
                                className="block w-full rounded px-1 py-0.5 text-left text-[9px] text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                                title="교실(각 반 수업) 추가 — 선생님 수 상한 없음"
                              >
                                + 교실 추가
                              </button>
                            </div>
                          </div>

                          {/* Unassigned section */}
                          {filteredUnassigned.length > 0 && (
                            <div className="mt-1 rounded-md border border-dashed border-amber-400 bg-amber-50/80 p-1">
                              <div className="mb-0.5 flex items-center justify-between gap-1">
                                <span className="text-[9.5px] font-extrabold text-amber-900">
                                  미배정 {filteredUnassigned.length}건
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleQuickFillBlock(d, block)}
                                  className="inline-flex items-center gap-0.5 rounded bg-amber-200/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-950 hover:bg-amber-300/80"
                                  title="겹치지 않는 빈 실에 자동 배정"
                                >
                                  <Sparkles className="h-2.5 w-2.5" /> 자동 채우기
                                </button>
                              </div>
                              <div className="flex flex-col gap-0.5">
                                {filteredUnassigned.map((u) => {
                                  const t = teacherMap.get(u.teacherId);
                                  const iv = getLessonInterval(u, state.schedules);
                                  return (
                                    <button
                                      key={u.id}
                                      type="button"
                                      draggable
                                      onDragStart={() => setDragLesson(u)}
                                      onDragEnd={() => {
                                        setDragLesson(null);
                                        setDragOverCell(null);
                                      }}
                                      onClick={() => onEditLesson(u)}
                                      className={`flex w-full items-center justify-between gap-1 rounded border px-1 py-0.5 text-left text-[9.5px] leading-tight transition hover:shadow-2xs ${
                                        u.subject === 'science'
                                          ? 'border-teal-300 bg-white text-teal-950'
                                          : 'border-orange-300 bg-white text-orange-950'
                                      }`}
                                      title="클릭해 편집하거나 위 특별실 행으로 드래그해 배정"
                                    >
                                      <span className="truncate font-extrabold">
                                        {u.classLabel}
                                        <span className="ml-1 font-normal text-slate-500">
                                          {t?.name}
                                        </span>
                                      </span>
                                      <span className="shrink-0 font-mono text-[8.5px] text-slate-500">
                                        {iv.startStr}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Mode B: Per-Room Weekly Cards (Real-Time Blocks) */
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {visibleRooms.map((room) => {
            const usedHours = hoursByRoom.get(room.id) ?? 0;
            const isSci = room.category === 'science';

            return (
              <div
                key={room.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
              >
                <div
                  className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5"
                  style={{ backgroundColor: `${room.color}12` }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: room.color }}
                    />
                    <span className="truncate text-sm font-extrabold text-slate-900">
                      {room.name}
                    </span>
                    <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                      {room.floor} · {isSci ? '과학' : '체육'} · 수용 {room.capacity}반
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-slate-700">
                    주 {usedHours}시간
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full table-fixed border-collapse text-center">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                        <th className="w-[88px] border-r border-slate-200 py-1.5">실제 시간</th>
                        {DAYS.map((d) => (
                          <th key={d} className="border-r border-slate-200 py-1.5 last:border-r-0">
                            {d}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {timeBlocks.map((block) => (
                        <tr
                          key={block.id}
                          className={`border-b border-slate-100 last:border-b-0 ${
                            block.slotKind !== 'regular' ? 'bg-amber-50/20' : ''
                          }`}
                        >
                          <td className="border-r border-slate-200 bg-slate-50/70 px-1 py-1 text-center align-middle">
                            <div className="font-mono text-[9.5px] font-extrabold leading-tight text-slate-800">
                              {block.rangeLabel}
                            </div>
                            {block.shortNote && (
                              <div className="mt-0.5 inline-block rounded bg-amber-100 px-1 py-0.5 text-[8px] font-extrabold leading-none text-amber-900">
                                {block.shortNote}
                              </div>
                            )}
                          </td>
                          {DAYS.map((d) => {
                            const key = `${room.id}:${d}:${block.id}`;
                            const lessons = lessonsByRoomDayBlock.get(key) ?? [];
                            const remotePeers = remoteFocusByRoomSlot.get(`${room.id}:${d}:${block.period}`) ?? [];
                            const dragBlocked = Boolean(dragLesson && !block.activeGrades.includes(dragLesson.grade));
                            const isOver = dragOverCell === `r:${key}`;
                            const canAdd = lessons.length < room.capacity;

                            return (
                              <td
                                key={d}
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDragOverCell(`r:${key}`);
                                }}
                                onDragLeave={() =>
                                  setDragOverCell((cur) => (cur === `r:${key}` ? null : cur))
                                }
                                onDrop={(e) => {
                                  e.preventDefault();
                                  handleDropToRoomBlock(room.id, d, block);
                                }}
                                className={`relative h-[54px] border-r border-slate-100 p-0.5 align-top last:border-r-0 ${
                                  isOver
                                    ? dragBlocked
                                      ? 'bg-rose-100/80 ring-2 ring-inset ring-rose-400'
                                      : 'bg-teal-50 ring-2 ring-inset ring-teal-400'
                                    : dragBlocked
                                      ? 'bg-amber-50/40 opacity-60'
                                      : ''
                                }`}
                              >
                                {remotePeers.length > 0 && (
                                  <span
                                    className="pointer-events-none absolute -top-1.5 right-0.5 z-20 rounded px-1 text-[9px] font-bold text-white shadow-xs"
                                    style={{ backgroundColor: remotePeers[0].color }}
                                  >
                                    {remotePeers[0].name}
                                  </span>
                                )}

                                <div className="flex h-full flex-col gap-0.5">
                                  {lessons.map((l) => {
                                    const t = teacherMap.get(l.teacherId);
                                    const iv = getLessonInterval(l, state.schedules);
                                    const lc = conflictMap.get(l.id) ?? [];
                                    const hasErr = lc.some((c) => c.severity === 'error');
                                    const hasWarn = !hasErr && lc.some((c) => c.severity === 'warning');
                                    const showTime =
                                      lessons.length > 1 ||
                                      isOffsetGradePeriod(l.grade, l.period, state.schedules);

                                    return (
                                      <button
                                        key={l.id}
                                        type="button"
                                        draggable
                                        onDragStart={() => setDragLesson(l)}
                                        onDragEnd={() => {
                                          setDragLesson(null);
                                          setDragOverCell(null);
                                        }}
                                        onClick={() => onEditLesson(l)}
                                        className={`flex w-full flex-col rounded border px-1 py-0.5 text-left transition hover:shadow-xs ${
                                          hasErr
                                            ? 'border-rose-400 bg-rose-50 text-rose-950'
                                            : hasWarn
                                              ? 'border-amber-300 bg-amber-50 text-amber-950'
                                              : isSci
                                                ? 'border-teal-200 bg-teal-50/80 text-teal-950'
                                                : 'border-orange-200 bg-orange-50/80 text-orange-950'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-0.5 leading-tight">
                                          <span className="text-[10.5px] font-extrabold">
                                            {l.classLabel}
                                          </span>
                                          {hasErr ? (
                                            <XCircle className="h-3 w-3 shrink-0 text-rose-600" />
                                          ) : hasWarn ? (
                                            <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                          ) : showTime ? (
                                            <span className="font-mono text-[8px] font-bold text-indigo-700">
                                              {iv.startStr}
                                            </span>
                                          ) : null}
                                        </div>
                                        <span className="truncate text-[9px] opacity-80">
                                          {t?.name ?? ''}
                                        </span>
                                      </button>
                                    );
                                  })}

                                  {canAdd && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAddAtRoomPeriod(
                                          d,
                                          block.period,
                                          room.id,
                                          pickDefaultGrade(block),
                                          block,
                                        )
                                      }
                                      className={`group flex items-center justify-center rounded text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 ${
                                        lessons.length === 0 ? 'flex-1' : 'py-0.5'
                                      }`}
                                      title={`${room.name} ${d} ${block.rangeLabel} 배정`}
                                    >
                                      <Plus className="h-3 w-3 opacity-0 transition group-hover:opacity-100" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {/* Classroom (general) unlimited card */}
          <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-3 w-3 shrink-0 rounded-full bg-slate-500" />
                <span className="truncate text-sm font-extrabold text-slate-900">
                  교실 (각 반 교실)
                </span>
                <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                  배치 선생님 상한 없음 (∞)
                </span>
              </div>
              <span className="shrink-0 font-mono text-xs font-bold text-slate-700">
                주 {classroomHours}시간
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full table-fixed border-collapse text-center">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                    <th className="w-[88px] border-r border-slate-200 py-1.5">실제 시간</th>
                    {DAYS.map((d) => (
                      <th key={d} className="border-r border-slate-200 py-1.5 last:border-r-0">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {timeBlocks.map((block) => (
                    <tr
                      key={block.id}
                      className={`border-b border-slate-100 last:border-b-0 ${
                        block.slotKind !== 'regular' ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="border-r border-slate-200 bg-slate-50/70 px-1 py-1 text-center align-middle">
                        <div className="font-mono text-[9.5px] font-extrabold leading-tight text-slate-800">
                          {block.rangeLabel}
                        </div>
                        {block.shortNote && (
                          <div className="mt-0.5 inline-block rounded bg-amber-100 px-1 py-0.5 text-[8px] font-extrabold leading-none text-amber-900">
                            {block.shortNote}
                          </div>
                        )}
                      </td>
                      {DAYS.map((d) => {
                        const key = `classroom:${d}:${block.id}`;
                        const lessons = (classroomByDayBlock.get(`${d}:${block.id}`) ?? []).filter(
                          (l) => filter === 'all' || l.subject === filter,
                        );
                        const dragBlocked = Boolean(dragLesson && !block.activeGrades.includes(dragLesson.grade));
                        const isOver = dragOverCell === `r:${key}`;
                        return (
                          <td
                            key={d}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverCell(`r:${key}`);
                            }}
                            onDragLeave={() =>
                              setDragOverCell((cur) => (cur === `r:${key}` ? null : cur))
                            }
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDropToRoomBlock('classroom', d, block);
                            }}
                            className={`relative h-[54px] border-r border-slate-100 p-0.5 align-top last:border-r-0 ${
                              isOver
                                ? dragBlocked
                                  ? 'bg-rose-100/80 ring-2 ring-inset ring-rose-400'
                                  : 'bg-slate-200/70 ring-2 ring-inset ring-slate-400'
                                : dragBlocked
                                  ? 'bg-amber-50/40 opacity-60'
                                  : ''
                            }`}
                          >
                            <div className="flex h-full flex-col gap-0.5">
                              {lessons.map((l) => {
                                const t = teacherMap.get(l.teacherId);
                                const iv = getLessonInterval(l, state.schedules);
                                return (
                                  <button
                                    key={l.id}
                                    type="button"
                                    draggable
                                    onDragStart={() => setDragLesson(l)}
                                    onDragEnd={() => {
                                      setDragLesson(null);
                                      setDragOverCell(null);
                                    }}
                                    onClick={() => onEditLesson(l)}
                                    className={`flex w-full flex-col rounded border px-1 py-0.5 text-left transition hover:shadow-xs ${
                                      l.subject === 'science'
                                        ? 'border-teal-200 bg-teal-50/70 text-teal-950'
                                        : 'border-orange-200 bg-orange-50/70 text-orange-950'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-0.5 leading-tight">
                                      <span className="text-[10.5px] font-extrabold">{l.classLabel}</span>
                                      <span className="font-mono text-[8px] opacity-65">{iv.startStr}</span>
                                    </div>
                                    <span className="truncate text-[9px] opacity-80">{t?.name ?? ''}</span>
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() =>
                                  onAddAtRoomPeriod(
                                    d,
                                    block.period,
                                    'classroom',
                                    pickDefaultGrade(block),
                                    block,
                                  )
                                }
                                className={`group flex items-center justify-center rounded text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 ${
                                  lessons.length === 0 ? 'flex-1' : 'py-0.5'
                                }`}
                                title={`교실 ${d} ${block.rangeLabel} 추가 (상한 없음)`}
                              >
                                <Plus className="h-3 w-3 opacity-0 transition group-hover:opacity-100" />
                              </button>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {batchSlot && (
        <PeriodBatchAssignModal
          state={state}
          day={batchSlot.day}
          block={batchSlot.block}
          onApply={(upserts, deleteIds, summary) => {
            onSyncPeriodLessons(upserts, deleteIds, summary);
            setBatchSlot(null);
          }}
          onClose={() => setBatchSlot(null)}
        />
      )}
    </div>
  );
}
