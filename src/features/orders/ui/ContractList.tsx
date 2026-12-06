import { ScrollText, PenLine, Truck } from 'lucide-react';
import { inkLabel, type OrderDef } from '../model/contracts';

export function ContractList({ orders, executed, lateAdded, onAddLate }: {
  orders: readonly OrderDef[];
  executed: ReadonlyMap<string, number>;
  lateAdded: boolean;
  onAddLate: () => void;
}) {
  return <section className="panel orders-contracts">
    <div className="panel-head"><h2><ScrollText size={17} /> 契约</h2><span>{orders.length} 张 · 同日交卷</span></div>
    <ul className="contract-list">{orders.map(order => {
      const done = executed.get(order.id) ?? 0;
      return <li key={order.id} className={`contract ${order.kind}`}>
        <div className="contract-top">
          <strong>{order.name}</strong>
          <span className="contract-due">第 {order.dueSlot} 刻交</span>
        </div>
        <div className="contract-word">{order.word.map((glyph, index) => <b key={index}>{glyph}</b>)}</div>
        <div className="contract-meta">
          <span>{inkLabel(order.ink)}墨</span>
          <span>共 {order.batches} 批</span>
          <span>已验 {done} / {order.batches} 批</span>
          {order.seal && <span className="seal-tag">蜡封至第 {order.seal.releaseSlot} 刻</span>}
          {order.arriveSlot > 0 && <span className="arrive-tag">第 {order.arriveSlot} 刻送到</span>}
        </div>
        <p className="contract-note">{order.note}</p>
      </li>;
    })}</ul>
    {!lateAdded && <button type="button" className="add-late" onClick={onAddLate}>
      <Truck size={16} /> 临时加单（第 5 刻送到，第 9 刻交，争「门、开、见、月」）
    </button>}
    {lateAdded && <p className="note"><PenLine size={13} /> 晚单已在场上；已验印的凭据和带蜡封的实物不能挪动。</p>}
  </section>;
}
