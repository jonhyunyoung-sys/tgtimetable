import { useMemo, useState } from 'react';
import { CheckCircle2, Users, X, XCircle } from 'lucide-react';
import { GradeNumber, Lesson, SubjectType, TimetableState } from '../../shared/types.ts';
import { detectConflicts, formatRoomName } from '../../shared/conflicts.ts';

interface TeacherBulkAssignModalProps {
  state: TimetableState;
  onApply: (lessons: Lesson[], summary: string) => void;
  onClose: () => void;
}

export function TeacherBulkAssignModal({
  state,
  onApply,
  onClose,
}: TeacherBulkAssignModalProps) {
  const [subject, setSubject] = useState<SubjectType>('science');
  const [draftTeacherByLessonId, setDraftTeacherByLessonId] = useState<Map<string, string>>(
    () => new Map(state.lessons.map((l) => [l.id, l.teacherId])),
  );

  // Quick range assign state
  const [rangeGrade, setRangeGrade] = useState<GradeNumber>(6);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(5);
  const [rangeTeacherId, setRangeTeacherId] = useState<string>('');

  const roomMap = useMemo(() => new Map(state.rooms.map((r) => [r.id, r])), [state.rooms]);
  const subjectTeachers = useMemo(
    () => state.teachers.filter((t) => t.subject === subject),
    [state.teachers, subject],
  );

  const classGroups = useMemo(() => {
    const map = new Map<string, { grade: GradeNumber; classLabel: string; lessons: Lesson[] }>();
    for (const l of state.lessons) {
      if (l.subject !== subject) continue;
      if (!map.has(l.classLabel)) {
        map.set(l.classLabel, { grade: l.grade, classLabel: l.classLabel, lessons: [] });
      }
      map.get(l.classLabel)!.lessons.push(l);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.grade !== b.grade) return b.grade - a.grade;
      const na = parseInt(a.classLabel.split('-')[1] ?? '0', 10);
      const nb = parseInt(b.classLabel.split('-')[1] ?? '0', 10);
      return na - nb;
    });
  }, [state.lessons, subject]);

  const draftState: TimetableState = useMemo(
    () => ({
      ...state,
      lessons: state.lessons.map((l) => ({
        ...l,
        teacherId: draftTeacherByLessonId.get(l.id) ?? l.teacherId,
      })),
    }),
    [state, draftTeacherByLessonId],
  );

  const teacherOverlaps = useMemo(
    () => detectConflicts(draftState).filter((c) => c.type === 'teacher_overlap'),
    [draftState],
  );
  const overlapLessonIds = useMemo(
    () => new Set(teacherOverlaps.flatMap((c) => c.lessonIds)),
    [teacherOverlaps],
  );

  const teacherHourCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of draftState.lessons) {
      if (!l.teacherId) continue;
      counts.set(l.teacherId, (counts.get(l.teacherId) ?? 0) + 1);
    }
    return counts;
  }, [draftState.lessons]);

  const unassignedCount = useMemo(
    () => draftState.lessons.filter((l) => l.subject === subject && !l.teacherId).length,
    [draftState.lessons, subject],
  );

  const setClassTeacher = (lessons: Lesson[], teacherId: string) => {
    setDraftTeacherByLessonId((prev) => {
      const next = new Map(prev);
      for (const l of lessons) next.set(l.id, teacherId);
      return next;
    });
  };

  const handleRangeApply = () => {
    const minC = Math.min(rangeStart, rangeEnd);
    const maxC = Math.max(rangeStart, rangeEnd);
    setDraftTeacherByLessonId((prev) => {
      const next = new Map(prev);
      for (const grp of classGroups) {
        if (grp.grade !== rangeGrade) continue;
        const m = grp.classLabel.match(/^\d+-(\d+)$/);
        if (!m) continue;
        const num = parseInt(m[1], 10);
        if (num >= minC && num <= maxC) {
          for (const l of grp.lessons) next.set(l.id, rangeTeacherId);
        }
      }
      return next;
    });
  };

  const handleSubmit = () => {
    if (teacherOverlaps.length > 0) return;
    const changed: Lesson[] = [];
    for (const l of state.lessons) {
      const nextTeacherId = draftTeacherByLessonId.get(l.id) ?? l.teacherId;
      if (nextTeacherId !== l.teacherId) {
        changed.push({ ...l, teacherId: nextTeacherId });
      }
    }
    if (changed.length === 0) {
      onClose();
      return;
    }
    onApply(
      changed,
      `학급별 교사 일괄 배정 (${changed.length}건 변경)`,
    );
  };

  const getGroupTeacherValue = (lessons: Lesson[]): string => {
    const vals = new Set(lessons.map((l) => draftTeacherByLessonId.get(l.id) ?? l.teacherId));
    if (vals.size === 1) return Array.from(vals)[0];
    return '__mixed__';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Users className="h-4 w-4" />
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                학급별 담당 교사 일괄 배정
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              편성된 학년-반 시간표에 담당 교사를 나중에 배정하고 시간 중복을 즉시 검증합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs & Quick Range Assign */}
        <div className="shrink-0 space-y-2.5 border-b border-slate-200 bg-white px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-bold">
              {([
                ['science', '과학'],
                ['pe', '체육'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setSubject(val);
                    setRangeTeacherId('');
                  }}
                  className={`rounded-md px-3 py-1 transition ${
                    subject === val
                      ? val === 'science'
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : 'bg-orange-500 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {subjectTeachers.map((t) => (
                <span
                  key={t.id}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700"
                >
                  {t.name}{' '}
                  <span className="font-mono font-bold text-slate-900">
                    {teacherHourCounts.get(t.id) ?? 0}
                  </span>
                  /{t.targetHours}
                </span>
              ))}
              {unassignedCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                  교사 미정 {unassignedCount}시간
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <span className="font-bold text-slate-700">범위 일괄 지정:</span>
            <select
              value={rangeGrade}
              onChange={(e) => setRangeGrade(Number(e.target.value) as GradeNumber)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
            >
              <option value={6}>6학년</option>
              <option value={5}>5학년</option>
              <option value={4}>4학년</option>
            </select>
            <input
              type="number"
              min={1}
              max={20}
              value={rangeStart}
              onChange={(e) => setRangeStart(Number(e.target.value) || 1)}
              className="w-12 rounded border border-slate-300 bg-white px-1.5 py-1 text-center text-xs font-bold"
            />
            <span className="text-slate-500">반 ~</span>
            <input
              type="number"
              min={1}
              max={20}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(Number(e.target.value) || 1)}
              className="w-12 rounded border border-slate-300 bg-white px-1.5 py-1 text-center text-xs font-bold"
            />
            <span className="text-slate-500">반 →</span>
            <select
              value={rangeTeacherId}
              onChange={(e) => setRangeTeacherId(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
            >
              <option value="">교사 미정 (해제)</option>
              {state.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.subject === 'science' ? '과' : '체'})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleRangeApply}
              className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
            >
              적용
            </button>
          </div>
        </div>

        {/* Live Teacher Overlap Banner */}
        <div
          className={`shrink-0 border-b px-5 py-2 text-xs ${
            teacherOverlaps.length > 0
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {teacherOverlaps.length > 0 ? (
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-extrabold">
                <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                교사 시간 중복 {teacherOverlaps.length}건 — 해결해야 저장할 수 있습니다.
              </div>
              <ul className="list-disc pl-5 text-[11px] text-rose-800">
                {teacherOverlaps.slice(0, 4).map((c) => (
                  <li key={c.id}>
                    <strong>{c.message}</strong>: {c.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              교사 시간 중복 없음 · 저장 가능
            </div>
          )}
        </div>

        {/* Class list */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5">
          {classGroups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
              현재 편성된 {subject === 'science' ? '과학' : '체육'} 수업이 없습니다.
            </div>
          ) : (
            classGroups.map((grp) => {
              const value = getGroupTeacherValue(grp.lessons);
              const hasOverlap = grp.lessons.some((l) => overlapLessonIds.has(l.id));
              const slotSummary = grp.lessons
                .map((l) => `${l.day}${l.period}(${formatRoomName(l.roomId, roomMap).replace('초등 ', '').replace('교실(일반)', '교실')})`)
                .join(' · ');

              return (
                <div
                  key={grp.classLabel}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                    hasOverlap
                      ? 'border-rose-400 bg-rose-50/70'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-12 shrink-0 text-sm font-extrabold text-slate-900">
                      {grp.classLabel}
                    </span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                      주 {grp.lessons.length}시간
                    </span>
                    <span className="truncate text-[11px] text-slate-500" title={slotSummary}>
                      {slotSummary}
                    </span>
                  </div>

                  <select
                    value={value}
                    onChange={(e) => {
                      if (e.target.value !== '__mixed__') {
                        setClassTeacher(grp.lessons, e.target.value);
                      }
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                      value === ''
                        ? 'border-dashed border-amber-300 bg-amber-50/70 text-amber-900'
                        : hasOverlap
                          ? 'border-rose-400 bg-white text-rose-900'
                          : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    {value === '__mixed__' && <option value="__mixed__">(혼합 배정)</option>}
                    <option value="">교사 미정</option>
                    {state.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.subject === 'science' ? '과' : '체'})
                      </option>
                    ))}
                  </select>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            취소
          </button>
          <button
            type="button"
            disabled={teacherOverlaps.length > 0}
            onClick={handleSubmit}
            className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            저장
          </button>
        </div>
      </div>
    </div>
  );
}
