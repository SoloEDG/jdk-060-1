import { Gauge, Droplets, Layers, PackageOpen, ClipboardList } from 'lucide-react';
import { caseGlyphs } from '../model/contracts';
import type { ResourceConfig } from '../model/contracts';

type Props = {
  config: ResourceConfig;
  onChange: (patch: Partial<ResourceConfig>) => void;
  quotaUsed: number;
  pulled: number;
};

export function ResourceControls({ config, onChange, quotaUsed, pulled }: Props) {
  const spare = new Set(config.spareSorts);
  function toggleSpare(glyph: string) {
    onChange({ spareSorts: spare.has(glyph) ? config.spareSorts.filter(item => item !== glyph) : [...config.spareSorts, glyph] });
  }
  return <section className="panel orders-resources">
    <div className="panel-head"><h2><Gauge size={17} /> 资源台</h2><span>改动只重排未开印的单</span></div>
    <div className="resource-grid">
      <label><span><Layers size={14} /> 印机</span>
        <input type="number" min={1} max={4} value={config.machines}
          onChange={event => onChange({ machines: clamp(event.currentTarget.valueAsNumber, 1, 4) })} />
      </label>
      <label><span><Droplets size={14} /> 洗墨台</span>
        <input type="number" min={0} max={3} value={config.washStations}
          onChange={event => onChange({ washStations: clamp(event.currentTarget.valueAsNumber, 0, 3) })} />
      </label>
      <label><span>洗滚用时</span>
        <input type="number" min={1} max={4} value={config.washDuration}
          onChange={event => onChange({ washDuration: clamp(event.currentTarget.valueAsNumber, 1, 4) })} />
      </label>
      <label><span><PackageOpen size={14} /> 总配额</span>
        <input type="number" min={1} max={40} value={config.quota}
          onChange={event => onChange({ quota: clamp(event.currentTarget.valueAsNumber, 1, 40) })} />
        <small className="quota-read">已拉 {pulled} 次 · 用 {quotaUsed} 额度</small>
      </label>
      <label className="inline"><span>洗滚</span>
        <select value={config.washMode} onChange={event => onChange({ washMode: event.currentTarget.value as ResourceConfig['washMode'] })}>
          <option value="wash">照常洗滚</option>
          <option value="skip">跳过洗滚</option>
        </select>
      </label>
    </div>
    <div className="spare-row">
      <span className="spare-label"><ClipboardList size={14} /> 备用字</span>
      <div className="spare-chips">{caseGlyphs.map(glyph => <button
        key={glyph}
        type="button"
        aria-pressed={spare.has(glyph)}
        className="spare-chip"
        onClick={() => toggleSpare(glyph)}
      >{glyph}<small>{spare.has(glyph) ? 2 : 1}</small></button>)}</div>
    </div>
  </section>;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
