import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DayOfWeek,
  GRADES,
  GradeNumber,
  Lesson,
  SpecialRoom,
  TimetableState,
} from '../../shared/types.ts';
import {
  computePeriodAutoFill,
  getLessonInterval,
  validatePeriodBatch,
} from '../../shared/conflicts.ts';

interface PeriodBatchAssignModalProps {
  state: TimetableState;
  day: DayOfWeek;
  period: number;
  onApply: (upserts: Lesson[], deleteIds: string[], summary: string) => void;
  onClose: () => void;
}

function makeLessonId(): string {
  return `l_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function PeriodBatchAssignModal({
  state,
  day,
  period,
  onApply,
  onClose,
}: PeriodBatchAssignModalProps) {
  const initialPeriodLessons = useMemo(
    () => state.lessons.filter((l) => l.day === day && l.period === period),
    [state.lessons, day, period],
  );

  // Local working draft of lessons for this (day, period)
  const [draftLessons, setDraftLessons] = useState<Lesson[]>(() =>
    initialPeriodLessons.map((l) => ({ ...l })),
  );
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [addingForRoomId, setAddingForRoomId] = useState<string | null>(null);

  const teacherMap = useMemo(() => new Map(state.teachers.map((t) => [t.id, t])), [state.teachers]);

  // Compute simulated state with current draft applied so auto-fill & checks are live
  const draftState: TimetableState = useMemo(() => {
    const deleteSet = new Set(deletedIds);
    const byId = new Map<string, Lesson>();
    for (const l of state.lessons) {
      if (!deleteSet.has(l.id)) byId.set(l.id, l);
    }
    for (const l of draftLessons) {
      byId.set(l.id, l);
    }
    return { ...state, lessons: Array.from(byId.values()) };
  }, [state, draftLessons, deletedIds]);

  const batchConflicts = useMemo(
    () => validatePeriodBatch(state, draftLessons, deletedIds),
    [state, draftLessons, deletedIds],
  );
  const errorConflicts = batchConflicts.filter((c) => c.severity === 'error');
  const warnConflicts = batchConflicts.filter((c) => c.severity === 'warning');

  const unassignedDraft = useMemo(
    () => draftLessons.filter((l) => l.roomId === null),
    [draftLessons],
  );

  const occupiedTeacherIds = useMemo(
    () => new Set(draftLessons.filter((l) => l.roomId !== null).map((l) => l.teacherId)),
    [draftLessons],
  );

  const handleAutoFill = () => {
    const filled = computePeriodAutoFill(draftState, day, period);
    if (filled.length === 0) return;
    const byId = new Map(filled.map((l) => [l.id, l]));
    setDraftLessons((prev) => prev.map((l) => byId.get(l.id) ?? l));
  };

  const handleAssignUnassignedToRoom = (lessonId: string, roomId: string) => {
    setDraftLessons((prev) => prev.map((l) => (l.id === lessonId ? { ...l, roomId } : l)));
  };

  const handleUnassignLesson = (lessonId: string) => {
    setDraftLessons((prev) => prev.map((l) => (l.id === lessonId ? { ...l, roomId: null } : l)));
  };

  const handleDeleteLesson = (lessonId: string) => {
    setDraftLessons((prev) => prev.filter((l) => l.id !== lessonId));
    if (initialPeriodLessons.some((l) => l.id === lessonId)) {
      setDeletedIds((prev) => (prev.includes(lessonId) ? prev : [...prev, lessonId]));
    }
  };

  const handleUpdateDraft = (lessonId: string, patch: Partial<Lesson>) => {
    setDraftLessons((prev) =>
      prev.map((l) => (l.id === lessonId ? { ...l, ...patch } : l)),
    );
  };

  const handleAddNewLessonToRoom = (room: SpecialRoom) => {
    const categoryTeachers = state.teachers.filter((t) => t.subject === room.category);
    const freeTeacher =
      categoryTeachers.find((t) => !occupiedTeacherIds.has(t.id)) ??
      categoryTeachers[0] ??
      state.teachers[0];
    if (!freeTeacher) return;

    // Pick a grade that operates this period and try not to reuse a grade already in this room (helpful for 4교시 stagger!)
    const roomCurrent = draftLessons.filter((l) => l.roomId === room.id);
    const usedGrades = new Set(roomCurrent.map((l) => l.grade));
    const defaultGrade: GradeNumber =
      (period === 4 && usedGrades.has(5)
        ? 4
        : period === 4 && usedGrades.has(4)
          ? 5
          : freeTeacher.subject === 'science'
            ? 5
            : 4) as GradeNumber;

    const newLesson: Lesson = {
      id: makeLessonId(),
      teacherId: freeTeacher.id,
      day,
      period,
      grade: defaultGrade,
      classLabel: `${defaultGrade}-1`,
      subject: room.category,
      roomId: room.id,
    };
    setDraftLessons((prev) => [...prev, newLesson]);
    setAddingForRoomId(null);
  };

  const handleAddNewLessonToClassroom = () => {
    const freeTeacher =
      state.teachers.find((t) => !occupiedTeacherIds.has(t.id)) ?? state.teachers[0];
    if (!freeTeacher) return;
    const defaultGrade: GradeNumber = freeTeacher.subject === 'science' ? 4 : 5;
    const newLesson: Lesson = {
      id: makeLessonId(),
      teacherId: freeTeacher.id,
      day,
      period,
      grade: defaultGrade,
      classLabel: `${defaultGrade}-1`,
      subject: freeTeacher.subject,
      roomId: 'classroom',
    };
    setDraftLessons((prev) => [...prev, newLesson]);
    setAddingForRoomId(null);
  };

  const handleSubmit = () => {
    if (errorConflicts.length > 0) return;
    const assignedCount = draftLessons.filter(
      (l) => l.roomId !== null && l.roomId !== 'classroom',
    ).length;
    onApply(
      draftLessons,
      deletedIds,
      `${day} ${period}교시 실 전체 배정 (${assignedCount}건 반영)`,
    );
  };

  const getClassOptions = (grade: GradeNumber) => {
    const count = state.schedules[grade]?.classCount ?? 7;
    const opts = Array.from({ length: count }, (_, i) => `${grade}-${i + 1}`);
    if (grade === 3 || grade === 4) opts.push(`${grade}-스강`);
    return opts;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-extrabold text-white">
                {day}요일 {period}교시
              </span>
              <h3 className="text-base font-extrabold text-slate-900">특별실 전체 일괄 배정</h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              모든 특별실의 수업을 한 번에 채웁니다. 실제 시정표 기준으로 겹침이 없을 때만 저장됩니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {unassignedDraft.length > 0 && (
              <button
                type="button"
                onClick={handleAutoFill}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-teal-700"
              >
                <Sparkles className="h-3.5 w-3.5" /> 미배정 빈 실 자동 채우기 ({unassignedDraft.length})
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Live Overlap Guard Banner */}
        <div
          className={`shrink-0 border-b px-5 py-2.5 text-xs ${
            errorConflicts.length > 0
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : warnConflicts.length > 0
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {errorConflicts.length > 0 ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-extrabold">
                <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                겹침 오류 {errorConflicts.length}건 — 해결해야 일괄 저장할 수 있습니다.
              </div>
              <ul className="list-disc pl-5 text-[11px] leading-snug text-rose-800">
                {errorConflicts.slice(0, 5).map((c) => (
                  <li key={c.id}>
                    <strong>{c.message}</strong>: {c.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : warnConflicts.length > 0 ? (
            <div className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              정원 초과 없음 · 교체 여유 주의 {warnConflicts.length}건 ({warnConflicts[0].message}) — 저장 가능
            </div>
          ) : (
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              겹침 없음 · 실 전체 일괄 저장 가능
            </div>
          )}
        </div>

        {/* Room Sections */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {state.rooms.map((room) => {
            const roomLessons = draftLessons
              .filter((l) => l.roomId === room.id)
              .sort(
                (a, b) =>
                  getLessonInterval(a, state.schedules).startMin -
                  getLessonInterval(b, state.schedules).startMin,
              );
            const matchingUnassigned = unassignedDraft.filter(
              (l) => l.subject === room.category,
            );
            const canAddMore =
              roomLessons.length < room.capacity || period === 4;
            const showPicker = addingForRoomId === room.id;

            return (
              <div
                key={room.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: room.color }}
                    />
                    <span className="text-sm font-extrabold text-slate-900">{room.name}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">
                      {room.floor} · {room.category === 'science' ? '과학' : '체육'} · 수용 {room.capacity}반
                    </span>
                    {period === 4 && (
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                        시차 병행 가능
                      </span>
                    )}
                  </div>

                  {canAddMore && (
                    <button
                      type="button"
                      onClick={() =>
                        setAddingForRoomId((cur) => (cur === room.id ? null : room.id))
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-slate-500 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" /> 수업 추가
                    </button>
                  )}
                </div>

                <div className="space-y-2 p-3">
                  {roomLessons.length === 0 && !showPicker && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-2.5 text-center text-xs text-slate-400">
                      비어 있음 — 우측 &lsquo;+ 수업 추가&rsquo;로 배정하세요.
                    </div>
                  )}

                  {roomLessons.map((lesson) => {
                    const iv = getLessonInterval(lesson, state.schedules);
                    const hasRowError = errorConflicts.some((c) => c.lessonIds.includes(lesson.id));
                    const classOpts = getClassOptions(lesson.grade);

                    return (
                      <div
                        key={lesson.id}
                        className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${
                          hasRowError
                            ? 'border-rose-400 bg-rose-50/70'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <select
                          value={lesson.teacherId}
                          onChange={(e) => {
                            const t = teacherMap.get(e.target.value);
                            handleUpdateDraft(lesson.id, {
                              teacherId: e.target.value,
                              subject: t?.subject ?? lesson.subject,
                            });
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        >
                          {state.teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.subject === 'science' ? '과' : '체'})
                            </option>
                          ))}
                        </select>

                        <select
                          value={lesson.grade}
                          onChange={(e) => {
                            const g = Number(e.target.value) as GradeNumber;
                            handleUpdateDraft(lesson.id, {
                              grade: g,
                              classLabel: lesson.classLabel.startsWith(`${g}-`)
                                ? lesson.classLabel
                                : `${g}-1`,
                            });
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        >
                          {GRADES.map((g) => (
                            <option key={g} value={g}>{g}학년</option>
                          ))}
                        </select>

                        <select
                          value={classOpts.includes(lesson.classLabel) ? lesson.classLabel : '__custom'}
                          onChange={(e) => {
                            if (e.target.value !== '__custom') {
                              handleUpdateDraft(lesson.id, { classLabel: e.target.value });
                            }
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        >
                          {classOpts.map((c) => (
                            <option key={c} value={c}>{c}반</option>
                          ))}
                          {!classOpts.includes(lesson.classLabel) && (
                            <option value="__custom">{lesson.classLabel}</option>
                          )}
                        </select>

                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            iv.outOfBounds
                              ? 'bg-rose-600 text-white'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200'
                          }`}
                        >
                          {iv.startStr}~{iv.endStr}
                        </span>

                        <div className="ml-auto flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUnassignLesson(lesson.id)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-amber-50 hover:text-amber-800"
                            title="수업은 유지하고 특별실만 미배정으로 전환"
                          >
                            미배정으로
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLesson(lesson.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                            title="수업 삭제"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Quick picker to pull unassigned lesson OR add a fresh lesson */}
                  {showPicker && (
                    <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-2.5 space-y-2">
                      {matchingUnassigned.length > 0 && (
                        <div>
                          <div className="mb-1 text-[11px] font-bold text-teal-900">
                            이 교시의 미배정 수업 가져오기
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {matchingUnassigned.map((u) => {
                              const iv = getLessonInterval(u, state.schedules);
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    handleAssignUnassignedToRoom(u.id, room.id);
                                    setAddingForRoomId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-bold text-teal-900 hover:bg-teal-100"
                                >
                                  <span>{u.classLabel}</span>
                                  <span className="font-normal text-slate-500">
                                    {teacherMap.get(u.teacherId)?.name} · {iv.startStr}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-600">
                          또는 빈 교사로 새 수업을 바로 추가
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddNewLessonToRoom(room)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3 w-3" /> 새 수업 바로 넣기
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Classroom (general) unlimited section */}
          {(() => {
            const classroomLessons = draftLessons
              .filter((l) => l.roomId === 'classroom')
              .sort(
                (a, b) =>
                  getLessonInterval(a, state.schedules).startMin -
                  getLessonInterval(b, state.schedules).startMin,
              );
            const showPicker = addingForRoomId === 'classroom';
            return (
              <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xs">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/80 px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-full bg-slate-500" />
                    <span className="text-sm font-extrabold text-slate-900">교실 (각 반 교실)</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                      배치 선생님 상한 없음 (∞)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setAddingForRoomId((cur) => (cur === 'classroom' ? null : 'classroom'))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-slate-500 hover:bg-slate-50"
                  >
                    <Plus className="h-3 w-3" /> 수업 추가
                  </button>
                </div>

                <div className="space-y-2 p-3">
                  {classroomLessons.length === 0 && !showPicker && (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/50 py-2.5 text-center text-xs text-slate-400">
                      교실 수업 없음 — 여러 선생님이 동시에 각 반 교실에서 수업할 수 있습니다.
                    </div>
                  )}

                  {classroomLessons.map((lesson) => {
                    const iv = getLessonInterval(lesson, state.schedules);
                    const hasRowError = errorConflicts.some((c) => c.lessonIds.includes(lesson.id));
                    const classOpts = getClassOptions(lesson.grade);

                    return (
                      <div
                        key={lesson.id}
                        className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${
                          hasRowError ? 'border-rose-400 bg-rose-50/70' : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <select
                          value={lesson.teacherId}
                          onChange={(e) => {
                            const t = teacherMap.get(e.target.value);
                            handleUpdateDraft(lesson.id, {
                              teacherId: e.target.value,
                              subject: t?.subject ?? lesson.subject,
                            });
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        >
                          {state.teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.subject === 'science' ? '과' : '체'})
                            </option>
                          ))}
                        </select>
                        <select
                          value={lesson.grade}
                          onChange={(e) => {
                            const g = Number(e.target.value) as GradeNumber;
                            handleUpdateDraft(lesson.id, {
                              grade: g,
                              classLabel: lesson.classLabel.startsWith(`${g}-`) ? lesson.classLabel : `${g}-1`,
                            });
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                        >
                          {GRADES.map((g) => (
                            <option key={g} value={g}>{g}학년</option>
                          ))}
                        </select>
                        <select
                          value={classOpts.includes(lesson.classLabel) ? lesson.classLabel : '__custom'}
                          onChange={(e) => {
                            if (e.target.value !== '__custom') {
                              handleUpdateDraft(lesson.id, { classLabel: e.target.value });
                            }
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                        >
                          {classOpts.map((c) => (
                            <option key={c} value={c}>{c}반</option>
                          ))}
                          {!classOpts.includes(lesson.classLabel) && (
                            <option value="__custom">{lesson.classLabel}</option>
                          )}
                        </select>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                          {iv.startStr}~{iv.endStr}
                        </span>
                        <div className="ml-auto flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleUnassignLesson(lesson.id)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-amber-50 hover:text-amber-800"
                          >
                            미배정으로
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteLesson(lesson.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {showPicker && (
                    <div className="rounded-lg border border-slate-300 bg-slate-50 p-2.5 space-y-2">
                      {unassignedDraft.length > 0 && (
                        <div>
                          <div className="mb-1 text-[11px] font-bold text-slate-700">
                            미배정 수업 교실로 가져오기
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {unassignedDraft.map((u) => {
                              const iv = getLessonInterval(u, state.schedules);
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    handleAssignUnassignedToRoom(u.id, 'classroom');
                                    setAddingForRoomId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                                >
                                  <span>{u.classLabel}</span>
                                  <span className="font-normal text-slate-500">
                                    {teacherMap.get(u.teacherId)?.name} · {iv.startStr}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-600">
                          또는 교실 수업 바로 추가 (상한 없음)
                        </span>
                        <button
                          type="button"
                          onClick={handleAddNewLessonToClassroom}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3 w-3" /> 새 교실 수업 넣기
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Unassigned summary section */}
          {unassignedDraft.length > 0 && (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-3">
              <div className="mb-1.5 text-xs font-bold text-amber-900">
                현재 이 교시의 미배정 수업 ({unassignedDraft.length}건)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {unassignedDraft.map((u) => {
                  const iv = getLessonInterval(u, state.schedules);
                  return (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2 py-1 text-[11px] font-semibold text-amber-950"
                    >
                      <span>{u.classLabel}</span>
                      <span className="text-slate-500">
                        {teacherMap.get(u.teacherId)?.name} ({u.subject === 'science' ? '과' : '체'}) · {iv.startStr}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-xs text-slate-500">
            이 교시 전체 특별실 배정: 총{' '}
            <strong className="text-slate-900">
              {draftLessons.filter((l) => l.roomId !== null && l.roomId !== 'classroom').length}건
            </strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              취소
            </button>
            <button
              type="button"
              disabled={errorConflicts.length > 0}
              onClick={handleSubmit}
              className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              저장 (일괄 반영)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
