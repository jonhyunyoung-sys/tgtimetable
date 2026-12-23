import {
  DAYS,
  DayOfWeek,
  GradeNumber,
  GradeSchedule,
  Lesson,
  SpecialRoom,
  SubjectType,
  Teacher,
  TimetableState,
} from './types.ts';
import { getLessonInterval, getRoomAvailability } from './conflicts.ts';

export const DEFAULT_ROOMS: SpecialRoom[] = [
  {
    id: 'sci-1',
    name: '초등 과학실1',
    shortName: '과학실1',
    category: 'science',
    floor: '3층',
    capacity: 1,
    color: '#0D9488',
  },
  {
    id: 'sci-2',
    name: '초등 과학실2',
    shortName: '과학실2',
    category: 'science',
    floor: '3층',
    capacity: 1,
    color: '#0284C7',
  },
  {
    id: 'gym-4f',
    name: '4층 다목적실',
    shortName: '4층 다목적',
    category: 'pe',
    floor: '4층',
    capacity: 1,
    color: '#EA580C',
  },
  {
    id: 'gym-2f',
    name: '2층 다목적실',
    shortName: '2층 다목적',
    category: 'pe',
    floor: '2층',
    capacity: 1,
    color: '#D97706',
  },
  {
    id: 'field',
    name: '운동장',
    shortName: '운동장',
    category: 'pe',
    floor: '야외',
    capacity: 2,
    color: '#16A34A',
  },
];

// Exact 2026 bell schedules from 2026 배움일정표(최종안).hwpx
export const DEFAULT_SCHEDULES: Record<GradeNumber, GradeSchedule> = {
  1: {
    grade: 1,
    classCount: 7,
    lunchAfterPeriod: 4,
    lunch: { start: '12:00', end: '13:00' },
    maxPeriods: { 월: 4, 화: 5, 수: 5, 목: 5, 금: 4 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '11:20', end: '12:00' },
      5: { start: '13:00', end: '13:40' },
    },
  },
  2: {
    grade: 2,
    classCount: 7,
    lunchAfterPeriod: 3,
    lunch: { start: '11:20', end: '12:10' },
    maxPeriods: { 월: 5, 화: 5, 수: 5, 목: 5, 금: 4 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '12:10', end: '12:50' },
      5: { start: '13:00', end: '13:40' },
    },
  },
  3: {
    grade: 3,
    classCount: 7,
    lunchAfterPeriod: 3,
    lunch: { start: '11:20', end: '12:20' },
    maxPeriods: { 월: 5, 화: 6, 수: 5, 목: 6, 금: 5 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '12:20', end: '13:00' },
      5: { start: '13:10', end: '13:50' },
      6: { start: '14:00', end: '14:40' },
    },
  },
  4: {
    grade: 4,
    classCount: 9,
    lunchAfterPeriod: 3,
    lunch: { start: '11:20', end: '12:20' },
    maxPeriods: { 월: 5, 화: 6, 수: 5, 목: 6, 금: 5 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '12:20', end: '13:00' },
      5: { start: '13:10', end: '13:50' },
      6: { start: '14:00', end: '14:40' },
    },
  },
  5: {
    grade: 5,
    classCount: 9,
    lunchAfterPeriod: 4,
    lunch: { start: '12:10', end: '13:10' },
    maxPeriods: { 월: 6, 화: 6, 수: 5, 목: 6, 금: 6 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '11:30', end: '12:10' },
      5: { start: '13:10', end: '13:50' },
      6: { start: '14:00', end: '14:40' },
    },
  },
  6: {
    grade: 6,
    classCount: 9,
    lunchAfterPeriod: 4,
    lunch: { start: '12:10', end: '13:10' },
    maxPeriods: { 월: 6, 화: 6, 수: 5, 목: 6, 금: 6 },
    periods: {
      1: { start: '09:00', end: '09:40' },
      2: { start: '09:50', end: '10:30' },
      3: { start: '10:40', end: '11:20' },
      4: { start: '11:30', end: '12:10' },
      5: { start: '13:10', end: '13:50' },
      6: { start: '14:00', end: '14:40' },
    },
  },
};

