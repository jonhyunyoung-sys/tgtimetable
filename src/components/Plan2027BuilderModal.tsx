import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, X, XCircle } from 'lucide-react';
import { TimetableState } from '../../shared/types.ts';
import { detectConflicts } from '../../shared/conflicts.ts';
import {
  DEFAULT_PLAN_2027_CONFIG,
  Plan2027Config,
  ScienceLabMode,
  build2027Plan,
  computePlan2027Stats,
} from '../../shared/plan2027.ts';

const SCIENCE_LAB_MODES: Array<{
  value: ScienceLabMode;
  title: string;
  desc: string;
  badge?: string;
}> = [
  {
    value: 'keep_classroom',
    title: '현행 유지 (교실 분산)',
    desc: '전 학년 과학실 2연강 + 교실 1h (1~5교시 분산)',
  },
  {
    value: 'promote_grade4',
    title: '1안 · 4학년 전원 과학실 3h',
    desc: '6교시 과학실 0칸 · 실험실 정리 여유 유지',
    badge: '추천',
  },
  {
    value: 'promote_grade6',
    title: '2안 · 6학년 전원 과학실 3h',
    desc: '실험 비중 높은 6학년 우선 배정',
  },
  {
    value: 'promote_grade5',
    title: '2안(변형) · 5학년 전원 과학실 3h',
    desc: '5학년 전원 과학실 3h 우선 배정',
  },
  {
    value: 'maximize_labs',
    title: '3안 · 교실 최소화 풀가동 (4·5학년 3h)',
    desc: '과학실 68/68 최대 가동 · 교실은 6학년 10h만 남음',
  },
];

interface Plan2027BuilderModalProps {
  baseState: TimetableState;
  onApply: (nextState: TimetableState, summary: string) => void;
  onClose: () => void;
}

