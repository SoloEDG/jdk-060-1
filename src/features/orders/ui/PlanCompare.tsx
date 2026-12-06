import { GitCompareArrows, Check } from 'lucide-react';
import { holdingPreview, planLabel, planBlocks } from '../lib/planner';
import type { PlanResult } from '../lib/planner';
import type { OrderDef } from '../model/contracts';

export function PlanCompare({ plans, chosen, orders, onChoose }: {
  plans: readonly PlanResult[];
  chosen: Pick<PlanResult, 'strategy' | 'copyBias'> | null;
  orders: readonly OrderDef[];
  onChoose: (plan: PlanResult) => void;
}) {
  if (!plans.length) return null;
  return <section className="panel orders-plans">
    <div className="panel-head"><h2><GitCompareArrows size={17} /> 方案对照</h2><span>{plans.length} 种排法 · 实印前选一种</span></div>
    <div className="plan-grid">{plans.map(plan => {
      const active = Boolean(chosen) && chosen?.strategy === plan.strategy && chosen?.copyBias === plan.copyBias;
      const held = holdingPreview(plan);
      return <article key={`${plan.strategy}-${plan.copyBias}`} className={'plan-card ' + (plan.feasible ? 'feasible ' : 'tight ') + (active ? 'chosen' : '')}>
        <div className="plan-top">
          <strong>{planLabel(plan)}</strong>
          {active ? <Check size={16} aria-label="已选" /> : <span className={plan.feasible ? 'tag ok' : 'tag bad'}>{plan.feasible ? '全单可交' : '会失约'}</span>}
        </div>
        <div className="plan-finishes">{planBlocks(plan, orders).map(block => <div key={block.order.id} className="finish-row">
          <span>{block.order.name}</span>
          <span>{block.finish !== null ? `第 ${block.finish} 刻` : block.settled ? '已验完' : '排不进'}<small> / 约 {block.order.dueSlot}</small></span>
        </div>)}</div>
        <div className="plan-holds">
          <span>封存实物</span>
          <span>{held.length ? held.join('、') : '无（用备用字）'}</span>
        </div>
        <div className="plan-pulls">开印 {plan.pulls} 次 · 洗滚 {plan.washes.length} 次</div>
        <button type="button" className="plan-choose" onClick={() => onChoose(plan)}>{active ? '当前排法' : '按此排法'}</button>
      </article>;
    })}</div>
  </section>;
}
