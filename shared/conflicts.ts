import {
  Conflict,
  DAYS,
  DayOfWeek,
  GRADES,
  GradeNumber,
  GradeSchedule,
  HOMEROOM_TEACHER_ID,
  Lesson,
  PERIODS,
  RoomId,
  SpecialRoom,
  Teacher,
  TimeBlock,
  TimetableState,
} from './types.ts';

export function isHomeroomTeacher(teacherId: string): boolean {
  return teacherId === HOMEROOM_TEACHER_ID;
}

export function formatTeacherName(teacherId: string, teacherMap: Map<string, Teacher>): string {
  if (!teacherId) return '교사 미정';
  if (teacherId === HOMEROOM_TEACHER_ID) return '담임';
  return teacherMap.get(teacherId)?.name ?? teacherId;
}

export function formatRoomName(roomId: RoomId, roomMap: Map<string, SpecialRoom>): string {
  if (roomId === null) return '미배정';
  if (roomId === 'classroom') return '교실(일반)';
  return roomMap.get(roomId)?.name ?? roomId;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface LessonInterval {
  startMin: number;
  endMin: number;
  startStr: string;
  endStr: string;
  outOfBounds: boolean;
  missingTime: boolean;
  afterLunch: boolean;
}

export function getLessonInterval(
  lesson: Pick<Lesson, 'grade' | 'day' | 'period'>,
  schedules: Record<GradeNumber, GradeSchedule>,
): LessonInterval {
  const sched = schedules[lesson.grade];
  if (!sched) {
    return {
      startMin: 0,
      endMin: 0,
      startStr: '00:00',
      endStr: '00:00',
      outOfBounds: true,
      missingTime: true,
      afterLunch: false,
    };
  }
  const maxP = sched.maxPeriods[lesson.day] ?? 0;
  const pt = sched.periods[lesson.period];
  if (!pt) {
    return {
      startMin: 0,
      endMin: 0,
      startStr: '--:--',
      endStr: '--:--',
      outOfBounds: true,
      missingTime: true,
      afterLunch: lesson.period > sched.lunchAfterPeriod,
    };
  }
  return {
    startMin: parseTimeToMinutes(pt.start),
    endMin: parseTimeToMinutes(pt.end),
    startStr: pt.start,
    endStr: pt.end,
    outOfBounds: lesson.period < 1 || lesson.period > maxP,
    missingTime: false,
    afterLunch: lesson.period > sched.lunchAfterPeriod,
  };
}

export function isFlexibleClassLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return true;
  if (trimmed.includes('스강')) return true;
  // Match concrete numbered class like "4-1", "5-9", "6-10"
  return !/^[1-6]-\d+$/.test(trimmed);
}

export function isOffsetGradePeriod(
  grade: GradeNumber,
  period: number,
  schedules: Record<GradeNumber, GradeSchedule>,
): boolean {
  const target = schedules[grade]?.periods[period];
  if (!target) return false;
  // Compare with 3rd grade baseline (common 3~4학년 timing)
  const ref = schedules[3]?.periods[period];
  if (!ref) return false;
  return target.start !== ref.start || target.end !== ref.end;
}

interface PositionedEntry {
  lesson: Lesson;
  startMin: number;
  endMin: number;
  startStr: string;
  endStr: string;
}

