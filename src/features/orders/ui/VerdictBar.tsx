import { AlertTriangle, BadgeCheck, OctagonAlert } from 'lucide-react';
import type { DeliveryReport } from '../lib/execution';
import type { OrderDef } from '../model/contracts';

export function VerdictBar({ report, orders, onDiagnose }: {
  report: DeliveryReport;
  orders: readonly OrderDef[];
  onDiagnose: () => void;
}) {
  const names = (ids: readonly string[]) => ids.map(id => orders.find(order => order.id === id)?.name ?? id).join('、');
  return <section className="panel orders-verdict">
    <div className="panel-head"><h2><BadgeCheck size={17} /> 交卷判断</h2><span>按当前实印与剩余排班</span></div>
    <div className="verdict-body">
      <div className="verdict-col ok"><strong>可按时交</strong><span>{report.onTime.length ? names(report.onTime) : '暂无'}</span></div>
      <div className="verdict-col bad"><strong>会失约</strong><span>{report.late.length ? names(report.late) : '暂无'}</span></div>
      <div className="verdict-col"><strong>剩余配额</strong><span>{report.remainingQuota} 次 · 沾色 {report.stained} 张</span></div>
    </div>
    {report.late.length > 0 && <div className="diagnosis">
      <div className="diagnosis-top"><OctagonAlert size={16} /> 最早失约：{names(report.diagnosis.orderId ? [report.diagnosis.orderId] : []) || '—'}{report.diagnosis.finish !== null && report.diagnosis.dueSlot !== null ? `（第 ${report.diagnosis.finish} 刻印完 / 约第 ${report.diagnosis.dueSlot} 刻）` : ''}</div>
      <ol className="diagnosis-list">{report.diagnosis.reasons.map((reason, index) => <li key={index}><AlertTriangle size={12} /> {reason}</li>)}</ol>
      <button type="button" className="diagnose-btn" onClick={onDiagnose}>取更稳的排法（只动未开印批）</button>
    </div>}
    {report.late.length === 0 && <p className="note ok-note"><BadgeCheck size={13} /> 全部契约都能在同一天交清，按当前排法逐批拉杆即可。</p>}
  </section>;
}
