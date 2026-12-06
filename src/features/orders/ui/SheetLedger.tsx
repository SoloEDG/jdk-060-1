import { Flame, Snowflake, Droplets } from 'lucide-react';
import type { SheetRecord } from '../lib/execution';
import type { DeliveryState } from '../lib/execution';

export function SheetLedger({ state }: { state: DeliveryState }) {
  return <section className="panel orders-ledger">
    <div className="panel-head"><h2><Flame size={17} /> 验印流水</h2><span>{state.sheets.length} 张 · 逐张可查</span></div>
    {state.sheets.length === 0 && <p className="note">还没有拉过杆。每拉一次都会留下独立样张，印后能查用字、沾色和剩余配额。</p>}
    {state.sheets.length > 0 && <div className="ledger-table">
      <div className="ledger-head">
        <span>序</span><span>单 / 批</span><span>时刻</span><span>机</span><span>用字</span><span>墨 / 洗滚</span><span>验印</span><span>余配额</span>
      </div>
      {state.sheets.map(sheet => <div key={sheet.id} className={'ledger-row ' + sheet.verdict}>
        <span className="ledger-seq">{sheet.seq}</span>
        <span className="ledger-order">{sheet.orderName}<small>第 {sheet.batch + 1} 批</small></span>
        <span>第 {sheet.start}–{sheet.end} 刻</span>
        <span>机 {sheet.machine + 1}</span>
        <span className="ledger-glyphs">{sheet.glyphs.map((glyph, index) => <b key={index} title={sheet.instances[index]}>{glyph}</b>)}</span>
        <span className="ledger-ink">
          {sheet.ink === 'cinnabar' ? '朱砂' : '松烟'}
          {sheet.washEnd !== null
            ? <em><Droplets size={11} /> 洗滚 {sheet.washStart}–{sheet.washEnd}</em>
            : sheet.stained ? <em className="stain"><Flame size={11} /> 未洗滚</em> : null}
        </span>
        <span className={'ledger-verdict ' + sheet.verdict}>{sheet.stained ? '沾色不通过' : '通过'}</span>
        <span className="ledger-quota">{sheet.quotaAfter}</span>
      </div>)}
    </div>}
    {state.sheets.some(sheet => sheet.stained) && <p className="note stain-note"><Flame size={13} /> 沾色张不计入交清批数；如需交清，要重新洗滚后再印。</p>}
  </section>;
}

export function HoldingTray({ state }: { state: DeliveryState }) {
  const held = state.waxed.filter(copy => copy.until > state.slot);
  return <section className="panel orders-holds">
    <div className="panel-head"><h2><Snowflake size={17} /> 蜡封实物</h2><span>第 {state.slot} 刻在档</span></div>
    {held.length === 0 && <p className="note">没有在封的字块。首单头样验印通过后，真字版会被蜡封。</p>}
    {held.length > 0 && <div className="hold-chip-row">{held.map(copy => <div key={copy.instanceId} className="hold-chip">
      <b>{copy.glyph}</b>
      <small>{copy.instanceId}</small>
      <small>第 {copy.until} 刻解封</small>
    </div>)}</div>}
    {held.length > 0 && <p className="note">这四枚真字块不可拆、不可借；已验印的样张也照样留在场上，晚单来了只能绕开。</p>}
  </section>;
}