export function detectConflicts(state: TimetableState): Conflict[] {
  const conflicts: Conflict[] = [];
  const roomMap = new Map<string, SpecialRoom>();
  for (const r of state.rooms) roomMap.set(r.id, r);
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));

  const validByDay = new Map<DayOfWeek, PositionedEntry[]>();
  for (const d of DAYS) validByDay.set(d, []);

  for (const lesson of state.lessons) {
    const iv = getLessonInterval(lesson, state.schedules);
    const teacherName = formatTeacherName(lesson.teacherId, teacherMap);

    if (iv.missingTime || iv.outOfBounds) {
      const maxP = state.schedules[lesson.grade]?.maxPeriods[lesson.day] ?? 0;
      conflicts.push({
        id: `oob:${lesson.id}`,
        type: 'period_out_of_bounds',
        severity: 'error',
        day: lesson.day,
        teacherId: lesson.teacherId,
        classLabel: lesson.classLabel,
        startMin: iv.missingTime ? undefined : iv.startMin,
        endMin: iv.missingTime ? undefined : iv.endMin,
        message: `${lesson.grade}학년 ${lesson.day} ${lesson.period}교시 불가`,
        detail: `${teacherName} · ${lesson.classLabel} (${lesson.grade}학년 ${lesson.day}요일은 ${maxP}교시까지만 운영)`,
        lessonIds: [lesson.id],
      });
    }

    const maxClass = state.schedules[lesson.grade]?.classCount;
    const classMatch = lesson.classLabel.trim().match(/^([1-6])-(\d+)$/);
    if (maxClass && classMatch) {
      const classNum = parseInt(classMatch[2], 10);
      if (classNum > maxClass) {
        conflicts.push({
          id: `classrange:${lesson.id}`,
          type: 'class_out_of_range',
          severity: 'warning',
          day: lesson.day,
          teacherId: lesson.teacherId,
          classLabel: lesson.classLabel,
          startMin: iv.missingTime ? undefined : iv.startMin,
          endMin: iv.missingTime ? undefined : iv.endMin,
          message: `${lesson.classLabel}반 학급수 초과`,
          detail: `${lesson.grade}학년은 현재 ${maxClass}반까지 설정됨 (${teacherName} · ${lesson.day} ${lesson.period}교시)`,
          lessonIds: [lesson.id],
        });
      }
    }

    if (lesson.roomId === null) {
      conflicts.push({
        id: `unassigned:${lesson.id}`,
        type: 'room_unassigned',
        severity: 'warning',
        day: lesson.day,
        teacherId: lesson.teacherId,
        classLabel: lesson.classLabel,
        startMin: iv.missingTime ? undefined : iv.startMin,
        endMin: iv.missingTime ? undefined : iv.endMin,
        message: `특별실 미배정 (${lesson.classLabel})`,
        detail: `${lesson.day} ${lesson.period}교시(${iv.startStr}~${iv.endStr}) · ${teacherName}`,
        lessonIds: [lesson.id],
      });
    } else if (lesson.roomId !== 'classroom' && !roomMap.has(lesson.roomId)) {
      conflicts.push({
        id: `missingroom:${lesson.id}`,
        type: 'room_unassigned',
        severity: 'warning',
        day: lesson.day,
        teacherId: lesson.teacherId,
        classLabel: lesson.classLabel,
        startMin: iv.missingTime ? undefined : iv.startMin,
        endMin: iv.missingTime ? undefined : iv.endMin,
        message: `삭제된 특별실 참조 (${lesson.classLabel})`,
        detail: `${lesson.day} ${lesson.period}교시 · ${teacherName}`,
        lessonIds: [lesson.id],
      });
    }

    if (!iv.missingTime) {
      const sched = state.schedules[lesson.grade];
      if (sched?.lunch) {
        const lunchStart = parseTimeToMinutes(sched.lunch.start);
        const lunchEnd = parseTimeToMinutes(sched.lunch.end);
        if (lunchEnd > lunchStart && iv.startMin < lunchEnd && iv.endMin > lunchStart) {
          conflicts.push({
            id: `lunch:${lesson.id}`,
            type: 'lunch_overlap',
            severity: 'error',
            day: lesson.day,
            teacherId: lesson.teacherId,
            classLabel: lesson.classLabel,
            startMin: Math.max(iv.startMin, lunchStart),
            endMin: Math.min(iv.endMin, lunchEnd),
            message: `${lesson.grade}학년 점심시간 겹침 불가`,
            detail: `${lesson.classLabel} (${teacherName}, ${iv.startStr}~${iv.endStr})이 ${lesson.grade}학년 점심시간(${sched.lunch.start}~${sched.lunch.end})과 겹쳐 배정 불가`,
            lessonIds: [lesson.id],
          });
        }
      }

      validByDay.get(lesson.day)?.push({
        lesson,
        startMin: iv.startMin,
        endMin: iv.endMin,
        startStr: iv.startStr,
        endStr: iv.endStr,
      });
    }
  }

  for (const day of DAYS) {
    const entries = validByDay.get(day) ?? [];

    // 1. Room overflow & tight-gap checks via real-clock sweep-line
    const byRoom = new Map<string, PositionedEntry[]>();
    for (const e of entries) {
      const rid = e.lesson.roomId;
      if (!rid || rid === 'classroom' || !roomMap.has(rid)) continue;
      if (!byRoom.has(rid)) byRoom.set(rid, []);
      byRoom.get(rid)!.push(e);
    }

    for (const [roomId, roomEntries] of byRoom) {
      const room = roomMap.get(roomId)!;
      const cap = Math.max(1, room.capacity);

      // Collect boundary timestamps
      const points = Array.from(
        new Set(roomEntries.flatMap((e) => [e.startMin, e.endMin])),
      ).sort((a, b) => a - b);

      // Track overflow segments, merging adjacent overflow intervals with identical lesson sets
      let openSeg: {
        startMin: number;
        endMin: number;
        lessonIds: string[];
        key: string;
        labels: string[];
      } | null = null;

      for (let i = 0; i < points.length - 1; i++) {
        const s = points[i];
        const t = points[i + 1];
        if (t <= s) continue;
        const active = roomEntries.filter((e) => e.startMin < t && e.endMin > s);
        if (active.length > cap) {
          const ids = active.map((a) => a.lesson.id).sort();
          const key = ids.join(',');
          const labels = active.map(
            (a) =>
              `${a.lesson.classLabel}(${formatTeacherName(a.lesson.teacherId, teacherMap)}, ${a.startStr}~${a.endStr})`,
          );
          if (openSeg && openSeg.endMin === s && openSeg.key === key) {
            openSeg.endMin = t;
          } else {
            if (openSeg) {
              conflicts.push({
                id: `overflow:${day}:${roomId}:${openSeg.startMin}:${openSeg.endMin}`,
                type: 'room_overflow',
                severity: 'error',
                day,
                roomId,
                startMin: openSeg.startMin,
                endMin: openSeg.endMin,
                message: `${room.name} 정원 초과 (${openSeg.lessonIds.length}/${cap}반)`,
                detail: `${day} ${formatMinutes(openSeg.startMin)}~${formatMinutes(openSeg.endMin)} (${openSeg.endMin - openSeg.startMin}분 겹침) · ${openSeg.labels.join(' / ')}`,
                lessonIds: openSeg.lessonIds,
              });
            }
            openSeg = { startMin: s, endMin: t, lessonIds: ids, key, labels };
          }
        } else if (openSeg) {
          conflicts.push({
            id: `overflow:${day}:${roomId}:${openSeg.startMin}:${openSeg.endMin}`,
            type: 'room_overflow',
            severity: 'error',
            day,
            roomId,
            startMin: openSeg.startMin,
            endMin: openSeg.endMin,
            message: `${room.name} 정원 초과 (${openSeg.lessonIds.length}/${cap}반)`,
            detail: `${day} ${formatMinutes(openSeg.startMin)}~${formatMinutes(openSeg.endMin)} (${openSeg.endMin - openSeg.startMin}분 겹침) · ${openSeg.labels.join(' / ')}`,
            lessonIds: openSeg.lessonIds,
          });
          openSeg = null;
        }
      }
      if (openSeg) {
        conflicts.push({
          id: `overflow:${day}:${roomId}:${openSeg.startMin}:${openSeg.endMin}`,
          type: 'room_overflow',
          severity: 'error',
          day,
          roomId,
          startMin: openSeg.startMin,
          endMin: openSeg.endMin,
          message: `${room.name} 정원 초과 (${openSeg.lessonIds.length}/${cap}반)`,
          detail: `${day} ${formatMinutes(openSeg.startMin)}~${formatMinutes(openSeg.endMin)} (${openSeg.endMin - openSeg.startMin}분 겹침) · ${openSeg.labels.join(' / ')}`,
          lessonIds: openSeg.lessonIds,
        });
      }

      // Tight-gap warning (0 <= gap < 5 min) between DIFFERENT classes/teachers
      const sorted = [...roomEntries].sort((a, b) => a.startMin - b.startMin);
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i];
          const b = sorted[j];
          const gap = b.startMin - a.endMin;
          if (gap >= 5) break; // sorted by startMin, further ones only later
          if (gap < 0) continue; // overlap is handled above
          // Skip same class + same subject consecutive block (also when teacher is unassigned '')
          if (
            a.lesson.classLabel === b.lesson.classLabel &&
            a.lesson.subject === b.lesson.subject &&
            (!a.lesson.teacherId || !b.lesson.teacherId || a.lesson.teacherId === b.lesson.teacherId)
          ) {
            continue;
          }
          // Skip if room capacity allows seamless swap (only warn if combined active >= cap + 1 would occur during overlap)
          const hasFreeCapacity = cap >= 2 && roomEntries.filter((e) => e.startMin < b.endMin && e.endMin > a.startMin).length <= cap;
          if (hasFreeCapacity) continue;

          conflicts.push({
            id: `gap:${day}:${roomId}:${a.lesson.id}:${b.lesson.id}`,
            type: 'room_tight_gap',
            severity: 'warning',
            day,
            roomId,
            startMin: a.endMin,
            endMin: b.startMin,
            message: `${room.shortName} 교체 여유 부족 (${gap}분)`,
            detail: `${day} ${a.lesson.classLabel}(~${a.endStr}) → ${b.lesson.classLabel}(${b.startStr}~) · 정리/이동 시간 부족`,
            lessonIds: [a.lesson.id, b.lesson.id],
          });
        }
      }
    }

    // 2. Teacher overlap check (real clock time) — skip unassigned ('') and homeroom ('__homeroom__')
    //    because each class has a distinct homeroom teacher; different specialist teachers may also
    //    teach the same subject concurrently without conflict.
    const byTeacher = new Map<string, PositionedEntry[]>();
    for (const e of entries) {
      if (!e.lesson.teacherId || e.lesson.teacherId === HOMEROOM_TEACHER_ID) continue;
      if (!byTeacher.has(e.lesson.teacherId)) byTeacher.set(e.lesson.teacherId, []);
      byTeacher.get(e.lesson.teacherId)!.push(e);
    }
    for (const [teacherId, tEntries] of byTeacher) {
      const sorted = [...tEntries].sort((a, b) => a.startMin - b.startMin);
      const tName = teacherMap.get(teacherId)?.name ?? teacherId;
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i];
          const b = sorted[j];
          if (b.startMin >= a.endMin) break;
          const ovStart = Math.max(a.startMin, b.startMin);
          const ovEnd = Math.min(a.endMin, b.endMin);
          conflicts.push({
            id: `teacher:${day}:${teacherId}:${a.lesson.id}:${b.lesson.id}`,
            type: 'teacher_overlap',
            severity: 'error',
            day,
            teacherId,
            startMin: ovStart,
            endMin: ovEnd,
            message: `${tName} 교사 시간 중복`,
            detail: `${day} ${formatMinutes(ovStart)}~${formatMinutes(ovEnd)} · ${a.lesson.classLabel}(${a.startStr}~${a.endStr}) / ${b.lesson.classLabel}(${b.startStr}~${b.endStr})`,
            lessonIds: [a.lesson.id, b.lesson.id],
          });
        }
      }
    }

    // 3. Class overlap check (exact numbered classes only; skip flexible pools like '3-스강'/'4-스강')
    const byClass = new Map<string, PositionedEntry[]>();
    for (const e of entries) {
      if (isFlexibleClassLabel(e.lesson.classLabel)) continue;
      const key = e.lesson.classLabel.trim();
      if (!byClass.has(key)) byClass.set(key, []);
      byClass.get(key)!.push(e);
    }
    for (const [classLabel, cEntries] of byClass) {
      const sorted = [...cEntries].sort((a, b) => a.startMin - b.startMin);
      for (let i = 0; i < sorted.length; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const a = sorted[i];
          const b = sorted[j];
          if (b.startMin >= a.endMin) break;
          const ovStart = Math.max(a.startMin, b.startMin);
          const ovEnd = Math.min(a.endMin, b.endMin);
          const tA = formatTeacherName(a.lesson.teacherId, teacherMap);
          const tB = formatTeacherName(b.lesson.teacherId, teacherMap);
          const roomA = formatRoomName(a.lesson.roomId, roomMap);
          const roomB = formatRoomName(b.lesson.roomId, roomMap);
          conflicts.push({
            id: `class:${day}:${classLabel}:${a.lesson.id}:${b.lesson.id}`,
            type: 'class_overlap',
            severity: 'error',
            day,
            classLabel,
            startMin: ovStart,
            endMin: ovEnd,
            message: `${classLabel}반 동일 시간 중복 배정 불가`,
            detail: `${day} ${formatMinutes(ovStart)}~${formatMinutes(ovEnd)} · ${roomA}(${tA}) / ${roomB}(${tB}) — 이미 다른 특별실에 배정됨`,
            lessonIds: [a.lesson.id, b.lesson.id],
          });
        }
      }
    }
  }

  // Sort: errors first, then by day order, then by time
  const dayRank = new Map(DAYS.map((d, i) => [d, i]));
  conflicts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    const typeOrder: Record<Conflict['type'], number> = {
      lunch_overlap: 0,
      room_overflow: 1,
      teacher_overlap: 2,
      class_overlap: 3,
      period_out_of_bounds: 4,
      room_tight_gap: 5,
      room_unassigned: 6,
      class_out_of_range: 6,
    };
    if (typeOrder[a.type] !== typeOrder[b.type]) return typeOrder[a.type] - typeOrder[b.type];
    const da = dayRank.get(a.day) ?? 0;
    const db = dayRank.get(b.day) ?? 0;
    if (da !== db) return da - db;
    return (a.startMin ?? 9999) - (b.startMin ?? 9999);
  });

  return conflicts;
}

