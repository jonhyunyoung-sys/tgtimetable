import {
  DAYS,
  DayOfWeek,
  GradeNumber,
  GradeSchedule,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  RoomId,
  SubjectType,
  TimetableState,
} from './types.ts';
import { getLessonInterval, parseTimeToMinutes } from './conflicts.ts';

export type ScienceLabMode =
  | 'keep_classroom' // 현행(기본): 전 학년 과학실 2연강 + 교실 1h (교실 시간 분산)
  | 'promote_grade4' // 1안: 4학년 전원(7반) 과학실 3h (6교시 0칸)
  | 'promote_grade6' // 2안: 6학년 전원(10반) 과학실 3h
  | 'promote_grade5' // 2안(변형): 5학년 전원(9반) 과학실 3h
  | 'maximize_labs'; // 3안: 4·5학년 전원 과학실 3h (68/68 풀가동, 교실 10h 최소)

export type ClassroomScienceTeacherMode = 'homeroom' | 'unassigned';

export interface Plan2027Config {
  classCounts: {
    4: number;
    5: number;
    6: number;
  };
  includeGrade4Pe: boolean;
  scienceLabMode?: ScienceLabMode;
  classroomScienceTeacher?: ClassroomScienceTeacherMode;
}

export const DEFAULT_PLAN_2027_CONFIG: Plan2027Config = {
  classCounts: {
    4: 7,
    5: 9,
    6: 10,
  },
  includeGrade4Pe: false,
  scienceLabMode: 'keep_classroom',
  classroomScienceTeacher: 'homeroom',
};

export interface ClassPlanSummary {
  grade: GradeNumber;
  classLabel: string;
  sciLab: number;
  sciClassroom: number;
  peGym: number;
  peFutsal: number;
  totalLessons: number;
  assignedSciTeachers: number;
  assignedPeTeachers: number;
}

export interface Plan2027Stats {
  totalLessons: number;
  unassignedTeacherCount: number;
  homeroomLessonCount: number;
  byClass: ClassPlanSummary[];
  sciLabTotal: number;
  sciClassroomTotal: number;
  sciLabPeriod6Count: number;
  grade4LabMin: number;
  grade4LabMax: number;
  grade4LabSpread: number;
  futsalOverlapCount: number;
  futsalSingleCount: number;
  futsalLessonsCount: number;
}

function makePlanLessonId(
  subject: SubjectType,
  classLabel: string,
  day: DayOfWeek,
  period: number,
  roomId: RoomId,
): string {
  return `p27_${subject}_${classLabel}_${day}_${period}_${roomId ?? 'none'}`;
}

function canPlaceLesson(
  lessons: Lesson[],
  schedules: Record<GradeNumber, GradeSchedule>,
  candidate: Pick<Lesson, 'day' | 'period' | 'grade' | 'classLabel' | 'subject' | 'roomId'>,
  options?: { allowSameClassConsecutiveGap?: boolean },
): boolean {
  const sched = schedules[candidate.grade];
  if (!sched) return false;
  const maxP = sched.maxPeriods[candidate.day] ?? 0;
  if (candidate.period < 1 || candidate.period > maxP) return false;

  const iv = getLessonInterval(candidate, schedules);
  if (iv.missingTime || iv.outOfBounds) return false;

  // Check lunch overlap
  if (sched.lunch) {
    const lunchStart = parseTimeToMinutes(sched.lunch.start);
    const lunchEnd = parseTimeToMinutes(sched.lunch.end);
    if (lunchEnd > lunchStart && iv.startMin < lunchEnd && iv.endMin > lunchStart) {
      return false;
    }
  }

  for (const existing of lessons) {
    if (existing.day !== candidate.day) continue;
    const exIv = getLessonInterval(existing, schedules);
    if (exIv.missingTime) continue;

    // Same class cannot overlap at the same clock time
    if (
      existing.classLabel === candidate.classLabel &&
      exIv.startMin < iv.endMin &&
      exIv.endMin > iv.startMin
    ) {
      return false;
    }

    // Special room overlap & >= 5 min gap enforcement
    if (
      candidate.roomId &&
      candidate.roomId !== 'classroom' &&
      existing.roomId === candidate.roomId
    ) {
      if (exIv.startMin < iv.endMin && exIv.endMin > iv.startMin) {
        return false;
      }
      const gapAfter = iv.startMin - exIv.endMin;
      const gapBefore = exIv.startMin - iv.endMin;
      const gap = gapAfter >= 0 ? gapAfter : gapBefore;
      if (gap >= 0 && gap < 5) {
        const isSameConsecutive =
          options?.allowSameClassConsecutiveGap !== false &&
          existing.classLabel === candidate.classLabel &&
          existing.subject === candidate.subject;
        if (!isSameConsecutive) return false;
      }
    }
  }

  return true;
}

