import { describe, expect, it } from 'vitest';
import { detectConflicts, getLessonInterval } from './conflicts.ts';
import {
  DEFAULT_ROOMS,
  DEFAULT_SCHEDULES,
  DEFAULT_TEACHERS_2026,
  build2026Lessons,
  createInitialState,
} from './seed2026.ts';
import { applyAction } from './reducer.ts';
import { Lesson, TimetableState } from './types.ts';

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

  it('respects 운동장 capacity 2: allows 2 overlapping classes, flags 3 overlapping classes', () => {
    const two = makeEmptyState([
      { id: '1', teacherId: 't-lee', day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'pe', roomId: 'field' },
      { id: '2', teacherId: 't-jung', day: '월', period: 1, grade: 6, classLabel: '6-1', subject: 'pe', roomId: 'field' },
    ]);
    expect(detectConflicts(two)).toHaveLength(0);

    const three = makeEmptyState([
      { id: '1', teacherId: 't-lee', day: '월', period: 1, grade: 5, classLabel: '5-1', subject: 'pe', roomId: 'field' },
      { id: '2', teacherId: 't-jung', day: '월', period: 1, grade: 6, classLabel: '6-1', subject: 'pe', roomId: 'field' },
      { id: '3', teacherId: 't-han', day: '월', period: 1, grade: 4, classLabel: '4-1', subject: 'pe', roomId: 'field' },
    ]);
    const c = detectConflicts(three);
    expect(c).toHaveLength(1);
    expect(c[0].type).toBe('room_overflow');
    expect(c[0].roomId).toBe('field');
  });

  it('allows unlimited concurrent classes in 교실(일반)', () => {
    const state = makeEmptyState([
      { id: '1', teacherId: 't-lee', day: '화', period: 1, grade: 5, classLabel: '5-1', subject: 'pe', roomId: 'classroom' },
      { id: '2', teacherId: 't-jung', day: '화', period: 1, grade: 6, classLabel: '6-1', subject: 'pe', roomId: 'classroom' },
      { id: '3', teacherId: 't-han', day: '화', period: 1, grade: 4, classLabel: '4-1', subject: 'pe', roomId: 'classroom' },
      { id: '4', teacherId: 't-kim', day: '화', period: 1, grade: 5, classLabel: '5-2', subject: 'pe', roomId: 'classroom' },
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
      { id: '4', teacherId: 't-kim', day: '목', period: 1, grade: 4, classLabel: '4-스강', subject: 'pe', roomId: 'field' },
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

  it('autoAssignRooms assigns without introducing room_overflow errors', () => {
    const initial = createInitialState();
    const conflicts = detectConflicts(initial);
    const overflows = conflicts.filter((c) => c.type === 'room_overflow');
    expect(overflows).toHaveLength(0);
    // Unassigned science lessons should exist where 3 science classes run simultaneously
    const unassigned = conflicts.filter((c) => c.type === 'room_unassigned');
    expect(unassigned.length).toBeGreaterThan(0);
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
      { id: '3', teacherId: 't-kim', day: '수', period: 5, grade: 4, classLabel: '4-스강', subject: 'pe', roomId: 'field' },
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
});