export interface RoomAvailability {
  room: SpecialRoom;
  status: 'available' | 'partial' | 'tight-gap' | 'full';
  peakUsed: number;
  capacity: number;
  overlapping: Array<{
    lesson: Lesson;
    teacherName: string;
    startStr: string;
    endStr: string;
  }>;
  tightGapLessons: Array<{
    lesson: Lesson;
    gapMin: number;
    startStr: string;
    endStr: string;
  }>;
}

export function getRoomAvailability(
  state: TimetableState,
  day: DayOfWeek,
  grade: GradeNumber,
  period: number,
  excludeLessonId?: string,
  ignoreTeacherIdForGap?: string,
  ignoreClassLabelForGap?: string,
): RoomAvailability[] {
  const targetIv = getLessonInterval({ day, grade, period }, state.schedules);
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));

  return state.rooms.map((room) => {
    if (targetIv.missingTime) {
      return {
        room,
        status: 'available',
        peakUsed: 0,
        capacity: room.capacity,
        overlapping: [],
        tightGapLessons: [],
      };
    }

    const sameRoom = state.lessons.filter(
      (l) => l.id !== excludeLessonId && l.day === day && l.roomId === room.id,
    );

    const overlapping: RoomAvailability['overlapping'] = [];
    const tightGapLessons: RoomAvailability['tightGapLessons'] = [];

    const activeIntervals: Array<{ startMin: number; endMin: number }> = [];

    for (const l of sameRoom) {
      const iv = getLessonInterval(l, state.schedules);
      if (iv.missingTime) continue;
      if (iv.startMin < targetIv.endMin && iv.endMin > targetIv.startMin) {
        overlapping.push({
          lesson: l,
          teacherName: formatTeacherName(l.teacherId, teacherMap),
          startStr: iv.startStr,
          endStr: iv.endStr,
        });
        activeIntervals.push({ startMin: iv.startMin, endMin: iv.endMin });
      } else {
        const gapAfter = targetIv.startMin - iv.endMin;
        const gapBefore = iv.startMin - targetIv.endMin;
        const gap = gapAfter >= 0 ? gapAfter : gapBefore;
        if (gap >= 0 && gap < 5) {
          const isSameConsecutive =
            ignoreClassLabelForGap &&
            l.classLabel === ignoreClassLabelForGap &&
            (!ignoreTeacherIdForGap || !l.teacherId || l.teacherId === ignoreTeacherIdForGap);
          if (!isSameConsecutive) {
            tightGapLessons.push({
              lesson: l,
              gapMin: gap,
              startStr: iv.startStr,
              endStr: iv.endStr,
            });
          }
        }
      }
    }

    // Compute peak concurrent count within [targetIv.startMin, targetIv.endMin)
    let peakUsed = 0;
    const pts = Array.from(
      new Set([
        targetIv.startMin,
        targetIv.endMin,
        ...activeIntervals.flatMap((x) => [
          Math.max(x.startMin, targetIv.startMin),
          Math.min(x.endMin, targetIv.endMin),
        ]),
      ]),
    ).sort((a, b) => a - b);

    for (let i = 0; i < pts.length - 1; i++) {
      const s = pts[i];
      const t = pts[i + 1];
      if (t <= s) continue;
      const cnt = activeIntervals.filter((x) => x.startMin < t && x.endMin > s).length;
      if (cnt > peakUsed) peakUsed = cnt;
    }

    let status: RoomAvailability['status'] = 'available';
    if (peakUsed >= room.capacity) {
      status = 'full';
    } else if (peakUsed > 0) {
      status = 'partial';
    } else if (tightGapLessons.length > 0 && room.capacity === 1) {
      status = 'tight-gap';
    }

    return {
      room,
      status,
      peakUsed,
      capacity: room.capacity,
      overlapping,
      tightGapLessons,
    };
  });
}

