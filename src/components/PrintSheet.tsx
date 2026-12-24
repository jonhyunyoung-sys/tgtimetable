import { DAYS, HOMEROOM_TEACHER_ID, PERIODS, TimetableState } from '../../shared/types.ts';
import { buildRealTimeBlocks, getLessonInterval, getLessonTimeBlockId } from '../../shared/conflicts.ts';

interface PrintSheetProps {
  state: TimetableState;
}

export function PrintSheet({ state }: PrintSheetProps) {
  const roomMap = new Map(state.rooms.map((r) => [r.id, r]));
  const teacherMap = new Map(state.teachers.map((t) => [t.id, t]));
  const timeBlocks = buildRealTimeBlocks(state.schedules);

  return (
    <div className="print-only hidden bg-white p-2 text-slate-900">
      <div className="mb-4 flex items-end justify-between border-b-2 border-slate-900 pb-2">
        <div>
          <h1 className="text-xl font-extrabold">{state.title}</h1>
          <p className="text-xs text-slate-600">과학·체육 교과전담 및 특별실 시간표 (출력일: {new Date().toLocaleDateString('ko-KR')})</p>
        </div>
        <div className="text-right text-[11px] text-slate-600">
          퇴계초등학교
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {state.teachers.map((teacher) => (
          <div key={teacher.id} className="break-inside-avoid rounded border border-slate-400">
            <div className="border-b border-slate-400 bg-slate-100 px-2 py-1 text-center text-xs font-bold">
              {teacher.name} ({teacher.subject === 'science' ? '과학' : '체육'})
            </div>
            <table className="w-full table-fixed border-collapse text-center text-[10px]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50">
                  <th className="w-8 border-r border-slate-300 py-0.5">교시</th>
                  {DAYS.map((d) => (
                    <th key={d} className="border-r border-slate-300 py-0.5 last:border-r-0">{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((p) => (
                  <tr key={p} className="border-b border-slate-200 last:border-b-0">
                    <td className="border-r border-slate-300 py-1 font-bold">{p}</td>
                    {DAYS.map((d) => {
                      const l = state.lessons.find(
                        (x) => x.teacherId === teacher.id && x.day === d && x.period === p,
                      );
                      const room = l?.roomId && l.roomId !== 'classroom' ? roomMap.get(l.roomId) : null;
                      const iv = l ? getLessonInterval(l, state.schedules) : null;
                      return (
                        <td key={d} className="border-r border-slate-200 py-1 last:border-r-0">
                          {l ? (
                            <div>
                              <div className="font-bold">{l.classLabel}</div>
                              <div className="text-[8px] text-slate-600">
                                {l.roomId === null ? '미배정' : l.roomId === 'classroom' ? '교실' : room?.shortName}
                                {iv ? ` · ${iv.startStr}` : ''}
                              </div>
                            </div>
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {/* Second page: Per-room weekly timetables (real-time blocks with lunch separated) */}
      <div className="print-page-break pt-2">
        <div className="mb-4 flex items-end justify-between border-b-2 border-slate-900 pb-2">
          <div>
            <h1 className="text-xl font-extrabold">{state.title} — 특별실별 주간 시간표</h1>
            <p className="text-xs text-slate-600">실제 시간대 기준(점심·4교시 시차 분리) 이용 현황 (출력일: {new Date().toLocaleDateString('ko-KR')})</p>
          </div>
          <div className="text-right text-[11px] text-slate-600">
            퇴계초등학교
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {state.rooms.map((room) => (
            <div key={room.id} className="break-inside-avoid rounded border border-slate-400">
              <div className="border-b border-slate-400 bg-slate-100 px-2 py-1 text-center text-xs font-bold">
                {room.name} ({room.floor} · {room.category === 'science' ? '과학' : '체육'} · 수용 {room.capacity}반)
              </div>
              <table className="w-full table-fixed border-collapse text-center text-[10px]">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50">
                    <th className="w-[62px] border-r border-slate-300 py-0.5">실제시간</th>
                    {DAYS.map((d) => (
                      <th key={d} className="border-r border-slate-300 py-0.5 last:border-r-0">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {timeBlocks.map((block) => (
                    <tr key={block.id} className="border-b border-slate-200 last:border-b-0">
                      <td className="border-r border-slate-300 py-0.5 leading-tight">
                        <div className="font-mono text-[8px] font-bold">{block.rangeLabel}</div>
                        {block.shortNote && (
                          <div className="text-[7px] text-amber-800">{block.shortNote}</div>
                        )}
                      </td>
                      {DAYS.map((d) => {
                        const slotLessons = state.lessons
                          .filter(
                            (x) =>
                              x.roomId === room.id &&
                              x.day === d &&
                              getLessonTimeBlockId(x, state.schedules) === block.id,
                          )
                          .sort(
                            (a, b) =>
                              getLessonInterval(a, state.schedules).startMin -
                              getLessonInterval(b, state.schedules).startMin,
                          );
                        return (
                          <td key={d} className="border-r border-slate-200 py-1 align-top last:border-r-0">
                            {slotLessons.map((l) => {
                              const iv = getLessonInterval(l, state.schedules);
                              return (
                                <div key={l.id} className="leading-tight">
                                  <span className="text-[7.5px] font-semibold">
                                    [{l.subject === 'science' ? '과' : '체'}]
                                  </span>{' '}
                                  <span className="font-bold">{l.classLabel}</span>{' '}
                                  <span className="text-[8px] text-slate-600">
                                    {l.teacherId === HOMEROOM_TEACHER_ID
                                      ? '담임'
                                      : (teacherMap.get(l.teacherId)?.name ?? '교사 미정')}
                                  </span>
                                  <div className="text-[7.5px] text-slate-500">{iv.startStr}</div>
                                </div>
                              );
                            })}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {/* Classroom (general) weekly summary if present */}
          {state.lessons.some((l) => l.roomId === 'classroom') && (
            <div className="break-inside-avoid rounded border border-slate-400">
              <div className="border-b border-slate-400 bg-slate-100 px-2 py-1 text-center text-xs font-bold">
                교실(일반) · 각 반 교실 (배치 상한 없음)
              </div>
              <table className="w-full table-fixed border-collapse text-center text-[10px]">
                <thead>
                  <tr className="border-b border-slate-300 bg-slate-50">
                    <th className="w-[62px] border-r border-slate-300 py-0.5">실제시간</th>
                    {DAYS.map((d) => (
                      <th key={d} className="border-r border-slate-300 py-0.5 last:border-r-0">{d}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {timeBlocks.map((block) => (
                    <tr key={block.id} className="border-b border-slate-200 last:border-b-0">
                      <td className="border-r border-slate-300 py-0.5 leading-tight">
                        <div className="font-mono text-[8px] font-bold">{block.rangeLabel}</div>
                        {block.shortNote && (
                          <div className="text-[7px] text-amber-800">{block.shortNote}</div>
                        )}
                      </td>
                      {DAYS.map((d) => {
                        const slotLessons = state.lessons
                          .filter(
                            (x) =>
                              x.roomId === 'classroom' &&
                              x.day === d &&
                              getLessonTimeBlockId(x, state.schedules) === block.id,
                          )
                          .sort(
                            (a, b) =>
                              getLessonInterval(a, state.schedules).startMin -
                              getLessonInterval(b, state.schedules).startMin,
                          );
                        return (
                          <td key={d} className="border-r border-slate-200 py-1 align-top last:border-r-0">
                            {slotLessons.map((l) => {
                              const iv = getLessonInterval(l, state.schedules);
                              return (
                                <div key={l.id} className="leading-tight">
                                  <span className="text-[7.5px] font-semibold">
                                    [{l.subject === 'science' ? '과' : '체'}]
                                  </span>{' '}
                                  <span className="font-bold">{l.classLabel}</span>{' '}
                                  <span className="text-[8px] text-slate-600">
                                    {l.teacherId === HOMEROOM_TEACHER_ID
                                      ? '담임'
                                      : (teacherMap.get(l.teacherId)?.name ?? '교사 미정')}
                                  </span>
                                  <div className="text-[7.5px] text-slate-500">{iv.startStr}</div>
                                </div>
                              );
                            })}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
