import { useState } from 'react';
import { Beaker, CalendarRange, Check, Trophy, X } from 'lucide-react';
import { Collaborator } from '../../shared/types.ts';

interface IdentityModalProps {
  currentUser: Collaborator | null;
  onSelect: (user: Collaborator) => void;
  onClose?: () => void;
}

const PRESETS: Array<{ id: string; role: string; defaultName: string; color: string; desc: string; icon: 'science' | 'pe' | 'lead' }> = [
  {
    id: 'slot-science',
    role: '과학 담당',
    defaultName: '과학 담당',
    color: '#0D9488',
    desc: '과학실 1·2 및 연강 블록 조정',
    icon: 'science',
  },
  {
    id: 'slot-pe',
    role: '체육 담당',
    defaultName: '체육 담당',
    color: '#EA580C',
    desc: '4층·2층 다목적실 및 운동장 배정',
    icon: 'pe',
  },
  {
    id: 'slot-lead',
    role: '총괄 조정',
    defaultName: '총괄 조정',
    color: '#4F46E5',
    desc: '학년별 시정표 및 전체 충돌 검토',
    icon: 'lead',
  },
];

const COLORS = ['#0D9488', '#EA580C', '#4F46E5', '#0284C7', '#7C3AED', '#DB2777'];

export function IdentityModal({ currentUser, onSelect, onClose }: IdentityModalProps) {
  const [selectedId, setSelectedId] = useState<string>(currentUser?.id ?? PRESETS[0].id);
  const preset = PRESETS.find((p) => p.id === selectedId) ?? PRESETS[0];
  const [name, setName] = useState<string>(currentUser?.name ?? preset.defaultName);
  const [color, setColor] = useState<string>(currentUser?.color ?? preset.color);

  const handlePickPreset = (p: (typeof PRESETS)[number]) => {
    setSelectedId(p.id);
    setName(p.defaultName);
    setColor(p.color);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim() || preset.defaultName;
    onSelect({
      id: selectedId,
      name: trimmed,
      role: preset.role,
      color,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
            <CalendarRange className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">퇴계초 특별실 시간표 협업</h2>
            <p className="text-sm text-slate-500">비밀번호 없이 역할을 선택해 바로 함께 편집하세요.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PRESETS.map((p) => {
              const active = selectedId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePickPreset(p)}
                  className={`relative flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                    active
                      ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-900/10'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full text-white"
                      style={{ backgroundColor: p.color }}
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                  <span
                    className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.icon === 'science' ? (
                      <Beaker className="h-4 w-4" />
                    ) : p.icon === 'pe' ? (
                      <Trophy className="h-4 w-4" />
                    ) : (
                      <CalendarRange className="h-4 w-4" />
                    )}
                  </span>
                  <div className="text-sm font-semibold text-slate-900">{p.role}</div>
                  <div className="mt-0.5 text-xs leading-snug text-slate-500">{p.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">표시 이름</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={16}
                placeholder="예: 5과학전담 / 과학 담당"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">커서/이력 색상</label>
              <div className="flex gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-7 w-7 rounded-full transition ${
                      color === c ? 'scale-110 ring-2 ring-slate-900 ring-offset-2' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99]"
          >
            {currentUser ? '변경 내용 저장' : '협업 공간 입장하기'}
          </button>
        </form>
      </div>
    </div>
  );
}