export function buildLessonConflictMap(conflicts: Conflict[]): Map<string, Conflict[]> {
  const map = new Map<string, Conflict[]>();
  for (const c of conflicts) {
    for (const id of c.lessonIds) {
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(c);
    }
  }
  return map;
}

/**
 * Simulate applying deleteIds + upserts to baseState and return conflicts
 * touching any upserted lesson (errors and room_tight_gap warnings).
 */
export function validatePeriodBatch(
  baseState: TimetableState,
  upserts: Lesson[],
  deleteIds: string[],
  targetBlock?: TimeBlock,
): Conflict[] {
  const deleteSet = new Set(deleteIds);
  const byId = new Map<string, Lesson>();
  for (const l of baseState.lessons) {
    if (!deleteSet.has(l.id)) byId.set(l.id, l);
  }
  for (const l of upserts) {
    byId.set(l.id, l);
  }
  const simState: TimetableState = { ...baseState, lessons: Array.from(byId.values()) };
  const allConflicts = detectConflicts(simState);
  const upsertIds = new Set(upserts.map((l) => l.id));

  const filtered = allConflicts.filter((c) => {
    if (c.type === 'room_unassigned' || c.type === 'class_out_of_range') return false;
    return c.lessonIds.some((id) => upsertIds.has(id));
  });

  if (targetBlock) {
    const lunchConflictIds = new Set(
      filtered.filter((c) => c.type === 'lunch_overlap').flatMap((c) => c.lessonIds),
    );
    for (const u of upserts) {
      if (
        u.period === targetBlock.period &&
        targetBlock.lunchGrades.includes(u.grade) &&
        !lunchConflictIds.has(u.id)
      ) {
        const sched = baseState.schedules[u.grade];
        const lunchRange = sched?.lunch ? `${sched.lunch.start}~${sched.lunch.end}` : '점심시간';
        filtered.unshift({
          id: `lunch-block:${u.id}`,
          type: 'lunch_overlap',
          severity: 'error',
          day: u.day,
          teacherId: u.teacherId,
          classLabel: u.classLabel,
          message: `${u.grade}학년 점심시간 겹침 불가`,
          detail: `${u.grade}학년 점심시간(${lunchRange})이 선택한 시간대(${targetBlock.rangeLabel})와 겹쳐 배정할 수 없습니다.`,
          lessonIds: [u.id],
        });
        lunchConflictIds.add(u.id);
      }
    }
  }

  return filtered;
}

