import { describe, expect, it } from 'vitest';
import {
  buildRealTimeBlocks,
  checkLessonPlacement,
  computePeriodAutoFill,
  detectConflicts,
  getBusyClassesAtTime,
  getLessonInterval,
  getLessonTimeBlockId,
  validatePeriodBatch,
} from './conflicts.ts';
import {
  DEFAULT_ROOMS,
  DEFAULT_SCHEDULES,
  DEFAULT_TEACHERS_2026,
  autoAssignRooms,
  build2026Lessons,
  create2026AssignedState,
  createInitialState,
} from './seed2026.ts';
import { applyAction } from './reducer.ts';
import { DEFAULT_PLAN_2027_CONFIG, build2027Plan, computePlan2027Stats } from './plan2027.ts';
import { HOMEROOM_TEACHER_ID, Lesson, TimetableState } from './types.ts';

function makeEmptyState(lessons: Lesson[]): TimetableState {
  return {
    title: 'test',
    year: 2027,
    updatedAt: '2026-01-01T00:00:00.000Z',
    schedules: JSON.parse(JSON.stringify(DEFAULT_SCHEDULES)),
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    teachers: DEFAULT_TEACHERS_2026.map((t) => ({ ...t })),
    lessons,
    memos: [],
  };
}

describe('Real-clock bell schedule conflict engine', () => {
  it('treats 5학년 4교시 (11:30–12:10) and 4학년 4교시 (12:20–13:00) in sci-1 as NO conflict', () => {
    const state = makeEmptyState([
      {
        id: 'a',
        teacherId: 't-oh',
        day: '월',
        period: 4,
        grade: 5,
        classLabel: '5-1',
        subject: 'science',
        roomId: 'sci-1',
      },
      {
        id: 'b',
        teacherId: 't-ha',
        day: '월',
        period: 4,
        grade: 4,
        classLabel: '4-1',
        subject: 'science',
        roomId: 'sci-1',
      },
    ]);

    const conflicts = detectConflicts(state);
    expect(conflicts).toHaveLength(0);
  });

  it('detects room_overflow between 1학년 4교시 (11:20–12:00) and 5학년 4교시 (11:30–12:10) with 30 min overlap', () => {
    const state = makeEmptyState([
      {
        id: 'a',
        teacherId: 't-ha',
        day: '월',
        period: 4,
        grade: 1,
        classLabel: '1-1',
        subject: 'science',
        roomId: 'sci-1',
      },
      {
        id: 'b',
        teacherId: 't-oh',
        day: '월',
        period: 4,
        grade: 5,
        classLabel: '5-1',
        subject: 'science',
        roomId: 'sci-1',
      },
    ]);

    const conflicts = detectConflicts(state);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].type).toBe('room_overflow');
    expect(conflicts[0].severity).toBe('error');
    expect(conflicts[0].startMin).toBe(11 * 60 + 30);
    expect(conflicts[0].endMin).toBe(12 * 60);
    expect(conflicts[0].detail).toContain('30분 겹침');
  });

  it('flags room_tight_gap (warning only, not overflow) for 5학년 4교시 (11:30–12:10) → 2학년 4교시 (12:10–12:50)', () => {
    const state = makeEmptyState([
      {
        id: 'a',
        teacherId: 't-oh',
        day: '월',
        period: 4,
        grade: 5,
        classLabel: '5-2',
        subject: 'science',
        roomId: 'sci-1',
      },
      {
        id: 'b',
        teacherId: 't-ha',
        day: '월',
        period: 4,
        grade: 2,
        classLabel: '2-3',
        subject: 'science',
        roomId: 'sci-1',
      },
    ]);

    const conflicts = detectConflicts(state);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].type).toBe('room_tight_gap');
    expect(conflicts[0].severity).toBe('warning');
  });

  it('splits 체육관1·2 and 풋살장1·2 (1 class each = max 2 concurrent) and flags 2 in same slot', () => {
    const splitOk = makeEmptyState([
      { id: '1', teacherId: 't-lee', day: '수', period: 2, grade: 5, classLabel: '5-1', subject: 'pe', roomId: 'gym-2' },
      { id: '2', teacherId: 't-jung', day: '수', period: 2, grade: 6, classLabel: '6-6', subject: 'pe', roomId: 'gym-1' },
      { id: '3', teacherId: 't-han', day: '수', period: 2, grade: 4, classLabel: '4-8', subject: 'pe', roomId: 'futsal-1' },
      { id: '4', teacherId: 't-kim', day: '수', period: 2, grade: 6, classLabel: '6-1', subject: 'pe', roomId: 'futsal-2' },
    ]);
    expect(detectConflicts(splitOk)).toHaveLength(0);

    const sameGym = makeEmptyState([
      { id: '1', teacherId: 't-lee', day: '수', period: 2, grade: 5, classLabel: '5-1', subject: 'pe', roomId: 'gym-1' },
      { id: '2', teacherId: 't-jung', day: '수', period: 2, grade: 6, classLabel: '6-6', subject: 'pe', roomId: 'gym-1' },
    ]);
    const gConf = detectConflicts(sameGym);
    expect(gConf).toHaveLength(1);
    expect(gConf[0].type).toBe('room_overflow');
    expect(gConf[0].roomId).toBe('gym-1');

    const sameFutsal = makeEmptyState([
      { id: '1', teacherId: 't-han', day: '월', period: 1, grade: 4, classLabel: '4-1', subject: 'pe', roomId: 'futsal-1' },
      { id: '2', teacherId: 't-kim', day: '월', period: 1, grade: 5, classLabel: '5-8', subject: 'pe', roomId: 'futsal-1' },
    ]);
    const fConf = detectConflicts(sameFutsal);
    expect(fConf).toHaveLength(1);
    expect(fConf[0].type).toBe('room_overflow');
    expect(fConf[0].roomId).toBe('futsal-1');
  });

  it('allows unlimited concurrent teachers in 교실(일반)', () => {
    const state = makeEmptyState([
      { id: '1', teacherId: 't-ha', day: '화', period: 1, grade: 4, classLabel: '4-1', subject: 'science', roomId: 'classroom' },
      { id: '2', teacherId: 't-oh', day: '화', period: 1, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'classroom' },
      { id: '3', teacherId: 't-yoon', day: '화', period: 1, grade: 6, classLabel: '6-1', subject: 'science', roomId: 'classroom' },
      { id: '4', teacherId: 't-hak', day: '화', period: 1, grade: 6, classLabel: '6-2', subject: 'science', roomId: 'classroom' },
      { id: '5', teacherId: 't-lee', day: '화', period: 1, grade: 5, classLabel: '5-2', subject: 'pe', roomId: 'classroom' },
      { id: '6', teacherId: 't-jung', day: '화', period: 1, grade: 6, classLabel: '6-3', subject: 'pe', roomId: 'classroom' },
      { id: '7', teacherId: 't-han', day: '화', period: 1, grade: 4, classLabel: '4-2', subject: 'pe', roomId: 'classroom' },
      { id: '8', teacherId: 't-kim', day: '화', period: 1, grade: 5, classLabel: '5-3', subject: 'pe', roomId: 'classroom' },
    ]);
    expect(detectConflicts(state)).toHaveLength(0);
  });

  it('flags period_out_of_bounds for 5학년 수요일 6교시', () => {
    const state = makeEmptyState([
      { id: '1', teacherId: 't-oh', day: '수', period: 6, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
    ]);
    const iv = getLessonInterval(state.lessons[0], state.schedules);
    expect(iv.outOfBounds).toBe(true);
    const c = detectConflicts(state);
    expect(c.some((x) => x.type === 'period_out_of_bounds')).toBe(true);
  });

  it('detects class_overlap for exact class (5-2) but ignores flexible pools (4-스강)', () => {
    const state = makeEmptyState([
      { id: '1', teacherId: 't-oh', day: '화', period: 1, grade: 5, classLabel: '5-2', subject: 'science', roomId: 'sci-1' },
      { id: '2', teacherId: 't-lee', day: '화', period: 1, grade: 5, classLabel: '5-2', subject: 'pe', roomId: 'gym-4f' },
      { id: '3', teacherId: 't-han', day: '목', period: 1, grade: 4, classLabel: '4-스강', subject: 'pe', roomId: 'gym-2f' },
      { id: '4', teacherId: 't-kim', day: '목', period: 1, grade: 4, classLabel: '4-스강', subject: 'pe', roomId: 'futsal-1' },
    ]);
    const c = detectConflicts(state);
    expect(c.filter((x) => x.type === 'class_overlap')).toHaveLength(1);
    expect(c[0].classLabel).toBe('5-2');
  });

  it('seeds exact 2026 teacher hours from 2026 전담_시간표(수정)(1).hwp', () => {
    const lessons = build2026Lessons();
    const counts = new Map<string, number>();
    for (const l of lessons) {
      counts.set(l.teacherId, (counts.get(l.teacherId) ?? 0) + 1);
    }
    expect(counts.get('t-ha')).toBe(18);
    expect(counts.get('t-oh')).toBe(18);
    expect(counts.get('t-yoon')).toBe(12); // 6-1,2,3,4,6,7 × 2h = 12h (plus 학폭경감 6h = 18h)
    expect(counts.get('t-hak')).toBe(6);
    expect(counts.get('t-lee')).toBe(18);
    expect(counts.get('t-jung')).toBe(18);
    expect(counts.get('t-han')).toBe(21);
    expect(counts.get('t-kim')).toBe(21);
  });

  it('createInitialState defaults to 2027 class counts (6:10, 5:9, 4:7) and 135 conflict-free lessons with homeroom classroom science', () => {
    const initial = createInitialState();
    expect(initial.year).toBe(2027);
    expect(initial.schedules[6].classCount).toBe(10);
    expect(initial.schedules[5].classCount).toBe(9);
    expect(initial.schedules[4].classCount).toBe(7);
    expect(initial.lessons).toHaveLength(135);
    expect(initial.lessons.filter((l) => l.roomId === 'classroom').every((l) => l.teacherId === HOMEROOM_TEACHER_ID)).toBe(true);
    expect(initial.lessons.filter((l) => l.roomId !== 'classroom').every((l) => l.teacherId === '')).toBe(true);
    expect(detectConflicts(initial)).toHaveLength(0);
  });

  it('matches actual Google Sheet 2026 2학기 rooms and science lab priorities with 0 errors/warnings', () => {
    const real = create2026AssignedState();
    expect(real.rooms.map((r) => r.id)).toEqual([
      'sci-1',
      'sci-2',
      'gym-1',
      'gym-2',
      'futsal-1',
      'futsal-2',
      'gym-4f',
      'gym-2f',
      'powercourt',
    ]);
    expect(real.lessons).toHaveLength(132);
    expect(real.teachers.find((t) => t.id === 't-hak')?.name).toBe('6학폭경감');

    // 과학실1 1순위: 6과학전담(12h) + 6학폭경감(6h)
    expect(real.lessons.filter((l) => l.teacherId === 't-yoon').every((l) => l.roomId === 'sci-1')).toBe(true);
    expect(real.lessons.filter((l) => l.teacherId === 't-hak').every((l) => l.roomId === 'sci-1')).toBe(true);
    // 과학실2 1순위: 5과학전담(18h)
    expect(real.lessons.filter((l) => l.teacherId === 't-oh').every((l) => l.roomId === 'sci-2')).toBe(true);
    // 과학실2 2순위: 4과학전담 — 오전(1~3교시, 10h) 교실 / 오후(4~5교시, 8h) 과학실2
    const haMorning = real.lessons.filter((l) => l.teacherId === 't-ha' && l.period <= 3);
    const haAfternoon = real.lessons.filter((l) => l.teacherId === 't-ha' && l.period >= 4);
    expect(haMorning).toHaveLength(10);
    expect(haMorning.every((l) => l.roomId === 'classroom')).toBe(true);
    expect(haAfternoon).toHaveLength(8);
    expect(haAfternoon.every((l) => l.roomId === 'sci-2')).toBe(true);
    // 6체육전담 all in gym-1 (체육관1)
    expect(real.lessons.filter((l) => l.teacherId === 't-jung').every((l) => l.roomId === 'gym-1')).toBe(true);
    // 5체육전담 월~수1 futsal-1 (풋살장1), 수2~금 gym-2 (체육관2)
    const lee = real.lessons.filter((l) => l.teacherId === 't-lee');
    expect(lee.every((l) => ((l.day === '월' || l.day === '화' || (l.day === '수' && l.period === 1)) ? l.roomId === 'futsal-1' : l.roomId === 'gym-2'))).toBe(true);
    // 0 unassigned & 0 conflicts across the entire school
    expect(real.lessons.filter((l) => l.roomId === null)).toHaveLength(0);
    expect(detectConflicts(real)).toHaveLength(0);

    // Re-running full autoAssignRooms preserves science lab priority rules cleanly
    const reAssigned = autoAssignRooms(real, false);
    expect(reAssigned.lessons.filter((l) => l.teacherId === 't-yoon' || l.teacherId === 't-hak').every((l) => l.roomId === 'sci-1')).toBe(true);
    expect(reAssigned.lessons.filter((l) => l.teacherId === 't-oh').every((l) => l.roomId === 'sci-2')).toBe(true);
    expect(reAssigned.lessons.filter((l) => l.teacherId === 't-ha' && l.period <= 3).every((l) => l.roomId === 'classroom')).toBe(true);
    expect(reAssigned.lessons.filter((l) => l.teacherId === 't-ha' && l.period >= 4).every((l) => l.roomId === 'sci-2')).toBe(true);
    expect(detectConflicts(reAssigned)).toHaveLength(0);
  });

  it('reducer supports swap and delete cleanly', () => {
    const s0 = makeEmptyState([
      { id: '1', teacherId: 't-oh', day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
      { id: '2', teacherId: 't-oh', day: '월', period: 2, grade: 5, classLabel: '5-2', subject: 'science', roomId: 'sci-2' },
    ]);
    const s1 = applyAction(s0, {
      type: 'MOVE_OR_SWAP_LESSON',
      sourceLessonId: '1',
      targetTeacherId: 't-oh',
      targetDay: '월',
      targetPeriod: 2,
    });
    expect(s1.lessons.find((l) => l.id === '1')?.period).toBe(2);
    expect(s1.lessons.find((l) => l.id === '2')?.period).toBe(1);

    const s2 = applyAction(s1, { type: 'DELETE_LESSON', lessonId: '1' });
    expect(s2.lessons).toHaveLength(1);
  });

  it('flags class_out_of_range when grade classCount is lowered and clears on PRUNE_EXCESS_CLASS_LESSONS', () => {
    const s0 = makeEmptyState([
      { id: '1', teacherId: 't-oh', day: '월', period: 1, grade: 5, classLabel: '5-8', subject: 'science', roomId: 'sci-1' },
      { id: '2', teacherId: 't-oh', day: '화', period: 1, grade: 5, classLabel: '5-9', subject: 'science', roomId: 'sci-1' },
      { id: '3', teacherId: 't-kim', day: '수', period: 5, grade: 4, classLabel: '4-스강', subject: 'pe', roomId: 'powercourt' },
    ]);

    const s1 = applyAction(s0, { type: 'SET_GRADE_CLASS_COUNT', grade: 5, classCount: 8 });
    expect(s1.schedules[5].classCount).toBe(8);
    const warnings = detectConflicts(s1).filter((c) => c.type === 'class_out_of_range');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].classLabel).toBe('5-9');
    expect(warnings[0].severity).toBe('warning');

    const s2 = applyAction(s1, { type: 'PRUNE_EXCESS_CLASS_LESSONS', grade: 5 });
    expect(s2.lessons.map((l) => l.classLabel)).toEqual(['5-8', '4-스강']);
    expect(detectConflicts(s2).filter((c) => c.type === 'class_out_of_range')).toHaveLength(0);
  });

  it('validatePeriodBatch allows 5 non-overlapping rooms in 월 1교시 and staggered 4교시 in same lab, rejects overlap', () => {
    const base = makeEmptyState([]);
    const fullPeriod: Lesson[] = [
      { id: 'r1', teacherId: 't-ha', day: '월', period: 1, grade: 4, classLabel: '4-1', subject: 'science', roomId: 'sci-1' },
      { id: 'r2', teacherId: 't-oh', day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-2' },
      { id: 'r3', teacherId: 't-lee', day: '월', period: 1, grade: 5, classLabel: '5-2', subject: 'pe', roomId: 'gym-4f' },
      { id: 'r4', teacherId: 't-jung', day: '월', period: 1, grade: 6, classLabel: '6-1', subject: 'pe', roomId: 'gym-2f' },
      { id: 'r5', teacherId: 't-han', day: '월', period: 1, grade: 3, classLabel: '3-1', subject: 'pe', roomId: 'powercourt' },
    ];
    expect(validatePeriodBatch(base, fullPeriod, []).filter((c) => c.severity === 'error')).toHaveLength(0);

    // Staggered 4교시 (5-1 11:30–12:10 & 4-1 12:20–13:00) in same sci-1 -> 0 errors
    const staggered: Lesson[] = [
      { id: 's1', teacherId: 't-oh', day: '화', period: 4, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
      { id: 's2', teacherId: 't-ha', day: '화', period: 4, grade: 4, classLabel: '4-1', subject: 'science', roomId: 'sci-1' },
    ];
    expect(validatePeriodBatch(base, staggered, []).filter((c) => c.severity === 'error')).toHaveLength(0);

    // Same teacher in two rooms -> teacher_overlap error
    const dupTeacher: Lesson[] = [
      { id: 'd1', teacherId: 't-oh', day: '월', period: 2, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
      { id: 'd2', teacherId: 't-oh', day: '월', period: 2, grade: 5, classLabel: '5-2', subject: 'science', roomId: 'sci-2' },
    ];
    expect(validatePeriodBatch(base, dupTeacher, []).some((c) => c.type === 'teacher_overlap')).toBe(true);
  });

  it('computePeriodAutoFill fills unassigned lessons up to capacity without overflow and SYNC_PERIOD_LESSONS applies atomically', () => {
    const base = makeEmptyState([
      { id: 'u1', teacherId: 't-ha', day: '월', period: 1, grade: 4, classLabel: '4-1', subject: 'science', roomId: null },
      { id: 'u2', teacherId: 't-oh', day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'science', roomId: null },
      { id: 'u3', teacherId: 't-yoon', day: '월', period: 1, grade: 6, classLabel: '6-1', subject: 'science', roomId: null },
      { id: 'keep', teacherId: 't-lee', day: '월', period: 2, grade: 5, classLabel: '5-2', subject: 'pe', roomId: 'gym-4f' },
    ]);

    const filled = computePeriodAutoFill(base, '월', 1);
    expect(filled).toHaveLength(2); // only 2 science labs available
    const after = applyAction(base, {
      type: 'SYNC_PERIOD_LESSONS',
      upserts: filled,
      deleteIds: ['keep'],
    });
    expect(after.lessons.some((l) => l.id === 'keep')).toBe(false);
    expect(detectConflicts(after).filter((c) => c.type === 'room_overflow')).toHaveLength(0);
  });

  it('buildRealTimeBlocks splits period 4 into pre-lunch (1·5·6) and post-lunch (2·3·4) chronological blocks', () => {
    const blocks = buildRealTimeBlocks(DEFAULT_SCHEDULES);
    expect(blocks.map((b) => b.id)).toEqual(['b1', 'b2', 'b3', 'b4-pre', 'b4-post', 'b5', 'b6']);

    const pre = blocks.find((b) => b.id === 'b4-pre')!;
    const post = blocks.find((b) => b.id === 'b4-post')!;
    expect(pre.rangeLabel).toBe('11:20~12:10');
    expect(pre.activeGrades).toEqual([1, 5, 6]);
    expect(pre.lunchGrades).toEqual([2, 3, 4]);
    expect(post.rangeLabel).toBe('12:10~13:00');
    expect(post.activeGrades).toEqual([2, 3, 4]);
    expect(post.lunchGrades).toEqual([1, 5, 6]);

    // 5과학전담 5-1 4교시 (11:30~12:10) -> b4-pre, 4과학전담 4-1 4교시 (12:20~13:00) -> b4-post
    expect(getLessonTimeBlockId({ grade: 5, period: 4 }, DEFAULT_SCHEDULES)).toBe('b4-pre');
    expect(getLessonTimeBlockId({ grade: 4, period: 4 }, DEFAULT_SCHEDULES)).toBe('b4-post');
    expect(getLessonTimeBlockId({ grade: 1, period: 4 }, DEFAULT_SCHEDULES)).toBe('b4-pre');
    expect(getLessonTimeBlockId({ grade: 2, period: 4 }, DEFAULT_SCHEDULES)).toBe('b4-post');
  });

  it('checkLessonPlacement blocks placing grades into their lunch time blocks', () => {
    const blocks = buildRealTimeBlocks(DEFAULT_SCHEDULES);
    const pre = blocks.find((b) => b.id === 'b4-pre')!;
    const post = blocks.find((b) => b.id === 'b4-post')!;
    const state = makeEmptyState([]);

    const g4InPre: Lesson = {
      id: 'l4',
      teacherId: 't-ha',
      day: '월',
      period: 4,
      grade: 4,
      classLabel: '4-1',
      subject: 'science',
      roomId: 'sci-2',
    };
    const resPre = checkLessonPlacement(state, [g4InPre], [], pre);
    expect(resPre.ok).toBe(false);
    expect(resPre.blocking.some((c) => c.type === 'lunch_overlap')).toBe(true);

    const g5InPost: Lesson = {
      id: 'l5',
      teacherId: 't-oh',
      day: '월',
      period: 4,
      grade: 5,
      classLabel: '5-1',
      subject: 'science',
      roomId: 'sci-2',
    };
    const resPost = checkLessonPlacement(state, [g5InPost], [], post);
    expect(resPost.ok).toBe(false);
    expect(resPost.blocking.some((c) => c.type === 'lunch_overlap')).toBe(true);
  });

  it('detectConflicts flags lunch_overlap when a custom bell schedule overlaps lunch while 2026 seed has 0', () => {
    const real = create2026AssignedState();
    expect(detectConflicts(real).filter((c) => c.type === 'lunch_overlap')).toHaveLength(0);

    const custom = makeEmptyState([
      {
        id: 'lc1',
        teacherId: 't-oh',
        day: '월',
        period: 4,
        grade: 5,
        classLabel: '5-1',
        subject: 'science',
        roomId: 'sci-2',
      },
    ]);
    // Force 5학년 4교시 (11:30~12:10) to overlap modified lunch (12:00~13:00)
    custom.schedules[5].lunch = { start: '12:00', end: '13:00' };
    const conflicts = detectConflicts(custom);
    expect(conflicts.some((c) => c.type === 'lunch_overlap' && c.severity === 'error')).toBe(true);
  });

  it('checkLessonPlacement blocks same class in another room at the same clock time while allowing flexible pools', () => {
    const state = makeEmptyState([
      {
        id: 'existing-sci',
        teacherId: 't-oh',
        day: '화',
        period: 1,
        grade: 5,
        classLabel: '5-1',
        subject: 'science',
        roomId: 'sci-2',
      },
      {
        id: 'flex-1',
        teacherId: 't-han',
        day: '목',
        period: 1,
        grade: 4,
        classLabel: '4-스강',
        subject: 'pe',
        roomId: 'gym-2f',
      },
    ]);

    const dupClass: Lesson = {
      id: 'new-gym',
      teacherId: 't-lee',
      day: '화',
      period: 1,
      grade: 5,
      classLabel: '5-1',
      subject: 'pe',
      roomId: 'gym-1',
    };
    const resDup = checkLessonPlacement(state, [dupClass], []);
    expect(resDup.ok).toBe(false);
    const err = resDup.blocking.find((c) => c.type === 'class_overlap');
    expect(err).toBeDefined();
    expect(err!.detail).toContain('초등 과학실2');

    const flex2: Lesson = {
      id: 'flex-2',
      teacherId: 't-kim',
      day: '목',
      period: 1,
      grade: 4,
      classLabel: '4-스강',
      subject: 'pe',
      roomId: 'futsal-1',
    };
    expect(checkLessonPlacement(state, [flex2], []).ok).toBe(true);
  });

  it('getBusyClassesAtTime reports conflicting room and teacher and honors excludeLessonIds', () => {
    const state = makeEmptyState([
      {
        id: 'existing-sci',
        teacherId: 't-oh',
        day: '화',
        period: 1,
        grade: 5,
        classLabel: '5-1',
        subject: 'science',
        roomId: 'sci-2',
      },
    ]);

    const busy = getBusyClassesAtTime(state, '화', 5, 1, []);
    expect(busy.has('5-1')).toBe(true);
    expect(busy.get('5-1')?.roomName).toBe('초등 과학실2');
    expect(busy.get('5-1')?.teacherName).toBe('5과학전담');

    const excluded = getBusyClassesAtTime(state, '화', 5, 1, ['existing-sci']);
    expect(excluded.has('5-1')).toBe(false);
  });

  it('unassigned teacherId="" skips teacher_overlap and same-class consecutive room_tight_gap while enforcing real conflicts', () => {
    const state = makeEmptyState([
      { id: 'u1', teacherId: '', day: '월', period: 3, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
      { id: 'u2', teacherId: '', day: '월', period: 4, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'sci-1' },
      { id: 'u3', teacherId: '', day: '월', period: 3, grade: 6, classLabel: '6-1', subject: 'science', roomId: 'sci-2' },
    ]);
    expect(detectConflicts(state)).toHaveLength(0);

    // Real class_overlap still blocked even when teacherId is ''
    const dupClass: Lesson = {
      id: 'dup',
      teacherId: '',
      day: '월',
      period: 3,
      grade: 5,
      classLabel: '5-1',
      subject: 'pe',
      roomId: 'gym-1',
    };
    const res = checkLessonPlacement(state, [dupClass], []);
    expect(res.ok).toBe(false);
    expect(res.blocking.some((c) => c.type === 'class_overlap')).toBe(true);

    // ASSIGN_TEACHER_BULK updates targeted lessons
    const assigned = applyAction(state, {
      type: 'ASSIGN_TEACHER_BULK',
      lessonIds: ['u1', 'u2'],
      teacherId: 't-oh',
    });
    expect(assigned.lessons.find((l) => l.id === 'u1')?.teacherId).toBe('t-oh');
    expect(assigned.lessons.find((l) => l.id === 'u3')?.teacherId).toBe('');
  });

  it('build2027Plan produces 0 conflicts, fair 4th-grade science labs, and 0 futsal overlaps for default 2027 rules', () => {
    const base = createInitialState();
    const plan = build2027Plan(base, DEFAULT_PLAN_2027_CONFIG);
    const conflicts = detectConflicts(plan);
    const stats = computePlan2027Stats(plan);

    expect(plan.year).toBe(2027);
    expect(plan.schedules[6].classCount).toBe(10);
    expect(plan.schedules[5].classCount).toBe(9);
    expect(plan.schedules[4].classCount).toBe(7);

    // Classroom science defaults to homeroom teacher; special-room lessons start unassigned
    expect(plan.lessons.filter((l) => l.roomId === 'classroom').every((l) => l.teacherId === HOMEROOM_TEACHER_ID)).toBe(true);
    expect(plan.lessons.filter((l) => l.roomId !== 'classroom').every((l) => l.teacherId === '')).toBe(true);
    expect(stats.homeroomLessonCount).toBe(26);
    expect(stats.unassignedTeacherCount).toBe(109);

    // Zero errors and zero warnings
    expect(conflicts.filter((c) => c.severity === 'error')).toHaveLength(0);
    expect(conflicts.filter((c) => c.severity === 'warning')).toHaveLength(0);

    // 6th (10) & 5th (9): Science 2 lab consecutive + 1 classroom; PE 2 gym + 1 futsal
    for (const cls of stats.byClass.filter((c) => c.grade === 6 || c.grade === 5)) {
      expect(cls.sciLab).toBe(2);
      expect(cls.sciClassroom).toBe(1);
      expect(cls.peGym).toBe(2);
      expect(cls.peFutsal).toBe(1);
      expect(cls.totalLessons).toBe(6);

      const labLessons = plan.lessons.filter(
        (l) => l.classLabel === cls.classLabel && l.subject === 'science' && l.roomId !== 'classroom',
      );
      expect(labLessons).toHaveLength(2);
      expect(labLessons[0].day).toBe(labLessons[1].day);
      expect(labLessons[0].roomId).toBe(labLessons[1].roomId);
      expect(Math.abs(labLessons[0].period - labLessons[1].period)).toBe(1);
    }

    // 4th (7): Science 3 total, fair lab distribution (spread === 0), PE deferred (0)
    for (const cls of stats.byClass.filter((c) => c.grade === 4)) {
      expect(cls.sciLab + cls.sciClassroom).toBe(3);
      expect(cls.peGym).toBe(0);
      expect(cls.peFutsal).toBe(0);
    }
    expect(stats.grade4LabSpread).toBeLessThanOrEqual(1);
    expect(stats.grade4LabSpread).toBe(0);

    // Futsal single occupancy preferred → 0 overlaps for 19 classes (10 + 9)
    expect(stats.futsalLessonsCount).toBe(19);
    expect(stats.futsalOverlapCount).toBe(0);
    expect(stats.futsalSingleCount).toBe(19);
  });

  it('build2027Plan allows futsal simultaneous equity overlap fallback when demand exceeds single slots', () => {
    const base = createInitialState();
    const big = build2027Plan(base, {
      classCounts: { 4: 10, 5: 12, 6: 12 },
      includeGrade4Pe: true,
    });
    const stats = computePlan2027Stats(big);
    const errors = detectConflicts(big).filter((c) => c.severity === 'error');

    expect(errors).toHaveLength(0);
    // 34 classes all get 1 futsal lesson even though single non-overlapping slots are limited
    expect(stats.futsalLessonsCount).toBe(34);
    expect(stats.futsalOverlapCount).toBeGreaterThan(0);
  });

  it('build2027Plan supports all 5 scienceLabMode presets with 0 conflicts and dispersed classroom periods', () => {
    const base = createInitialState();
    const cases: Array<{
      mode: 'keep_classroom' | 'promote_grade4' | 'promote_grade6' | 'promote_grade5' | 'maximize_labs';
      lab: number;
      classroom: number;
      maxPeriod6?: number;
    }> = [
      { mode: 'keep_classroom', lab: 52, classroom: 26 },
      { mode: 'promote_grade4', lab: 59, classroom: 19, maxPeriod6: 0 },
      { mode: 'promote_grade6', lab: 62, classroom: 16 },
      { mode: 'promote_grade5', lab: 61, classroom: 17 },
      { mode: 'maximize_labs', lab: 68, classroom: 10 },
    ];

    for (const tc of cases) {
      const plan = build2027Plan(base, {
        ...DEFAULT_PLAN_2027_CONFIG,
        scienceLabMode: tc.mode,
      });
      const conflicts = detectConflicts(plan);
      const stats = computePlan2027Stats(plan);

      expect(conflicts.filter((c) => c.severity === 'error')).toHaveLength(0);
      expect(conflicts.filter((c) => c.severity === 'warning')).toHaveLength(0);
      expect(stats.sciLabTotal).toBe(tc.lab);
      expect(stats.sciClassroomTotal).toBe(tc.classroom);
      if (tc.maxPeriod6 !== undefined) {
        expect(stats.sciLabPeriod6Count).toBeLessThanOrEqual(tc.maxPeriod6);
      }
      if (tc.mode === 'keep_classroom') {
        const distinctClassroomPeriods = new Set(
          plan.lessons.filter((l) => l.roomId === 'classroom').map((l) => l.period),
        );
        expect(distinctClassroomPeriods.size).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('allows concurrent homeroom and different-specialist same-subject classes while blocking same-teacher overlaps', () => {
    const state = makeEmptyState([
      { id: 'h1', teacherId: HOMEROOM_TEACHER_ID, day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'science', roomId: 'classroom' },
      { id: 'h2', teacherId: HOMEROOM_TEACHER_ID, day: '월', period: 1, grade: 5, classLabel: '5-2', subject: 'science', roomId: 'classroom' },
      { id: 's1', teacherId: 't-yoon', day: '월', period: 1, grade: 6, classLabel: '6-1', subject: 'science', roomId: 'sci-1' },
      { id: 's2', teacherId: 't-oh', day: '월', period: 1, grade: 5, classLabel: '5-3', subject: 'science', roomId: 'sci-2' },
    ]);
    // Different teachers (including distinct homeroom teachers) teaching science simultaneously => 0 conflicts
    expect(detectConflicts(state)).toHaveLength(0);

    // Same class concurrently with homeroom + specialist => class_overlap blocked
    const dupClass: Lesson = {
      id: 'dc',
      teacherId: 't-lee',
      day: '월',
      period: 1,
      grade: 5,
      classLabel: '5-1',
      subject: 'pe',
      roomId: 'gym-1',
    };
    expect(checkLessonPlacement(state, [dupClass], []).blocking.some((c) => c.type === 'class_overlap')).toBe(true);

    // Same specialist teacher teaching two classes concurrently => teacher_overlap blocked
    const dupTeacher: Lesson = {
      id: 'dt',
      teacherId: 't-oh',
      day: '월',
      period: 1,
      grade: 6,
      classLabel: '6-2',
      subject: 'science',
      roomId: 'classroom',
    };
    expect(checkLessonPlacement(state, [dupTeacher], []).blocking.some((c) => c.type === 'teacher_overlap')).toBe(true);

    // classroomScienceTeacher: 'unassigned' leaves all lessons with ''
    const allUnassigned = build2027Plan(createInitialState(), {
      ...DEFAULT_PLAN_2027_CONFIG,
      classroomScienceTeacher: 'unassigned',
    });
    expect(allUnassigned.lessons.every((l) => l.teacherId === '')).toBe(true);
    expect(computePlan2027Stats(allUnassigned).homeroomLessonCount).toBe(0);
  });
});
