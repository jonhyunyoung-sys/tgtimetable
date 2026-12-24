import { Lesson, TimetableAction, TimetableState } from './types.ts';
import { autoAssignRooms } from './seed2026.ts';

export function applyAction(
  state: TimetableState,
  action: TimetableAction,
): TimetableState {
  const now = new Date().toISOString();

  switch (action.type) {
    case 'UPSERT_LESSON': {
      const idx = state.lessons.findIndex((l) => l.id === action.lesson.id);
      const lessons = [...state.lessons];
      if (idx >= 0) {
        lessons[idx] = action.lesson;
      } else {
        lessons.push(action.lesson);
      }
      return { ...state, lessons, updatedAt: now };
    }

    case 'UPSERT_LESSONS_BATCH': {
      const byId = new Map(state.lessons.map((l) => [l.id, l]));
      for (const l of action.lessons) {
        byId.set(l.id, l);
      }
      return { ...state, lessons: Array.from(byId.values()), updatedAt: now };
    }

    case 'SYNC_PERIOD_LESSONS': {
      const deleteSet = new Set(action.deleteIds);
      const byId = new Map<string, Lesson>();
      for (const l of state.lessons) {
        if (!deleteSet.has(l.id)) byId.set(l.id, l);
      }
      for (const l of action.upserts) {
        byId.set(l.id, l);
      }
      return { ...state, lessons: Array.from(byId.values()), updatedAt: now };
    }

    case 'DELETE_LESSON': {
      return {
        ...state,
        lessons: state.lessons.filter((l) => l.id !== action.lessonId),
        updatedAt: now,
      };
    }

    case 'MOVE_OR_SWAP_LESSON': {
      const src = state.lessons.find((l) => l.id === action.sourceLessonId);
      if (!src) return state;

      const occupant = state.lessons.find(
        (l) =>
          l.id !== src.id &&
          l.teacherId === action.targetTeacherId &&
          l.day === action.targetDay &&
          l.period === action.targetPeriod,
      );

      const targetTeacher = state.teachers.find((t) => t.id === action.targetTeacherId);

      const lessons = state.lessons.map((l) => {
        if (l.id === src.id) {
          return {
            ...l,
            teacherId: action.targetTeacherId,
            day: action.targetDay,
            period: action.targetPeriod,
            subject: targetTeacher ? targetTeacher.subject : l.subject,
          };
        }
        if (occupant && l.id === occupant.id) {
          return {
            ...l,
            teacherId: src.teacherId,
            day: src.day,
            period: src.period,
            subject: state.teachers.find((t) => t.id === src.teacherId)?.subject ?? l.subject,
          };
        }
        return l;
      });

      return { ...state, lessons, updatedAt: now };
    }

    case 'ASSIGN_ROOM': {
      return {
        ...state,
        lessons: state.lessons.map((l) =>
          l.id === action.lessonId ? { ...l, roomId: action.roomId } : l,
        ),
        updatedAt: now,
      };
    }

    case 'ASSIGN_TEACHER_BULK': {
      const idSet = new Set(action.lessonIds);
      return {
        ...state,
        lessons: state.lessons.map((l) =>
          idSet.has(l.id) ? { ...l, teacherId: action.teacherId } : l,
        ),
        updatedAt: now,
      };
    }

    case 'AUTO_ASSIGN_ROOMS': {
      return autoAssignRooms(state, action.onlyUnassigned ?? true);
    }

    case 'CLEAR_ALL_ROOMS': {
      return {
        ...state,
        lessons: state.lessons.map((l) => ({ ...l, roomId: null })),
        updatedAt: now,
      };
    }

    case 'UPSERT_TEACHER': {
      const exists = state.teachers.some((t) => t.id === action.teacher.id);
      const teachers = exists
        ? state.teachers.map((t) => (t.id === action.teacher.id ? action.teacher : t))
        : [...state.teachers, action.teacher];
      const lessons = state.lessons.map((l) =>
        l.teacherId === action.teacher.id ? { ...l, subject: action.teacher.subject } : l,
      );
      return { ...state, teachers, lessons, updatedAt: now };
    }

    case 'DELETE_TEACHER': {
      return {
        ...state,
        teachers: state.teachers.filter((t) => t.id !== action.teacherId),
        lessons: state.lessons.map((l) =>
          l.teacherId === action.teacherId ? { ...l, teacherId: '' } : l,
        ),
        updatedAt: now,
      };
    }

    case 'UPSERT_ROOM': {
      const exists = state.rooms.some((r) => r.id === action.room.id);
      const rooms = exists
        ? state.rooms.map((r) => (r.id === action.room.id ? action.room : r))
        : [...state.rooms, action.room];
      return { ...state, rooms, updatedAt: now };
    }

    case 'DELETE_ROOM': {
      return {
        ...state,
        rooms: state.rooms.filter((r) => r.id !== action.roomId),
        lessons: state.lessons.map((l) =>
          l.roomId === action.roomId ? { ...l, roomId: null } : l,
        ),
        updatedAt: now,
      };
    }

    case 'UPDATE_GRADE_SCHEDULE': {
      return {
        ...state,
        schedules: {
          ...state.schedules,
          [action.schedule.grade]: action.schedule,
        },
        updatedAt: now,
      };
    }

    case 'SET_GRADE_CLASS_COUNT': {
      const target = state.schedules[action.grade];
      if (!target) return state;
      const classCount = Math.min(20, Math.max(1, Math.round(action.classCount)));
      return {
        ...state,
        schedules: {
          ...state.schedules,
          [action.grade]: {
            ...target,
            classCount,
          },
        },
        updatedAt: now,
      };
    }

    case 'PRUNE_EXCESS_CLASS_LESSONS': {
      const target = state.schedules[action.grade];
      if (!target) return state;
      const maxClass = target.classCount;
      const lessons = state.lessons.filter((l) => {
        if (l.grade !== action.grade) return true;
        const m = l.classLabel.trim().match(/^(\d+)-(\d+)$/);
        if (!m) return true; // preserve flexible labels like 3-스강, 4-스강
        return parseInt(m[2], 10) <= maxClass;
      });
      return { ...state, lessons, updatedAt: now };
    }

    case 'UPDATE_TITLE': {
      return {
        ...state,
        title: action.title,
        year: action.year ?? state.year,
        updatedAt: now,
      };
    }

    case 'ADD_MEMO': {
      return {
        ...state,
        memos: [action.memo, ...state.memos],
        updatedAt: now,
      };
    }

    case 'TOGGLE_MEMO_RESOLVED': {
      return {
        ...state,
        memos: state.memos.map((m) =>
          m.id === action.memoId ? { ...m, resolved: !m.resolved } : m,
        ),
        updatedAt: now,
      };
    }

    case 'DELETE_MEMO': {
      return {
        ...state,
        memos: state.memos.filter((m) => m.id !== action.memoId),
        updatedAt: now,
      };
    }

    case 'REPLACE_STATE': {
      return {
        ...action.state,
        updatedAt: now,
      };
    }

    default:
      return state;
  }
}
