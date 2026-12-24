import { useMemo, useState } from 'react';
import { AlertTriangle, Layers, Plus, Sparkles, Users, XCircle } from 'lucide-react';
import {
  Conflict,
  DAYS,
  DayOfWeek,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  PresenceState,
  TimetableState,
} from '../../shared/types.ts';
import {
  buildLessonConflictMap,
  checkLessonPlacement,
  getLessonInterval,
  isOffsetGradePeriod,
} from '../../shared/conflicts.ts';

interface TeacherGridViewProps {
  state: TimetableState;
  conflicts: Conflict[];
  presences: PresenceState[];
  currentUserId: string;
  onClickCell: (teacherId: string, day: DayOfWeek, period: number, existing?: Lesson, defaultDouble?: boolean) => void;
  onSwapOrMove: (sourceLessonId: string, targetTeacherId: string, targetDay: DayOfWeek, targetPeriod: number, summary: string) => void;
  onBlockedAction: (message: string) => void;
  onAutoAssign: () => void;
  onAddTeacher: () => void;
  onOpenTeacherAssign: () => void;
}

export function TeacherGridView({
  state,
  conflicts,
  presences,
  currentUserId,
  onClickCell,
  onSwapOrMove,
  onBlockedAction,
  onAutoAssign,
  onAddTeacher,
  onOpenTeacherAssign,
}: TeacherGridViewProps) {
  const [filter, setFilter] = useState<'all' | 'science' | 'pe'>('all');
  const [doubleMode, setDoubleMode] = useState(false);
  const [dragSource, setDragSource] = useState<Lesson | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{
    teacherId: string;
    day: DayOfWeek;
    period: number;
  } | null>(null);

  const conflictMap = useMemo(() => buildLessonConflictMap(conflicts), [conflicts]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);

  const filteredTeachers = useMemo(() => {
    if (filter === 'all') return state.teachers;
    return state.teachers.filter((t) => t.subject === filter);
  }, [state.teachers, filter]);

  const lessonBySlot = useMemo(() => {
    const map = new Map<string, Lesson>();
    for (const l of state.lessons) {
      if (!l.teacherId || l.teacherId === HOMEROOM_TEACHER_ID) continue;
      map.set(`${l.teacherId}:${l.day}:${l.period}`, l);
    }
    return map;
  }, [state.lessons]);

  const hoursByTeacher = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of state.lessons) {
      if (!l.teacherId || l.teacherId === HOMEROOM_TEACHER_ID) continue;
      map.set(l.teacherId, (map.get(l.teacherId) ?? 0) + 1);
    }
    return map;
  }, [state.lessons]);

  const unassignedTeacherCount = useMemo(
    () => state.lessons.filter((l) => !l.teacherId).length,
    [state.lessons],
  );
  const homeroomLessonCount = useMemo(
    () => state.lessons.filter((l) => l.teacherId === HOMEROOM_TEACHER_ID).length,
    [state.lessons],
  );

  const remoteFocusMap = useMemo(() => {
    const map = new Map<string, PresenceState[]>();
    for (const p of presences) {
      if (p.id === currentUserId || !p.focus?.teacherId || !p.focus.day || !p.focus.period) continue;
      const key = `${p.focus.teacherId}:${p.focus.day}:${p.focus.period}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return map;
  }, [presences, currentUserId]);

  const sciCount = state.teachers.filter((t) => t.subject === 'science').length;
  const peCount = state.teachers.filter((t) => t.subject === 'pe').length;

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-lg px-3 py-1.5 transition ${
              filter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            전체 ({state.teachers.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('science')}
            className={`rounded-lg px-3 py-1.5 transition ${
              filter === 'science' ? 'bg-teal-600 text-white shadow-xs' : 'text-slate-600 hover:text-teal-700'
            }`}
          >
            과학 ({sciCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('pe')}
            className={`rounded-lg px-3 py-1.5 transition ${
              filter === 'pe' ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:text-orange-700'
            }`}
          >
            체육 ({peCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setDoubleMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              doubleMode
                ? 'border-teal-500 bg-teal-50 text-teal-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> 연강(2시간) 배치 모드 {doubleMode ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={onAutoAssign}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Sparkles className="h-3.5 w-3.5" /> 미배정 자동배정
          </button>
          <button
            type="button"
            onClick={onAddTeacher}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> 교사 추가
          </button>
        </div>
      </div>

      {(unassignedTeacherCount > 0 || homeroomLessonCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <Users className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              전담 미배정 <strong>{unassignedTeacherCount}건</strong>
              {homeroomLessonCount > 0 && (
                <>
                  {' '}· 담임 담당 <strong className="text-indigo-800">{homeroomLessonCount}건</strong>
                </>
              )}{' '}
              — 학급별·장소별(과학실 전담 / 교실 담임) 및 차시별로 교사를 배정할 수 있습니다.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenTeacherAssign}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
          >
            <Users className="h-3.5 w-3.5" /> 교사 일괄 배정
          </button>
        </div>
      )}

      <p className="px-1 text-xs text-slate-500">
        작년 한글(<span className="font-semibold">전담_시간표.hwp</span>)과 같은 2열 교사 카드입니다. 칸을{' '}
        <strong className="text-slate-700">클릭</strong>해 편집하거나 <strong className="text-slate-700">드래그</strong>해 두 수업의 위치를 맞바꿀 수 있습니다.
      </p>

      {/* 2-column Specialist Teacher Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {filteredTeachers.map((teacher) => {
          const used = hoursByTeacher.get(teacher.id) ?? 0;
          const pct = Math.min(100, teacher.targetHours > 0 ? Math.round((used / teacher.targetHours) * 100) : 0);
          const isSci = teacher.subject === 'science';

          return (
            <div
              key={teacher.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs"
            >
              {/* Card Header */}
              <div
                className={`flex items-center justify-between border-b px-4 py-2.5 ${
                  isSci ? 'border-teal-100 bg-teal-50/50' : 'border-orange-100 bg-orange-50/50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold text-white ${
                      isSci ? 'bg-teal-600' : 'bg-orange-500'
                    }`}
                  >
                    {isSci ? '과학' : '체육'}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">{teacher.name}</span>
                  {teacher.note && (
                    <span className="truncate text-xs text-slate-500">{teacher.note}</span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-slate-200 sm:block">
                    <div
                      className={`h-full rounded-full ${
                        used > teacher.targetHours
                          ? 'bg-rose-500'
                          : isSci
                            ? 'bg-teal-500'
                            : 'bg-orange-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-xs font-bold ${
                      used > teacher.targetHours
                        ? 'text-rose-600'
                        : used === teacher.targetHours
                          ? 'text-emerald-700'
                          : 'text-slate-700'
                    }`}
                  >
                    {used}/{teacher.targetHours}시수
                  </span>
                </div>
              </div>

              {/* Weekly Grid */}
              <div className="overflow-x-auto">
                <table className="w-full table-fixed border-collapse text-center">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="w-9 border-r border-slate-200 py-1.5">교시</th>
                      {DAYS.map((d) => {
                        const isColHover =
                          hoveredCell?.teacherId === teacher.id && hoveredCell.day === d;
                        return (
                          <th
                            key={d}
                            className={`border-r border-slate-200 py-1.5 transition-colors duration-75 last:border-r-0 ${
                              isColHover ? 'bg-indigo-100 text-indigo-900' : ''
                            }`}
                          >
                            {d}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody onMouseLeave={() => setHoveredCell(null)}>
                    {PERIODS.map((p) => {
                      const isRowHover =
                        hoveredCell?.teacherId === teacher.id && hoveredCell.period === p;
                      return (
                      <tr key={p} className="border-b border-slate-100 last:border-b-0">
                        <td
                          className={`border-r border-slate-200 font-mono text-xs font-bold transition-colors duration-75 ${
                            isRowHover
                              ? 'bg-indigo-100/80 text-indigo-900'
                              : 'bg-slate-50/70 text-slate-500'
                          }`}
                        >
                          {p}
                        </td>
                        {DAYS.map((d) => {
                          const key = `${teacher.id}:${d}:${p}`;
                          const lesson = lessonBySlot.get(key);
                          const remotePeers = remoteFocusMap.get(key) ?? [];
                          const isDragOver = dragOverKey === key;
                          const isColHover =
                            hoveredCell?.teacherId === teacher.id && hoveredCell.day === d;
                          const isIntersection = isRowHover && isColHover;
                          const isCrosshair = isRowHover || isColHover;
                          const iv = lesson ? getLessonInterval(lesson, state.schedules) : null;
                          const offset = lesson
                            ? isOffsetGradePeriod(lesson.grade, lesson.period, state.schedules)
                            : false;
                          const lConflicts = lesson ? (conflictMap.get(lesson.id) ?? []) : [];
                          const hasError = lConflicts.some((c) => c.severity === 'error');
                          const hasWarn = !hasError && lConflicts.some((c) => c.severity === 'warning');
                          const room =
                            lesson?.roomId && lesson.roomId !== 'classroom'
                              ? roomMap.get(lesson.roomId)
                              : null;

                          return (
                            <td
                              key={d}
                              onMouseEnter={() =>
                                setHoveredCell({ teacherId: teacher.id, day: d, period: p })
                              }
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragOverKey(key);
                              }}
                              onDragLeave={() => setDragOverKey((cur) => (cur === key ? null : cur))}
                              onDrop={(e) => {
                                e.preventDefault();
                                setDragOverKey(null);
                                if (!dragSource) return;
                                if (
                                  dragSource.teacherId === teacher.id &&
                                  dragSource.day === d &&
                                  dragSource.period === p
                                ) {
                                  setDragSource(null);
                                  return;
                                }
                                const movedSource: Lesson = {
                                  ...dragSource,
                                  teacherId: teacher.id,
                                  day: d,
                                  period: p,
                                };
                                const candidates = lesson
                                  ? [
                                      movedSource,
                                      {
                                        ...lesson,
                                        teacherId: dragSource.teacherId,
                                        day: dragSource.day,
                                        period: dragSource.period,
                                      },
                                    ]
                                  : [movedSource];
                                const excludeIds = lesson
                                  ? [dragSource.id, lesson.id]
                                  : [dragSource.id];
                                const check = checkLessonPlacement(state, candidates, excludeIds);
                                if (!check.ok) {
                                  onBlockedAction(
                                    `배정 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`,
                                  );
                                  setDragSource(null);
                                  return;
                                }
                                const srcName = teacherMap.get(dragSource.teacherId)?.name ?? '';
                                onSwapOrMove(
                                  dragSource.id,
                                  teacher.id,
                                  d,
                                  p,
                                  `${srcName} ${dragSource.day}${dragSource.period}(${dragSource.classLabel}) ↔ ${teacher.name} ${d}${p}`,
                                );
                                setDragSource(null);
                              }}
                              className={`relative h-[54px] border-r border-slate-100 p-0.5 align-top transition-colors duration-75 last:border-r-0 ${
                                isDragOver
                                  ? 'bg-indigo-100 ring-2 ring-inset ring-indigo-400'
                                  : isIntersection
                                    ? 'bg-indigo-100/80 ring-1 ring-inset ring-indigo-300'
                                    : isCrosshair
                                      ? 'bg-indigo-50/85'
                                      : ''
                              }`}
                            >
                              {remotePeers.length > 0 && (
                                <span
                                  className="pointer-events-none absolute -top-1.5 right-0.5 z-20 rounded px-1 py-0 text-[9px] font-bold text-white shadow-xs"
                                  style={{ backgroundColor: remotePeers[0].color }}
                                >
                                  {remotePeers[0].name}
                                </span>
                              )}

                              {lesson ? (
                                <button
                                  type="button"
                                  draggable
                                  onDragStart={() => setDragSource(lesson)}
                                  onDragEnd={() => {
                                    setDragSource(null);
                                    setDragOverKey(null);
                                  }}
                                  onClick={() => onClickCell(teacher.id, d, p, lesson, doubleMode)}
                                  className={`flex h-full w-full cursor-grab flex-col justify-between rounded-md border px-1 py-0.5 text-left transition hover:shadow-sm active:cursor-grabbing ${
                                    hasError
                                      ? 'border-rose-400 bg-rose-50 text-rose-950'
                                      : hasWarn
                                        ? 'border-amber-300 bg-amber-50/80 text-amber-950'
                                        : isSci
                                          ? 'border-teal-200 bg-teal-50/70 text-teal-950 hover:border-teal-400'
                                          : 'border-orange-200 bg-orange-50/70 text-orange-950 hover:border-orange-400'
                                  }`}
                                  style={
                                    remotePeers.length > 0
                                      ? { boxShadow: `0 0 0 2px ${remotePeers[0].color}` }
                                      : undefined
                                  }
                                >
                                  <div className="flex items-center justify-between gap-0.5">
                                    <span className="text-[11px] font-extrabold leading-tight">
                                      {lesson.classLabel}
                                    </span>
                                    {hasError ? (
                                      <XCircle className="h-3 w-3 shrink-0 text-rose-600" />
                                    ) : hasWarn ? (
                                      <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                    ) : offset && iv ? (
                                      <span className="rounded bg-indigo-100 px-0.5 font-mono text-[8px] font-bold text-indigo-700">
                                        {iv.startStr}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex items-center gap-0.5">
                                    {lesson.roomId === null ? (
                                      <span className="truncate rounded bg-amber-200/80 px-1 text-[9px] font-bold text-amber-900">
                                        미배정
                                      </span>
                                    ) : lesson.roomId === 'classroom' ? (
                                      <span className="truncate rounded bg-slate-200 px-1 text-[9px] font-semibold text-slate-700">
                                        교실
                                      </span>
                                    ) : room ? (
                                      <span
                                        className="truncate rounded px-1 text-[9px] font-bold text-white"
                                        style={{ backgroundColor: room.color }}
                                      >
                                        {room.shortName}
                                      </span>
                                    ) : (
                                      <span className="truncate text-[9px] text-rose-600">삭제됨</span>
                                    )}
                                  </div>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onClickCell(teacher.id, d, p, undefined, doubleMode)}
                                  className="group flex h-full w-full items-center justify-center rounded-md text-slate-300 transition hover:bg-slate-100 hover:text-slate-500"
                                  title={`${teacher.name} ${d} ${p}교시 추가`}
                                >
                                  <Plus className="h-3.5 w-3.5 opacity-0 transition group-hover:opacity-100" />
                                </button>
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
            </div>
          );
        })}
      </div>
    </div>
  );
}