export const DEFAULT_TEACHERS_2026: Teacher[] = [
  { id: 't-ha', name: '하윤진', subject: 'science', targetHours: 18, note: '4학년 과학 전담' },
  { id: 't-oh', name: '오현영', subject: 'science', targetHours: 18, note: '5학년 과학 전담' },
  { id: 't-yoon', name: '윤원진', subject: 'science', targetHours: 12, note: '6학년 과학 전담' },
  { id: 't-hak', name: '학폭경감', subject: 'science', targetHours: 6, note: '6학년 과학 일부' },
  { id: 't-lee', name: '이동화', subject: 'pe', targetHours: 18, note: '5학년 체육 전담' },
  { id: 't-jung', name: '정문기', subject: 'pe', targetHours: 18, note: '6학년 체육 전담' },
  { id: 't-han', name: '한규리스강1', subject: 'pe', targetHours: 21, note: '3~4학년 스포츠강사1' },
  { id: 't-kim', name: '김현수스강2', subject: 'pe', targetHours: 21, note: '4~6학년 스포츠강사2' },
];

type RawLessonTuple = [DayOfWeek, number, string];

function expandTeacherLessons(
  teacherId: string,
  subject: SubjectType,
  rows: RawLessonTuple[],
): Lesson[] {
  return rows.map(([day, period, classLabel]) => {
    const gradeNum = parseInt(classLabel.split('-')[0], 10) as GradeNumber;
    return {
      id: `l-${teacherId}-${day}-${period}-${classLabel}`,
      teacherId,
      day,
      period,
      grade: gradeNum >= 1 && gradeNum <= 6 ? gradeNum : 4,
      classLabel,
      subject,
      roomId: null,
    };
  });
}

// Exact 2026 specialist science & PE slots from 2026 전담_시간표(수정)(1).hwp
export function build2026Lessons(): Lesson[] {
  return [
    ...expandTeacherLessons('t-ha', 'science', [
      ['월', 2, '4-9'], ['월', 3, '4-9'],
      ['화', 1, '4-8'], ['화', 2, '4-8'], ['화', 4, '4-7'], ['화', 5, '4-7'],
      ['수', 1, '4-5'], ['수', 2, '4-5'], ['수', 4, '4-6'], ['수', 5, '4-6'],
      ['목', 1, '4-4'], ['목', 2, '4-4'], ['목', 4, '4-3'], ['목', 5, '4-3'],
      ['금', 1, '4-2'], ['금', 2, '4-2'], ['금', 4, '4-1'], ['금', 5, '4-1'],
    ]),
    ...expandTeacherLessons('t-oh', 'science', [
      ['월', 3, '5-1'], ['월', 4, '5-1'],
      ['화', 1, '5-2'], ['화', 2, '5-2'], ['화', 3, '5-5'], ['화', 4, '5-5'],
      ['수', 1, '5-4'], ['수', 2, '5-4'], ['수', 3, '5-9'], ['수', 4, '5-9'],
      ['목', 1, '5-6'], ['목', 2, '5-6'], ['목', 3, '5-8'], ['목', 4, '5-8'],
      ['금', 1, '5-3'], ['금', 2, '5-3'], ['금', 3, '5-7'], ['금', 4, '5-7'],
    ]),
    ...expandTeacherLessons('t-yoon', 'science', [
      ['월', 3, '6-1'], ['월', 4, '6-1'],
      ['화', 1, '6-2'], ['화', 2, '6-2'], ['화', 3, '6-3'], ['화', 4, '6-3'],
      ['수', 1, '6-4'], ['수', 2, '6-4'], ['수', 3, '6-6'], ['수', 4, '6-6'],
      ['목', 1, '6-7'], ['목', 2, '6-7'],
    ]),
    ...expandTeacherLessons('t-hak', 'science', [
      ['목', 3, '6-9'], ['목', 4, '6-9'],
      ['금', 1, '6-8'], ['금', 2, '6-8'], ['금', 3, '6-5'], ['금', 4, '6-5'],
    ]),
    ...expandTeacherLessons('t-lee', 'pe', [
      ['월', 1, '5-8'], ['월', 2, '5-3'], ['월', 3, '5-7'], ['월', 4, '5-6'],
      ['화', 1, '5-4'], ['화', 2, '5-5'], ['화', 3, '5-2'], ['화', 4, '5-1'],
      ['수', 1, '5-9'], ['수', 2, '5-1'], ['수', 3, '5-2'], ['수', 4, '5-5'],
      ['목', 1, '5-4'], ['목', 2, '5-8'], ['목', 3, '5-6'], ['목', 4, '5-7'],
      ['금', 3, '5-9'], ['금', 4, '5-3'],
    ]),
    ...expandTeacherLessons('t-jung', 'pe', [
      ['월', 1, '6-1'], ['월', 2, '6-2'], ['월', 3, '6-3'], ['월', 4, '6-4'],
      ['화', 1, '6-5'], ['화', 2, '6-6'], ['화', 3, '6-7'], ['화', 4, '6-8'],
      ['수', 1, '6-9'], ['수', 2, '6-1'], ['수', 3, '6-2'], ['수', 4, '6-3'],
      ['목', 1, '6-4'], ['목', 2, '6-5'], ['목', 3, '6-8'], ['목', 4, '6-7'],
      ['금', 3, '6-6'], ['금', 4, '6-9'],
    ]),
    ...expandTeacherLessons('t-han', 'pe', [
      ['월', 1, '4-1'], ['월', 2, '4-2'], ['월', 3, '4-3'], ['월', 4, '3-1'],
      ['화', 1, '4-4'], ['화', 2, '4-5'], ['화', 3, '4-6'], ['화', 4, '3-2'],
      ['수', 1, '4-7'], ['수', 2, '4-8'], ['수', 3, '4-9'], ['수', 4, '3-3'],
      ['목', 1, '4-스강'], ['목', 2, '4-스강'], ['목', 3, '3-스강'], ['목', 4, '3-4'], ['목', 5, '3-스강'],
      ['금', 1, '3-6'], ['금', 2, '3-7'], ['금', 3, '3-스강'], ['금', 4, '3-5'],
    ]),
    ...expandTeacherLessons('t-kim', 'pe', [
      ['월', 1, '5-1'], ['월', 2, '5-2'], ['월', 3, '5-5'], ['월', 4, '5-4'],
      ['화', 1, '5-9'], ['화', 2, '5-6'], ['화', 3, '5-7'], ['화', 4, '5-8'],
      ['수', 1, '5-3'], ['수', 2, '6-6'], ['수', 3, '6-4'], ['수', 4, '6-5'], ['수', 5, '4-스강'],
      ['목', 1, '6-9'], ['목', 2, '6-3'], ['목', 3, '6-2'], ['목', 4, '6-1'],
      ['금', 1, '4-스강'], ['금', 2, '4-스강'], ['금', 3, '6-7'], ['금', 4, '6-8'],
    ]),
  ];
}