export function Plan2027BuilderModal({
  baseState,
  onApply,
  onClose,
}: Plan2027BuilderModalProps) {
  const [config, setConfig] = useState<Plan2027Config>(DEFAULT_PLAN_2027_CONFIG);

  const previewState = useMemo(() => build2027Plan(baseState, config), [baseState, config]);
  const previewConflicts = useMemo(() => detectConflicts(previewState), [previewState]);
  const stats = useMemo(() => computePlan2027Stats(previewState), [previewState]);

  const errors = previewConflicts.filter((c) => c.severity === 'error');
  const warnings = previewConflicts.filter((c) => c.severity === 'warning');

  const g6Stats = stats.byClass.filter((c) => c.grade === 6);
  const g5Stats = stats.byClass.filter((c) => c.grade === 5);
  const g4Stats = stats.byClass.filter((c) => c.grade === 4);

  const updateClassCount = (grade: 4 | 5 | 6, value: number) => {
    const clamped = Math.min(20, Math.max(1, Math.round(value || 1)));
    setConfig((prev) => ({
      ...prev,
      classCounts: { ...prev.classCounts, [grade]: clamped },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white">
                <Sparkles className="h-4 w-4" />
              </span>
              <h3 className="text-base font-extrabold text-slate-900">
                2027 학급 우선 자동 편성
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              교사는 비워두고(미배정) 과목별 학년-반 시간표와 특별실을 먼저 편성합니다.
            </p>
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
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Editable class counts */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2.5 text-xs font-extrabold text-slate-800">
              학년별 학급 수 설정
            </div>
            <div className="grid grid-cols-3 gap-3">
              {([6, 5, 4] as const).map((g) => (
                <label
                  key={g}
                  className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2"
                >
                  <span className="text-[11px] font-bold text-slate-600">{g}학년</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={config.classCounts[g]}
                      onChange={(e) => updateClassCount(g, Number(e.target.value))}
                      className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm font-extrabold text-slate-900 focus:border-teal-500 focus:outline-none"
                    />
                    <span className="text-xs font-bold text-slate-500">반</span>
                  </div>
                </label>
              ))}
            </div>

            <label className="mt-3 flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              <div>
                <span className="font-bold text-slate-800">4학년 체육 포함</span>
                <span className="ml-2 text-slate-500">
                  기본 해제 (4학년 체육은 추후 결정)
                </span>
              </div>
              <input
                type="checkbox"
                checked={config.includeGrade4Pe}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, includeGrade4Pe: e.target.checked }))
                }
                className="h-4 w-4 accent-teal-600"
              />
            </label>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs">
              <span className="font-bold text-indigo-950">과학 교실(1h) 기본 교사</span>
              <div className="flex items-center gap-1 rounded-md bg-white p-0.5 ring-1 ring-indigo-200">
                {([
                  ['homeroom', '담임교사 (2h 전담 + 1h 담임)'],
                  ['unassigned', '전부 미정 (나중에 지정)'],
                ] as const).map(([val, label]) => {
                  const active = (config.classroomScienceTeacher ?? 'homeroom') === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({ ...prev, classroomScienceTeacher: val }))
                      }
                      className={`rounded px-2 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Science lab vs classroom placement preset selector */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-2 text-xs font-extrabold text-slate-800">
              과학실 · 교실 배치 안 선택
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {SCIENCE_LAB_MODES.map((opt) => {
                const active = (config.scienceLabMode ?? 'keep_classroom') === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({ ...prev, scienceLabMode: opt.value }))
                    }
                    className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition ${
                      active
                        ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-500'
                        : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <span>{opt.title}</span>
                      {opt.badge && (
                        <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-slate-500">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview Metrics */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[10.5px] font-semibold text-slate-500">과학실 / 교실</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-slate-900">
                {stats.sciLabTotal} / {stats.sciClassroomTotal}h
              </div>
              <div className="text-[10px] font-semibold text-teal-700">
                6교시 과학실 {stats.sciLabPeriod6Count}칸 · 담임 {stats.homeroomLessonCount}h
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                errors.length > 0
                  ? 'border-rose-300 bg-rose-50'
                  : warnings.length > 0
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-emerald-200 bg-emerald-50'
              }`}
            >
              <div className="text-[10.5px] font-semibold text-slate-600">시간표 충돌</div>
              <div className="mt-0.5 flex items-center gap-1 font-mono text-lg font-extrabold text-slate-900">
                {errors.length === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <XCircle className="h-4 w-4 text-rose-600" />
                )}
                {errors.length}건
              </div>
              <div className="text-[10px] font-semibold text-slate-600">
                주의·미배정 {warnings.length}건
              </div>
            </div>

            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3">
              <div className="text-[10.5px] font-semibold text-teal-800">4학년 과학실 형평성</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-teal-950">
                {stats.grade4LabMin === stats.grade4LabMax
                  ? `전 반 ${stats.grade4LabMin}시간`
                  : `${stats.grade4LabMin}~${stats.grade4LabMax}시간`}
              </div>
              <div className="text-[10px] font-semibold text-teal-700">
                편차 {stats.grade4LabSpread}시간
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                stats.futsalOverlapCount === 0
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-amber-300 bg-amber-50/70'
              }`}
            >
              <div className="text-[10.5px] font-semibold text-slate-600">풋살장 동시 사용</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-slate-900">
                {stats.futsalOverlapCount}쌍
              </div>
              <div className="text-[10px] font-semibold text-slate-600">
                단독 {stats.futsalSingleCount}/{stats.futsalLessonsCount}건
              </div>
            </div>
          </div>

          {/* Per-grade rule checklist */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-2">
            <div className="font-extrabold text-slate-800">편성 기준 확인</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="font-bold text-slate-900">6학년 ({g6Stats.length}반)</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                  <div>
                    과학: 과학실{' '}
                    <span className="font-mono font-bold text-teal-700">
                      {g6Stats.reduce((s, c) => s + c.sciLab, 0)}h
                    </span>{' '}
                    / 교실{' '}
                    <span className="font-mono font-bold text-slate-700">
                      {g6Stats.reduce((s, c) => s + c.sciClassroom, 0)}h
                    </span>
                  </div>
                  <div>
                    체육: 체육관2 + 풋살장1
                    <span className="ml-1 font-mono font-bold text-orange-700">
                      ({g6Stats.filter((c) => c.peGym === 2 && c.peFutsal === 1).length}/{g6Stats.length})
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="font-bold text-slate-900">5학년 ({g5Stats.length}반)</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                  <div>
                    과학: 과학실{' '}
                    <span className="font-mono font-bold text-teal-700">
                      {g5Stats.reduce((s, c) => s + c.sciLab, 0)}h
                    </span>{' '}
                    / 교실{' '}
                    <span className="font-mono font-bold text-slate-700">
                      {g5Stats.reduce((s, c) => s + c.sciClassroom, 0)}h
                    </span>
                  </div>
                  <div>
                    체육: 체육관2 + 풋살장1
                    <span className="ml-1 font-mono font-bold text-orange-700">
                      ({g5Stats.filter((c) => c.peGym === 2 && c.peFutsal === 1).length}/{g5Stats.length})
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="font-bold text-slate-900">4학년 ({g4Stats.length}반)</div>
                <div className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                  <div>
                    과학: 과학실{' '}
                    <span className="font-mono font-bold text-teal-700">
                      {g4Stats.reduce((s, c) => s + c.sciLab, 0)}h
                    </span>{' '}
                    / 교실{' '}
                    <span className="font-mono font-bold text-slate-700">
                      {g4Stats.reduce((s, c) => s + c.sciClassroom, 0)}h
                    </span>
                  </div>
                  <div>
                    체육:{' '}
                    {config.includeGrade4Pe
                      ? `포함 (${g4Stats.filter((c) => c.peGym === 2 && c.peFutsal === 1).length}/${g4Stats.length})`
                      : '추후 결정 (미편성)'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                현재 시간표를 2027 학급 우선 편성 결과로 교체합니다. 이전 상태는 우측 변경 이력에서 언제든 되돌릴 수 있습니다.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => {
              const modeLabel =
                SCIENCE_LAB_MODES.find(
                  (m) => m.value === (config.scienceLabMode ?? 'keep_classroom'),
                )?.title ?? '현행 유지';
              onApply(
                previewState,
                `2027 학급우선 편성 [${modeLabel}] (6:${config.classCounts[6]}·5:${config.classCounts[5]}·4:${config.classCounts[4]}반, 과학실 ${stats.sciLabTotal}h/교실 ${stats.sciClassroomTotal}h)`,
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700"
          >
            <Sparkles className="h-3.5 w-3.5" /> 2027 학급우선 편성 적용
          </button>
        </div>
      </div>
    </div>
  );
}
