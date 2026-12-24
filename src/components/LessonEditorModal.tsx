import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Trash2, X, XCircle } from 'lucide-react';
import {
  DAYS,
  DayOfWeek,
  GRADES,
  GradeNumber,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  RoomId,
  SubjectType,
  TimeBlock,
  TimetableState,
} from '../../shared/types.ts';
import {
  checkLessonPlacement,
  getBusyClassesAtTime,
  getLessonInterval,
  getRoomAvailability,
} from '../../shared/conflicts.ts';

export interface LessonEditorDraft {
  existingLesson?: Lesson;
  teacherId?: string;
  subject?: SubjectType;
  day?: DayOfWeek;
  period?: number;
  grade?: GradeNumber;
  roomId?: RoomId;
  defaultDoubleBlock?: boolean;
  targetBlock?: TimeBlock;
}

interface LessonEditorModalProps {
  state: TimetableState;
  draft: LessonEditorDraft;
  onSave: (lessons: Lesson[], summary: string) => void;
  onDelete?: (lessonId: string, summary: string) => void;
  onClose: () => void;
}

function makeLessonId(): string {
  return `l_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function LessonEditorModal({
  state,
  draft,
  onSave,
  onDelete,
  onClose,
}: LessonEditorModalProps) {
  const existing = draft.existingLesson;
  const initialTeacherId = existing?.teacherId ?? draft.teacherId ?? '';
  const initialTeacher = initialTeacherId
    ? state.teachers.find((t) => t.id === initialTeacherId)
    : undefined;
  const initialSubject: SubjectType =
    existing?.subject ?? draft.subject ?? initialTeacher?.subject ?? 'science';

  const [teacherId, setTeacherId] = useState<string>(initialTeacherId);
  const [day, setDay] = useState<DayOfWeek>(existing?.day ?? draft.day ?? '월');
  const [period, setPeriod] = useState<number>(existing?.period ?? draft.period ?? 1);
  const [grade, setGrade] = useState<GradeNumber>(existing?.grade ?? draft.grade ?? 5);
  const [classLabel, setClassLabel] = useState<string>(
    existing?.classLabel ?? `${draft.grade ?? 5}-1`,
  );
  const [subject, setSubject] = useState<SubjectType>(initialSubject);
  const [roomId, setRoomId] = useState<RoomId>(
    existing ? existing.roomId : (draft.roomId ?? null),
  );
  const [note, setNote] = useState(existing?.note ?? '');
  const [doubleBlock, setDoubleBlock] = useState<boolean>(
    !existing && Boolean(draft.defaultDoubleBlock ?? initialSubject === 'science'),
  );

  const selectedTeacher = teacherId ? state.teachers.find((t) => t.id === teacherId) : undefined;
  const sched = state.schedules[grade];
  const interval = getLessonInterval({ day, grade, period }, state.schedules);
  const nextPeriodInterval =
    period < 6 ? getLessonInterval({ day, grade, period: period + 1 }, state.schedules) : null;

  const classOptions = useMemo(() => {
    const count = sched?.classCount ?? 7;
    const opts = Array.from({ length: count }, (_, i) => `${grade}-${i + 1}`);
    if (grade === 3 || grade === 4) opts.push(`${grade}-스강`);
    return opts;
  }, [grade, sched]);

  const roomAvailabilities = useMemo(
    () =>
      getRoomAvailability(
        state,
        day,
        grade,
        period,
        existing?.id,
        teacherId,
        classLabel,
      ),
    [state, day, grade, period, existing?.id, teacherId, classLabel],
  );

  // Also check next period availability if doubleBlock is checked
  const nextRoomAvailMap = useMemo(() => {
    if (!doubleBlock || period >= 6) return null;
    const list = getRoomAvailability(
      state,
      day,
      grade,
      period + 1,
      undefined,
      teacherId,
      classLabel,
    );
    return new Map(list.map((a) => [a.room.id, a]));
  }, [state, doubleBlock, day, grade, period, teacherId, classLabel]);

  const activeTargetBlock =
    draft.targetBlock && period === draft.targetBlock.period ? draft.targetBlock : undefined;

  const isGradeInTargetLunch = Boolean(activeTargetBlock?.lunchGrades.includes(grade));

  const excludeIds = useMemo(() => (existing ? [existing.id] : []), [existing]);

  const busyClasses = useMemo(
    () => getBusyClassesAtTime(state, day, grade, period, excludeIds),
    [state, day, grade, period, excludeIds],
  );

  const nextBusyClasses = useMemo(() => {
    if (existing || !doubleBlock || period >= 6) return null;
    return getBusyClassesAtTime(state, day, grade, period + 1, []);
  }, [state, existing, doubleBlock, day, grade, period]);

  const classSubjectCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of state.lessons) {
      if (l.subject !== subject || (existing && l.id === existing.id)) continue;
      counts.set(l.classLabel, (counts.get(l.classLabel) ?? 0) + 1);
    }
    return counts;
  }, [state.lessons, subject, existing]);

  const futsalPeerWarning = useMemo(() => {
    if (roomId !== 'futsal-1' && roomId !== 'futsal-2') return null;
    const peerId = roomId === 'futsal-1' ? 'futsal-2' : 'futsal-1';
    const peer = roomAvailabilities.find((a) => a.room.id === peerId);
    if (!peer || peer.overlapping.length === 0) return null;
    return peer.overlapping.map((o) => `${o.lesson.classLabel}(${o.startStr}~${o.endStr})`).join(', ');
  }, [roomId, roomAvailabilities]);

  const placementCheck = useMemo(() => {
    const cleanedClass = classLabel.trim() || `${grade}-1`;
    const parsedGrade = parseInt(cleanedClass.split('-')[0], 10);
    const finalGrade: GradeNumber =
      parsedGrade >= 1 && parsedGrade <= 6 ? (parsedGrade as GradeNumber) : grade;

    const first: Lesson = {
      id: existing?.id ?? '__draft_1__',
      teacherId,
      day,
      period,
      grade: finalGrade,
      classLabel: cleanedClass,
      subject,
      roomId,
      note: note.trim() || undefined,
    };

    const candidates: Lesson[] =
      !existing && doubleBlock && period < 6
        ? [first, { ...first, id: '__draft_2__', period: period + 1 }]
        : [first];

    return checkLessonPlacement(state, candidates, excludeIds, activeTargetBlock);
  }, [
    state,
    existing,
    teacherId,
    day,
    period,
    grade,
    classLabel,
    subject,
    roomId,
    note,
    doubleBlock,
    excludeIds,
    activeTargetBlock,
  ]);

  const handleGradeChange = (newGrade: GradeNumber) => {
    setGrade(newGrade);
    if (!classLabel.startsWith(`${newGrade}-`)) {
      setClassLabel(`${newGrade}-1`);
    }
  };

  const handleTeacherChange = (newTeacherId: string) => {
    setTeacherId(newTeacherId);
    if (!newTeacherId || newTeacherId === HOMEROOM_TEACHER_ID) return;
    const t = state.teachers.find((x) => x.id === newTeacherId);
    if (t) setSubject(t.subject);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!placementCheck.ok) return;
    const cleanedClass = classLabel.trim() || `${grade}-1`;
    const parsedGrade = parseInt(cleanedClass.split('-')[0], 10);
    const finalGrade: GradeNumber =
      parsedGrade >= 1 && parsedGrade <= 6 ? (parsedGrade as GradeNumber) : grade;

    const first: Lesson = {
      id: existing?.id ?? makeLessonId(),
      teacherId,
      day,
      period,
      grade: finalGrade,
      classLabel: cleanedClass,
      subject,
      roomId,
      note: note.trim() || undefined,
    };

    const roomName =
      roomId === null
        ? '미배정'
        : roomId === 'classroom'
          ? '교실(일반)'
          : (state.rooms.find((r) => r.id === roomId)?.shortName ?? roomId);

    const teacherLabel =
      teacherId === HOMEROOM_TEACHER_ID
        ? '담임 '
        : selectedTeacher?.name
          ? `${selectedTeacher.name} `
          : '';
    const subjectLabel = subject === 'science' ? '과학' : '체육';

    if (!existing && doubleBlock && period < 6) {
      const second: Lesson = {
        ...first,
        id: makeLessonId(),
        period: period + 1,
      };
      onSave(
        [first, second],
        `${cleanedClass} ${subjectLabel} ${teacherLabel}${day} ${period}~${period + 1}교시(${roomName}) 연강 추가`,
      );
    } else {
      onSave(
        [first],
        `${cleanedClass} ${subjectLabel} ${teacherLabel}${day} ${period}교시(${roomName}) ${existing ? '수정' : '추가'}`,
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-bold ${
                subject === 'science'
                  ? 'bg-teal-100 text-teal-800'
                  : 'bg-orange-100 text-orange-800'
              }`}
            >
              {subject === 'science' ? '과학' : '체육'}
            </span>
            <h3 className="text-base font-bold text-slate-900">
              {existing ? '수업 수정 · 특별실 변경' : '새 수업 배정'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {/* 1. 과목 → 학년 → 학급 (Class-first!) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">과목</label>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-0.5">
                {(['science', 'pe'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSubject(sub)}
                    className={`rounded-md py-1.5 text-xs font-bold transition ${
                      subject === sub
                        ? sub === 'science'
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : 'bg-orange-500 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {sub === 'science' ? '과학' : '체육'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">요일</label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value as DayOfWeek)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-teal-500 focus:outline-none"
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>{d}요일</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">교시</label>
              <select
                value={period}
                onChange={(e) => setPeriod(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-teal-500 focus:outline-none"
              >
                {PERIODS.map((p) => (
                  <option key={p} value={p}>{p}교시</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">학년</label>
              <div className="grid grid-cols-6 gap-1">
                {GRADES.map((g) => {
                  const isLunchBlocked = Boolean(activeTargetBlock?.lunchGrades.includes(g));
                  const gLunch = state.schedules[g]?.lunch;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleGradeChange(g)}
                      title={
                        isLunchBlocked && gLunch
                          ? `${g}학년 점심시간(${gLunch.start}~${gLunch.end}) — 이 시간대 배정 불가`
                          : `${g}학년`
                      }
                      className={`flex flex-col items-center justify-center rounded-lg py-1 text-xs font-bold transition ${
                        grade === g
                          ? isLunchBlocked
                            ? 'bg-rose-600 text-white ring-1 ring-rose-700'
                            : 'bg-slate-900 text-white'
                          : isLunchBlocked
                            ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="leading-tight">{g}</span>
                      {isLunchBlocked && (
                        <span
                          className={`text-[8.5px] font-extrabold leading-none ${
                            grade === g ? 'text-rose-100' : 'text-amber-700'
                          }`}
                        >
                          점심
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">학급명 (직접 입력 가능)</label>
              <input
                type="text"
                value={classLabel}
                onChange={(e) => setClassLabel(e.target.value)}
                list="class-label-options"
                placeholder="예: 5-3 또는 4-스강"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold focus:border-teal-500 focus:outline-none"
              />
              <datalist id="class-label-options">
                {classOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Quick-select class chips synced with grade classCount + weekly subject count */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] font-semibold text-slate-500">
              {grade}학년 ({classOptions.filter((c) => !c.includes('스강')).length}반):
            </span>
            {classOptions.map((opt) => {
              const active = classLabel.trim() === opt;
              const busy = busyClasses.get(opt) ?? nextBusyClasses?.get(opt);
              const subCnt = classSubjectCounts.get(opt) ?? 0;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setClassLabel(opt)}
                  title={
                    busy
                      ? `${opt}반은 이미 ${busy.roomName}(${busy.teacherName}, ${busy.startStr}~${busy.endStr})에 배정됨 — 중복 배정 불가`
                      : `현재 ${subject === 'science' ? '과학' : '체육'} 주 ${subCnt}/3회 배정`
                  }
                  className={`inline-flex items-center gap-0.5 rounded-md border px-2 py-0.5 text-[11px] font-bold transition ${
                    active
                      ? busy
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-900 bg-slate-900 text-white'
                      : busy
                        ? 'border-rose-300 bg-rose-50 text-rose-700 hover:border-rose-400 hover:bg-rose-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400 hover:bg-white'
                  }`}
                >
                  <span>{opt}</span>
                  {busy ? (
                    <span
                      className={`rounded px-0.5 text-[8.5px] font-extrabold leading-tight ${
                        active ? 'bg-white/25 text-white' : 'bg-rose-200/80 text-rose-800'
                      }`}
                    >
                      타실
                    </span>
                  ) : subCnt > 0 ? (
                    <span
                      className={`text-[9px] font-semibold leading-none ${
                        active
                          ? 'text-white/75'
                          : subCnt >= 3
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {subCnt}/3
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Computed real-clock timing banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              interval.outOfBounds || isGradeInTargetLunch
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 shrink-0 opacity-75" />
              <div>
                <span className="font-bold">
                  {grade}학년 {day} {period}교시 실제 시간:
                </span>{' '}
                <span className="font-mono font-semibold">
                  {interval.startStr} ~ {interval.endStr}
                </span>
                <span className="ml-1.5 rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {interval.afterLunch ? '점심 후' : '점심 전'}
                </span>
                {activeTargetBlock && (
                  <span className="ml-1.5 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-700">
                    선택 블럭: {activeTargetBlock.rangeLabel}
                  </span>
                )}
                {isGradeInTargetLunch && sched?.lunch && (
                  <span className="ml-1.5 rounded bg-rose-600 px-1.5 py-0.5 text-[10.5px] font-bold text-white">
                    점심 {sched.lunch.start}~{sched.lunch.end}
                  </span>
                )}
              </div>
            </div>
            {interval.outOfBounds && (
              <span className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white">
                최대 {sched?.maxPeriods[day]}교시
              </span>
            )}
          </div>

          {/* Placement validation banner */}
          {!placementCheck.ok ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
              <div className="flex items-center gap-1.5 font-extrabold">
                <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                배정 불가 ({placementCheck.blocking.length}건)
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[11px] leading-snug text-rose-800">
                {placementCheck.blocking.map((c) => (
                  <li key={c.id}>
                    <strong>{c.message}</strong>: {c.detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : placementCheck.warnings.length > 0 ? (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                주의: {placementCheck.warnings[0].message} ({placementCheck.warnings[0].detail}) — 저장 가능
              </span>
            </div>
          ) : null}

          {/* Double block toggle when adding */}
          {!existing && period < 6 && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-teal-200 bg-teal-50/50 px-3.5 py-2.5">
              <div className="text-xs">
                <span className="font-bold text-teal-900">연강(2시간)으로 함께 배치</span>
                <span className="ml-2 text-teal-700">
                  {period}~{period + 1}교시 ({interval.startStr}~{nextPeriodInterval?.endStr ?? ''})
                </span>
              </div>
              <input
                type="checkbox"
                checked={doubleBlock}
                onChange={(e) => setDoubleBlock(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
          )}

          {/* Smart room availability picker */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                특별실 선택 (실시간 시정표 기준)
              </label>
              <span className="text-[11px] text-slate-500">
                같은 시간대 실제 분(min) 겹침 자동 검사
              </span>
            </div>

            <div className="space-y-1.5">
              {roomAvailabilities.map((a) => {
                const selected = roomId === a.room.id;
                const nextAvail = nextRoomAvailMap?.get(a.room.id);
                const categoryMismatch = a.room.category !== subject;
                const isBlocked =
                  a.status === 'full' || (nextAvail && nextAvail.status === 'full');

                return (
                  <button
                    key={a.room.id}
                    type="button"
                    onClick={() => setRoomId(a.room.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                        : isBlocked
                          ? 'border-rose-200 bg-rose-50/60 text-slate-800 hover:bg-rose-50'
                          : a.status === 'tight-gap'
                            ? 'border-amber-200 bg-amber-50/60 text-slate-800 hover:bg-amber-50'
                            : categoryMismatch
                              ? 'border-slate-200 bg-slate-50/70 text-slate-500 hover:bg-slate-100'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-teal-300 hover:bg-teal-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: a.room.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-semibold">
                          <span>{a.room.name}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {a.room.floor} · {a.peakUsed}/{a.capacity}반
                          </span>
                        </div>
                        {a.overlapping.length > 0 && (
                          <div
                            className={`truncate text-[11px] ${
                              selected ? 'text-slate-200' : 'text-rose-700'
                            }`}
                          >
                            겹침: {a.overlapping.map((o) => `${o.lesson.classLabel}(${o.startStr}~${o.endStr})`).join(', ')}
                          </div>
                        )}
                        {a.overlapping.length === 0 && a.tightGapLessons.length > 0 && (
                          <div
                            className={`truncate text-[11px] ${
                              selected ? 'text-amber-200' : 'text-amber-700'
                            }`}
                          >
                            교체 여유 {a.tightGapLessons[0].gapMin}분 ({a.tightGapLessons[0].lesson.classLabel} {a.tightGapLessons[0].startStr}~{a.tightGapLessons[0].endStr})
                          </div>
                        )}
                        {doubleBlock && nextAvail?.status === 'full' && (
                          <div className={`text-[11px] ${selected ? 'text-rose-200' : 'text-rose-600'}`}>
                            {period + 1}교시 정원 초과 ({nextAvail.overlapping.map((o) => o.lesson.classLabel).join(', ')})
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="ml-2 shrink-0">
                      {isBlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          <XCircle className="h-3 w-3" /> 불가
                        </span>
                      ) : a.status === 'tight-gap' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                          <AlertTriangle className="h-3 w-3" /> 주의
                        </span>
                      ) : a.status === 'partial' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                          <CheckCircle2 className="h-3 w-3" /> 잔여 {a.capacity - a.peakUsed}반
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            selected ? 'bg-teal-400 text-slate-950' : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" /> 가능
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {/* Classroom & Unassigned virtual options */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setRoomId('classroom')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    roomId === 'classroom'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  교실(일반) · 상한 없음 (각 반 수업)
                </button>
                <button
                  type="button"
                  onClick={() => setRoomId(null)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    roomId === null
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-dashed border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  특별실 미배정 (보류)
                </button>
              </div>
            </div>
          </div>

          {futsalPeerWarning && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                풋살장 2반 동시 사용: 반대 코트에 {futsalPeerWarning} 배정됨 · 단독 시간 우선 권장 (형평성 위해 허용)
              </span>
            </div>
          )}

          {/* Optional teacher assignment (last!) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>
                  담당 교사 <span className="font-normal text-slate-400">(다른 교사·담임 동시 진행 가능)</span>
                </span>
                {roomId === 'classroom' && subject === 'science' && teacherId !== HOMEROOM_TEACHER_ID && (
                  <button
                    type="button"
                    onClick={() => setTeacherId(HOMEROOM_TEACHER_ID)}
                    className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 hover:bg-indigo-200"
                  >
                    담임 지정
                  </button>
                )}
              </label>
              <select
                value={teacherId}
                onChange={(e) => handleTeacherChange(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm font-medium focus:border-teal-500 focus:outline-none"
              >
                <option value="">교사 미배정 (나중에 배정)</option>
                <option value={HOMEROOM_TEACHER_ID}>담임교사 (각 반 담임 · 동시 진행 가능)</option>
                {state.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.subject === 'science' ? '과학' : '체육'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">비고 (선택)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="예: 우천 시 강당 우선, 실험 준비 시간 필요"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            {existing && onDelete ? (
              <button
                type="button"
                onClick={() =>
                  onDelete(
                    existing.id,
                    `${existing.teacherId === HOMEROOM_TEACHER_ID ? '담임' : (selectedTeacher?.name ?? '')} ${day} ${period}교시 ${existing.classLabel} 삭제`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" /> 삭제
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={!placementCheck.ok}
                className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {!placementCheck.ok
                  ? '배정 불가'
                  : existing
                    ? '저장'
                    : doubleBlock && period < 6
                      ? '연강 배정'
                      : '배정'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
