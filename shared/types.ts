export type DayOfWeek = '월' | '화' | '수' | '목' | '금';
export const DAYS: DayOfWeek[] = ['월', '화', '수', '목', '금'];

export type SubjectType = 'science' | 'pe';
export type GradeNumber = 1 | 2 | 3 | 4 | 5 | 6;
export const GRADES: GradeNumber[] = [1, 2, 3, 4, 5, 6];
export const PERIODS = [1, 2, 3, 4, 5, 6] as const;

export interface PeriodTime {
  start: string; // "HH:MM"
  end: string;   // "HH:MM"
}

export interface TimeBlock {
  id: string; // 'b1' | 'b2' | 'b3' | 'b4-pre' | 'b4-post' | 'b5' | 'b6'
  period: number;
  slotKind: 'regular' | 'preLunch' | 'postLunch';
  rangeLabel: string; // e.g. '09:00~09:40', '11:20~12:10', '12:10~13:00'
  shortNote?: string; // e.g. '2·3·4 점심', '1·5·6 점심'
  activeGrades: GradeNumber[];
  lunchGrades: GradeNumber[];
}

export interface GradeSchedule {
  grade: GradeNumber;
  classCount: number;
  lunchAfterPeriod: number; // e.g., 3 means lunch is between 3교시 and 4교시
  lunch: PeriodTime;
  maxPeriods: Record<DayOfWeek, number>;
  periods: Partial<Record<number, PeriodTime>>;
}

export interface SpecialRoom {
  id: string;
  name: string;
  shortName: string;
  category: SubjectType;
  floor: string;
  capacity: number; // concurrent classes allowed
  color: string;
}

export interface Teacher {
  id: string;
  name: string;
  subject: SubjectType;
  targetHours: number;
  note?: string;
}

export type RoomId = string | 'classroom' | null;

/** Special teacherId sentinel representing each class's own homeroom teacher (담임교사). */
export const HOMEROOM_TEACHER_ID = '__homeroom__';

export interface Lesson {
  id: string;
  /** '' = 교사 미정, HOMEROOM_TEACHER_ID = 각 반 담임교사, other string = 전담교사/강사 ID */
  teacherId: string;
  day: DayOfWeek;
  period: number;
  grade: GradeNumber;
  classLabel: string; // e.g. "4-8", "4-스강"
  subject: SubjectType;
  roomId: RoomId;
  note?: string;
}

export type MemoTag = '과학실' | '체육관' | '시정표' | '전체';

export interface MemoItem {
  id: string;
  authorName: string;
  authorColor: string;
  tag: MemoTag;
  text: string;
  createdAt: string;
  resolved: boolean;
}

export interface TimetableState {
  title: string;
  year: number;
  updatedAt: string;
  schedules: Record<GradeNumber, GradeSchedule>;
  rooms: SpecialRoom[];
  teachers: Teacher[];
  lessons: Lesson[];
  memos: MemoItem[];
}

export type ConflictType =
  | 'lunch_overlap'
  | 'room_overflow'
  | 'room_tight_gap'
  | 'teacher_overlap'
  | 'class_overlap'
  | 'period_out_of_bounds'
  | 'room_unassigned'
  | 'class_out_of_range';

export type ConflictSeverity = 'error' | 'warning';

export interface Conflict {
  id: string;
  type: ConflictType;
  severity: ConflictSeverity;
  day: DayOfWeek;
  roomId?: string;
  teacherId?: string;
  classLabel?: string;
  startMin?: number;
  endMin?: number;
  message: string;
  detail: string;
  lessonIds: string[];
}

export interface Collaborator {
  id: string;
  name: string;
  role: string;
  color: string;
}

export interface FocusTarget {
  view: 'timeline' | 'rooms' | 'teachers' | 'classes' | 'settings';
  teacherId?: string;
  day?: DayOfWeek;
  period?: number;
  roomId?: string;
  lessonId?: string;
  label?: string;
}

export interface PresenceState extends Collaborator {
  focus: FocusTarget | null;
  connectedAt: string;
  lastSeenAt: string;
}

export interface HistoryEntry {
  id: string;
  version: number;
  actorName: string;
  actorColor: string;
  summary: string;
  createdAt: string;
  canUndo: boolean;
}

export interface SnapshotSummary {
  id: string;
  name: string;
  actorName: string;
  createdAt: string;
  lessonCount: number;
  conflictCount: number;
}

export type TimetableAction =
  | { type: 'UPSERT_LESSON'; lesson: Lesson }
  | { type: 'UPSERT_LESSONS_BATCH'; lessons: Lesson[] }
  | { type: 'SYNC_PERIOD_LESSONS'; upserts: Lesson[]; deleteIds: string[] }
  | { type: 'DELETE_LESSON'; lessonId: string }
  | {
      type: 'MOVE_OR_SWAP_LESSON';
      sourceLessonId: string;
      targetTeacherId: string;
      targetDay: DayOfWeek;
      targetPeriod: number;
    }
  | { type: 'ASSIGN_ROOM'; lessonId: string; roomId: RoomId }
  | { type: 'ASSIGN_TEACHER_BULK'; lessonIds: string[]; teacherId: string }
  | { type: 'AUTO_ASSIGN_ROOMS'; onlyUnassigned?: boolean }
  | { type: 'CLEAR_ALL_ROOMS' }
  | { type: 'UPSERT_TEACHER'; teacher: Teacher }
  | { type: 'DELETE_TEACHER'; teacherId: string }
  | { type: 'UPSERT_ROOM'; room: SpecialRoom }
  | { type: 'DELETE_ROOM'; roomId: string }
  | { type: 'UPDATE_GRADE_SCHEDULE'; schedule: GradeSchedule }
  | { type: 'SET_GRADE_CLASS_COUNT'; grade: GradeNumber; classCount: number }
  | { type: 'PRUNE_EXCESS_CLASS_LESSONS'; grade: GradeNumber }
  | { type: 'UPDATE_TITLE'; title: string; year?: number }
  | { type: 'ADD_MEMO'; memo: MemoItem }
  | { type: 'TOGGLE_MEMO_RESOLVED'; memoId: string }
  | { type: 'DELETE_MEMO'; memoId: string }
  | { type: 'REPLACE_STATE'; state: TimetableState };

export interface RoomInitPayload {
  state: TimetableState;
  version: number;
  history: HistoryEntry[];
  snapshots: SnapshotSummary[];
  presences: PresenceState[];
}

export type ClientMessage =
  | { type: 'join'; user: Collaborator }
  | { type: 'focus'; focus: FocusTarget | null }
  | { type: 'mutate'; action: TimetableAction; summary: string; actor: Collaborator }
  | { type: 'undo'; historyId: string; actor: Collaborator }
  | { type: 'snapshot_save'; name: string; actor: Collaborator }
  | { type: 'snapshot_load'; snapshotId: string; actor: Collaborator }
  | { type: 'snapshot_delete'; snapshotId: string }
  | { type: 'ping' };

export type ServerMessage =
  | ({ type: 'init' } & RoomInitPayload)
  | {
      type: 'state_update';
      state: TimetableState;
      version: number;
      history: HistoryEntry[];
      snapshots?: SnapshotSummary[];
      actorName?: string;
      summary?: string;
    }
  | { type: 'snapshots_update'; snapshots: SnapshotSummary[] }
  | { type: 'presence_update'; presences: PresenceState[] }
  | { type: 'error'; message: string }
  | { type: 'pong' };