/**
 * Deterministic room auto-assignment respecting:
 * - real-clock intervals per grade
 * - matching category (science -> science rooms, pe -> pe rooms)
 * - room capacities
 * - keeping consecutive blocks (same teacher + same classLabel on adjacent periods) in the same room
 * - preferring rooms with >= 5 min gap over tight-gap when possible
 */
export function autoAssignRooms(
  state: TimetableState,
  onlyUnassigned = true,
): TimetableState {
  const lessons = state.lessons.map((l) =>
    onlyUnassigned ? { ...l } : { ...l, roomId: null },
  );
  const workingState: TimetableState = { ...state, lessons };
  const dayRank = new Map(DAYS.map((d, i) => [d, i]));

  // Sort deterministically: day, startMin, teacherId (putting science blocks earlier), period
  const order = lessons
    .map((lesson, idx) => ({
      idx,
      lesson,
      iv: getLessonInterval(lesson, state.schedules),
    }))
    .sort((a, b) => {
      const da = dayRank.get(a.lesson.day) ?? 0;
      const db = dayRank.get(b.lesson.day) ?? 0;
      if (da !== db) return da - db;
      if (a.iv.startMin !== b.iv.startMin) return a.iv.startMin - b.iv.startMin;
      if (a.lesson.subject !== b.lesson.subject) {
        return a.lesson.subject === 'science' ? -1 : 1;
      }
      if (a.lesson.teacherId !== b.lesson.teacherId) {
        return a.lesson.teacherId.localeCompare(b.lesson.teacherId);
      }
      return a.lesson.period - b.lesson.period;
    });

  // Track last room used by (day, teacherId, classLabel) so 2-period blocks stick together
  const blockRoomPref = new Map<string, { period: number; roomId: string }>();

  for (const { idx, lesson } of order) {
    if (onlyUnassigned && lesson.roomId !== null) {
      if (lesson.roomId !== 'classroom') {
        blockRoomPref.set(`${lesson.day}:${lesson.teacherId}:${lesson.classLabel}`, {
          period: lesson.period,
          roomId: lesson.roomId,
        });
      }
      continue;
    }

    const availabilities = getRoomAvailability(
      workingState,
      lesson.day,
      lesson.grade,
      lesson.period,
      lesson.id,
      lesson.teacherId,
      lesson.classLabel,
    ).filter((a) => a.room.category === lesson.subject);

    const prefKey = `${lesson.day}:${lesson.teacherId}:${lesson.classLabel}`;
    const prev = blockRoomPref.get(prefKey);

    let chosenRoomId: string | null = null;

    // 1. If continuing a consecutive block, try the exact same room first
    if (prev && prev.period === lesson.period - 1) {
      const sameRoomAvail = availabilities.find(
        (a) => a.room.id === prev.roomId && a.status !== 'full',
      );
      if (sameRoomAvail) {
        chosenRoomId = sameRoomAvail.room.id;
      }
    }

    // 2. Pick best available room (available > partial > tight-gap)
    if (!chosenRoomId) {
      const score = (status: string, roomId: string, peakUsed: number): number => {
        let base = 0;
        if (status === 'available') base = 100;
        else if (status === 'partial') base = 70 - peakUsed * 10;
        else if (status === 'tight-gap') base = 40;
        else return -1;

        // Subtle domain preferences for readability
        if (lesson.subject === 'pe') {
          if (roomId === 'gym-4f') base += 6;
          if (roomId === 'gym-2f') base += 4;
          if (roomId === 'field') base += 2;
        }
        if (lesson.subject === 'science') {
          if (lesson.teacherId === 't-ha' && roomId === 'sci-1') base += 5;
          if (lesson.teacherId === 't-oh' && roomId === 'sci-2') base += 5;
        }
        return base;
      };

      const ranked = availabilities
        .map((a) => ({ a, s: score(a.status, a.room.id, a.peakUsed) }))
        .filter((x) => x.s >= 0)
        .sort((x, y) => y.s - x.s);

      if (ranked.length > 0) {
        chosenRoomId = ranked[0].a.room.id;
      }
    }

    lessons[idx].roomId = chosenRoomId;
    if (chosenRoomId) {
      blockRoomPref.set(prefKey, { period: lesson.period, roomId: chosenRoomId });
    }
  }

  return {
    ...workingState,
    updatedAt: new Date().toISOString(),
  };
}