function getDayLoad(lessons: Lesson[], day: DayOfWeek, roomFilter?: string): number {
  let cnt = 0;
  for (const l of lessons) {
    if (l.day !== day) continue;
    if (roomFilter && l.roomId !== roomFilter) continue;
    cnt++;
  }
  return cnt;
}

function hasSubjectOnDay(
  lessons: Lesson[],
  classLabel: string,
  subject: SubjectType,
  day: DayOfWeek,
): boolean {
  return lessons.some(
    (l) => l.classLabel === classLabel && l.subject === subject && l.day === day,
  );
}

function isFutsalRoom(roomId: RoomId): boolean {
  return roomId === 'futsal-1' || roomId === 'futsal-2';
}

function isGymRoom(roomId: RoomId): boolean {
  return roomId === 'gym-1' || roomId === 'gym-2' || roomId === 'gym-2f' || roomId === 'gym-4f';
}

function isScienceLab(roomId: RoomId): boolean {
  return roomId === 'sci-1' || roomId === 'sci-2';
}

export function build2027Plan(
  baseState: TimetableState,
  config: Plan2027Config = DEFAULT_PLAN_2027_CONFIG,
): TimetableState {
  const c4 = Math.min(20, Math.max(1, Math.round(config.classCounts[4])));
  const c5 = Math.min(20, Math.max(1, Math.round(config.classCounts[5])));
  const c6 = Math.min(20, Math.max(1, Math.round(config.classCounts[6])));

  const schedules: Record<GradeNumber, GradeSchedule> = {
    1: { ...baseState.schedules[1], maxPeriods: { ...baseState.schedules[1].maxPeriods }, periods: { ...baseState.schedules[1].periods }, lunch: { ...baseState.schedules[1].lunch } },
    2: { ...baseState.schedules[2], maxPeriods: { ...baseState.schedules[2].maxPeriods }, periods: { ...baseState.schedules[2].periods }, lunch: { ...baseState.schedules[2].lunch } },
    3: { ...baseState.schedules[3], maxPeriods: { ...baseState.schedules[3].maxPeriods }, periods: { ...baseState.schedules[3].periods }, lunch: { ...baseState.schedules[3].lunch } },
    4: { ...baseState.schedules[4], classCount: c4, maxPeriods: { ...baseState.schedules[4].maxPeriods }, periods: { ...baseState.schedules[4].periods }, lunch: { ...baseState.schedules[4].lunch } },
    5: { ...baseState.schedules[5], classCount: c5, maxPeriods: { ...baseState.schedules[5].maxPeriods }, periods: { ...baseState.schedules[5].periods }, lunch: { ...baseState.schedules[5].lunch } },
    6: { ...baseState.schedules[6], classCount: c6, maxPeriods: { ...baseState.schedules[6].maxPeriods }, periods: { ...baseState.schedules[6].periods }, lunch: { ...baseState.schedules[6].lunch } },
  };

  const lessons: Lesson[] = [];
  const g6Classes = Array.from({ length: c6 }, (_, i) => `6-${i + 1}`);
  const g5Classes = Array.from({ length: c5 }, (_, i) => `5-${i + 1}`);
  const g4Classes = Array.from({ length: c4 }, (_, i) => `4-${i + 1}`);

  const labHoursMap = new Map<string, number>();
  for (const cl of [...g6Classes, ...g5Classes, ...g4Classes]) labHoursMap.set(cl, 0);

  // Check if a room exists in baseState.rooms
  const roomIds = new Set(baseState.rooms.map((r) => r.id));
  const sci1 = roomIds.has('sci-1') ? 'sci-1' : baseState.rooms.find((r) => r.category === 'science')?.id ?? 'sci-1';
  const sci2 = roomIds.has('sci-2') ? 'sci-2' : sci1;
  const gym1 = roomIds.has('gym-1') ? 'gym-1' : baseState.rooms.find((r) => r.category === 'pe')?.id ?? 'gym-1';
  const gym2 = roomIds.has('gym-2') ? 'gym-2' : gym1;
  const futsal1 = roomIds.has('futsal-1') ? 'futsal-1' : gym1;
  const futsal2 = roomIds.has('futsal-2') ? 'futsal-2' : futsal1;

  // ---------------------------------------------------------------------------
  // 1. SCIENCE (주 3회/반)
  //    - 6학년: 2연강 과학실1 우선 (오전 1~2, 3~4 우선 → 5~6)
  //    - 5학년: 2연강 과학실2 우선 (오전 1~2, 3~4 우선 → 5~6)
  //    - 4학년: 과학실1·2 빈 시간 공평 배분 (오후 4~5 연강 우선 → 기타 연강 → 잔여 1시간 라운드로빈)
  //    - 나머지 시간: 교실(classroom)
  // ---------------------------------------------------------------------------
  const pairPriority56: Array<[number, number]> = [
    [1, 2],
    [3, 4],
    [5, 6],
    [2, 3],
  ];

  const assignConsecutiveLab = (
    classes: string[],
    grade: GradeNumber,
    preferredLabs: string[],
    pairOrder: Array<[number, number]>,
  ) => {
    for (const classLabel of classes) {
      let placed = false;
      for (const lab of preferredLabs) {
        if (placed) break;
        for (const [p1, p2] of pairOrder) {
          if (placed) break;
          // Spread across days evenly
          const orderedDays = [...DAYS].sort(
            (a, b) => getDayLoad(lessons, a, lab) - getDayLoad(lessons, b, lab),
          );
          for (const day of orderedDays) {
            const first: Lesson = {
              id: makePlanLessonId('science', classLabel, day, p1, lab),
              teacherId: '',
              day,
              period: p1,
              grade,
              classLabel,
              subject: 'science',
              roomId: lab,
            };
            const second: Lesson = {
              id: makePlanLessonId('science', classLabel, day, p2, lab),
              teacherId: '',
              day,
              period: p2,
              grade,
              classLabel,
              subject: 'science',
              roomId: lab,
            };
            if (!canPlaceLesson(lessons, schedules, first)) continue;
            if (!canPlaceLesson([...lessons, first], schedules, second)) continue;
            lessons.push(first, second);
            labHoursMap.set(classLabel, (labHoursMap.get(classLabel) ?? 0) + 2);
            placed = true;
            break;
          }
        }
      }
    }
  };

  assignConsecutiveLab(g6Classes, 6, [sci1, sci2], pairPriority56);
  assignConsecutiveLab(g5Classes, 5, [sci2, sci1], pairPriority56);

  // 4학년: free lab 2연강 우선 (오후 4~5교시는 5·6학년 점심 시간 이후라 자연스럽게 비어 있음)
  const pairPriority4: Array<[number, number]> = [
    [4, 5],
    [1, 2],
    [5, 6],
    [2, 3],
  ];
  const g4Labs = sci1 === sci2 ? [sci1] : [sci1, sci2];

  // Try giving every 4th grade class a fair consecutive pair (alternate sci-1/sci-2)
  for (let i = 0; i < g4Classes.length; i++) {
    const classLabel = g4Classes[i];
    const labsOrdered = i % 2 === 0 ? g4Labs : [...g4Labs].reverse();
    let placed = false;
    for (const [p1, p2] of pairPriority4) {
      if (placed) break;
      for (const lab of labsOrdered) {
        if (placed) break;
        const orderedDays = [...DAYS].sort(
          (a, b) => getDayLoad(lessons, a, lab) - getDayLoad(lessons, b, lab),
        );
        for (const day of orderedDays) {
          const first: Lesson = {
            id: makePlanLessonId('science', classLabel, day, p1, lab),
            teacherId: '',
            day,
            period: p1,
            grade: 4,
            classLabel,
            subject: 'science',
            roomId: lab,
          };
          const second: Lesson = {
            id: makePlanLessonId('science', classLabel, day, p2, lab),
            teacherId: '',
            day,
            period: p2,
            grade: 4,
            classLabel,
            subject: 'science',
            roomId: lab,
          };
          if (!canPlaceLesson(lessons, schedules, first)) continue;
          if (!canPlaceLesson([...lessons, first], schedules, second)) continue;
          lessons.push(first, second);
          labHoursMap.set(classLabel, (labHoursMap.get(classLabel) ?? 0) + 2);
          placed = true;
          break;
        }
      }
    }
  }

  // Round-robin single lab slot fallback if any class still has < 2 lab hours
  let addedSingle = true;
  while (addedSingle) {
    addedSingle = false;
    const eligible = g4Classes
      .filter((cl) => (labHoursMap.get(cl) ?? 0) < 2)
      .sort((a, b) => (labHoursMap.get(a) ?? 0) - (labHoursMap.get(b) ?? 0));
    if (eligible.length === 0) break;
    const classLabel = eligible[0];
    const currentLab = labHoursMap.get(classLabel) ?? 0;

    // Prefer days where class already has no science if 0 lab hours, or same day adjacent if 1 lab hour
    const dayCandidates = [...DAYS].sort((a, b) => {
      const aSame = hasSubjectOnDay(lessons, classLabel, 'science', a) ? 1 : 0;
      const bSame = hasSubjectOnDay(lessons, classLabel, 'science', b) ? 1 : 0;
      if (currentLab === 0 && aSame !== bSame) return aSame - bSame;
      return getDayLoad(lessons, a) - getDayLoad(lessons, b);
    });

    outerSingle: for (const day of dayCandidates) {
      for (const p of [4, 5, 1, 2, 3, 6]) {
        for (const lab of g4Labs) {
          const cand: Lesson = {
            id: makePlanLessonId('science', classLabel, day, p, lab),
            teacherId: '',
            day,
            period: p,
            grade: 4,
            classLabel,
            subject: 'science',
            roomId: lab,
          };
          if (!canPlaceLesson(lessons, schedules, cand)) continue;
          lessons.push(cand);
          labHoursMap.set(classLabel, currentLab + 1);
          addedSingle = true;
          break outerSingle;
        }
      }
    }
  }

  // Optional promotion of remaining 1 science hour from classroom → free science labs
  const labMode: ScienceLabMode = config.scienceLabMode ?? 'keep_classroom';
  const promoteGrades: GradeNumber[] =
    labMode === 'promote_grade4'
      ? [4]
      : labMode === 'promote_grade6'
        ? [6]
        : labMode === 'promote_grade5'
          ? [5]
          : labMode === 'maximize_labs'
            ? [4, 5] // Grade 4 first so exclusive b4-post slots are consumed before grade 5 takes 금4 + 6교시
            : [];

  for (const g of promoteGrades) {
    const classes = g === 6 ? g6Classes : g === 5 ? g5Classes : g4Classes;
    const periodOrder = g === 4 ? [4, 5, 3, 1, 2, 6] : [3, 4, 5, 1, 2, 6];

    for (let i = 0; i < classes.length; i++) {
      const classLabel = classes[i];
      if ((labHoursMap.get(classLabel) ?? 0) >= 3) continue;

      const labOrder =
        g === 6
          ? [sci1, sci2]
          : g === 5
            ? [sci2, sci1]
            : i % 2 === 0
              ? g4Labs
              : [...g4Labs].reverse();

      const uniqueLabs = Array.from(new Set(labOrder));

      let promoted = false;
      // Pass A: Prefer a day without science yet; Pass B: allow same day if needed
      for (const requireNoSciDay of [true, false]) {
        if (promoted) break;
        for (const p of periodOrder) {
          if (promoted) break;
          const orderedDays = [...DAYS].sort((a, b) => {
            const aLoad = getDayLoad(lessons, a, sci1) + getDayLoad(lessons, a, sci2);
            const bLoad = getDayLoad(lessons, b, sci1) + getDayLoad(lessons, b, sci2);
            return aLoad - bLoad;
          });
          for (const day of orderedDays) {
            if (requireNoSciDay && hasSubjectOnDay(lessons, classLabel, 'science', day)) continue;
            for (const lab of uniqueLabs) {
              const cand: Lesson = {
                id: makePlanLessonId('science', classLabel, day, p, lab),
                teacherId: '',
                day,
                period: p,
                grade: g,
                classLabel,
                subject: 'science',
                roomId: lab,
              };
              if (!canPlaceLesson(lessons, schedules, cand)) continue;
              lessons.push(cand);
              labHoursMap.set(classLabel, (labHoursMap.get(classLabel) ?? 0) + 1);
              promoted = true;
              break;
            }
            if (promoted) break;
          }
        }
      }
    }
  }

  // Remaining Science hours (3 - labHours) → classroom (dispersed across periods 1~5)
  const allSciGroups: Array<{ grade: GradeNumber; classes: string[] }> = [
    { grade: 6, classes: g6Classes },
    { grade: 5, classes: g5Classes },
    { grade: 4, classes: g4Classes },
  ];

  const classroomSciTeacherId =
    (config.classroomScienceTeacher ?? 'homeroom') === 'homeroom' ? HOMEROOM_TEACHER_ID : '';

  for (const { grade, classes } of allSciGroups) {
    for (const classLabel of classes) {
      const remaining = Math.max(0, 3 - (labHoursMap.get(classLabel) ?? 0));
      for (let k = 0; k < remaining; k++) {
        let bestCand: Lesson | null = null;
        let bestScore = Number.POSITIVE_INFINITY;

        for (const day of DAYS) {
          const sameSciDay = hasSubjectOnDay(lessons, classLabel, 'science', day) ? 1 : 0;
          const classDayLoad = lessons.filter((l) => l.day === day && l.classLabel === classLabel).length;
          const dayClassroomTotal = getDayLoad(lessons, day, 'classroom');

          for (const p of [1, 2, 3, 4, 5, 6]) {
            const cand: Lesson = {
              id: makePlanLessonId('science', classLabel, day, p, 'classroom'),
              teacherId: classroomSciTeacherId,
              day,
              period: p,
              grade,
              classLabel,
              subject: 'science',
              roomId: 'classroom',
            };
            if (!canPlaceLesson(lessons, schedules, cand)) continue;

            const sameGradeSlot = lessons.filter(
              (l) =>
                l.day === day &&
                l.period === p &&
                l.grade === grade &&
                l.subject === 'science' &&
                l.roomId === 'classroom',
            ).length;
            const totalSlotClassroom = lessons.filter(
              (l) => l.day === day && l.period === p && l.roomId === 'classroom',
            ).length;

            const score =
              sameSciDay * 1000 +
              sameGradeSlot * 200 +
              (p === 6 ? 100 : 0) +
              totalSlotClassroom * 30 +
              classDayLoad * 15 +
              dayClassroomTotal * 5;

            if (score < bestScore) {
              bestScore = score;
              bestCand = cand;
            }
          }
        }

        if (bestCand) {
          lessons.push(bestCand);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 2. PE (주 3회/반 — 5·6학년 필수, 4학년은 includeGrade4Pe 옵션 시 포함)
  //    - 체육관 2회/반 (서로 다른 요일)
  //    - 풋살장 1회/반 (단독 사용 우선 → 형평성 어긋날 경우 2반 동시 허용)
  // ---------------------------------------------------------------------------
  const peGroups: Array<{ grade: GradeNumber; classes: string[]; gyms: string[] }> = [
    { grade: 6, classes: g6Classes, gyms: [gym1, gym2] },
    { grade: 5, classes: g5Classes, gyms: [gym2, gym1] },
  ];
  if (config.includeGrade4Pe) {
    const g4Gyms = [
      roomIds.has('gym-4f') ? 'gym-4f' : null,
      roomIds.has('gym-2f') ? 'gym-2f' : null,
      gym1,
      gym2,
    ].filter((x): x is string => Boolean(x));
    peGroups.push({ grade: 4, classes: g4Classes, gyms: Array.from(new Set(g4Gyms)) });
  }

  // 2a. Gym 2x/class
  for (const { grade, classes, gyms } of peGroups) {
    for (const classLabel of classes) {
      for (let slot = 0; slot < 2; slot++) {
        let placed = false;
        const orderedDays = [...DAYS].sort((a, b) => {
          const aPe = hasSubjectOnDay(lessons, classLabel, 'pe', a) ? 1 : 0;
          const bPe = hasSubjectOnDay(lessons, classLabel, 'pe', b) ? 1 : 0;
          if (aPe !== bPe) return aPe - bPe;
          const aClassCount = lessons.filter((l) => l.day === a && l.classLabel === classLabel).length;
          const bClassCount = lessons.filter((l) => l.day === b && l.classLabel === classLabel).length;
          if (aClassCount !== bClassCount) return aClassCount - bClassCount;
          return (
            getDayLoad(lessons, a, gyms[0]) +
            getDayLoad(lessons, a, gyms[1] ?? gyms[0]) -
            (getDayLoad(lessons, b, gyms[0]) + getDayLoad(lessons, b, gyms[1] ?? gyms[0]))
          );
        });

        for (const day of orderedDays) {
          for (const p of [1, 2, 3, 4, 5, 6]) {
            for (const gym of gyms) {
              const cand: Lesson = {
                id: makePlanLessonId('pe', classLabel, day, p, gym),
                teacherId: '',
                day,
                period: p,
                grade,
                classLabel,
                subject: 'pe',
                roomId: gym,
              };
              if (!canPlaceLesson(lessons, schedules, cand)) continue;
              lessons.push(cand);
              placed = true;
              break;
            }
            if (placed) break;
          }
          if (placed) break;
        }
      }
    }
  }

  // 2b. Futsal 1x/class (Pass 1: strictly single occupancy across BOTH futsal-1 & futsal-2; Pass 2: equity overlap fallback)
  const futsalTargets: Array<{ grade: GradeNumber; classLabel: string }> = [];
  for (const grp of peGroups) {
    for (const classLabel of grp.classes) {
      futsalTargets.push({ grade: grp.grade, classLabel });
    }
  }

  const isBothFutsalFree = (day: DayOfWeek, grade: GradeNumber, period: number): boolean => {
    const iv = getLessonInterval({ day, grade, period }, schedules);
    if (iv.missingTime || iv.outOfBounds) return false;
    for (const l of lessons) {
      if (l.day !== day || !isFutsalRoom(l.roomId)) continue;
      const exIv = getLessonInterval(l, schedules);
      if (exIv.missingTime) continue;
      if (exIv.startMin < iv.endMin && exIv.endMin > iv.startMin) return false;
      const gapAfter = iv.startMin - exIv.endMin;
      const gapBefore = exIv.startMin - iv.endMin;
      const gap = gapAfter >= 0 ? gapAfter : gapBefore;
      if (gap >= 0 && gap < 5) return false;
    }
    return true;
  };

  for (const { grade, classLabel } of futsalTargets) {
    let placed = false;

    const getOrderedDays = () =>
      [...DAYS].sort((a, b) => {
        const aPe = hasSubjectOnDay(lessons, classLabel, 'pe', a) ? 1 : 0;
        const bPe = hasSubjectOnDay(lessons, classLabel, 'pe', b) ? 1 : 0;
        if (aPe !== bPe) return aPe - bPe;
        const aFutsal = lessons.filter((l) => l.day === a && isFutsalRoom(l.roomId)).length;
        const bFutsal = lessons.filter((l) => l.day === b && isFutsalRoom(l.roomId)).length;
        if (aFutsal !== bFutsal) return aFutsal - bFutsal;
        return (
          lessons.filter((l) => l.day === a && l.classLabel === classLabel).length -
          lessons.filter((l) => l.day === b && l.classLabel === classLabel).length
        );
      });

    // Pass 1: Strict single occupancy on a PE-free day
    for (const day of getOrderedDays()) {
      if (hasSubjectOnDay(lessons, classLabel, 'pe', day)) continue;
      for (const p of [1, 2, 3, 4, 5, 6]) {
        if (!isBothFutsalFree(day, grade, p)) continue;
        const cand: Lesson = {
          id: makePlanLessonId('pe', classLabel, day, p, futsal1),
          teacherId: '',
          day,
          period: p,
          grade,
          classLabel,
          subject: 'pe',
          roomId: futsal1,
        };
        if (!canPlaceLesson(lessons, schedules, cand)) continue;
        lessons.push(cand);
        placed = true;
        break;
      }
      if (placed) break;
    }

    // Pass 2: Strict single occupancy even on a same-PE day
    if (!placed) {
      for (const day of getOrderedDays()) {
        for (const p of [1, 2, 3, 4, 5, 6]) {
          if (!isBothFutsalFree(day, grade, p)) continue;
          const cand: Lesson = {
            id: makePlanLessonId('pe', classLabel, day, p, futsal1),
            teacherId: '',
            day,
            period: p,
            grade,
            classLabel,
            subject: 'pe',
            roomId: futsal1,
          };
          if (!canPlaceLesson(lessons, schedules, cand)) continue;
          lessons.push(cand);
          placed = true;
          break;
        }
        if (placed) break;
      }
    }

    // Pass 3: Equity fallback — allow simultaneous 2-class futsal use (futsal-2) on a PE-free day
    if (!placed) {
      for (const day of getOrderedDays()) {
        if (hasSubjectOnDay(lessons, classLabel, 'pe', day)) continue;
        for (const p of [1, 2, 3, 4, 5, 6]) {
          for (const room of [futsal1, futsal2]) {
            const cand: Lesson = {
              id: makePlanLessonId('pe', classLabel, day, p, room),
              teacherId: '',
              day,
              period: p,
              grade,
              classLabel,
              subject: 'pe',
              roomId: room,
            };
            if (!canPlaceLesson(lessons, schedules, cand)) continue;
            lessons.push(cand);
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (placed) break;
      }
    }

    // Pass 4: Final equity fallback on any day
    if (!placed) {
      for (const day of getOrderedDays()) {
        for (const p of PERIODS) {
          for (const room of [futsal1, futsal2]) {
            const cand: Lesson = {
              id: makePlanLessonId('pe', classLabel, day, p, room),
              teacherId: '',
              day,
              period: p,
              grade,
              classLabel,
              subject: 'pe',
              roomId: room,
            };
            if (!canPlaceLesson(lessons, schedules, cand)) continue;
            lessons.push(cand);
            placed = true;
            break;
          }
          if (placed) break;
        }
        if (placed) break;
      }
    }
  }

  return {
    ...baseState,
    title: '퇴계초 2027학년도 특별실 시간표 (학급 우선 편성)',
    year: 2027,
    updatedAt: new Date().toISOString(),
    schedules,
    lessons,
  };
}

export function computePlan2027Stats(state: TimetableState): Plan2027Stats {
  const byClassMap = new Map<string, ClassPlanSummary>();

  const ensureClass = (grade: GradeNumber, classLabel: string) => {
    if (!byClassMap.has(classLabel)) {
      byClassMap.set(classLabel, {
        grade,
        classLabel,
        sciLab: 0,
        sciClassroom: 0,
        peGym: 0,
        peFutsal: 0,
        totalLessons: 0,
        assignedSciTeachers: 0,
        assignedPeTeachers: 0,
      });
    }
    return byClassMap.get(classLabel)!;
  };

  for (const g of [4, 5, 6] as GradeNumber[]) {
    const cnt = state.schedules[g]?.classCount ?? 0;
    for (let i = 1; i <= cnt; i++) {
      ensureClass(g, `${g}-${i}`);
    }
  }

  let unassignedTeacherCount = 0;
  let homeroomLessonCount = 0;
  let sciLabTotal = 0;
  let sciClassroomTotal = 0;
  let sciLabPeriod6Count = 0;
  const futsalByDay = new Map<DayOfWeek, Array<{ startMin: number; endMin: number; roomId: string; id: string }>>();

  for (const l of state.lessons) {
    if (!l.teacherId) unassignedTeacherCount++;
    else if (l.teacherId === HOMEROOM_TEACHER_ID) homeroomLessonCount++;
    const summary = ensureClass(l.grade, l.classLabel);
    summary.totalLessons++;
    if (l.subject === 'science') {
      if (isScienceLab(l.roomId)) {
        summary.sciLab++;
        sciLabTotal++;
        if (l.period === 6) sciLabPeriod6Count++;
      } else if (l.roomId === 'classroom') {
        summary.sciClassroom++;
        sciClassroomTotal++;
      }
      if (l.teacherId) summary.assignedSciTeachers++;
    } else {
      if (isFutsalRoom(l.roomId)) summary.peFutsal++;
      else if (isGymRoom(l.roomId)) summary.peGym++;
      if (l.teacherId) summary.assignedPeTeachers++;
    }

    if (isFutsalRoom(l.roomId) && l.roomId) {
      const iv = getLessonInterval(l, state.schedules);
      if (!iv.missingTime) {
        if (!futsalByDay.has(l.day)) futsalByDay.set(l.day, []);
        futsalByDay.get(l.day)!.push({
          startMin: iv.startMin,
          endMin: iv.endMin,
          roomId: l.roomId,
          id: l.id,
        });
      }
    }
  }

  let futsalOverlapCount = 0;
  let futsalLessonsCount = 0;
  const overlappingFutsalIds = new Set<string>();
  for (const list of futsalByDay.values()) {
    futsalLessonsCount += list.length;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.startMin < b.endMin && a.endMin > b.startMin) {
          futsalOverlapCount++;
          overlappingFutsalIds.add(a.id);
          overlappingFutsalIds.add(b.id);
        }
      }
    }
  }

  const byClass = Array.from(byClassMap.values()).sort((a, b) => {
    if (a.grade !== b.grade) return b.grade - a.grade;
    const na = parseInt(a.classLabel.split('-')[1] ?? '0', 10);
    const nb = parseInt(b.classLabel.split('-')[1] ?? '0', 10);
    return na - nb;
  });

  const g4Labs = byClass
    .filter((c) => c.grade === 4 && /^\d+-\d+$/.test(c.classLabel))
    .map((c) => c.sciLab);
  const grade4LabMin = g4Labs.length > 0 ? Math.min(...g4Labs) : 0;
  const grade4LabMax = g4Labs.length > 0 ? Math.max(...g4Labs) : 0;

  return {
    totalLessons: state.lessons.length,
    unassignedTeacherCount,
    homeroomLessonCount,
    byClass,
    sciLabTotal,
    sciClassroomTotal,
    sciLabPeriod6Count,
    grade4LabMin,
    grade4LabMax,
    grade4LabSpread: grade4LabMax - grade4LabMin,
    futsalOverlapCount,
    futsalSingleCount: futsalLessonsCount - overlappingFutsalIds.size,
    futsalLessonsCount,
  };
}