export interface PlacementCheckResult {
  ok: boolean;
  blocking: Conflict[];
  warnings: Conflict[];
}

export function checkLessonPlacement(
  state: TimetableState,
  candidates: Lesson[],
  excludeIds: string[] = [],
  targetBlock?: TimeBlock,
): PlacementCheckResult {
  const conflicts = validatePeriodBatch(state, candidates, excludeIds, targetBlock);
  const blocking = conflicts.filter((c) => c.severity === 'error');
  const warnings = conflicts.filter((c) => c.severity === 'warning');
  return {
    ok: blocking.length === 0,
    blocking,
    warnings,
  };
}

export interface BusyClassInfo {
  lesson: Lesson;
  roomName: string;
  teacherName: string;
  startStr: string;
  endStr: string;
}

export function getBusyClassesAtTime(
  state: TimetableState,
  day: DayOfWeek,
  grade: GradeNumber,
  period: number,
  excludeLessonIds: string[] = [],
): Map<string, BusyClassInfo> {
  const result = new Map<string, BusyClassInfo>();
  const targetIv = getLessonInterval({ day, grade, period }, state.schedules);
  if (targetIv.missingTime) return result;

  const excludeSet = new Set(excludeLessonIds);
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));

  for (const l of state.lessons) {
    if (l.day !== day || excludeSet.has(l.id)) continue;
    if (isFlexibleClassLabel(l.classLabel)) continue;
    const iv = getLessonInterval(l, state.schedules);
    if (iv.missingTime) continue;
    if (iv.startMin < targetIv.endMin && iv.endMin > targetIv.startMin) {
      const key = l.classLabel.trim();
      if (!result.has(key)) {
        result.set(key, {
          lesson: l,
          roomName: formatRoomName(l.roomId, roomMap),
          teacherName: formatTeacherName(l.teacherId, teacherMap),
          startStr: iv.startStr,
          endStr: iv.endStr,
        });
      }
    }
  }

  return result;
}