function cloneSchedules(src: Record<GradeNumber, GradeSchedule>): Record<GradeNumber, GradeSchedule> {
  return JSON.parse(JSON.stringify(src)) as Record<GradeNumber, GradeSchedule>;
}

export function create2026AssignedState(): TimetableState {
  const base: TimetableState = {
    title: '2026학년도 퇴계초 특별실·전담 시간표 (올해 기준안)',
    year: 2026,
    updatedAt: new Date().toISOString(),
    schedules: cloneSchedules(DEFAULT_SCHEDULES),
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    teachers: DEFAULT_TEACHERS_2026.map((t) => ({ ...t })),
    lessons: build2026Lessons(),
    memos: [
      {
        id: 'm-ref-2026',
        authorName: '시스템',
        authorColor: '#0D9488',
        tag: '과학실',
        text: '2026 전담_시간표(수정)(1).hwp 원본 132시간에 특별실 자동배정(123시간)을 반영했습니다. 월 3교시 및 화·수·목·금 1~2교시 과학 3개 반 동시 수업 9시간은 미배정으로 표시됩니다.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
    ],
  };

  return autoAssignRooms(base, true);
}

export function createInitialState(): TimetableState {
  const base: TimetableState = {
    title: '2027학년도 퇴계초 특별실·전담 시간표',
    year: 2027,
    updatedAt: new Date().toISOString(),
    schedules: cloneSchedules(DEFAULT_SCHEDULES),
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    teachers: DEFAULT_TEACHERS_2026.map((t) => ({ ...t })),
    lessons: build2026Lessons(),
    memos: [
      {
        id: 'm-init-1',
        authorName: '안내',
        authorColor: '#0D9488',
        tag: '과학실',
        text: '2026년 기준 월 3교시, 화·수·목·금 1~2교시에 과학 3개 반이 동시 배정되어 과학실1·2만으로 9시간이 미배정됩니다. 내년 편성 시 교대 배치 또는 교실 수업을 조정해 주세요.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
      {
        id: 'm-init-2',
        authorName: '안내',
        authorColor: '#EA580C',
        tag: '시정표',
        text: '5~6학년 4교시(11:30~12:10)와 3~4학년 4교시(12:20~13:00)는 10분 간격이라 같은 특별실을 이어서 쓸 수 있습니다.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
    ],
  };

  return autoAssignRooms(base, true);
}
