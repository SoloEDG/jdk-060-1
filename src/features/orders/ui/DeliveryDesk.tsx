import { useState } from 'react';
import { Printer, RotateCcw } from 'lucide-react';
import { addLateOrder, choosePlan, configure, currentPlans, pullNext, report, startDelivery } from '../lib/execution';
import type { DeliveryState } from '../lib/execution';
import type { PlanResult } from '../lib/planner';
import type { OrderDef, ResourceConfig } from '../model/contracts';
import { ContractList } from './ContractList';
import { PlanCompare } from './PlanCompare';
import { ResourceControls } from './ResourceControls';
import { ScheduleBoard } from './ScheduleBoard';
import { HoldingTray, SheetLedger } from './SheetLedger';
import { VerdictBar } from './VerdictBar';

export function DeliveryDesk({ config, late, initialOrders }: {
  config: ResourceConfig;
  late: OrderDef;
  initialOrders: readonly OrderDef[];
}) {
  const [state, setState] = useState<DeliveryState>(() => startDelivery(config, initialOrders, 'sealFirst'));
  const plans = currentPlans(state);
  const chosen = state.plan;
  const reportData = report(state);

  return <main className="orders-desk">
    <div className="orders-head">
      <h1>交单台</h1>
      <p>三张同一天交卷的契约。选方案、拉杆实印，逐张验字、沾色与余配额；临时加单后只重排未开印的部分。</p>
    </div>
    <div className="orders-grid">
      <div className="orders-col left">
        <ResourceControls config={state.config} onChange={patch => setState(current => configure(current, patch))}
          quotaUsed={state.quotaUsed} pulled={state.sheets.length} />
        <ContractList orders={state.orders} executed={state.executed} lateAdded={state.lateAdded}
          onAddLate={() => setState(current => addLateOrder(current, late))} />
      </div>
      <div className="orders-col central">
        <PlanCompare plans={plans.results} chosen={chosen} orders={state.orders} onChoose={plan => setState(current => choosePlan(current, plan))} />
        <ScheduleBoard state={state} />
        <VerdictBar report={reportData} orders={state.orders} onDiagnose={() => setState(current => choosePlan(current, plans.best ?? { strategy: 'sealFirst', copyBias: 'first' }))} />
      </div>
      <div className="orders-col right">
        <section className="panel orders-press">
          <div className="panel-head"><h2><Printer size={17} /> 开印</h2><span>第 {state.slot} 刻</span></div>
          <div className="press-body">
            <div className="press-clock">当前刻 <output>{state.slot}</output> / {state.config.horizon}</div>
            <div className="press-quota">配额 {state.quotaUsed} / {state.config.quota}</div>
            <button type="button" className="primary pull-btn" onClick={() => setState(current => pullNext(current).state)}>
              <Printer size={18} /> 拉杆印下一批
            </button>
            <button type="button" className="reset-btn" onClick={() => setState(current => startDelivery(current.config, initialOrders, 'sealFirst'))}>
              <RotateCcw size={15} /> 重开交单台
            </button>
            <p className="press-message">{state.message || '先看方案对照，按一种排法逐批拉杆。'}</p>
          </div>
        </section>
        <HoldingTray state={state} />
        <SheetLedger state={state} />
      </div>
    </div>
  </main>;
}
