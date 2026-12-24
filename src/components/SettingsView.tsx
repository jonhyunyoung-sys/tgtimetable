import { useRef, useState } from 'react';
import {
  Archive,
  Download,
  FileText,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DAYS,
  GRADES,
  GradeNumber,
  GradeSchedule,
  PERIODS,
  SnapshotSummary,
  SpecialRoom,
  SubjectType,
  Teacher,
  TimetableAction,
  TimetableState,
} from '../../shared/types.ts';
import { createInitialState } from '../../shared/seed2026.ts';

interface SettingsViewProps {
  state: TimetableState;
  snapshots: SnapshotSummary[];
  onDispatch: (action: TimetableAction, summary: string) => void;
  onSaveSnapshot: (name: string) => void;
  onLoadSnapshot: (id: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onPrint: () => void;
  onOpenHmlExport?: () => void;
}

const ROOM_COLORS = ['#0D9488', '#0284C7', '#EA580C', '#D97706', '#16A34A', '#7C3AED', '#DB2777'];

export function SettingsView({
  state,
  snapshots,
  onDispatch,
  onSaveSnapshot,
  onLoadSnapshot,
  onDeleteSnapshot,
  onPrint,
  onOpenHmlExport,
}: SettingsViewProps) {
  const [snapName, setSnapName] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomFloor, setNewRoomFloor] = useState('3층');
  const [newRoomCat, setNewRoomCat] = useState<SubjectType>('science');
  const [newRoomCap, setNewRoomCap] = useState(1);

  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherSubject, setNewTeacherSubject] = useState<SubjectType>('science');
  const [newTeacherHours, setNewTeacherHours] = useState(18);
  const [newTeacherNote, setNewTeacherNote] = useState('');

  const [editingGrade, setEditingGrade] = useState<GradeNumber>(5);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const label = snapName.trim() || `${new Date().toLocaleDateString('ko-KR')} 저장본`;
    onSaveSnapshot(label);
    setSnapName('');
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newRoomName.trim();
    if (!name) return;
    const room: SpecialRoom = {
      id: `room_${Date.now().toString(36)}`,
      name,
      shortName: name.replace('초등 ', '').slice(0, 6),
      category: newRoomCat,
      floor: newRoomFloor.trim() || '기타',
      capacity: Math.max(1, newRoomCap),
      color: ROOM_COLORS[state.rooms.length % ROOM_COLORS.length],
    };
    onDispatch({ type: 'UPSERT_ROOM', room }, `특별실 추가: ${room.name}`);
    setNewRoomName('');
  };

  const handleAddTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newTeacherName.trim();
    if (!name) return;
    const teacher: Teacher = {
      id: `t_${Date.now().toString(36)}`,
      name,
      subject: newTeacherSubject,
      targetHours: Math.max(1, newTeacherHours),
      note: newTeacherNote.trim() || undefined,
    };
    onDispatch({ type: 'UPSERT_TEACHER', teacher }, `전담교사 추가: ${teacher.name}`);
    setNewTeacherName('');
    setNewTeacherNote('');
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tgtimetable_${state.year}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
    const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
    const rows = [['요일', '교시', '시작시간', '종료시간', '전담교사', '과목', '학년', '학급', '특별실', '비고']];
    for (const l of state.lessons) {
      const pt = state.schedules[l.grade]?.periods[l.period];
      const t = teacherMap.get(l.teacherId);
      const rName =
        l.roomId === null
          ? '미배정'
          : l.roomId === 'classroom'
            ? '교실(일반)'
            : (roomMap.get(l.roomId)?.name ?? l.roomId);
      rows.push([
        l.day,
        String(l.period),
        pt?.start ?? '',
        pt?.end ?? '',
        t?.name ?? l.teacherId,
        l.subject === 'science' ? '과학' : '체육',
        `${l.grade}학년`,
        l.classLabel,
        rName,
        l.note ?? '',
      ]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tgtimetable_${state.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt) as TimetableState;
        if (!parsed.schedules || !Array.isArray(parsed.rooms) || !Array.isArray(parsed.lessons)) {
          alert('올바른 시간표 JSON 파일이 아닙니다.');
          return;
        }
        onDispatch({ type: 'REPLACE_STATE', state: parsed }, `JSON 가져오기 (${file.name})`);
      } catch {
        alert('JSON 파일을 읽는 중 오류가 발생했습니다.');
      }
    });
    e.target.value = '';
  };

  const activeSched: GradeSchedule = state.schedules[editingGrade];

  const updateSchedField = (next: GradeSchedule, msg: string) => {
    onDispatch({ type: 'UPDATE_GRADE_SCHEDULE', schedule: next }, msg);
  };

  return (
    <div className="space-y-4">
      {/* Snapshots & Backup */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">버전 저장 · 백업 · 인쇄</h2>
            <p className="text-xs text-slate-500">초안·최종안 스냅샷을 서버에 저장하거나 Excel(CSV)·JSON·PDF로 내보내세요.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onOpenHmlExport && (
              <button
                type="button"
                onClick={onOpenHmlExport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <FileText className="h-3.5 w-3.5" /> 한글(.hwpx) 내보내기
              </button>
            )}
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" /> 브라우저 인쇄
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> JSON 백업
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" /> JSON 불러오기
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportJson}
            />
          </div>
        </div>

        <form onSubmit={handleSaveSnapshot} className="mb-3 flex gap-2">
          <input
            type="text"
            value={snapName}
            onChange={(e) => setSnapName(e.target.value)}
            placeholder="스냅샷 이름 (예: 2027 1차 협의안)"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-teal-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            <Save className="h-3.5 w-3.5" /> 현재 버전 저장
          </button>
        </form>

        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {snapshots.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Archive className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{s.name}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  {s.actorName} · {s.lessonCount}수업 · 충돌 {s.conflictCount}건 ·{' '}
                  {new Date(s.createdAt).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              <div className="ml-2 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`"${s.name}" 버전을 불러오시겠습니까? 현재 상태는 이력에서 되돌릴 수 있습니다.`)) {
                      onLoadSnapshot(s.id);
                    }
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100"
                >
                  불러오기
                </button>
                {s.id !== 'snap-2026-ref' && (
                  <button
                    type="button"
                    onClick={() => onDeleteSnapshot(s.id)}
                    className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="삭제"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() =>
              onDispatch({ type: 'AUTO_ASSIGN_ROOMS', onlyUnassigned: false }, '전체 특별실 재자동배정')
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
          >
            <Sparkles className="h-3.5 w-3.5" /> 전체 특별실 다시 자동배정
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm('모든 수업의 특별실 배정을 비우고 미배정으로 바꿀까요?')) {
                onDispatch({ type: 'CLEAR_ALL_ROOMS' }, '모든 특별실 배정 초기화');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            특별실 배정만 초기화
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirm('2026년 기준 초기 데이터로 전체 복원할까요?')) {
                onDispatch({ type: 'REPLACE_STATE', state: createInitialState() }, '초기 2026 기반안으로 복원');
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            <RotateCcw className="h-3.5 w-3.5" /> 초기 데이터로 리셋
          </button>
        </div>
      </div>

      {/* Per-Grade Class Count Configuration (Next Year Setup) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">내년도 학년별 학급 수 구성</h2>
            <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
              총 {GRADES.reduce((sum, g) => sum + (state.schedules[g]?.classCount ?? 0), 0)}학급
            </span>
          </div>
          <p className="text-xs text-slate-500">
            반 수를 조절하면 학급별 시정표·수업 편집기의 학급 선택 목록에 즉시 반영됩니다.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {GRADES.map((g) => {
            const count = state.schedules[g].classCount;
            const excessCount = state.lessons.filter((l) => {
              if (l.grade !== g) return false;
              const m = l.classLabel.trim().match(/^(\d+)-(\d+)$/);
              return m && parseInt(m[2], 10) > count;
            }).length;

            return (
              <div
                key={g}
                className={`rounded-xl border p-2.5 ${
                  excessCount > 0 ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">{g}학년</span>
                  {excessCount > 0 && (
                    <span className="rounded bg-rose-600 px-1 py-0.5 text-[9px] font-bold text-white">
                      초과 {excessCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() =>
                      onDispatch(
                        { type: 'SET_GRADE_CLASS_COUNT', grade: g, classCount: count - 1 },
                        `${g}학년 학급수 ${Math.max(1, count - 1)}반으로 변경`,
                      )
                    }
                    disabled={count <= 1}
                    className="rounded-l-lg px-2 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={count}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) {
                        onDispatch(
                          { type: 'SET_GRADE_CLASS_COUNT', grade: g, classCount: val },
                          `${g}학년 학급수 ${Math.min(20, Math.max(1, val))}반으로 변경`,
                        );
                      }
                    }}
                    className="w-9 bg-transparent text-center font-mono text-xs font-extrabold text-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onDispatch(
                        { type: 'SET_GRADE_CLASS_COUNT', grade: g, classCount: count + 1 },
                        `${g}학년 학급수 ${Math.min(20, count + 1)}반으로 변경`,
                      )
                    }
                    disabled={count >= 20}
                    className="rounded-r-lg px-2 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
                {excessCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`${g}학년 ${count}반을 초과하는 수업 ${excessCount}건을 삭제할까요?`)) {
                        onDispatch(
                          { type: 'PRUNE_EXCESS_CLASS_LESSONS', grade: g },
                          `${g}학년 초과 학급 수업 ${excessCount}건 정리`,
                        );
                      }
                    }}
                    className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded border border-rose-200 bg-white py-0.5 text-[10px] font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-2.5 w-2.5" /> 초과 정리
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Special Rooms Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <h2 className="mb-3 text-sm font-extrabold text-slate-900">특별실 관리 ({state.rooms.length}곳)</h2>
        <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
          {state.rooms.map((r) => (
            <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900">{r.name}</div>
                  <div className="text-[10px] text-slate-500">
                    {r.category === 'science' ? '과학' : '체육'} · {r.floor} · 수용 {r.capacity}반
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onDispatch(
                      { type: 'UPSERT_ROOM', room: { ...r, capacity: r.capacity === 1 ? 2 : 1 } },
                      `${r.name} 수용 학급수 ${r.capacity === 1 ? 2 : 1}반으로 변경`,
                    )
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                  title="수용 학급수 토글"
                >
                  {r.capacity}반
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`"${r.name}" 특별실을 삭제할까요? 배정된 수업은 미배정으로 전환됩니다.`)) {
                      onDispatch({ type: 'DELETE_ROOM', roomId: r.id }, `특별실 삭제: ${r.name}`);
                    }
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddRoom} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <input
            type="text"
            value={newRoomName}
            onChange={(e) => setNewRoomName(e.target.value)}
            placeholder="새 특별실명 (예: 제3과학실)"
            className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none sm:col-span-2"
          />
          <select
            value={newRoomCat}
            onChange={(e) => setNewRoomCat(e.target.value as SubjectType)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          >
            <option value="science">과학</option>
            <option value="pe">체육</option>
          </select>
          <div className="flex gap-1">
            <input
              type="text"
              value={newRoomFloor}
              onChange={(e) => setNewRoomFloor(e.target.value)}
              placeholder="층"
              className="w-1/2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            />
            <input
              type="number"
              min={1}
              max={6}
              value={newRoomCap}
              onChange={(e) => setNewRoomCap(Number(e.target.value))}
              className="w-1/2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
              title="동시 수용 학급수"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> 추가
          </button>
        </form>
      </div>

      {/* Teachers Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <h2 className="mb-3 text-sm font-extrabold text-slate-900">전담교사 · 스포츠강사 관리 ({state.teachers.length}명)</h2>
        <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-4">
          {state.teachers.map((t) => (
            <div key={t.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold text-white ${
                      t.subject === 'science' ? 'bg-teal-600' : 'bg-orange-500'
                    }`}
                  >
                    {t.subject === 'science' ? '과' : '체'}
                  </span>
                  <span className="truncate text-xs font-bold text-slate-900">{t.name}</span>
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-500">
                  목표 {t.targetHours}시수 {t.note ? `· ${t.note}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`"${t.name}" 교사와 해당 교사의 모든 배정 수업을 삭제할까요?`)) {
                    onDispatch({ type: 'DELETE_TEACHER', teacherId: t.id }, `교사 삭제: ${t.name}`);
                  }
                }}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddTeacher} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <input
            type="text"
            value={newTeacherName}
            onChange={(e) => setNewTeacherName(e.target.value)}
            placeholder="이름 (예: 3학년담임과학)"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
          />
          <select
            value={newTeacherSubject}
            onChange={(e) => setNewTeacherSubject(e.target.value as SubjectType)}
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          >
            <option value="science">과학</option>
            <option value="pe">체육</option>
          </select>
          <input
            type="number"
            min={1}
            max={30}
            value={newTeacherHours}
            onChange={(e) => setNewTeacherHours(Number(e.target.value))}
            placeholder="목표 시수"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={newTeacherNote}
            onChange={(e) => setNewTeacherNote(e.target.value)}
            placeholder="메모 (선택)"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> 교사 추가
          </button>
        </form>
      </div>

      {/* Per-Grade Bell Schedule Editor */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">학년별 시정표 (2026 배움일정표 기반)</h2>
            <p className="text-xs text-slate-500">수정 즉시 모든 특별실 타임라인 및 충돌 판정에 실시간 반영됩니다.</p>
          </div>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {GRADES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setEditingGrade(g)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  editingGrade === g ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {g}학년
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <span className="block text-[10px] font-semibold text-slate-500">학급 수</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={activeSched.classCount}
                  onChange={(e) =>
                    updateSchedField(
                      { ...activeSched, classCount: Math.max(1, Number(e.target.value)) },
                      `${editingGrade}학년 학급수 변경`,
                    )
                  }
                  className="mt-1 w-full bg-transparent font-bold text-slate-900 focus:outline-none"
                />
              </label>
              <label className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <span className="block text-[10px] font-semibold text-slate-500">점심 시작</span>
                <input
                  type="time"
                  value={activeSched.lunch.start}
                  onChange={(e) =>
                    updateSchedField(
                      { ...activeSched, lunch: { ...activeSched.lunch, start: e.target.value } },
                      `${editingGrade}학년 점심 시작 변경`,
                    )
                  }
                  className="mt-1 w-full bg-transparent font-mono font-bold text-slate-900 focus:outline-none"
                />
              </label>
              <label className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <span className="block text-[10px] font-semibold text-slate-500">점심 종료</span>
                <input
                  type="time"
                  value={activeSched.lunch.end}
                  onChange={(e) =>
                    updateSchedField(
                      { ...activeSched, lunch: { ...activeSched.lunch, end: e.target.value } },
                      `${editingGrade}학년 점심 종료 변경`,
                    )
                  }
                  className="mt-1 w-full bg-transparent font-mono font-bold text-slate-900 focus:outline-none"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="mb-2 text-[11px] font-bold text-slate-700">요일별 최대 교시</div>
              <div className="grid grid-cols-5 gap-2">
                {DAYS.map((d) => (
                  <label key={d} className="text-center text-[11px]">
                    <span className="block font-bold text-slate-600">{d}</span>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={activeSched.maxPeriods[d]}
                      onChange={(e) =>
                        updateSchedField(
                          {
                            ...activeSched,
                            maxPeriods: {
                              ...activeSched.maxPeriods,
                              [d]: Math.min(6, Math.max(1, Number(e.target.value))),
                            },
                          },
                          `${editingGrade}학년 ${d}요일 최대교시 변경`,
                        )
                      }
                      className="mt-1 w-full rounded-md border border-slate-300 py-1 text-center font-mono font-bold"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 text-[11px] font-bold text-slate-700">교시별 수업 시간 (HH:MM)</div>
            <div className="space-y-1.5">
              {PERIODS.map((p) => {
                const pt = activeSched.periods[p];
                return (
                  <div key={p} className="flex items-center gap-2 text-xs">
                    <span className="w-12 font-bold text-slate-700">{p}교시</span>
                    <input
                      type="time"
                      value={pt?.start ?? ''}
                      onChange={(e) =>
                        updateSchedField(
                          {
                            ...activeSched,
                            periods: {
                              ...activeSched.periods,
                              [p]: { start: e.target.value, end: pt?.end ?? '14:40' },
                            },
                          },
                          `${editingGrade}학년 ${p}교시 시작시간 변경`,
                        )
                      }
                      className="rounded-md border border-slate-300 px-2 py-1 font-mono"
                    />
                    <span className="text-slate-400">~</span>
                    <input
                      type="time"
                      value={pt?.end ?? ''}
                      onChange={(e) =>
                        updateSchedField(
                          {
                            ...activeSched,
                            periods: {
                              ...activeSched.periods,
                              [p]: { start: pt?.start ?? '14:00', end: e.target.value },
                            },
                          },
                          `${editingGrade}학년 ${p}교시 종료시간 변경`,
                        )
                      }
                      className="rounded-md border border-slate-300 px-2 py-1 font-mono"
                    />
                    {!pt && <span className="text-[10px] text-slate-400">미운영</span>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