/**
 * Deterministically assign unassigned lessons at (day, period) to matching
 * special rooms that still have non-overlapping real-clock capacity.
 * Returns only the updated lessons whose roomId changed from null to a room.
 */
export function computePeriodAutoFill(
  state: TimetableState,
  day: DayOfWeek,
  period: number,
): Lesson[] {
  const workingLessons = state.lessons.map((l) => ({ ...l }));
  const workingState: TimetableState = { ...state, lessons: workingLessons };

  const targets = workingLessons
    .filter((l) => l.day === day && l.period === period && l.roomId === null)
    .sort((a, b) => {
      if (a.subject !== b.subject) return a.subject === 'science' ? -1 : 1;
      const ivA = getLessonInterval(a, state.schedules);
      const ivB = getLessonInterval(b, state.schedules);
      if (ivA.startMin !== ivB.startMin) return ivA.startMin - ivB.startMin;
      return a.teacherId.localeCompare(b.teacherId);
    });

  const updated: Lesson[] = [];
  for (const lesson of targets) {
    const availabilities = getRoomAvailability(
      workingState,
      lesson.day,
      lesson.grade,
      lesson.period,
      lesson.id,
      lesson.teacherId,
      lesson.classLabel,
    ).filter((a) => a.room.category === lesson.subject && a.status !== 'full');

    if (availabilities.length === 0) continue;

    availabilities.sort((x, y) => {
      const rank = (s: string) => (s === 'available' ? 3 : s === 'partial' ? 2 : 1);
      const diff = rank(y.status) - rank(x.status);
      if (diff !== 0) return diff;
      if (x.peakUsed !== y.peakUsed) return x.peakUsed - y.peakUsed;
      return x.room.id.localeCompare(y.room.id);
    });

    const chosen = availabilities[0].room.id;
    lesson.roomId = chosen;
    updated.push({ ...lesson });
  }

  return updated;
}

