import { Printer, Droplets, Flame, Snowflake } from 'lucide-react';
import { inkLabel } from '../model/contracts';
import type { DeliveryState } from '../lib/execution';


export function ScheduleBoard({ state }: { state: DeliveryState }) {
  const plan = state.plan;
  if (!plan) return null;
  const maxSlot = Math.max(state.config.horizon, ...plan.tasks.map(task => task.end));
  const cellWidth = 100 / maxSlot;
  return <section className="panel orders-board">
    <div className="panel-head"><h2><Printer size={17} /> 当前排班</h2><span>第 {state.slot} 刻起 · 只含未开印批次</span></div>
    <div className="gantt">
      <div className="gantt-axis">{Array.from({ length: maxSlot }, (_, index) => <span key={index} style={{ left: `${index * cellWidth}%` }}>{index}</span>)}</div>
      {Array.from({ length: state.config.machines }, (_, machine) => <div className="gantt-row" key={machine}>
        <span className="gantt-label">机 {machine + 1}</span>
        <div className="gantt-track">
          {plan.tasks.filter(task => task.machine === machine).map(task => <div
            key={`${task.orderId}-${task.batch}-${task.start}`}
            className={`gantt-block ${task.ink}${task.contaminated ? ' stained' : ''}`}
            style={{ left: `${task.start * cellWidth}%`, width: `${(task.end - task.start) * cellWidth}%` }}
            title={`${task.orderId} 第 ${task.batch + 1} 批 ${task.start}–${task.end} 刻`}
          >{task.glyphs.join('')}</div>)}
          {plan.washes.filter(wash => wash.machine === machine).map(wash => <div
            key={`${wash.machine}-${wash.start}`}
            className="gantt-wash"
            style={{ left: `${wash.start * cellWidth}%`, width: `${(wash.end - wash.start) * cellWidth}%` }}
            title={`洗滚 ${wash.start}–${wash.end}`}
          ><Droplets size={11} /></div>)}
        </div>
      </div>)}
    </div>
    <ul className="board-legend">
      <li><span className="dot carbon" /> {inkLabel('carbon')}</li>
      <li><span className="dot cinnabar" /> {inkLabel('cinnabar')}</li>
      <li><Droplets size={12} /> 洗滚时段</li>
      <li><Flame size={12} /> 沾色批次</li>
      <li><Snowflake size={12} /> 蜡封实物在档</li>
    </ul>
  </section>;
}
