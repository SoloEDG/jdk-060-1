import type { Ink } from '../../../shared/document';

export const caseGlyphs = ['雨', '门', '开', '见', '月', '河', '落', '照', '山', '风', '日', '石'] as const;

export type OrderKind = 'sealed' | 'cinnabar' | 'standard';

export type OrderDef = {
  id: string;
  name: string;
  kind: OrderKind;
  word: readonly string[];
  ink: Ink;
  batches: number;
  dueSlot: number;
  arriveSlot: number;
  seal?: { releaseSlot: number };
  note: string;
};

export type WashMode = 'wash' | 'skip';

export type ResourceConfig = {
  machines: number;
  washStations: number;
  washDuration: number;
  washMode: WashMode;
  quota: number;
  spareSorts: readonly string[];
  horizon: number;
};

export type Strategy = 'sealFirst' | 'cinnabarFirst' | 'lateFirst';

export type PlannedTask = {
  id: string;
  orderId: string;
  batch: number;
  machine: number;
  start: number;
  end: number;
  ink: Ink;
  washStart: number | null;
  washStation: number | null;
  glyphs: readonly string[];
  instances: readonly string[];
  constraint: Constraint;
  contaminated: boolean;
};

export type PlannedWash = {
  id: string;
  machine: number;
  station: number;
  start: number;
  end: number;
  orderId: string;
};

export type Constraint = 'arrival' | 'release' | 'predecessor' | 'machine' | 'wash' | 'sorts' | 'horizon' | 'none';

export const constraintLabel: Record<Constraint, string> = {
  arrival: '订单尚未送到',
  release: '蜡封未到拆封时刻',
  predecessor: '前一批尚未印完',
  machine: '印机被占用',
  wash: '等洗墨台',
  sorts: '字块仍被封存或在版',
  horizon: '超出排班时限',
  none: '顺排无阻',
};

export const defaultConfig: ResourceConfig = {
  machines: 2,
  washStations: 1,
  washDuration: 2,
  washMode: 'wash',
  quota: 9,
  spareSorts: ['开'],
  horizon: 12,
};

export const baseContracts: readonly OrderDef[] = [
  {
    id: 'seal',
    name: '蜡封首单',
    kind: 'sealed',
    word: ['雨', '落', '开', '门'],
    ink: 'carbon',
    batches: 3,
    dueSlot: 8,
    arriveSlot: 0,
    seal: { releaseSlot: 4 },
    note: '头样获准后，真字版连字块被蜡封，锁到第 4 刻才拆。封着时不能取下重排。',
  },
  {
    id: 'cinnabar',
    name: '朱砂单',
    kind: 'cinnabar',
    word: ['月', '照', '山', '河'],
    ink: 'cinnabar',
    batches: 3,
    dueSlot: 8,
    arriveSlot: 0,
    note: '朱砂会顺着同一只墨滚沾到后续黑字。换墨前若不洗滚，沾色会逐张留下。',
  },
];

export const lateContract: OrderDef = {
  id: 'late',
  name: '晚到急单',
  kind: 'standard',
  word: ['门', '开', '见', '月'],
  ink: 'carbon',
  batches: 1,
  dueSlot: 9,
  arriveSlot: 5,
  note: '第 5 刻才送到，只印一批。要用「门、开、见、月」，与首单、朱砂单同时争字块和机位。',
};

export function contractsFor(includeLate: boolean): readonly OrderDef[] {
  return includeLate ? [...baseContracts, lateContract] : [...baseContracts];
}

export function glyphCapacity(config: ResourceConfig): Record<string, number> {
  const capacity: Record<string, number> = {};
  for (const glyph of caseGlyphs) capacity[glyph] = 1;
  for (const glyph of config.spareSorts) capacity[glyph] = Math.max(capacity[glyph] ?? 0, 2);
  return capacity;
}

export function inkLabel(ink: Ink) {
  return ink === 'cinnabar' ? '朱砂' : '松烟';
}