/**
 * Determine which real-time block ID a lesson belongs to.
 * Period 4 splits cleanly into pre-lunch ('b4-pre': 1·5·6학년) and post-lunch ('b4-post': 2·3·4학년).
 */
export function getLessonTimeBlockId(
  lesson: Pick<Lesson, 'grade' | 'period'>,
  schedules: Record<GradeNumber, GradeSchedule>,
): string {
  const sched = schedules[lesson.grade];
  if (lesson.period === 4 && sched) {
    return lesson.period <= sched.lunchAfterPeriod ? 'b4-pre' : 'b4-post';
  }
  return `b${lesson.period}`;
}

/**
 * Build chronological real-clock time blocks across all grades, separating
 * period 4 into pre-lunch (1·5·6학년 수업 / 2·3·4학년 점심) and
 * post-lunch (2·3·4학년 수업 / 1·5·6학년 점심).
 */
export function buildRealTimeBlocks(
  schedules: Record<GradeNumber, GradeSchedule>,
): TimeBlock[] {
  const blocks: TimeBlock[] = [];

  for (const p of PERIODS) {
    if (p === 4) {
      const preGrades = GRADES.filter((g) => {
        const s = schedules[g];
        return s?.periods[4] && 4 <= s.lunchAfterPeriod;
      });
      const postGrades = GRADES.filter((g) => {
        const s = schedules[g];
        return s?.periods[4] && 4 > s.lunchAfterPeriod;
      });

      const preStarts = preGrades.map((g) => parseTimeToMinutes(schedules[g].periods[4]!.start));
      const preEnds = preGrades.map((g) => parseTimeToMinutes(schedules[g].periods[4]!.end));
      const preRange =
        preGrades.length > 0
          ? `${formatMinutes(Math.min(...preStarts))}~${formatMinutes(Math.max(...preEnds))}`
          : '11:20~12:10';

      const postStarts = postGrades.map((g) => parseTimeToMinutes(schedules[g].periods[4]!.start));
      const postEnds = postGrades.map((g) => parseTimeToMinutes(schedules[g].periods[4]!.end));
      const postRange =
        postGrades.length > 0
          ? `${formatMinutes(Math.min(...postStarts))}~${formatMinutes(Math.max(...postEnds))}`
          : '12:10~13:00';

      blocks.push({
        id: 'b4-pre',
        period: 4,
        slotKind: 'preLunch',
        rangeLabel: preRange,
        shortNote: postGrades.length > 0 ? `${postGrades.join('·')} 점심` : undefined,
        activeGrades: preGrades,
        lunchGrades: postGrades,
      });

      blocks.push({
        id: 'b4-post',
        period: 4,
        slotKind: 'postLunch',
        rangeLabel: postRange,
        shortNote: preGrades.length > 0 ? `${preGrades.join('·')} 점심` : undefined,
        activeGrades: postGrades,
        lunchGrades: preGrades,
      });
      continue;
    }

    const activeGrades = GRADES.filter((g) => Boolean(schedules[g]?.periods[p]));
    const starts = activeGrades.map((g) => parseTimeToMinutes(schedules[g].periods[p]!.start));
    const ends = activeGrades.map((g) => parseTimeToMinutes(schedules[g].periods[p]!.end));
    const rangeLabel =
      activeGrades.length > 0
        ? `${formatMinutes(Math.min(...starts))}~${formatMinutes(Math.max(...ends))}`
        : '-';

    blocks.push({
      id: `b${p}`,
      period: p,
      slotKind: 'regular',
      rangeLabel,
      activeGrades,
      lunchGrades: [],
    });
  }

  return blocks;
}

