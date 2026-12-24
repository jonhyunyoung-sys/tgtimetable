import { useMemo, useState } from 'react';
import { AlertTriangle, Minus, Plus, Trash2, XCircle } from 'lucide-react';
import {
  Conflict,
  DAYS,
  DayOfWeek,
  GRADES,
  GradeNumber,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  TimetableState,
} from '../../shared/types.ts';
import { buildLessonConflictMap, checkLessonPlacement } from '../../shared/conflicts.ts';

interface ClassAuditViewProps {
  state: TimetableState;
  conflicts: Conflict[];
  onEditLesson: (lesson: Lesson) => void;
  onMoveLessons: (lessons: Lesson[], summary: string) => void;
  onBlockedAction: (message: string) => void;
  onSetClassCount: (grade: GradeNumber, classCount: number) => void;
  onPruneExcessClasses: (grade: GradeNumber) => void;
}

export function ClassAuditView({
  state,
  conflicts,
  onEditLesson,
  onMoveLessons,
  onBlockedAction,
  onSetClassCount,
  onPruneExcessClasses,
}: ClassAuditViewProps) {
  const [selectedGrade, setSelectedGrade] = useState<GradeNumber>(5);
  const [selectedClass, setSelectedClass] = useState<string>('5-1');
  const [dragLesson, setDragLesson] = useState<Lesson | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ day: DayOfWeek; period: number } | null>(null);

  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);
  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const conflictMap = useMemo(() => buildLessonConflictMap(conflicts), [conflicts]);

  const classStats = useMemo(() => {
    const map = new Map<string, { sci: number; pe: number; errors: number; warnings: number }>();
    for (const l of state.lessons) {
      const cur = map.get(l.classLabel) ?? { sci: 0, pe: 0, errors: 0, warnings: 0 };
      if (l.subject === 'science') cur.sci += 1;
      else cur.pe += 1;
      const lc = conflictMap.get(l.id) ?? [];
      if (lc.some((c) => c.severity === 'error')) cur.errors += 1;
      else if (lc.some((c) => c.severity === 'warning')) cur.warnings += 1;
      map.set(l.classLabel, cur);
    }
    return map;
  }, [state.lessons, conflictMap]);

  const totalClasses = useMemo(
    () => GRADES.reduce((sum, g) => sum + (state.schedules[g]?.classCount ?? 0), 0),
    [state.schedules],
  );

  const sched = state.schedules[selectedGrade];

  const selectedLessons = useMemo(
    () => state.lessons.filter((l) => l.classLabel === selectedClass),
    [state.lessons, selectedClass],
  );

  const handleSelectClass = (grade: GradeNumber, label: string) => {
    setSelectedGrade(grade);
    setSelectedClass(label);
  };

  const handleDropToCell = (targetDay: DayOfWeek, targetPeriod: number) => {
    setDragOverKey(null);
    if (!dragLesson) return;
    const src = dragLesson;
    setDragLesson(null);

    if (src.day === targetDay && src.period === targetPeriod) return;

    const occupants = selectedLessons.filter(
      (l) => l.day === targetDay && l.period === targetPeriod && l.id !== src.id,
    );

    if (occupants.length === 1) {
      const occ = occupants[0];
      const movedSrc: Lesson = { ...src, day: targetDay, period: targetPeriod };
      const movedOcc: Lesson = { ...occ, day: src.day, period: src.period };
      const check = checkLessonPlacement(state, [movedSrc, movedOcc], [src.id, occ.id]);
      if (!check.ok) {
        onBlockedAction(`맞바꾸기 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`);
        return;
      }
      onMoveLessons(
        [movedSrc, movedOcc],
        `${selectedClass} ${src.day}${src.period} ↔ ${targetDay}${targetPeriod} 맞바꾸기`,
      );
      return;
    }

    const movedSrc: Lesson = { ...src, day: targetDay, period: targetPeriod };
    const check = checkLessonPlacement(state, [movedSrc], [src.id]);
    if (!check.ok) {
      onBlockedAction(`이동 불가 — ${check.blocking[0].message}: ${check.blocking[0].detail}`);
      return;
    }
    onMoveLessons(
      [movedSrc],
      `${selectedClass} ${src.day}${src.period} → ${targetDay}${targetPeriod} 이동`,
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* All grades class matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">전교 학급별 과학·체육 배정 현황</h2>
              <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white">
                총 {totalClasses}학급
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              학년별 <strong className="text-slate-700">- / +</strong> 버튼으로 내년도 반 수를 바로 조절하세요. 학급을 클릭하면 해당 학년 시정표로 주간 시간표를 확인합니다.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-teal-500" /> 과학 시수</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" /> 체육 시수</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-dashed border-rose-500 bg-rose-100" /> 반 수 초과</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {GRADES.map((g) => {
            const count = state.schedules[g].classCount;
            const labels = Array.from({ length: count }, (_, i) => `${g}-${i + 1}`);
            if (g === 3 || g === 4) labels.push(`${g}-스강`);

            // Find concrete numbered classes with lessons exceeding current classCount
            const excessLabels = Array.from(
              new Set(
                state.lessons
                  .filter((l) => l.grade === g)
                  .map((l) => l.classLabel.trim())
                  .filter((lbl) => {
                    const m = lbl.match(/^(\d+)-(\d+)$/);
                    return m && parseInt(m[2], 10) > count;
                  }),
              ),
            ).sort((a, b) => parseInt(a.split('-')[1], 10) - parseInt(b.split('-')[1], 10));

            const excessLessonCount = state.lessons.filter((l) => {
              if (l.grade !== g) return false;
              const m = l.classLabel.trim().match(/^(\d+)-(\d+)$/);
              return m && parseInt(m[2], 10) > count;
            }).length;

            return (
              <div
                key={g}
                className="flex flex-col gap-2 rounded-xl border border-slate-100 bg-slate-50/40 p-2 sm:flex-row sm:items-center"
              >
                {/* Grade label + inline class-count stepper */}
                <div className="flex w-[156px] shrink-0 items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">{g}학년</span>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white shadow-2xs">
                    <button
                      type="button"
                      onClick={() => onSetClassCount(g, Math.max(1, count - 1))}
                      disabled={count <= 1}
                      className="rounded-l-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      title={`${g}학년 반 수 줄이기`}
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[38px] text-center font-mono text-[11px] font-extrabold text-slate-900">
                      {count}반
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetClassCount(g, Math.min(20, count + 1))}
                      disabled={count >= 20}
                      className="rounded-r-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                      title={`${g}학년 반 수 늘리기`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Class chips */}
                <div className="flex flex-1 flex-wrap items-center gap-1.5">
                  {labels.map((label) => {
                    const st = classStats.get(label) ?? { sci: 0, pe: 0, errors: 0, warnings: 0 };
                    const active = selectedClass === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => handleSelectClass(g, label)}
                        className={`flex min-w-[70px] flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                            : st.errors > 0
                              ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                              : st.warnings > 0
                                ? 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-extrabold">{label}</span>
                          {st.errors > 0 ? (
                            <XCircle className="h-3 w-3 text-rose-500" />
                          ) : st.warnings > 0 ? (
                            <AlertTriangle className="h-3 w-3 text-amber-500" />
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px]">
                          <span className={active ? 'text-teal-300' : 'text-teal-700'}>과{st.sci}</span>
                          <span className={active ? 'text-orange-300' : 'text-orange-700'}>체{st.pe}</span>
                        </div>
                      </button>
                    );
                  })}

                  {excessLabels.map((label) => {
                    const st = classStats.get(label) ?? { sci: 0, pe: 0, errors: 0, warnings: 0 };
                    const active = selectedClass === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => handleSelectClass(g, label)}
                        className={`flex min-w-[74px] flex-col items-start rounded-xl border border-dashed px-2.5 py-1.5 text-left transition ${
                          active
                            ? 'border-rose-700 bg-rose-700 text-white shadow-sm'
                            : 'border-rose-400 bg-rose-50/80 text-rose-900 hover:bg-rose-100'
                        }`}
                        title={`${g}학년 현재 설정(${count}반)을 초과하는 반`}
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="text-xs font-extrabold">{label}</span>
                          <span
                            className={`rounded px-1 text-[9px] font-bold ${
                              active ? 'bg-white/25 text-white' : 'bg-rose-600 text-white'
                            }`}
                          >
                            초과
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px]">
                          <span>과{st.sci}</span>
                          <span>체{st.pe}</span>
                        </div>
                      </button>
                    );
                  })}

                  {excessLessonCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          confirm(
                            `${g}학년 ${count}반을 초과하는 수업 ${excessLessonCount}건(${excessLabels.join(', ')})을 삭제할까요?\n(변경 이력에서 되돌릴 수 있습니다.)`,
                          )
                        ) {
                          onPruneExcessClasses(g);
                        }
                      }}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" /> 초과 반 수업 정리 ({excessLessonCount})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Class Detailed Weekly View */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
              {selectedClass}반
            </span>
            <span className="text-xs text-slate-600">
              {selectedGrade}학년 시정표 · 점심 {sched.lunch.start}~{sched.lunch.end} ({sched.lunchAfterPeriod}교시 후)
            </span>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            배정 수업 {selectedLessons.length}시간 · 카드를 다른 요일·교시로 드래그해 이동·맞바꾸기 가능
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed border-collapse text-center">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-600">
                <th className="w-28 border-r border-slate-200 py-2">교시 · 시간</th>
                {DAYS.map((d) => {
                  const isColHover = hoveredCell?.day === d;
                  return (
                    <th
                      key={d}
                      className={`border-r border-slate-200 py-2 transition-colors duration-75 last:border-r-0 ${
                        isColHover ? 'bg-indigo-100 text-indigo-900' : ''
                      }`}
                    >
                      {d}요일 <span className="text-[10px] font-normal text-slate-400">({sched.maxPeriods[d]}교시)</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody onMouseLeave={() => setHoveredCell(null)}>
              {PERIODS.map((p) => {
                const pt = sched.periods[p];
                const renderLunchBefore = p === sched.lunchAfterPeriod + 1;
                const isRowHover = hoveredCell?.period === p;
                return (
                  <FragmentWithLunch
                    key={p}
                    showLunch={renderLunchBefore}
                    lunchStart={sched.lunch.start}
                    lunchEnd={sched.lunch.end}
                  >
                    <tr className="border-b border-slate-100 last:border-b-0">
                      <td
                        className={`border-r border-slate-200 px-2 py-2.5 transition-colors duration-75 ${
                          isRowHover ? 'bg-indigo-100/80 text-indigo-950' : 'bg-slate-50/50'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-800">{p}교시</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {pt ? `${pt.start}~${pt.end}` : '미운영'}
                        </div>
                      </td>
                      {DAYS.map((d) => {
                        const allowed = p <= (sched.maxPeriods[d] ?? 0) && Boolean(pt);
                        const slotLessons = selectedLessons.filter(
                          (l) => l.day === d && l.period === p,
                        );
                        if (!allowed) {
                          return (
                            <td
                              key={d}
                              className="border-r border-slate-100 bg-slate-100/70 text-[10px] text-slate-400 last:border-r-0"
                            >
                              하교
                            </td>
                          );
                        }
                        const cellKey = `${d}:${p}`;
                        const isDragOver = dragOverKey === cellKey;
                        const isColHover = hoveredCell?.day === d;
                        const isIntersection = isRowHover && isColHover;
                        const isCrosshair = isRowHover || isColHover;
                        return (
                          <td
                            key={d}
                            onMouseEnter={() => setHoveredCell({ day: d, period: p })}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverKey(cellKey);
                            }}
                            onDragLeave={() => setDragOverKey((cur) => (cur === cellKey ? null : cur))}
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDropToCell(d, p);
                            }}
                            className={`border-r border-slate-100 p-1.5 align-top transition-colors duration-75 last:border-r-0 ${
                              isDragOver
                                ? 'bg-teal-50 ring-2 ring-inset ring-teal-400'
                                : isIntersection
                                  ? 'bg-indigo-100/80 ring-1 ring-inset ring-indigo-300'
                                  : isCrosshair
                                    ? 'bg-indigo-50/85'
                                    : ''
                            }`}
                          >
                            {slotLessons.length === 0 ? (
                              <span className="inline-block py-2 text-[11px] text-slate-300">-</span>
                            ) : (
                              <div className="space-y-1">
                                {slotLessons.map((l) => {
                                  const t = teacherMap.get(l.teacherId);
                                  const r =
                                    l.roomId && l.roomId !== 'classroom'
                                      ? roomMap.get(l.roomId)
                                      : null;
                                  const lc = conflictMap.get(l.id) ?? [];
                                  const hasError = lc.some((c) => c.severity === 'error');
                                  return (
                                    <button
                                      key={l.id}
                                      type="button"
                                      draggable
                                      onDragStart={() => setDragLesson(l)}
                                      onDragEnd={() => {
                                        setDragLesson(null);
                                        setDragOverKey(null);
                                      }}
                                      onClick={() => onEditLesson(l)}
                                      className={`w-full cursor-grab rounded-lg border px-2 py-1 text-left transition hover:shadow-sm active:cursor-grabbing ${
                                        hasError
                                          ? 'border-rose-400 bg-rose-50 text-rose-900'
                                          : l.subject === 'science'
                                            ? 'border-teal-200 bg-teal-50 text-teal-900'
                                            : 'border-orange-200 bg-orange-50 text-orange-900'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between text-xs font-bold">
                                        <span>{l.subject === 'science' ? '과학' : '체육'}</span>
                                        <span className="text-[10px] font-medium">
                                          {l.teacherId === HOMEROOM_TEACHER_ID
                                            ? '담임'
                                            : (t?.name ?? '교사 미정')}
                                        </span>
                                      </div>
                                      <div className="mt-0.5 text-[10px]">
                                        {l.roomId === null
                                          ? '특별실 미배정'
                                          : l.roomId === 'classroom'
                                            ? '교실(일반)'
                                            : (r?.name ?? '삭제된 특별실')}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </FragmentWithLunch>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FragmentWithLunch({
  showLunch,
  lunchStart,
  lunchEnd,
  children,
}: {
  showLunch: boolean;
  lunchStart: string;
  lunchEnd: string;
  children: React.ReactNode;
}) {
  return (
    <>
      {showLunch && (
        <tr className="border-b border-amber-200 bg-amber-50/70">
          <td colSpan={6} className="py-1.5 text-center text-[11px] font-bold text-amber-800">
            점심시간 · {lunchStart} ~ {lunchEnd}
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
