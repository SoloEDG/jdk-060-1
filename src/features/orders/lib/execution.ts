import type { Ink } from '../../../shared/document';
import {
  buildPlan, diagnose, planSet,
  type CopyBias, type Diagnosis, type PlanResult, type Seed, type WaxedCopy,
} from './planner';
import type { OrderDef, ResourceConfig, Strategy } from '../model/contracts';

export type { CopyBias } from './planner';

export type SheetRecord = {
  id: string;
  seq: number;
  orderId: string;
  orderName: string;
  batch: number;
  machine: number;
  start: number;
  end: number;
  ink: Ink;
  glyphs: readonly string[];
  instances: readonly string[];
  washStart: number | null;
  washEnd: number | null;
  washStation: number | null;
  stained: boolean;
  verdict: 'pass' | 'stained';
  quotaAfter: number;
  note: string;
};

export type WashLog = { id: string; machine: number; station: number; start: number; end: number; orderId: string };

export type DeliveryState = {
  config: ResourceConfig;
  orders: readonly OrderDef[];
  lateAdded: boolean;
  slot: number;
  machineFree: readonly number[];
  stationFree: readonly number[];
  quotaUsed: number;
  executed: ReadonlyMap<string, number>;
  waxed: readonly WaxedCopy[];
  dirtySince: readonly number[];
  sheets: readonly SheetRecord[];
  washes: readonly WashLog[];
  strategy: Strategy;
  copyBias: CopyBias;
  plan: PlanResult | null;
  message: string;
};

const strategies: readonly Strategy[] = ['sealFirst', 'cinnabarFirst', 'lateFirst'];

export function startDelivery(config: ResourceConfig, orders: readonly OrderDef[], strategy: Strategy): DeliveryState {
  const base: DeliveryState = {
    config, orders, lateAdded: orders.some(order => order.id === 'late'),
    slot: 0,
    machineFree: Array.from({ length: config.machines }, () => 0),
    stationFree: Array.from({ length: config.washStations }, () => 0),
    quotaUsed: 0, executed: new Map(), waxed: [],
    dirtySince: Array.from({ length: config.machines }, () => 0),
    sheets: [], washes: [], strategy, copyBias: 'first', plan: null, message: '',
  };
  return replan(base, strategy, 'first');
}

export function seedOf(state: DeliveryState): Seed {
  return {
    startSlot: state.slot,
    copyBias: state.copyBias,
    machineFree: state.machineFree,
    stationFree: state.stationFree,
    quotaUsed: state.quotaUsed,
    executed: state.executed,
    waxed: state.waxed.filter(copy => copy.until > state.slot),
    dirtySince: state.dirtySince,
  };
}

/** Rebuilds the plan the desk will execute, starting from the live evidence on the bench. */
export function replan(state: DeliveryState, strategy: Strategy, copyBias: CopyBias, note?: string): DeliveryState {
  const plan = buildPlan(state.config, state.orders, strategy, { ...seedOf(state), copyBias });
  return { ...state, strategy, copyBias, plan, message: note ?? state.message };
}

export function currentPlans(state: DeliveryState) {
  return planSet(state.config, state.orders, seedOf(state), strategies);
}

export function remainingPullQuota(state: DeliveryState) {
  return Math.max(0, state.config.quota - state.quotaUsed);
}

export type PullOutcome = {
  state: DeliveryState;
  sheet: SheetRecord | null;
  message: string;
};

