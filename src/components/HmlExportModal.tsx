import { useMemo, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { GRADES, TimetableState } from '../../shared/types.ts';
import {
  HmlExportMode,
  HmlExportOptions,
  HmlPageLayout,
  HmlRowMode,
  buildHmlCards,
  createDefaultHmlOptions,
  generateTimetableHml,
} from '../../shared/hmlExport.ts';
import { generateTimetableHwpx } from '../../shared/hwpxExport.ts';

interface HmlExportModalProps {
  state: TimetableState;
  initialMode?: HmlExportMode;
  onClose: () => void;
}

export function HmlExportModal({
  state,
  initialMode = 'rooms',
  onClose,
}: HmlExportModalProps) {
  const [options, setOptions] = useState<HmlExportOptions>(() =>
    createDefaultHmlOptions(state, initialMode),
  );

  const allClassLabels = useMemo(() => {
    const list: string[] = [];
    for (const g of GRADES) {
      const cnt = state.schedules[g]?.classCount ?? 0;
      for (let i = 1; i <= cnt; i++) list.push(`${g}-${i}`);
      if (g === 3 || g === 4) list.push(`${g}-스강`);
    }
    return list;
  }, [state.schedules]);

  const roomHours = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of state.lessons) {
      const key = l.roomId ?? 'none';
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [state.lessons]);

  const teacherHours = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of state.lessons) {
      if (!l.teacherId) continue;
      map.set(l.teacherId, (map.get(l.teacherId) ?? 0) + 1);
    }
    return map;
  }, [state.lessons]);

  const unassignedTeacherCount = useMemo(
    () => state.lessons.filter((l) => !l.teacherId).length,
    [state.lessons],
  );

  const previewCards = useMemo(() => buildHmlCards(state, options), [state, options]);
  const perPage = options.layout === '4up' ? 4 : options.layout === '2up' ? 2 : 1;
  const pageCount = Math.max(1, Math.ceil(Math.max(1, previewCards.length) / perPage));
  const firstCard = previewCards[0] ?? null;

  const handleModeChange = (mode: HmlExportMode) => {
    setOptions((prev) => ({
      ...prev,
      mode,
      layout: mode === 'master' ? '1up' : prev.mode === 'master' ? '4up' : prev.layout,
      rowMode: mode === 'master' ? 'blocks7' : prev.mode === 'master' ? 'periods6' : prev.rowMode,
      showRoom: mode === 'teachers' || mode === 'classes',
    }));
  };

  const toggleId = (key: 'selectedRoomIds' | 'selectedTeacherIds' | 'selectedClassLabels', id: string) => {
    setOptions((prev) => {
      const cur = prev[key];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return { ...prev, [key]: next };
    });
  };

  const handleDownloadHwpx = () => {
    const result = generateTimetableHwpx(state, options);
    const ab = result.bytes.buffer.slice(
      result.bytes.byteOffset,
      result.bytes.byteOffset + result.bytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([ab], { type: 'application/hwp+zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadHml = () => {
    const result = generateTimetableHml(state, options);
    const blob = new Blob([result.xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectGradeClasses = (grades: number[]) => {
    const picked = allClassLabels.filter((lbl) => grades.includes(parseInt(lbl.split('-')[0], 10)));
    setOptions((prev) => ({ ...prev, selectedClassLabels: picked }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                한글(.hwpx) 시간표 내보내기
              </h3>
              <p className="text-xs text-slate-500">
                원본 <span className="font-mono font-semibold">weektable.hml</span> 서식(A4 가로 · 테두리 · 음영 · 절취선)으로 <span className="font-mono font-semibold">.hwpx</span> 파일을 저장합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto px-5 py-4 lg:grid-cols-12">
          {/* Left: Controls */}
          <div className="space-y-3.5 lg:col-span-6">
            {/* Mode Tabs */}
            <div>
              <div className="mb-1 text-xs font-bold text-slate-700">출력 종류</div>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
                {([
                  ['rooms', '실별'],
                  ['master', '통합'],
                  ['teachers', '교사별'],
                  ['classes', '학급별'],
                ] as const).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleModeChange(m)}
                    className={`rounded-lg py-1.5 transition ${
                      options.mode === m
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Title & Semester */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">표 제목</span>
                <input
                  type="text"
                  value={options.title}
                  onChange={(e) => setOptions((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">학년도 · 학기</span>
                <input
                  type="text"
                  value={options.semesterLabel}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, semesterLabel: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold focus:border-teal-500 focus:outline-none"
                />
              </label>
            </div>

            {/* Layout / Days / Row Mode */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">페이지 배치</span>
                <select
                  value={options.layout}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, layout: e.target.value as HmlPageLayout }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
                >
                  <option value="4up">4분할 (2×2 원본)</option>
                  <option value="2up">2분할 (1×2 좌우)</option>
                  <option value="1up">1분할 (A4 전체)</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">요일 열</span>
                <select
                  value={options.includeSaturday ? 'sat' : 'fri'}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, includeSaturday: e.target.value === 'sat' }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
                >
                  <option value="fri">월~금 (5일)</option>
                  <option value="sat">월~토 (원본 6일)</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">교시 행</span>
                <select
                  value={options.rowMode}
                  onChange={(e) =>
                    setOptions((prev) => ({ ...prev, rowMode: e.target.value as HmlRowMode }))
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold"
                >
                  <option value="periods6">표준 6교시</option>
                  <option value="blocks7">점심분리 7행</option>
                </select>
              </label>
            </div>

            {/* Display options */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <div className="mb-1.5 text-[11px] font-bold text-slate-700">셀 표기 항목</div>
              <div className="flex flex-wrap gap-3 text-xs">
                {([
                  ['showSubject', '과목명'],
                  ['showRoom', '특별실명'],
                  ['showTeacher', '교사명'],
                  ['showTime', '시정(시간)'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={options[key]}
                      onChange={(e) =>
                        setOptions((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-teal-600"
                    />
                    <span className="font-semibold text-slate-700">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Subject filter + Target checklist */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  {options.mode === 'rooms'
                    ? '내보낼 실 선택'
                    : options.mode === 'master'
                      ? '통합표 과목 필터'
                      : options.mode === 'teachers'
                        ? '내보낼 교사 선택'
                        : '내보낼 학급 선택'}
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[10.5px] font-bold">
                  {([
                    ['all', '전체'],
                    ['science', '과학'],
                    ['pe', '체육'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, subjectFilter: val }))}
                      className={`rounded px-2 py-0.5 transition ${
                        options.subjectFilter === val
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {options.mode === 'rooms' && (
                <>
                  <div className="flex gap-1.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() =>
                        setOptions((prev) => ({
                          ...prev,
                          selectedRoomIds: [...state.rooms.map((r) => r.id), 'classroom'],
                        }))
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      전체 선택
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOptions((prev) => ({
                          ...prev,
                          selectedRoomIds: [...state.rooms.map((r) => r.id), 'classroom'].filter(
                            (id) => (roomHours.get(id) ?? 0) > 0,
                          ),
                        }))
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      사용 중인 실만
                    </button>
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, selectedRoomIds: [] }))}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-500 hover:bg-slate-100"
                    >
                      해제
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      ...state.rooms.map((r) => ({ id: r.id, label: r.shortName })),
                      { id: 'classroom', label: '교실(일반)' },
                    ].map((r) => {
                      const active = options.selectedRoomIds.includes(r.id);
                      const hrs = roomHours.get(r.id) ?? 0;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => toggleId('selectedRoomIds', r.id)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                            active
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-400'
                          }`}
                        >
                          {r.label} <span className="font-mono text-[10px] opacity-70">{hrs}h</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {options.mode === 'master' && (
                <p className="text-[11px] text-slate-500">
                  A4 가로 1장에 전체 특별실·교실 시간표를 모아 출력합니다. (`1분할 + 점심분리 7행` 권장)
                </p>
              )}

              {options.mode === 'teachers' && (
                <>
                  {unassignedTeacherCount > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                      현재 교사 미배정 수업이 {unassignedTeacherCount}건 있습니다. 교사별 시간표는 교사 배정 후 내용이 채워집니다.
                    </div>
                  )}
                  <div className="flex gap-1.5 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() =>
                        setOptions((prev) => ({
                          ...prev,
                          selectedTeacherIds: state.teachers.map((t) => t.id),
                        }))
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      전체 선택
                    </button>
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, selectedTeacherIds: [] }))}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-500 hover:bg-slate-100"
                    >
                      해제
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {state.teachers.map((t) => {
                      const active = options.selectedTeacherIds.includes(t.id);
                      const hrs = teacherHours.get(t.id) ?? 0;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => toggleId('selectedTeacherIds', t.id)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                            active
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-400'
                          }`}
                        >
                          {t.name} <span className="font-mono text-[10px] opacity-70">{hrs}h</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {options.mode === 'classes' && (
                <>
                  <div className="flex flex-wrap gap-1 text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => selectGradeClasses([6])}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      6학년
                    </button>
                    <button
                      type="button"
                      onClick={() => selectGradeClasses([5])}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      5학년
                    </button>
                    <button
                      type="button"
                      onClick={() => selectGradeClasses([4])}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      4학년
                    </button>
                    <button
                      type="button"
                      onClick={() => selectGradeClasses([4, 5, 6])}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      4~6학년
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOptions((prev) => ({ ...prev, selectedClassLabels: allClassLabels }))
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      전체
                    </button>
                    <button
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, selectedClassLabels: [] }))}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-500 hover:bg-slate-100"
                    >
                      해제
                    </button>
                  </div>
                  <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pt-1">
                    {allClassLabels.map((cl) => {
                      const active = options.selectedClassLabels.includes(cl);
                      return (
                        <button
                          key={cl}
                          type="button"
                          onClick={() => toggleId('selectedClassLabels', cl)}
                          className={`rounded border px-1.5 py-0.5 text-[10.5px] font-bold transition ${
                            active
                              ? 'border-teal-600 bg-teal-50 text-teal-900'
                              : 'border-slate-200 bg-white text-slate-400 hover:border-slate-400'
                          }`}
                        >
                          {cl}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: Live Preview mimicking weektable.hml */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/80 p-3 lg:col-span-6">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-extrabold text-slate-800">미리보기 (첫 번째 표)</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-700 ring-1 ring-slate-200">
                총 {previewCards.length}장 · A4 가로 {pageCount}쪽
              </span>
            </div>

            {firstCard ? (
              <div className="flex-1 overflow-auto rounded-lg border border-dashed border-slate-400 bg-white p-3 shadow-inner">
                <div className="text-center font-serif text-base font-extrabold tracking-[0.25em] text-slate-900">
                  {firstCard.title}
                </div>
                <div className="mt-1 mb-1 flex items-center justify-between border-b-2 border-slate-800 pb-0.5 text-[10.5px] font-bold text-slate-800">
                  <span>{firstCard.semesterLabel}</span>
                  <span>{firstCard.rightLabel}</span>
                </div>
                <table className="w-full table-fixed border-collapse border-2 border-slate-800 text-center text-[10px]">
                  <thead>
                    <tr className="border-b-2 border-double border-slate-800 bg-[#E7E7E7]">
                      <th className="w-14 border-r border-slate-500 py-1.5 font-bold text-slate-700" />
                      {firstCard.headers.map((h) => (
                        <th key={h} className="border-r border-slate-500 py-1.5 font-extrabold text-slate-900 last:border-r-0">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {firstCard.rows.map((row) => (
                      <tr key={row.label} className="border-b border-slate-400 last:border-b-0">
                        <td className="border-r border-slate-500 bg-[#F3F3F3] px-1 py-1.5 leading-tight">
                          <div className="font-bold text-slate-900">{row.label}</div>
                          {row.subLabel && (
                            <div className="font-mono text-[8.5px] text-slate-500">
                              {row.subLabel}
                            </div>
                          )}
                        </td>
                        {row.cells.map((lines, ci) => (
                          <td
                            key={ci}
                            className={`border-r border-slate-400 px-1 py-1 align-middle leading-tight last:border-r-0 ${
                              firstCard.dense ? 'text-left text-[8.5px]' : 'text-center text-[9.5px] font-bold'
                            }`}
                          >
                            {lines.length === 0 ? (
                              <span className="text-transparent">-</span>
                            ) : (
                              lines.map((line, li) => (
                                <div key={li} className="truncate text-slate-900">
                                  {line}
                                </div>
                              ))
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-xs text-slate-400">
                왼쪽에서 내보낼 대상을 1개 이상 선택하세요.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <span className="text-[11px] text-slate-500">
            다운로드된 <span className="font-mono font-semibold">.hwpx</span> 파일은 한컴오피스 한글에서 바로 열리고 편집·인쇄됩니다.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={previewCards.length === 0}
              onClick={handleDownloadHml}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              title="구버전 HWPML(.hml) 형식으로 내려받기"
            >
              .hml
            </button>
            <button
              type="button"
              disabled={previewCards.length === 0}
              onClick={handleDownloadHwpx}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              <Download className="h-3.5 w-3.5" /> 한글(.hwpx) 파일 다운로드
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
