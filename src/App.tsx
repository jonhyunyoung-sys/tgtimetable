import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CalendarRange,
  FileText,
  GraduationCap,
  LayoutGrid,
  Loader2,
  Menu,
  Settings,
  Table2,
  Users,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import {
  Collaborator,
  Conflict,
  DayOfWeek,
  GRADES,
  GradeNumber,
  Lesson,
  MemoTag,
  SubjectType,
} from '../shared/types.ts';
import { detectConflicts } from '../shared/conflicts.ts';
import { create2026AssignedState } from '../shared/seed2026.ts';
import { useCollabTimetable } from './hooks/useCollabTimetable.ts';
import { IdentityModal } from './components/IdentityModal.tsx';
import { LessonEditorDraft, LessonEditorModal } from './components/LessonEditorModal.tsx';
import { TimelineView } from './components/TimelineView.tsx';
import { RoomWeeklyView } from './components/RoomWeeklyView.tsx';
import { TeacherGridView } from './components/TeacherGridView.tsx';
import { ClassAuditView } from './components/ClassAuditView.tsx';
import { CollabSidebar } from './components/CollabSidebar.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { PrintSheet } from './components/PrintSheet.tsx';
import { ClassCountModal } from './components/ClassCountModal.tsx';
import { Plan2027BuilderModal } from './components/Plan2027BuilderModal.tsx';
import { TeacherBulkAssignModal } from './components/TeacherBulkAssignModal.tsx';
import { HmlExportModal } from './components/HmlExportModal.tsx';

type ActiveTab = 'timeline' | 'rooms' | 'teachers' | 'classes' | 'settings';

const STORAGE_KEY = 'tgtimetable_user_v1';

function loadSavedUser(): Collaborator | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Collaborator;
    if (parsed && parsed.id && parsed.name) return parsed;
  } catch {
    // ignore storage errors
  }
  return null;
}

