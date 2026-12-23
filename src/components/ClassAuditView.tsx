import { useMemo, useState } from 'react';
import { AlertTriangle, XCircle } from 'lucide-react';
import {
  Conflict,
  DAYS,
  GRADES,
  GradeNumber,
  Lesson,
  PERIODS,
  TimetableState,
} from '../../shared/types.ts';
import { buildLessonConflictMap } from '../../shared/conflicts.ts';

interface ClassAuditViewProps {
  state: TimetableState;
  conflicts: Conflict[];
  onEditLesson: (lesson: Lesson) => void;
}

export function ClassAuditView({ state, conflicts, onEditLesson }: ClassAuditViewProps) {
  const [selectedGrade, setSelectedGrade] = useState<GradeNumber>(5);
  const [selectedClass, setSelectedClass] = useState<string>('5-1');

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

  const sched = state.schedules[selectedGrade];

  const selectedLessons = useMemo(
    () => state.lessons.filter((l) => l.classLabel === selectedClass),
    [state.lessons, selectedClass],
  );

  const handleSelectClass = (grade: GradeNumber, label: string) => {
    setSelectedGrade(grade);
    setSelectedClass(label);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* All grades class matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">전교 학급별 과학·체육 배정 현황</h2>
            <p className="text-xs text-slate-500">학급을 클릭하면 해당 학년의 정확한 시정표(점심 위치 포함)로 시간표를 확인합니다.</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-teal-500" /> 과학 시수</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange-500" /> 체육 시수</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {GRADES.map((g) => {
            const count = state.schedules[g].classCount;
            const labels = Array.from({ length: count }, (_, i) => `${g}-${i + 1}`);
            if (g === 3 || g === 4) labels.push(`${g}-스강`);

            return (
              <div key={g} className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                <div className="w-16 shrink-0 text-xs font-extrabold text-slate-700">{g}학년</div>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((label) => {
                    const st = classStats.get(label) ?? { sci: 0, pe: 0, errors: 0, warnings: 0 };
                    const active = selectedClass === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => handleSelectClass(g, label)}
                        className={`flex min-w-[72px] flex-col items-start rounded-xl border px-2.5 py-1.5 text-left transition ${
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                            : st.errors > 0
                              ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                              : st.warnings > 0
                                ? 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                                : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white'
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
            배정 수업 {selectedLessons.length}시간
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] table-fixed border-collapse text-center">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-600">
                <th className="w-28 border-r border-slate-200 py-2">교시 · 시간</th>
                {DAYS.map((d) => (
                  <th key={d} className="border-r border-slate-200 py-2 last:border-r-0">
                    {d}요일 <span className="text-[10px] font-normal text-slate-400">({sched.maxPeriods[d]}교시)</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERIODS.map((p) => {
                const pt = sched.periods[p];
                const renderLunchBefore = p === sched.lunchAfterPeriod + 1;
                return (
                  <FragmentWithLunch
                    key={p}
                    showLunch={renderLunchBefore}
                    lunchStart={sched.lunch.start}
                    lunchEnd={sched.lunch.end}
                  >
                    <tr className="border-b border-slate-100 last:border-b-0">
                      <td className="border-r border-slate-200 bg-slate-50/50 px-2 py-2.5">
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
                        return (
                          <td
                            key={d}
                            className="border-r border-slate-100 p-1.5 align-top last:border-r-0"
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
                                      onClick={() => onEditLesson(l)}
                                      className={`w-full rounded-lg border px-2 py-1 text-left transition hover:shadow-sm ${
                                        hasError
                                          ? 'border-rose-400 bg-rose-50 text-rose-900'
                                          : l.subject === 'science'
                                            ? 'border-teal-200 bg-teal-50 text-teal-900'
                                            : 'border-orange-200 bg-orange-50 text-orange-900'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between text-xs font-bold">
                                        <span>{l.subject === 'science' ? '과학' : '체육'}</span>
                                        <span className="text-[10px] font-medium">{t?.name}</span>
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
