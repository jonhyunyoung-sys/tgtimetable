import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  History,
  MessageSquare,
  RotateCcw,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Conflict,
  HistoryEntry,
  MemoItem,
  MemoTag,
} from '../../shared/types.ts';

interface CollabSidebarProps {
  conflicts: Conflict[];
  history: HistoryEntry[];
  memos: MemoItem[];
  onJumpToConflict: (c: Conflict) => void;
  onUndo: (historyId: string) => void;
  onAddMemo: (tag: MemoTag, text: string) => void;
  onToggleMemo: (memoId: string) => void;
  onDeleteMemo: (memoId: string) => void;
  onCloseMobile?: () => void;
}

const TAGS: MemoTag[] = ['전체', '과학실', '체육관', '시정표'];

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return '방금 전';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`;
  return new Date(iso).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

export function CollabSidebar({
  conflicts,
  history,
  memos,
  onJumpToConflict,
  onUndo,
  onAddMemo,
  onToggleMemo,
  onDeleteMemo,
  onCloseMobile,
}: CollabSidebarProps) {
  const [tab, setTab] = useState<'conflicts' | 'history' | 'memos'>('conflicts');
  const [memoText, setMemoText] = useState('');
  const [memoTag, setMemoTag] = useState<MemoTag>('전체');

  const errors = conflicts.filter((c) => c.severity === 'error');
  const warnings = conflicts.filter((c) => c.severity === 'warning');
  const unresolvedMemos = memos.filter((m) => !m.resolved).length;

  const handleSubmitMemo = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = memoText.trim();
    if (!trimmed) return;
    onAddMemo(memoTag, trimmed);
    setMemoText('');
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-slate-200 bg-white lg:w-[330px] lg:shrink-0">
      {/* Header tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 px-2 py-2">
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab('conflicts')}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              tab === 'conflicts' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>충돌</span>
            {errors.length > 0 ? (
              <span className="rounded-full bg-rose-600 px-1.5 text-[10px] text-white">
                {errors.length}
              </span>
            ) : warnings.length > 0 ? (
              <span className="rounded-full bg-amber-500 px-1.5 text-[10px] text-white">
                {warnings.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              tab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span>이력</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('memos')}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 transition ${
              tab === 'memos' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>메모</span>
            {unresolvedMemos > 0 && (
              <span className="rounded-full bg-slate-700 px-1.5 text-[10px] text-white">
                {unresolvedMemos}
              </span>
            )}
          </button>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="ml-1 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            aria-label="패널 닫기"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'conflicts' && (
          <div className="space-y-3">
            {conflicts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-10 text-center">
                <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-600" />
                <div className="text-sm font-bold text-emerald-900">충돌 없음</div>
                <p className="mt-1 text-xs text-emerald-700">
                  모든 수업의 특별실·교사·학급 시간이 실제 시정표 기준으로 겹치지 않습니다.
                </p>
              </div>
            ) : (
              <>
                {errors.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-700">
                      <XCircle className="h-3.5 w-3.5" /> 반드시 해결 ({errors.length})
                    </div>
                    {errors.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onJumpToConflict(c)}
                        className="w-full rounded-xl border border-rose-200 bg-rose-50/70 p-2.5 text-left transition hover:border-rose-400 hover:bg-rose-50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-rose-900">{c.message}</span>
                          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {c.day}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-rose-800">{c.detail}</div>
                      </button>
                    ))}
                  </div>
                )}

                {warnings.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> 확인 권장 · 미배정 ({warnings.length})
                    </div>
                    {warnings.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onJumpToConflict(c)}
                        className="w-full rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 text-left transition hover:border-amber-400 hover:bg-amber-50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-amber-900">{c.message}</span>
                          <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {c.day}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] leading-snug text-amber-800">{c.detail}</div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-2">
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                아직 변경 이력이 없습니다.
              </div>
            ) : (
              history.map((h) => (
                <div
                  key={h.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: h.actorColor }}
                      />
                      <span className="truncate text-xs font-bold text-slate-800">{h.actorName}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      v{h.version} · {formatRelativeTime(h.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs leading-snug text-slate-700">{h.summary}</div>
                  {h.canUndo && (
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onUndo(h.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-slate-400 hover:text-slate-900"
                      >
                        <RotateCcw className="h-3 w-3" /> 이 직전으로 되돌리기
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'memos' && (
          <div className="flex h-full flex-col gap-3">
            <form onSubmit={handleSubmitMemo} className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
              <div className="flex flex-wrap gap-1">
                {TAGS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMemoTag(t)}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                      memoTag === t
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={memoText}
                  onChange={(e) => setMemoText(e.target.value)}
                  placeholder="3명에게 공유할 조율 메모..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-900 px-2.5 text-white hover:bg-slate-800"
                  aria-label="메모 등록"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {memos.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  등록된 메모가 없습니다.
                </div>
              ) : (
                memos.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 transition ${
                      m.resolved
                        ? 'border-slate-100 bg-slate-50/50 opacity-65'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: m.authorColor }}
                        />
                        <span className="text-[11px] font-bold text-slate-800">{m.authorName}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-600">
                          {m.tag}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleMemo(m.id)}
                          className={`rounded p-1 transition ${
                            m.resolved
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-700'
                          }`}
                          title={m.resolved ? '미완료로 표시' : '해결 완료'}
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMemo(m.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="삭제"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <p
                      className={`mt-1 text-xs leading-relaxed text-slate-700 ${
                        m.resolved ? 'line-through' : ''
                      }`}
                    >
                      {m.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
