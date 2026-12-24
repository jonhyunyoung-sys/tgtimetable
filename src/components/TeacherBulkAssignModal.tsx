import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Users, X, XCircle } from 'lucide-react';
import {
  GradeNumber,
  HOMEROOM_TEACHER_ID,
  Lesson,
  SubjectType,
  TimetableState,
} from '../../shared/types.ts';
import { detectConflicts, formatRoomName } from '../../shared/conflicts.ts';

interface TeacherBulkAssignModalProps {
  state: TimetableState;
  onApply: (lessons: Lesson[], summary: string) => void;
  onClose: () => void;
}

type AssignScope = 'all' | 'special' | 'classroom' | 'gym' | 'futsal';

function isGymRoomId(roomId: string | null): boolean {
  return roomId === 'gym-1' || roomId === 'gym-2' || roomId === 'gym-2f' || roomId === 'gym-4f';
}

function isFutsalRoomId(roomId: string | null): boolean {
  return roomId === 'futsal-1' || roomId === 'futsal-2';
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
  const [expandedClasses, setExpandedClasses] = useState<Set<string>>(() => new Set());

  // Quick range assign state
  const [rangeGrade, setRangeGrade] = useState<GradeNumber>(6);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(5);
  const [assignScope, setAssignScope] = useState<AssignScope>('special');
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
    const dayRank: Record<string, number> = { 월: 0, 화: 1, 수: 2, 목: 3, 금: 4 };
    for (const grp of map.values()) {
      grp.lessons.sort((a, b) => (dayRank[a.day] - dayRank[b.day]) || (a.period - b.period));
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

  const teacherStats = useMemo(() => {
    const hours = new Map<string, number>();
    const classes = new Map<string, Set<string>>();
    for (const l of draftState.lessons) {
      if (!l.teacherId || l.teacherId === HOMEROOM_TEACHER_ID) continue;
      hours.set(l.teacherId, (hours.get(l.teacherId) ?? 0) + 1);
      if (!classes.has(l.teacherId)) classes.set(l.teacherId, new Set());
      classes.get(l.teacherId)!.add(l.classLabel);
    }
    return { hours, classes };
  }, [draftState.lessons]);

  const unassignedCount = useMemo(
    () => draftState.lessons.filter((l) => l.subject === subject && !l.teacherId).length,
    [draftState.lessons, subject],
  );
  const homeroomCount = useMemo(
    () =>
      draftState.lessons.filter(
        (l) => l.subject === subject && l.teacherId === HOMEROOM_TEACHER_ID,
      ).length,
    [draftState.lessons, subject],
  );

  const setLessonsTeacher = (lessons: Lesson[], teacherId: string) => {
    setDraftTeacherByLessonId((prev) => {
      const next = new Map(prev);
      for (const l of lessons) next.set(l.id, teacherId);
      return next;
    });
  };

  const matchesScope = (l: Lesson, scope: AssignScope): boolean => {
    if (scope === 'all') return true;
    if (scope === 'classroom') return l.roomId === 'classroom';
    if (scope === 'special') return l.roomId !== null && l.roomId !== 'classroom';
    if (scope === 'gym') return isGymRoomId(l.roomId);
    if (scope === 'futsal') return isFutsalRoomId(l.roomId);
    return true;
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
          for (const l of grp.lessons) {
            if (matchesScope(l, assignScope)) next.set(l.id, rangeTeacherId);
          }
        }
      }
      return next;
    });
  };

  const handleAssignAllClassroomHomeroom = () => {
    setDraftTeacherByLessonId((prev) => {
      const next = new Map(prev);
      for (const l of state.lessons) {
        if (l.subject === subject && l.roomId === 'classroom') {
          next.set(l.id, HOMEROOM_TEACHER_ID);
        }
      }
      return next;
    });
  };

  const toggleExpandClass = (classLabel: string) => {
    setExpandedClasses((prev) => {
      const next = new Set(prev);
      if (next.has(classLabel)) next.delete(classLabel);
      else next.add(classLabel);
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
    onApply(changed, `교사·담임 일괄 배정 (${changed.length}건 변경)`);
  };

  const getGroupTeacherValue = (lessons: Lesson[]): string => {
    const vals = new Set(lessons.map((l) => draftTeacherByLessonId.get(l.id) ?? l.teacherId));
    if (vals.size === 1) return Array.from(vals)[0];
    return '__mixed__';
  };

  const renderTeacherOptions = () => (
    <>
      <option value="">교사 미정</option>
      <option value={HOMEROOM_TEACHER_ID}>담임 (각 반)</option>
      {state.teachers.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name} ({t.subject === 'science' ? '과' : '체'})
        </option>
      ))}
    </>
  );

  const selectClassForValue = (val: string, hasErr: boolean) =>
    `rounded-md border px-2 py-1 text-xs font-semibold ${
      val === ''
        ? 'border-dashed border-amber-300 bg-amber-50/70 text-amber-900'
        : val === HOMEROOM_TEACHER_ID
          ? 'border-indigo-300 bg-indigo-50/70 text-indigo-900'
          : hasErr
            ? 'border-rose-400 bg-white text-rose-900'
            : 'border-slate-300 bg-white text-slate-800'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Users className="h-4 w-4" />
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                학급별 · 장소별 담당 교사 배정
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              다른 교사(및 각 반 담임)는 같은 과목이 겹쳐도 동시 진행 가능합니다. 특별실(전담)과 교실(담임)을 분리하거나 차시별로 나눠 지정할 수 있습니다.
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

        {/* Tabs & Summary Badges & Quick Range Assign */}
        <div className="shrink-0 space-y-2.5 border-b border-slate-200 bg-white px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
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
                      setAssignScope(val === 'science' ? 'special' : 'all');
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

              {subject === 'science' && (
                <button
                  type="button"
                  onClick={handleAssignAllClassroomHomeroom}
                  className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-900 transition hover:bg-indigo-100"
                  title="교실(일반) 과학 수업을 모두 각 반 담임으로 일괄 지정"
                >
                  교실 과학 → 일괄 &apos;담임&apos; 지정
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {subjectTeachers.map((t) => {
                const hrs = teacherStats.hours.get(t.id) ?? 0;
                const clsCnt = teacherStats.classes.get(t.id)?.size ?? 0;
                return (
                  <span
                    key={t.id}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700"
                  >
                    {t.name}{' '}
                    <span className="font-mono font-bold text-slate-900">{hrs}</span>/{t.targetHours}
                    <span className="ml-1 text-[10px] text-slate-400">({clsCnt}반)</span>
                  </span>
                );
              })}
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-900">
                담임 {homeroomCount}시간
              </span>
              {unassignedCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                  미정 {unassignedCount}시간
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
            <span className="text-slate-500">~</span>
            <input
              type="number"
              min={1}
              max={20}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(Number(e.target.value) || 1)}
              className="w-12 rounded border border-slate-300 bg-white px-1.5 py-1 text-center text-xs font-bold"
            />
            <span className="text-slate-500">반</span>
            <select
              value={assignScope}
              onChange={(e) => setAssignScope(e.target.value as AssignScope)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
            >
              <option value="all">전체 수업</option>
              <option value="special">{subject === 'science' ? '과학실만' : '특별실만'}</option>
              <option value="classroom">교실만</option>
              {subject === 'pe' && <option value="gym">체육관만</option>}
              {subject === 'pe' && <option value="futsal">풋살장만</option>}
            </select>
            <span className="text-slate-500">→</span>
            <select
              value={rangeTeacherId}
              onChange={(e) => setRangeTeacherId(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
            >
              {renderTeacherOptions()}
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
                동일 교사 시간 중복 {teacherOverlaps.length}건 — 해결해야 저장할 수 있습니다.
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
              동일 교사 중복 없음 · 다른 교사/담임 동시 진행 허용 · 저장 가능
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
              const hasOverlap = grp.lessons.some((l) => overlapLessonIds.has(l.id));
              const isExpanded = expandedClasses.has(grp.classLabel);

              // Sub-groups for quick location-split assignment on the main row
              const sciLabLessons = grp.lessons.filter(
                (l) => l.roomId !== null && l.roomId !== 'classroom',
              );
              const classroomLessons = grp.lessons.filter((l) => l.roomId === 'classroom');
              const gymLessons = grp.lessons.filter((l) => isGymRoomId(l.roomId));
              const futsalLessons = grp.lessons.filter((l) => isFutsalRoomId(l.roomId));

              const showSciSplit =
                subject === 'science' && sciLabLessons.length > 0 && classroomLessons.length > 0;
              const showPeSplit =
                subject === 'pe' && gymLessons.length > 0 && futsalLessons.length > 0;

              const slotSummary = grp.lessons
                .map(
                  (l) =>
                    `${l.day}${l.period}(${formatRoomName(l.roomId, roomMap)
                      .replace('초등 ', '')
                      .replace('교실(일반)', '교실')})`,
                )
                .join(' · ');

              return (
                <div
                  key={grp.classLabel}
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    hasOverlap ? 'border-rose-400 bg-rose-50/70' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleExpandClass(grp.classLabel)}
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10.5px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        title="차시별 개별 교사 지정 열기/접기"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        <span>차시별</span>
                      </button>
                      <span className="w-11 shrink-0 text-sm font-extrabold text-slate-900">
                        {grp.classLabel}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                        {grp.lessons.length}h
                      </span>
                      <span className="truncate text-[11px] text-slate-500" title={slotSummary}>
                        {slotSummary}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {showSciSplit ? (
                        <>
                          <label className="inline-flex items-center gap-1">
                            <span className="text-[10.5px] font-bold text-teal-800">
                              과학실({sciLabLessons.length}h)
                            </span>
                            <select
                              value={getGroupTeacherValue(sciLabLessons)}
                              onChange={(e) => {
                                if (e.target.value !== '__mixed__') {
                                  setLessonsTeacher(sciLabLessons, e.target.value);
                                }
                              }}
                              className={selectClassForValue(
                                getGroupTeacherValue(sciLabLessons),
                                sciLabLessons.some((l) => overlapLessonIds.has(l.id)),
                              )}
                            >
                              {getGroupTeacherValue(sciLabLessons) === '__mixed__' && (
                                <option value="__mixed__">(혼합)</option>
                              )}
                              {renderTeacherOptions()}
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1">
                            <span className="text-[10.5px] font-bold text-indigo-800">
                              교실({classroomLessons.length}h)
                            </span>
                            <select
                              value={getGroupTeacherValue(classroomLessons)}
                              onChange={(e) => {
                                if (e.target.value !== '__mixed__') {
                                  setLessonsTeacher(classroomLessons, e.target.value);
                                }
                              }}
                              className={selectClassForValue(
                                getGroupTeacherValue(classroomLessons),
                                classroomLessons.some((l) => overlapLessonIds.has(l.id)),
                              )}
                            >
                              {getGroupTeacherValue(classroomLessons) === '__mixed__' && (
                                <option value="__mixed__">(혼합)</option>
                              )}
                              {renderTeacherOptions()}
                            </select>
                          </label>
                        </>
                      ) : showPeSplit ? (
                        <>
                          <label className="inline-flex items-center gap-1">
                            <span className="text-[10.5px] font-bold text-orange-800">
                              체육관({gymLessons.length}h)
                            </span>
                            <select
                              value={getGroupTeacherValue(gymLessons)}
                              onChange={(e) => {
                                if (e.target.value !== '__mixed__') {
                                  setLessonsTeacher(gymLessons, e.target.value);
                                }
                              }}
                              className={selectClassForValue(
                                getGroupTeacherValue(gymLessons),
                                gymLessons.some((l) => overlapLessonIds.has(l.id)),
                              )}
                            >
                              {getGroupTeacherValue(gymLessons) === '__mixed__' && (
                                <option value="__mixed__">(혼합)</option>
                              )}
                              {renderTeacherOptions()}
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1">
                            <span className="text-[10.5px] font-bold text-emerald-800">
                              풋살({futsalLessons.length}h)
                            </span>
                            <select
                              value={getGroupTeacherValue(futsalLessons)}
                              onChange={(e) => {
                                if (e.target.value !== '__mixed__') {
                                  setLessonsTeacher(futsalLessons, e.target.value);
                                }
                              }}
                              className={selectClassForValue(
                                getGroupTeacherValue(futsalLessons),
                                futsalLessons.some((l) => overlapLessonIds.has(l.id)),
                              )}
                            >
                              {getGroupTeacherValue(futsalLessons) === '__mixed__' && (
                                <option value="__mixed__">(혼합)</option>
                              )}
                              {renderTeacherOptions()}
                            </select>
                          </label>
                        </>
                      ) : (
                        <select
                          value={getGroupTeacherValue(grp.lessons)}
                          onChange={(e) => {
                            if (e.target.value !== '__mixed__') {
                              setLessonsTeacher(grp.lessons, e.target.value);
                            }
                          }}
                          className={selectClassForValue(
                            getGroupTeacherValue(grp.lessons),
                            hasOverlap,
                          )}
                        >
                          {getGroupTeacherValue(grp.lessons) === '__mixed__' && (
                            <option value="__mixed__">(혼합)</option>
                          )}
                          {renderTeacherOptions()}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Expanded per-period teacher assignment */}
                  {isExpanded && (
                    <div className="mt-2 grid grid-cols-1 gap-1.5 border-t border-slate-100 pt-2 sm:grid-cols-3">
                      {grp.lessons.map((l) => {
                        const val = draftTeacherByLessonId.get(l.id) ?? l.teacherId;
                        const err = overlapLessonIds.has(l.id);
                        return (
                          <div
                            key={l.id}
                            className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 ${
                              err ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-slate-50/70'
                            }`}
                          >
                            <span className="truncate text-[11px] font-bold text-slate-700">
                              {l.day}{l.period} ·{' '}
                              {formatRoomName(l.roomId, roomMap)
                                .replace('초등 ', '')
                                .replace('교실(일반)', '교실')}
                            </span>
                            <select
                              value={val}
                              onChange={(e) => setLessonsTeacher([l], e.target.value)}
                              className={selectClassForValue(val, err)}
                            >
                              {renderTeacherOptions()}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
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
