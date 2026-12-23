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
    id: 'gym-main',
    name: '체육관',
    shortName: '체육관',
    category: 'pe',
    floor: '강당',
    capacity: 2,
    color: '#EA580C',
  },
  {
    id: 'futsal',
    name: '풋살장',
    shortName: '풋살장',
    category: 'pe',
    floor: '야외',
    capacity: 1,
    color: '#16A34A',
  },
  {
    id: 'gym-4f',
    name: '4층 다목적실',
    shortName: '4층 다목적',
    category: 'pe',
    floor: '4층',
    capacity: 1,
    color: '#D97706',
  },
  {
    id: 'gym-2f',
    name: '2층 다목적실',
    shortName: '2층 다목적',
    category: 'pe',
    floor: '2층',
    capacity: 1,
    color: '#7C3AED',
  },
  {
    id: 'powercourt',
    name: '파워코트',
    shortName: '파워코트',
    category: 'pe',
    floor: '야외',
    capacity: 1,
    color: '#0891B2',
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
  { id: 't-oh', name: '오현영', subject: 'science', targetHours: 18, note: '5학년 과학 전담 (과학실2)' },
  { id: 't-yoon', name: '윤원진', subject: 'science', targetHours: 12, note: '6학년 과학 전담' },
  { id: 't-hak', name: '김옥주', subject: 'science', targetHours: 6, note: '6학년 과학 일부 · 학폭경감' },
  { id: 't-lee', name: '이동화', subject: 'pe', targetHours: 18, note: '5학년 체육 전담' },
  { id: 't-jung', name: '정문기', subject: 'pe', targetHours: 18, note: '6학년 체육 전담' },
  { id: 't-han', name: '한규리스강1', subject: 'pe', targetHours: 21, note: '3~4학년 스포츠강사1' },
  { id: 't-kim', name: '김현수스강2', subject: 'pe', targetHours: 21, note: '4~6학년 스포츠강사2' },
];

type RawLessonTuple = [DayOfWeek, number, string, string?];

function expandTeacherLessons(
  teacherId: string,
  subject: SubjectType,
  rows: RawLessonTuple[],
): Lesson[] {
  return rows.map(([day, period, classLabel, roomId]) => {
    const gradeNum = parseInt(classLabel.split('-')[0], 10) as GradeNumber;
    return {
      id: `l-${teacherId}-${day}-${period}-${classLabel}`,
      teacherId,
      day,
      period,
      grade: gradeNum >= 1 && gradeNum <= 6 ? gradeNum : 4,
      classLabel,
      subject,
      roomId: roomId ?? null,
    };
  });
}