export function pullNext(state: DeliveryState): PullOutcome {
  if (remainingPullQuota(state) <= 0) {
    const message = '开印配额已用尽，不能再拉杆。';
    return { state: { ...state, message }, sheet: null, message };
  }
  const plan = state.plan ?? buildPlan(state.config, state.orders, state.strategy, seedOf(state));
  const task = plan.tasks.slice().sort((a, b) =>
    a.start - b.start || a.machine - b.machine || a.batch - b.batch)[0];
  if (!task) {
    const reasons = diagnose([plan], state.config, state.orders).reasons;
    const message = `无可印批次：${reasons[0] ?? '排班已空。'}`;
    return { state: { ...state, message }, sheet: null, message };
  }
  if (task.start >= state.config.horizon) {
    const message = '下一批已超出排班时限，请改资源或拆封时刻。';
    return { state: { ...state, message }, sheet: null, message };
  }

  const order = state.orders.find(item => item.id === task.orderId)!;
  const stained = task.contaminated;
  const washEnd = task.washStart !== null ? task.washStart + state.config.washDuration : null;
  const quotaAfter = state.config.quota - state.quotaUsed - 1;

  const executed = new Map(state.executed);
  if (!stained) executed.set(order.id, (executed.get(order.id) ?? 0) + 1);

  const dirtySince = [...state.dirtySince];
  if (task.washStart !== null) dirtySince[task.machine] = 0;
  if (order.ink === 'cinnabar') dirtySince[task.machine] = task.end;

  let waxed = [...state.waxed];
  const seal = order.seal;
  if (!stained && seal && task.batch === 0) {
    const copies: WaxedCopy[] = task.glyphs.map((glyph, index) => ({
      instanceId: task.instances[index], glyph, orderId: order.id, until: Math.max(task.end, seal.releaseSlot),
    }));
    waxed = [...waxed.filter(copy => !copies.some(item => item.instanceId === copy.instanceId)), ...copies];
  }

  const washes = [...state.washes];
  if (task.washStart !== null) {
    washes.push({
      id: `wash-${washes.length + 1}`, machine: task.machine, station: task.washStation ?? 0,
      start: task.washStart, end: washEnd!, orderId: order.id,
    });
  }

  const machineFree = [...state.machineFree];
  machineFree[task.machine] = washEnd !== null ? Math.max(task.end, washEnd) : task.end;
  const stationFree = [...state.stationFree];
  if (washEnd !== null && task.washStation !== null) stationFree[task.washStation] = washEnd;

  const sheet: SheetRecord = {
    id: `sheet-${state.sheets.length + 1}`,
    seq: state.sheets.length + 1,
    orderId: order.id,
    orderName: order.name,
    batch: task.batch,
    machine: task.machine,
    start: task.start,
    end: task.end,
    ink: order.ink,
    glyphs: task.glyphs,
    instances: task.instances,
    washStart: task.washStart,
    washEnd,
    washStation: task.washStation,
    stained,
    verdict: stained ? 'stained' : 'pass',
    quotaAfter,
    note: stained
      ? '墨滚未洗，朱砂沾到黑字；此张验印不通过，不记入交清的批数。'
      : task.washStart !== null
        ? `先在第 ${task.washStation! + 1} 座洗墨台洗滚 ${state.config.washDuration} 刻，再开印。`
        : '墨滚干净，字向、字序与谜句一致。',
  };

  const remaining: PlanResult = {
    ...plan,
    tasks: plan.tasks.filter(item => item.id !== task.id),
    pulls: plan.tasks.length - 1,
  };

  const nextState: DeliveryState = {
    ...state,
    slot: Math.max(state.slot, task.end),
    machineFree, stationFree,
    quotaUsed: state.quotaUsed + 1,
    executed, waxed, dirtySince,
    sheets: [...state.sheets, sheet],
    washes,
    plan: remaining,
    message: stained ? `${order.name} 第 ${task.batch + 1} 批沾色，验印不通过。` : `${order.name} 第 ${task.batch + 1} 批验印通过。`,
  };
  return { state: nextState, sheet, message: nextState.message };
}

export function addLateOrder(state: DeliveryState, late: OrderDef): DeliveryState {
  if (state.lateAdded) return state;
  const orders = [...state.orders, late];
  const next: DeliveryState = { ...state, orders, lateAdded: true, plan: null };
  const best = planSet(next.config, orders, seedOf(next), strategies).best;
  return replan(next, best?.strategy ?? state.strategy, best?.copyBias ?? state.copyBias,
    `「${late.name}」于第 ${state.slot} 刻送到，关单已重排；已验印凭据与蜡封实物原地不动。`);
}

export function choosePlan(state: DeliveryState, plan: Pick<PlanResult, 'strategy' | 'copyBias'>): DeliveryState {
  return replan(state, plan.strategy, plan.copyBias,
    '已按所选方案重排未开印批次；已验印凭据与蜡封实物不动。');
}

export function configure(state: DeliveryState, patch: Partial<ResourceConfig>): DeliveryState {
  const config = { ...state.config, ...patch };
  const dirtySince = Array.from({ length: config.machines }, (_, index) => state.dirtySince[index] ?? 0);
  const machineFree = Array.from({ length: config.machines }, (_, index) => state.machineFree[index] ?? state.slot);
  const stationFree = Array.from({ length: config.washStations }, (_, index) => state.stationFree[index] ?? state.slot);
  const next: DeliveryState = {
    ...state, config, dirtySince, machineFree, stationFree, plan: null,
    message: '资源已改，未开印的批次已重排；已验印凭据原地不动。',
  };
  return replan(next, state.strategy, state.copyBias);
}

export type DeliveryReport = {
  diagnosis: Diagnosis;
  onTime: readonly string[];
  late: readonly string[];
  pulled: number;
  remainingQuota: number;
  heldNow: readonly { instanceId: string; glyph: string; orderId: string; until: number }[];
  stained: number;
};

export function report(state: DeliveryState): DeliveryReport {
  const projection = buildPlan(state.config, state.orders, state.strategy, { ...seedOf(state), copyBias: state.copyBias });
  const diagnosis = diagnose([projection], state.config, state.orders);
  const onTime: string[] = [];
  const late: string[] = [];
  for (const order of state.orders) {
    const stained = state.sheets.filter(sheet => sheet.orderId === order.id && sheet.stained).length;
    const outcome = projection.outcomes.find(item => item.orderId === order.id);
    const ok = stained === 0 && Boolean(outcome?.onTime);
    (ok ? onTime : late).push(order.id);
  }
  return {
    diagnosis,
    onTime, late,
    pulled: state.sheets.length,
    remainingQuota: remainingPullQuota(state),
    heldNow: state.waxed.filter(copy => copy.until > state.slot)
      .map(copy => ({ instanceId: copy.instanceId, glyph: copy.glyph, orderId: copy.orderId, until: copy.until })),
    stained: state.sheets.filter(sheet => sheet.stained).length,
  };
}

export { diagnose, planSet };