export function App() {
  const [user, setUser] = useState<Collaborator | null>(() => loadSavedUser());
  const [showIdentityModal, setShowIdentityModal] = useState<boolean>(() => !loadSavedUser());
  const [tab, setTab] = useState<ActiveTab>('rooms');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('화');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [editorDraft, setEditorDraft] = useState<LessonEditorDraft | null>(null);
  const [showClassCountModal, setShowClassCountModal] = useState<boolean>(false);
  const [show2027Builder, setShow2027Builder] = useState<boolean>(false);
  const [showTeacherAssign, setShowTeacherAssign] = useState<boolean>(false);
  const [showHmlExport, setShowHmlExport] = useState<boolean>(false);

  const boardId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('board') || 'main';
  }, []);

  const collab = useCollabTimetable(boardId, user);
  const { state } = collab;

  const conflicts = useMemo(() => (state ? detectConflicts(state) : []), [state]);
  const errorCount = conflicts.filter((c) => c.severity === 'error').length;
  const warnCount = conflicts.filter((c) => c.severity === 'warning').length;
  const unresolvedMemoCount = state ? state.memos.filter((m) => !m.resolved).length : 0;

  // Deduplicate active collaborators (show self + connected peers)
  const uniquePresences = useMemo(() => {
    const byId = new Map<string, (typeof collab.presences)[number]>();
    for (const p of collab.presences) {
      if (p.name === '접속 중') continue;
      byId.set(p.id, p);
    }
    return Array.from(byId.values());
  }, [collab.presences]);

  useEffect(() => {
    if (!editorDraft) {
      collab.setFocus({ view: tab });
    }
  }, [tab, editorDraft, collab.setFocus]);

  const handleSaveUser = (next: Collaborator) => {
    setUser(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    setShowIdentityModal(false);
  };

  const handleOpenEditor = (draft: LessonEditorDraft) => {
    setEditorDraft(draft);
    collab.setFocus({
      view: tab,
      teacherId: draft.existingLesson?.teacherId ?? draft.teacherId,
      day: draft.existingLesson?.day ?? draft.day,
      period: draft.existingLesson?.period ?? draft.period,
      lessonId: draft.existingLesson?.id,
    });
  };

  const handleSaveLessons = (lessons: Lesson[], summary: string) => {
    if (lessons.length === 1) {
      collab.dispatch({ type: 'UPSERT_LESSON', lesson: lessons[0] }, summary);
    } else {
      collab.dispatch({ type: 'UPSERT_LESSONS_BATCH', lessons }, summary);
    }
    setEditorDraft(null);
  };

  const handleDeleteLesson = (lessonId: string, summary: string) => {
    collab.dispatch({ type: 'DELETE_LESSON', lessonId }, summary);
    setEditorDraft(null);
  };

  const handleJumpToConflict = (c: Conflict) => {
    setSelectedDay(c.day);
    if (c.type === 'room_overflow' || c.type === 'room_tight_gap') {
      setTab('timeline');
    } else if (c.lessonIds[0] && state) {
      const lesson = state.lessons.find((l) => l.id === c.lessonIds[0]);
      if (lesson) handleOpenEditor({ existingLesson: lesson });
    }
  };

  const handleAddMemo = (tag: MemoTag, text: string) => {
    collab.dispatch(
      {
        type: 'ADD_MEMO',
        memo: {
          id: `m_${Date.now().toString(36)}`,
          authorName: user?.name ?? '협업자',
          authorColor: user?.color ?? '#6366F1',
          tag,
          text,
          createdAt: new Date().toISOString(),
          resolved: false,
        },
      },
      `메모 등록 (${tag})`,
    );
  };

  const handleAutoAssign = () => {
    collab.dispatch({ type: 'AUTO_ASSIGN_ROOMS', onlyUnassigned: true }, '미배정 특별실 자동배정');
  };

  const handleSetClassCount = (grade: GradeNumber, classCount: number) => {
    const clamped = Math.min(20, Math.max(1, Math.round(classCount)));
    collab.dispatch(
      { type: 'SET_GRADE_CLASS_COUNT', grade, classCount: clamped },
      `${grade}학년 학급수 ${clamped}반으로 변경`,
    );
  };

  const handlePruneExcessClasses = (grade: GradeNumber) => {
    collab.dispatch(
      { type: 'PRUNE_EXCESS_CLASS_LESSONS', grade },
      `${grade}학년 초과 학급 수업 정리`,
    );
  };

  const totalClasses = state
    ? GRADES.reduce((sum, g) => sum + (state.schedules[g]?.classCount ?? 0), 0)
    : 0;

  if (!state) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50 text-slate-600">
        <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
        <div className="text-sm font-semibold">실시간 시간표를 불러오는 중...</div>
      </div>
    );
  }

  return (
    <>
      <div className="no-print flex h-screen flex-col overflow-hidden bg-slate-50">
        {/* Top Header */}
        <header className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-1.5 shadow-2xs">
          {/* Left: Brand & Nav */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
                <CalendarRange className="h-4 w-4" />
              </div>
              <div className="hidden sm:block">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-sm font-extrabold leading-tight text-slate-900">
                    퇴계초 특별실 시간표
                  </h1>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                    v{collab.version}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">과학·체육 중심 실시간 3인 협업</p>
              </div>
            </div>

            <nav className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
              {([
                ['rooms', '특별실 주간표', Table2],
                ['timeline', '특별실 타임라인', CalendarClock],
                ['teachers', '전담교사 그리드', LayoutGrid],
                ['classes', '학급별 시정표', GraduationCap],
                ['settings', '설정 · 백업', Settings],
              ] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition sm:px-3 ${
                    tab === key
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* Right: Class count quick button, Status, Presence, Conflict pill, Sidebar toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowClassCountModal(true)}
              className="hidden items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:border-slate-400 hover:bg-white sm:inline-flex"
              title="학년별 반 수 조절"
            >
              <Users className="h-3.5 w-3.5 text-slate-500" />
              <span>학급 {totalClasses}반</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHmlExport(true)}
              className="hidden items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 transition hover:border-slate-500 hover:bg-slate-50 sm:inline-flex"
              title="weektable.hml 서식으로 한글(.hml) 시간표 내보내기"
            >
              <FileText className="h-3.5 w-3.5 text-slate-600" />
              <span>한글(.hml)</span>
            </button>

            {/* Conflict summary pill */}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${
                errorCount > 0
                  ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                  : warnCount > 0
                    ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                    : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {errorCount > 0
                ? `충돌 ${errorCount} · 미배정 ${warnCount}`
                : warnCount > 0
                  ? `미배정·주의 ${warnCount}`
                  : '충돌 0'}
            </button>

            {/* Live collaborators */}
            <div className="hidden items-center -space-x-1.5 sm:flex" title="현재 접속 중인 협업자">
              {uniquePresences.map((p) => (
                <div
                  key={p.id}
                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow-2xs"
                  style={{ backgroundColor: p.color }}
                  title={`${p.name} (${p.role})`}
                >
                  {p.name.slice(0, 1)}
                </div>
              ))}
            </div>

            {/* Connection badge */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${
                collab.status === 'connected'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
              title={collab.status === 'connected' ? '실시간 동기화 연결됨' : '재연결 중'}
            >
              {collab.status === 'connected' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span className="hidden xl:inline">
                {collab.status === 'connected' ? `${Math.max(1, uniquePresences.length)}명 접속` : '연결중'}
              </span>
            </span>

            {/* Current user switcher */}
            <button
              type="button"
              onClick={() => setShowIdentityModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: user?.color ?? '#64748B' }}
              />
              <span className="max-w-[80px] truncate">{user?.name ?? '역할 선택'}</span>
            </button>
          </div>
        </header>

        {/* Main Workspace */}
        <div className="relative flex flex-1 overflow-hidden">
          <main className="flex-1 overflow-auto p-2 sm:p-2.5">
            {tab === 'timeline' && (
              <TimelineView
                state={state}
                conflicts={conflicts}
                selectedDay={selectedDay}
                onSelectDay={setSelectedDay}
                onEditLesson={(lesson) => handleOpenEditor({ existingLesson: lesson })}
                onAddAtRoom={(day, roomId, subject: SubjectType) => {
                  handleOpenEditor({
                    teacherId: '',
                    subject,
                    day,
                    roomId,
                    defaultDoubleBlock: subject === 'science',
                  });
                }}
                onMoveLessons={(lessons, summary) =>
                  collab.dispatch({ type: 'UPSERT_LESSONS_BATCH', lessons }, summary)
                }
                onBlockedAction={collab.notifyError}
                onAutoAssign={handleAutoAssign}
              />
            )}

            {tab === 'rooms' && (
              <RoomWeeklyView
                state={state}
                conflicts={conflicts}
                presences={uniquePresences}
                currentUserId={user?.id ?? ''}
                onEditLesson={(lesson) => handleOpenEditor({ existingLesson: lesson })}
                onAddAtRoomPeriod={(day, period, roomId, defaultGrade, block) => {
                  const room = state.rooms.find((r) => r.id === roomId);
                  const subject = room?.category ?? 'science';
                  handleOpenEditor({
                    teacherId: '',
                    subject,
                    day,
                    period,
                    grade: defaultGrade,
                    roomId,
                    defaultDoubleBlock: subject === 'science',
                    targetBlock: block,
                  });
                }}
                onMoveLesson={(lesson, summary) =>
                  collab.dispatch({ type: 'UPSERT_LESSON', lesson }, summary)
                }
                onBlockedAction={collab.notifyError}
                onSyncPeriodLessons={(upserts, deleteIds, summary) =>
                  collab.dispatch({ type: 'SYNC_PERIOD_LESSONS', upserts, deleteIds }, summary)
                }
                onAutoAssign={handleAutoAssign}
                onLoad2026Data={() =>
                  collab.dispatch(
                    { type: 'REPLACE_STATE', state: create2026AssignedState() },
                    '2026 올해 자료(특별실 자동배정) 반영',
                  )
                }
                onOpen2027Builder={() => setShow2027Builder(true)}
                onOpenTeacherAssign={() => setShowTeacherAssign(true)}
              />
            )}

            {tab === 'teachers' && (
              <TeacherGridView
                state={state}
                conflicts={conflicts}
                presences={uniquePresences}
                currentUserId={user?.id ?? ''}
                onClickCell={(teacherId, day, period, existing, defaultDouble) =>
                  handleOpenEditor({
                    existingLesson: existing,
                    teacherId,
                    day,
                    period,
                    defaultDoubleBlock: defaultDouble,
                  })
                }
                onSwapOrMove={(sourceLessonId, targetTeacherId, targetDay, targetPeriod, summary) =>
                  collab.dispatch(
                    {
                      type: 'MOVE_OR_SWAP_LESSON',
                      sourceLessonId,
                      targetTeacherId,
                      targetDay,
                      targetPeriod,
                    },
                    summary,
                  )
                }
                onBlockedAction={collab.notifyError}
                onAutoAssign={handleAutoAssign}
                onAddTeacher={() => setTab('settings')}
                onOpenTeacherAssign={() => setShowTeacherAssign(true)}
              />
            )}

            {tab === 'classes' && (
              <ClassAuditView
                state={state}
                conflicts={conflicts}
                onEditLesson={(lesson) => handleOpenEditor({ existingLesson: lesson })}
                onMoveLessons={(lessons, summary) =>
                  collab.dispatch({ type: 'UPSERT_LESSONS_BATCH', lessons }, summary)
                }
                onBlockedAction={collab.notifyError}
                onSetClassCount={handleSetClassCount}
                onPruneExcessClasses={handlePruneExcessClasses}
              />
            )}

            {tab === 'settings' && (
              <SettingsView
                state={state}
                snapshots={collab.snapshots}
                onDispatch={collab.dispatch}
                onSaveSnapshot={collab.saveSnapshot}
                onLoadSnapshot={collab.loadSnapshot}
                onDeleteSnapshot={collab.deleteSnapshot}
                onPrint={() => window.print()}
                onOpenHmlExport={() => setShowHmlExport(true)}
              />
            )}
          </main>

          {sidebarOpen && (
            <>
              <div
                onClick={() => setSidebarOpen(false)}
                className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[1px]"
                aria-hidden="true"
              />
              <div className="fixed inset-y-0 right-0 z-50 w-[360px] max-w-[94vw] shadow-2xl">
                <CollabSidebar
                  conflicts={conflicts}
                  history={collab.history}
                  memos={state.memos}
                  onJumpToConflict={(c) => {
                    handleJumpToConflict(c);
                    setSidebarOpen(false);
                  }}
                  onUndo={collab.undo}
                  onAddMemo={handleAddMemo}
                  onToggleMemo={(memoId) =>
                    collab.dispatch({ type: 'TOGGLE_MEMO_RESOLVED', memoId }, '메모 상태 변경')
                  }
                  onDeleteMemo={(memoId) =>
                    collab.dispatch({ type: 'DELETE_MEMO', memoId }, '메모 삭제')
                  }
                  onClose={() => setSidebarOpen(false)}
                />
              </div>
            </>
          )}
        </div>

        {/* Floating bottom-right hamburger button for 충돌/이력/메모 drawer */}
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="no-print fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-xl ring-1 ring-white/15 transition hover:scale-[1.03] hover:bg-slate-800 active:scale-[0.98]"
            aria-label="충돌·이력·메모 패널 열기"
            title="충돌 · 변경 이력 · 메모 열기"
          >
            <Menu className="h-4 w-4" />
            <span>충돌·이력·메모</span>
            {errorCount > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-extrabold text-white">
                {errorCount}
              </span>
            ) : warnCount > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10px] font-extrabold text-slate-950">
                {warnCount}
              </span>
            ) : unresolvedMemoCount > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-white/20 px-1.5 text-[10px] font-extrabold text-white">
                {unresolvedMemoCount}
              </span>
            ) : null}
          </button>
        )}

        {/* Realtime toast */}
        {collab.toast && (
          <div
            className={`fixed bottom-4 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-lg ${
              collab.toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
            }`}
          >
            {collab.toast.tone === 'error' && <XCircle className="h-4 w-4 shrink-0" />}
            <span className="truncate sm:whitespace-normal">{collab.toast.text}</span>
            <button type="button" onClick={collab.clearToast} className="shrink-0 opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Print sheet */}
      <PrintSheet state={state} />

      {/* Identity modal */}
      {showIdentityModal && (
        <IdentityModal
          currentUser={user}
          onSelect={handleSaveUser}
          onClose={user ? () => setShowIdentityModal(false) : undefined}
        />
      )}

      {/* Lesson editor modal */}
      {editorDraft && (
        <LessonEditorModal
          state={state}
          draft={editorDraft}
          onSave={handleSaveLessons}
          onDelete={handleDeleteLesson}
          onClose={() => setEditorDraft(null)}
        />
      )}

      {/* Class count modal */}
      {showClassCountModal && (
        <ClassCountModal
          state={state}
          onSetClassCount={handleSetClassCount}
          onPruneExcessClasses={handlePruneExcessClasses}
          onClose={() => setShowClassCountModal(false)}
        />
      )}

      {/* 2027 Class-First Builder Modal */}
      {show2027Builder && (
        <Plan2027BuilderModal
          baseState={state}
          onApply={(nextState, summary) => {
            collab.dispatch({ type: 'REPLACE_STATE', state: nextState }, summary);
            setShow2027Builder(false);
          }}
          onClose={() => setShow2027Builder(false)}
        />
      )}

      {/* Teacher Bulk Assignment Modal */}
      {showTeacherAssign && (
        <TeacherBulkAssignModal
          state={state}
          onApply={(changedLessons, summary) => {
            collab.dispatch({ type: 'UPSERT_LESSONS_BATCH', lessons: changedLessons }, summary);
            setShowTeacherAssign(false);
          }}
          onClose={() => setShowTeacherAssign(false)}
        />
      )}

      {/* Hangul (.hml) Export Modal */}
      {showHmlExport && (
        <HmlExportModal
          state={state}
          initialMode={
            tab === 'teachers' ? 'teachers' : tab === 'classes' ? 'classes' : 'rooms'
          }
          onClose={() => setShowHmlExport(false)}
        />
      )}
    </>
  );
}