/**
 * Deterministically assign unassigned lessons belonging to (day, block) to matching
 * special rooms that still have non-overlapping real-clock capacity.
 */
export function computeBlockAutoFill(
  state: TimetableState,
  day: DayOfWeek,
  block: TimeBlock,
): Lesson[] {
  const workingLessons = state.lessons.map((l) => ({ ...l }));
  const workingState: TimetableState = { ...state, lessons: workingLessons };

  const targets = workingLessons
    .filter(
      (l) =>
        l.day === day &&
        l.roomId === null &&
        getLessonTimeBlockId(l, state.schedules) === block.id,
    )
    .sort((a, b) => {
      if (a.subject !== b.subject) return a.subject === 'science' ? -1 : 1;
      const ivA = getLessonInterval(a, state.schedules);
      const ivB = getLessonInterval(b, state.schedules);
      if (ivA.startMin !== ivB.startMin) return ivA.startMin - ivB.startMin;
      return a.teacherId.localeCompare(b.teacherId);
    });

  const updated: Lesson[] = [];
  for (const lesson of targets) {
    const availabilities = getRoomAvailability(
      workingState,
      lesson.day,
      lesson.grade,
      lesson.period,
      lesson.id,
      lesson.teacherId,
      lesson.classLabel,
    ).filter((a) => a.room.category === lesson.subject && a.status !== 'full');

    if (availabilities.length === 0) continue;

    availabilities.sort((x, y) => {
      const rank = (s: string) => (s === 'available' ? 3 : s === 'partial' ? 2 : 1);
      const diff = rank(y.status) - rank(x.status);
      if (diff !== 0) return diff;
      if (x.peakUsed !== y.peakUsed) return x.peakUsed - y.peakUsed;
      return x.room.id.localeCompare(y.room.id);
    });

    const chosen = availabilities[0].room.id;
    lesson.roomId = chosen;
    updated.push({ ...lesson });
  }

  return updated;
}
