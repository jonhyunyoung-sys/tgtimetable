import { Minus, Plus, Trash2, Users, X } from 'lucide-react';
import { GRADES, GradeNumber, TimetableState } from '../../shared/types.ts';

interface ClassCountModalProps {
  state: TimetableState;
  onSetClassCount: (grade: GradeNumber, classCount: number) => void;
  onPruneExcessClasses: (grade: GradeNumber) => void;
  onClose: () => void;
}

export function ClassCountModal({
  state,
  onSetClassCount,
  onPruneExcessClasses,
  onClose,
}: ClassCountModalProps) {
  const totalClasses = GRADES.reduce((sum, g) => sum + (state.schedules[g]?.classCount ?? 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900">학년별 학급 수 설정</h2>
                <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                  총 {totalClasses}학급
                </span>
              </div>
              <p className="text-xs text-slate-500">
                변경 내용은 3명 화면에 실시간 동기화됩니다. 줄인 반의 기존 수업은 자동으로 경고 표시됩니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {GRADES.map((g) => {
            const count = state.schedules[g].classCount;
            const excessLessonCount = state.lessons.filter((l) => {
              if (l.grade !== g) return false;
              const m = l.classLabel.trim().match(/^(\d+)-(\d+)$/);
              return m && parseInt(m[2], 10) > count;
            }).length;

            return (
              <div
                key={g}
                className={`flex flex-col justify-between rounded-xl border p-3 ${
                  excessLessonCount > 0
                    ? 'border-rose-300 bg-rose-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-extrabold text-slate-900">{g}학년</span>
                  {excessLessonCount > 0 && (
                    <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      초과 {excessLessonCount}건
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() => onSetClassCount(g, Math.max(1, count - 1))}
                    disabled={count <= 1}
                    className="rounded-l-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <div className="flex items-baseline gap-0.5">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={count}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val)) onSetClassCount(g, val);
                      }}
                      className="w-10 bg-transparent text-center font-mono text-sm font-extrabold text-slate-900 focus:outline-none"
                    />
                    <span className="text-xs font-semibold text-slate-500">반</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSetClassCount(g, Math.min(20, count + 1))}
                    disabled={count >= 20}
                    className="rounded-r-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                {excessLessonCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          `${g}학년 ${count}반을 초과하는 기존 수업 ${excessLessonCount}건을 삭제할까요?\n(변경 이력에서 되돌릴 수 있습니다.)`,
                        )
                      ) {
                        onPruneExcessClasses(g);
                      }
                    }}
                    className="mt-2 inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-white py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" /> 초과 수업 정리
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            완료
          </button>
        </div>
      </div>
    </div>
  );
}