// Actual 2026 2학기 specialist science & PE slots from Google Sheet (1EV23cv3pcoSEhXhkcn6rcxjj8vZB2uTVpWKlQD3CMXs)
export function build2026Lessons(): Lesson[] {
  return [
    ...expandTeacherLessons('t-ha', 'science', [
      ['월', 2, '4-9'], ['월', 3, '4-9'], ['월', 4, '4-1'], ['월', 5, '4-1'],
      ['화', 1, '4-8'], ['화', 2, '4-8'], ['화', 4, '4-2'], ['화', 5, '4-2'],
      ['수', 1, '4-5'], ['수', 2, '4-5'], ['수', 4, '4-6'], ['수', 5, '4-6'],
      ['목', 2, '4-4'], ['목', 3, '4-4'], ['목', 4, '4-3'], ['목', 5, '4-3'],
      ['금', 1, '4-7'], ['금', 2, '4-7'],
    ]),
    // 오현영: 주 사용 공간 과학실2 (sheet R2C34: 과학실-2)
    ...expandTeacherLessons('t-oh', 'science', [
      ['월', 3, '5-1', 'sci-2'], ['월', 4, '5-1', 'sci-2'],
      ['화', 1, '5-2', 'sci-2'], ['화', 2, '5-2', 'sci-2'], ['화', 3, '5-5', 'sci-2'], ['화', 4, '5-5', 'sci-2'],
      ['수', 1, '5-4', 'sci-2'], ['수', 2, '5-4', 'sci-2'], ['수', 3, '5-9', 'sci-2'], ['수', 4, '5-9', 'sci-2'],
      ['목', 1, '5-6', 'sci-2'], ['목', 2, '5-6', 'sci-2'], ['목', 3, '5-8', 'sci-2'], ['목', 4, '5-8', 'sci-2'],
      ['금', 1, '5-3', 'sci-2'], ['금', 2, '5-3', 'sci-2'], ['금', 3, '5-7', 'sci-2'], ['금', 4, '5-7', 'sci-2'],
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
    // 이동화: 2학기 실제 학급 + 월~수1 풋살장, 수2~금 체육관
    ...expandTeacherLessons('t-lee', 'pe', [
      ['월', 1, '5-1', 'futsal'], ['월', 2, '5-2', 'futsal'], ['월', 3, '5-5', 'futsal'], ['월', 4, '5-4', 'futsal'],
      ['화', 1, '5-9', 'futsal'], ['화', 2, '5-6', 'futsal'], ['화', 3, '5-7', 'futsal'], ['화', 4, '5-8', 'futsal'],
      ['수', 1, '5-3', 'futsal'], ['수', 2, '5-1', 'gym-main'], ['수', 3, '5-2', 'gym-main'], ['수', 4, '5-5', 'gym-main'],
      ['목', 1, '5-4', 'gym-main'], ['목', 2, '5-8', 'gym-main'], ['목', 3, '5-6', 'gym-main'], ['목', 4, '5-7', 'gym-main'],
      ['금', 3, '5-9', 'gym-main'], ['금', 4, '5-3', 'gym-main'],
    ]),
    // 정문기: 2학기 실제 학급 + 체육관
    ...expandTeacherLessons('t-jung', 'pe', [
      ['월', 1, '6-1', 'gym-main'], ['월', 2, '6-2', 'gym-main'], ['월', 3, '6-3', 'gym-main'], ['월', 4, '6-4', 'gym-main'],
      ['화', 1, '6-5', 'gym-main'], ['화', 2, '6-6', 'gym-main'], ['화', 3, '6-7', 'gym-main'], ['화', 4, '6-8', 'gym-main'],
      ['수', 1, '6-9', 'gym-main'], ['수', 2, '6-6', 'gym-main'], ['수', 3, '6-4', 'gym-main'], ['수', 4, '6-5', 'gym-main'],
      ['목', 1, '6-9', 'gym-main'], ['목', 2, '6-3', 'gym-main'], ['목', 3, '6-2', 'gym-main'], ['목', 4, '6-1', 'gym-main'],
      ['금', 3, '6-7', 'gym-main'], ['금', 4, '6-8', 'gym-main'],
    ]),
    ...expandTeacherLessons('t-han', 'pe', [
      ['월', 1, '4-1'], ['월', 2, '4-2'], ['월', 3, '4-3'], ['월', 4, '3-1'],
      ['화', 1, '4-4'], ['화', 2, '4-5'], ['화', 3, '4-6'], ['화', 4, '3-2'],
      ['수', 1, '4-7'], ['수', 2, '4-8'], ['수', 3, '4-9'], ['수', 4, '3-3'],
      ['목', 1, '4-스강'], ['목', 2, '4-스강'], ['목', 3, '3-스강'], ['목', 4, '3-4'], ['목', 5, '3-스강'],
      ['금', 1, '3-6'], ['금', 2, '3-7'], ['금', 3, '3-스강'], ['금', 4, '3-5'],
    ]),
    // 김현수스강2: 2학기 이동화·정문기 교체 보완 슬롯 (전교 학급 중복 0건)
    ...expandTeacherLessons('t-kim', 'pe', [
      ['월', 1, '5-8'], ['월', 2, '5-3'], ['월', 3, '5-7'], ['월', 4, '5-6'],
      ['화', 1, '5-4'], ['화', 2, '5-5'], ['화', 3, '5-2'], ['화', 4, '5-1'],
      ['수', 1, '5-9'], ['수', 2, '6-1'], ['수', 3, '6-2'], ['수', 4, '6-3'], ['수', 5, '4-스강'],
      ['목', 1, '6-4'], ['목', 2, '6-5'], ['목', 3, '6-8'], ['목', 4, '6-7'],
      ['금', 1, '4-스강'], ['금', 2, '4-스강'], ['금', 3, '6-6'], ['금', 4, '6-9'],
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

        // Subtle domain preferences matching actual school room usage
        if (lesson.subject === 'pe') {
          if (roomId === 'gym-4f') base += 8;
          if (roomId === 'gym-2f') base += 6;
          if (roomId === 'futsal') base += 5;
          if (roomId === 'powercourt') base += 4;
          if (roomId === 'gym-main') base += 3;
        }
        if (lesson.subject === 'science') {
          if (lesson.teacherId === 't-oh' && roomId === 'sci-2') base += 10;
          if (lesson.teacherId !== 't-oh' && roomId === 'sci-1') base += 6;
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
    title: '2026학년도 퇴계초 특별실·전담 시간표 (구글시트 반영)',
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
        text: '구글시트 실제 기준(7개 특별실·2학기 전담표)을 반영했습니다. 오현영(과학실2), 이동화(월~수1 풋살장 / 수2~금 체육관), 정문기(체육관 2반 수용) 기준이며, 과학 3개 반 동시 수업 9시간(월3·화1~2·수1~2·목2~3·금1~2)만 미배정으로 남습니다.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
      {
        id: 'm-ref-2026-pe',
        authorName: '시스템',
        authorColor: '#EA580C',
        tag: '체육관',
        text: '체육관은 1·2학기 실제 운영처럼 A/B면 동시 2반 수용 기준으로 설정했습니다. 우천 시에는 통합 주간표에서 교실(일반)로 전환해 사용하세요.',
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
        text: '2026년 2학기 구글시트 기준(7개 특별실)으로 시작합니다. 과학 3개 반 동시 수업 9시간(월3·화1~2·수1~2·목2~3·금1~2)은 조정해 주세요.',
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
