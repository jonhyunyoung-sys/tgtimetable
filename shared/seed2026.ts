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
import { DEFAULT_PLAN_2027_CONFIG, build2027Plan } from './plan2027.ts';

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
    id: 'gym-1',
    name: '체육관1',
    shortName: '체육관1',
    category: 'pe',
    floor: '강당',
    capacity: 1,
    color: '#EA580C',
  },
  {
    id: 'gym-2',
    name: '체육관2',
    shortName: '체육관2',
    category: 'pe',
    floor: '강당',
    capacity: 1,
    color: '#F97316',
  },
  {
    id: 'futsal-1',
    name: '풋살장1',
    shortName: '풋살장1',
    category: 'pe',
    floor: '야외',
    capacity: 1,
    color: '#16A34A',
  },
  {
    id: 'futsal-2',
    name: '풋살장2',
    shortName: '풋살장2',
    category: 'pe',
    floor: '야외',
    capacity: 1,
    color: '#22C55E',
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

export const ROLE_TEACHER_NAME_BY_ID: Record<string, string> = {
  't-ha': '4과학전담',
  't-oh': '5과학전담',
  't-yoon': '6과학전담',
  't-hak': '6학폭경감',
  't-lee': '5체육전담',
  't-jung': '6체육전담',
  't-han': '스강1',
  't-kim': '스강2',
};

export const DEFAULT_TEACHERS_2026: Teacher[] = [
  { id: 't-ha', name: '4과학전담', subject: 'science', targetHours: 18, note: '4학년 과학 (과학실2 2순위 · 오전 교실/오후 과학실2)' },
  { id: 't-oh', name: '5과학전담', subject: 'science', targetHours: 18, note: '5학년 과학 (과학실2 1순위)' },
  { id: 't-yoon', name: '6과학전담', subject: 'science', targetHours: 12, note: '6학년 과학 (과학실1 1순위)' },
  { id: 't-hak', name: '6학폭경감', subject: 'science', targetHours: 6, note: '6학년 과학 · 학폭경감강사 (과학실1 1순위)' },
  { id: 't-lee', name: '5체육전담', subject: 'pe', targetHours: 18, note: '5학년 체육 전담' },
  { id: 't-jung', name: '6체육전담', subject: 'pe', targetHours: 18, note: '6학년 체육 전담' },
  { id: 't-han', name: '스강1', subject: 'pe', targetHours: 21, note: '3~4학년 스포츠강사1' },
  { id: 't-kim', name: '스강2', subject: 'pe', targetHours: 21, note: '4~6학년 스포츠강사2' },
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
    // 4과학전담: 과학실2 2순위 (오전 교실 / 오후 과학실2)
    ...expandTeacherLessons('t-ha', 'science', [
      ['월', 2, '4-9', 'classroom'], ['월', 3, '4-9', 'classroom'], ['월', 4, '4-1', 'sci-2'], ['월', 5, '4-1', 'sci-2'],
      ['화', 1, '4-8', 'classroom'], ['화', 2, '4-8', 'classroom'], ['화', 4, '4-2', 'sci-2'], ['화', 5, '4-2', 'sci-2'],
      ['수', 1, '4-5', 'classroom'], ['수', 2, '4-5', 'classroom'], ['수', 4, '4-6', 'sci-2'], ['수', 5, '4-6', 'sci-2'],
      ['목', 2, '4-4', 'classroom'], ['목', 3, '4-4', 'classroom'], ['목', 4, '4-3', 'sci-2'], ['목', 5, '4-3', 'sci-2'],
      ['금', 1, '4-7', 'classroom'], ['금', 2, '4-7', 'classroom'],
    ]),
    // 5과학전담: 과학실2 1순위
    ...expandTeacherLessons('t-oh', 'science', [
      ['월', 3, '5-1', 'sci-2'], ['월', 4, '5-1', 'sci-2'],
      ['화', 1, '5-2', 'sci-2'], ['화', 2, '5-2', 'sci-2'], ['화', 3, '5-5', 'sci-2'], ['화', 4, '5-5', 'sci-2'],
      ['수', 1, '5-4', 'sci-2'], ['수', 2, '5-4', 'sci-2'], ['수', 3, '5-9', 'sci-2'], ['수', 4, '5-9', 'sci-2'],
      ['목', 1, '5-6', 'sci-2'], ['목', 2, '5-6', 'sci-2'], ['목', 3, '5-8', 'sci-2'], ['목', 4, '5-8', 'sci-2'],
      ['금', 1, '5-3', 'sci-2'], ['금', 2, '5-3', 'sci-2'], ['금', 3, '5-7', 'sci-2'], ['금', 4, '5-7', 'sci-2'],
    ]),
    // 6과학전담: 과학실1 1순위
    ...expandTeacherLessons('t-yoon', 'science', [
      ['월', 3, '6-1', 'sci-1'], ['월', 4, '6-1', 'sci-1'],
      ['화', 1, '6-2', 'sci-1'], ['화', 2, '6-2', 'sci-1'], ['화', 3, '6-3', 'sci-1'], ['화', 4, '6-3', 'sci-1'],
      ['수', 1, '6-4', 'sci-1'], ['수', 2, '6-4', 'sci-1'], ['수', 3, '6-6', 'sci-1'], ['수', 4, '6-6', 'sci-1'],
      ['목', 1, '6-7', 'sci-1'], ['목', 2, '6-7', 'sci-1'],
    ]),
    // 6학폭경감: 과학실1 1순위
    ...expandTeacherLessons('t-hak', 'science', [
      ['목', 3, '6-9', 'sci-1'], ['목', 4, '6-9', 'sci-1'],
      ['금', 1, '6-8', 'sci-1'], ['금', 2, '6-8', 'sci-1'], ['금', 3, '6-5', 'sci-1'], ['금', 4, '6-5', 'sci-1'],
    ]),
    // 5체육전담: 2학기 실제 학급 + 월~수1 풋살장1, 수2~금 체육관2
    ...expandTeacherLessons('t-lee', 'pe', [
      ['월', 1, '5-1', 'futsal-1'], ['월', 2, '5-2', 'futsal-1'], ['월', 3, '5-5', 'futsal-1'], ['월', 4, '5-4', 'futsal-1'],
      ['화', 1, '5-9', 'futsal-1'], ['화', 2, '5-6', 'futsal-1'], ['화', 3, '5-7', 'futsal-1'], ['화', 4, '5-8', 'futsal-1'],
      ['수', 1, '5-3', 'futsal-1'], ['수', 2, '5-1', 'gym-2'], ['수', 3, '5-2', 'gym-2'], ['수', 4, '5-5', 'gym-2'],
      ['목', 1, '5-4', 'gym-2'], ['목', 2, '5-8', 'gym-2'], ['목', 3, '5-6', 'gym-2'], ['목', 4, '5-7', 'gym-2'],
      ['금', 3, '5-9', 'gym-2'], ['금', 4, '5-3', 'gym-2'],
    ]),
    // 6체육전담: 2학기 실제 학급 + 체육관1
    ...expandTeacherLessons('t-jung', 'pe', [
      ['월', 1, '6-1', 'gym-1'], ['월', 2, '6-2', 'gym-1'], ['월', 3, '6-3', 'gym-1'], ['월', 4, '6-4', 'gym-1'],
      ['화', 1, '6-5', 'gym-1'], ['화', 2, '6-6', 'gym-1'], ['화', 3, '6-7', 'gym-1'], ['화', 4, '6-8', 'gym-1'],
      ['수', 1, '6-9', 'gym-1'], ['수', 2, '6-6', 'gym-1'], ['수', 3, '6-4', 'gym-1'], ['수', 4, '6-5', 'gym-1'],
      ['목', 1, '6-9', 'gym-1'], ['목', 2, '6-3', 'gym-1'], ['목', 3, '6-2', 'gym-1'], ['목', 4, '6-1', 'gym-1'],
      ['금', 3, '6-7', 'gym-1'], ['금', 4, '6-8', 'gym-1'],
    ]),
    // 스강1
    ...expandTeacherLessons('t-han', 'pe', [
      ['월', 1, '4-1'], ['월', 2, '4-2'], ['월', 3, '4-3'], ['월', 4, '3-1'],
      ['화', 1, '4-4'], ['화', 2, '4-5'], ['화', 3, '4-6'], ['화', 4, '3-2'],
      ['수', 1, '4-7'], ['수', 2, '4-8'], ['수', 3, '4-9'], ['수', 4, '3-3'],
      ['목', 1, '4-스강'], ['목', 2, '4-스강'], ['목', 3, '3-스강'], ['목', 4, '3-4'], ['목', 5, '3-스강'],
      ['금', 1, '3-6'], ['금', 2, '3-7'], ['금', 3, '3-스강'], ['금', 4, '3-5'],
    ]),
    // 스강2: 2학기 5체육전담·6체육전담 교체 보완 슬롯 (전교 학급 중복 0건)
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

  // Sort deterministically: day, startMin, priority teachers (sci-1/sci-2 1st priority before t-ha 2nd priority), period
  const sciencePriorityRank = (teacherId: string): number => {
    if (teacherId === 't-yoon' || teacherId === 't-hak' || teacherId === 't-oh') return 0;
    if (teacherId === 't-ha') return 2;
    return 1;
  };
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
      if (a.lesson.subject !== b.lesson.subject) {
        return a.lesson.subject === 'science' ? -1 : 1;
      }
      if (a.lesson.subject === 'science') {
        const ra = sciencePriorityRank(a.lesson.teacherId);
        const rb = sciencePriorityRank(b.lesson.teacherId);
        if (ra !== rb) return ra - rb;
      }
      if (a.iv.startMin !== b.iv.startMin) return a.iv.startMin - b.iv.startMin;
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

    // 4과학전담 (과학실2 2순위): 오전(1~3교시) 교실 우선
    if (lesson.teacherId === 't-ha' && lesson.period <= 3) {
      lessons[idx].roomId = 'classroom';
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

        // Domain preferences matching actual school room priorities
        if (lesson.subject === 'pe') {
          if (roomId === 'gym-4f') base += 9;
          if (roomId === 'gym-2f') base += 7;
          if (roomId === 'futsal-2') base += 6;
          if (roomId === 'futsal-1') base += 5;
          if (roomId === 'powercourt') base += 4;
          if (roomId === 'gym-2') base += 3;
          if (roomId === 'gym-1') base += 2;
        }
        if (lesson.subject === 'science') {
          // 과학실1 1순위: 6과학전담·6학폭경감 / 과학실2 1순위: 5과학전담 / 과학실2 2순위(오후): 4과학전담
          if ((lesson.teacherId === 't-yoon' || lesson.teacherId === 't-hak') && roomId === 'sci-1') base += 20;
          if (lesson.teacherId === 't-oh' && roomId === 'sci-2') base += 20;
          if (lesson.teacherId === 't-ha' && roomId === 'sci-2') base += 15;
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
        text: '과학실 우선권 반영 완료: 과학실1 1순위 6과학전담·6학폭경감, 과학실2 1순위 5과학전담, 과학실2 2순위 4과학전담(오전 1~3교시 교실 10h / 오후 4~5교시 과학실2 8h). 전교 132시간 충돌·미배정 0건.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
      {
        id: 'm-ref-2026-pe',
        authorName: '시스템',
        authorColor: '#EA580C',
        tag: '체육관',
        text: '체육관1·2 및 풋살장1·2로 분리해 각 최대 2개 반까지 배치할 수 있습니다. 교실(일반)은 각 반에서 수업하므로 배치 선생님 수 상한이 없습니다.',
        createdAt: new Date().toISOString(),
        resolved: false,
      },
    ],
  };

  return autoAssignRooms(base, true);
}

export function createInitialState(): TimetableState {
  const base: TimetableState = {
    title: '퇴계초 2027학년도 특별실 시간표 (학급 우선 편성)',
    year: 2027,
    updatedAt: new Date().toISOString(),
    schedules: cloneSchedules(DEFAULT_SCHEDULES),
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    teachers: DEFAULT_TEACHERS_2026.map((t) => ({ ...t })),
    lessons: [],
    memos: [
      {
        id: 'm-init-2027',
        authorName: '안내',
        authorColor: '#0D9488',
        tag: '전체',
        text: '2027 학급 우선 편성 기준: 6학년 10반, 5학년 9반, 4학년 7반 (교사 미배정). 과학은 주 3회(5·6학년 과학실 2연강+교실 1, 4학년 과학실 빈 시간 공평 배분+교실), 체육은 5·6학년 주 3회(체육관 2+풋살장 1 단독 우선, 4학년 추후 결정).',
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

  return build2027Plan(base, DEFAULT_PLAN_2027_CONFIG);
}
