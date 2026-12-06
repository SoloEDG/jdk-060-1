import type { Ink } from '../../../shared/document';
import {
  caseGlyphs, glyphCapacity, type Constraint, type OrderDef, type PlannedTask,
  type PlannedWash, type ResourceConfig, type Strategy,
} from '../model/contracts';

export const printDuration = 2;

export type WaxedCopy = { instanceId: string; glyph: string; orderId: string; until: number };

export type CopyBias = 'first' | 'last';

export type Seed = {
  startSlot: number;
  machineFree: readonly number[];
  stationFree: readonly number[];
  quotaUsed: number;
  executed: ReadonlyMap<string, number>;
  waxed: readonly WaxedCopy[];
  dirtySince: readonly number[];
  copyBias?: CopyBias;
};

export function freshSeed(machines: number, stations: number): Seed {
  return {
    startSlot: 0,
    machineFree: Array.from({ length: machines }, () => 0),
    stationFree: Array.from({ length: stations }, () => 0),
    quotaUsed: 0, executed: new Map(), waxed: [],
    dirtySince: Array.from({ length: machines }, () => 0),
  };
}

export type Holding = {
  instanceId: string;
  glyph: string;
  orderId: string;
  batch: number;
  from: number;
  until: number;
  waxed: boolean;
};

export type OrderOutcome = {
  orderId: string;
  remaining: number;
  total: number;
  finish: number | null;
  dueSlot: number;
  onTime: boolean;
  blocked: string | null;
  contaminated: number;
};

export type PlanResult = {
  strategy: Strategy;
  copyBias: CopyBias;
  tasks: readonly PlannedTask[];
  washes: readonly PlannedWash[];
  holdings: readonly Holding[];
  outcomes: readonly OrderOutcome[];
  feasible: boolean;
  pulls: number;
  signature: string;
  misses: readonly string[];
};

type Instance = { id: string; glyph: string; freeAt: number; reservedFor: string | null };
type Progress = { next: number; earliest: number; tagged: Constraint; blocker: string | null; blocked: string | null };

type Candidate = {
  order: OrderDef;
  machine: number;
  batch: number;
  start: number;
  washStart: number | null;
  washStation: number | null;
  contaminated: boolean;
  constraint: Constraint;
  blocker: string | null;
};

class Simulator {
  config: ResourceConfig;
  orders: readonly OrderDef[];
  strategy: Strategy;
  seed: Seed;
  machineFree: number[];
  dirtySince: number[];
  stationFree: number[];
  instances: Instance[];
  progress = new Map<string, Progress>();
  tasks: PlannedTask[] = [];
  washes: PlannedWash[] = [];
  holdings: Holding[] = [];
  quotaUsed: number;
  private seq = 0;

  copyBias: CopyBias;

  constructor(config: ResourceConfig, orders: readonly OrderDef[], strategy: Strategy, seed: Seed) {
    this.config = config;
    this.orders = orders;
    this.strategy = strategy;
    this.seed = seed;
    this.copyBias = seed.copyBias ?? 'first';
    const start = seed.startSlot;
    this.machineFree = Array.from({ length: config.machines }, (_, index) =>
      Math.max(start, seed.machineFree[index] ?? start));
    this.dirtySince = Array.from({ length: config.machines }, (_, index) => seed.dirtySince[index] ?? 0);
    this.stationFree = Array.from({ length: config.washStations }, (_, index) =>
      Math.max(start, seed.stationFree[index] ?? start));
    this.quotaUsed = seed.quotaUsed;

    const capacity = glyphCapacity(config);
    this.instances = [];
    for (const glyph of caseGlyphs) {
      const count = capacity[glyph] ?? 0;
      for (let index = 0; index < count; index += 1) {
        this.instances.push({ id: `${glyph}#${index + 1}`, glyph, freeAt: start, reservedFor: null });
      }
    }
    for (const copy of seed.waxed) {
      const instance = this.instances.find(item => item.id === copy.instanceId);
      if (instance) instance.freeAt = Math.max(instance.freeAt, copy.until);
    }

    if (strategy === 'lateFirst') {
      for (const glyph of caseGlyphs) {
        const pool = this.instances.filter(item => item.glyph === glyph);
        if (pool.length < 2) continue;
        const claimants = orders.filter(order => order.word.includes(glyph) && (seed.executed.get(order.id) ?? 0) < order.batches);
        if (claimants.length < 2) continue;
        const latest = claimants.slice().sort((a, b) => b.arriveSlot - a.arriveSlot || b.dueSlot - a.dueSlot)[0];
        pool[pool.length - 1].reservedFor = latest.id;
      }
    }

    for (const order of orders) {
      const done = Math.min(seed.executed.get(order.id) ?? 0, order.batches);
      if (done >= order.batches) continue;
      const waxed = seed.waxed.filter(copy => order.word.includes(copy.glyph)).map(copy => copy.until);
      const until = waxed.length ? Math.max(...waxed) : 0;
      const earliest = Math.max(order.arriveSlot, start, done > 0 ? 0 : 0);
      this.progress.set(order.id, {
        next: done,
        earliest: Math.max(earliest, until),
        tagged: until > 0 ? 'release' : done > 0 ? 'none' : 'none',
        blocker: until > 0 ? order.id : null,
        blocked: null,
      });
    }
  }

  rank(order: OrderDef) {
    const base = this.orders.indexOf(order);
    if (this.strategy === 'sealFirst' && order.kind === 'sealed') return -1;
    if (this.strategy === 'cinnabarFirst' && order.kind === 'cinnabar') return -1;
    if (this.strategy === 'lateFirst' && order.kind === 'standard') return -1;
    return base;
  }

  occupant(machine: number, time: number) {
    return this.tasks.find(task => task.machine === machine && task.end === time)?.orderId ?? null;
  }

  eligible(glyph: string, order: OrderDef) {
    const pool = this.instances.filter(item => item.glyph === glyph
      && (item.reservedFor === null || item.reservedFor === order.id));
    return this.copyBias === 'last' ? [...pool].reverse() : pool;
  }

  candidate(order: OrderDef, machine: number): Candidate | null {
    const progress = this.progress.get(order.id)!;
    const batch = progress.next;
    if (batch >= order.batches) return null;
    let start = Math.max(progress.earliest, order.arriveSlot, this.machineFree[machine]);
    let constraint: Constraint = 'none';
    let blocker: string | null = null;

    if (progress.earliest > this.machineFree[machine]) {
      start = progress.earliest;
      constraint = progress.tagged;
      blocker = progress.blocker;
    } else if (this.machineFree[machine] > order.arriveSlot && this.machineFree[machine] > progress.earliest) {
      constraint = 'machine';
      blocker = this.occupant(machine, this.machineFree[machine]);
    }

    let glyphReady = 0;
    for (const glyph of order.word) {
      const pool = this.eligible(glyph, order);
      const earliest = this.copyBias === 'last'
        ? Math.max(...pool.map(item => item.freeAt))
        : Math.min(...pool.map(item => item.freeAt));
      glyphReady = Math.max(glyphReady, pool.length ? earliest : Infinity);
    }
    if (glyphReady === Infinity) {
      progress.blocked = `缺字块「${order.word.find(glyph => this.eligible(glyph, order).length === 0)}」`;
      return null;
    }
    if (glyphReady > start) {
      start = glyphReady;
      constraint = 'sorts';
      blocker = this.waxOwner(order.word);
    }

    let washStart: number | null = null;
    let washStation: number | null = null;
    if (order.ink === 'carbon' && this.dirtySince[machine] > 0) {
      if (this.config.washMode === 'wash') {
        if (this.config.washStations === 0) {
          progress.blocked = '无洗墨台';
          return null;
        }
        const since = Math.max(this.dirtySince[machine], this.machineFree[machine]);
        let wash = Infinity;
        let station = -1;
        this.stationFree.forEach((free, index) => {
          const when = Math.max(since, free);
          if (when < wash) { wash = when; station = index; }
        });
        washStart = wash;
        washStation = station;
        if (wash + this.config.washDuration > start) {
          start = wash + this.config.washDuration;
          constraint = 'wash';
          blocker = null;
        }
      }
    }

    if (start + printDuration > this.config.horizon) {
      progress.blocked = '超出排班时限';
      return null;
    }
    if (this.quotaUsed >= this.config.quota) {
      progress.blocked = '开印配额用完';
      return null;
    }
    const contaminated = order.ink === 'carbon' && this.dirtySince[machine] > 0 && washStart === null;
    return { order, machine, batch, start, washStart, washStation, contaminated, constraint, blocker };
  }

  waxOwner(glyphs: readonly string[]) {
    const owner = this.orders.find(item => item.seal && glyphs.some(glyph => item.word.includes(glyph)));
    return owner?.id ?? null;
  }

  commit(candidate: Candidate) {
    const { order, machine, batch, start, washStart, washStation, contaminated, constraint } = candidate;
    const end = start + printDuration;
    const chosen: Instance[] = [];
    for (const glyph of order.word) {
      const pool = this.eligible(glyph, order);
      const pick = this.copyBias === 'last'
        ? pool.reduce((best, item) => (item.freeAt < best.freeAt ? item : best), pool[0])
        : pool.reduce((best, item) => (item.freeAt <= best.freeAt ? item : best), pool[0]);
      chosen.push(pick);
    }
    const seal = order.seal;
    const waxed = Boolean(seal) && batch === 0;
    const holdUntil = waxed && seal ? Math.max(end, seal.releaseSlot) : end;
    for (const instance of chosen) instance.freeAt = Math.max(instance.freeAt, holdUntil);
    for (const instance of chosen) {
      this.holdings.push({
        instanceId: instance.id, glyph: instance.glyph, orderId: order.id, batch,
        from: start, until: holdUntil, waxed,
      });
    }

    if (washStart !== null && washStation !== null) {
      const washed = this.reserveWash(machine, washStart, washStation, order.id);
      if (washed === null) return false;
    }

    this.tasks.push({
      id: `task-${this.seq += 1}`, orderId: order.id, batch, machine, start, end, ink: order.ink,
      washStart, washStation, glyphs: order.word, instances: chosen.map(item => item.id),
      contaminated, constraint,
    });
    this.machineFree[machine] = end;
    if (order.ink === 'cinnabar') this.dirtySince[machine] = end;
    const sealedNow = Boolean(seal) && batch === 0;
    const nextEarliest = sealedNow && seal ? Math.max(end, seal.releaseSlot) : end;
    this.progress.set(order.id, {
      next: batch + 1, earliest: nextEarliest,
      tagged: sealedNow ? 'release' : 'predecessor',
      blocker: sealedNow ? order.id : null, blocked: null,
    });
    this.quotaUsed += 1;
    return true;
  }

  reserveWash(machine: number, start: number, station: number, orderId: string) {
    const end = start + this.config.washDuration;
    if (!this.stationFree[station] || this.stationFree[station] > start) return null;
    this.stationFree[station] = end;
    this.machineFree[machine] = Math.max(this.machineFree[machine], end);
    this.dirtySince[machine] = 0;
    this.washes.push({ id: `wash-${this.washes.length + 1}`, machine, station, start, end, orderId });
    return end;
  }

  better(next: Candidate, best: Candidate) {
    const nextRank = this.rank(next.order);
    const bestRank = this.rank(best.order);
    if (nextRank !== bestRank) return nextRank < bestRank;
    if (next.start !== best.start) return next.start < best.start;
    return next.order.dueSlot < best.order.dueSlot;
  }

  run(): PlanResult {
    let guard = 0;
    while (guard < 500) {
      guard += 1;
      let best: Candidate | null = null;
      let active = false;
      for (const order of this.orders) {
        if (!this.progress.has(order.id)) continue;
        active = true;
        for (let machine = 0; machine < this.config.machines; machine += 1) {
          const candidate = this.candidate(order, machine);
          if (candidate && (!best || this.better(candidate, best))) best = candidate;
        }
      }
      if (!active || !best) break;
      if (!this.commit(best)) break;
    }

    const outcomes = this.orders.map(order => {
      const progress = this.progress.get(order.id);
      const done = Math.min(this.seed.executed.get(order.id) ?? 0, order.batches);
      const rows = this.tasks.filter(task => task.orderId === order.id);
      const finish = rows.length ? Math.max(...rows.map(task => task.end)) : null;
      const remaining = order.batches - done - rows.length;
      const contaminated = rows.filter(task => task.contaminated).length;
      const late = remaining > 0 || (finish !== null && finish > order.dueSlot) || contaminated > 0;
      return {
        orderId: order.id, remaining, total: order.batches, finish, dueSlot: order.dueSlot,
        onTime: !late, blocked: progress?.blocked ?? (remaining > 0 ? '排不进时限' : null), contaminated,
      };
    });
    const feasible = outcomes.every(item => item.onTime);
    const misses = outcomes.filter(item => !item.onTime).map(item => item.orderId);
    const signature = this.tasks.map(task =>
      `${task.orderId}:${task.batch}@${task.machine}:${task.start}[${task.instances.join(',')}]${task.washStart !== null ? 'w' + task.washStart : ''}`,
    ).sort().join('|');
    return {
      strategy: this.strategy, copyBias: this.copyBias,
      tasks: this.tasks, washes: this.washes, holdings: this.holdings,
      outcomes, feasible, pulls: this.tasks.length, signature, misses,
    };
  }
}

function lateness(result: PlanResult) {
  return result.outcomes.reduce((sum, item) =>
    sum + (item.finish !== null ? Math.max(0, item.finish - item.dueSlot) : item.dueSlot + 1), 0);
}

function missesByDue(result: PlanResult, orders: readonly OrderDef[]) {
  const latenessByOrder = new Map(result.outcomes.map(item => [item.orderId, item.onTime]));
  return orders.filter(order => !latenessByOrder.get(order.id)).length;
}

export function buildPlan(config: ResourceConfig, orders: readonly OrderDef[], strategy: Strategy, seed: Seed): PlanResult {
  return new Simulator(config, orders, strategy, seed).run();
}

export function planSet(config: ResourceConfig, orders: readonly OrderDef[], seed: Seed, strategies: readonly Strategy[]) {
  const seen = new Map<string, PlanResult>();
  for (const strategy of strategies) {
    for (const copyBias of ['first', 'last'] as const) {
      const result = buildPlan(config, orders, strategy, { ...seed, copyBias });
      const key = result.signature || `empty:${strategy}:${copyBias}`;
      if (!seen.has(key)) seen.set(key, result);
    }
  }
  const results = [...seen.values()];
  const best = results.slice().sort((a, b) =>
    missesByDue(a, orders) - missesByDue(b, orders)
    || lateness(a) - lateness(b)
    || a.pulls - b.pulls)[0];
  return { results, best };
}

export type Diagnosis = {
  orderId: string | null;
  dueSlot: number | null;
  finish: number | null;
  reasons: readonly string[];
};

export function diagnose(results: readonly PlanResult[], config: ResourceConfig, orders: readonly OrderDef[]): Diagnosis {
  const sample = results.slice().sort((a, b) =>
    Number(b.feasible) - Number(a.feasible) || a.misses.length - b.misses.length)[0];
  if (!sample) return { orderId: null, dueSlot: null, finish: null, reasons: ['没有生成任何方案。'] };
  const misses = sample.outcomes.filter(item => !item.onTime);
  const target = (misses.length ? misses : sample.outcomes).slice().sort((a, b) =>
    a.dueSlot - b.dueSlot || (b.finish ?? -1) - (a.finish ?? -1))[0];
  const order = orders.find(item => item.id === target.orderId);
  const reasons: string[] = [];
  if (!order) return { orderId: null, dueSlot: null, finish: null, reasons: ['方案与契约不匹配。'] };

  if (target.finish !== null && target.finish > target.dueSlot) {
    reasons.push(`「${order.name}」排到第 ${target.finish} 刻才印完，约期是第 ${target.dueSlot} 刻——这是最早失约的一单。`);
  } else if (target.remaining > 0) {
    reasons.push(`「${order.name}」还差 ${target.remaining} 批排不进第 ${target.dueSlot} 刻的约期（卡点：${target.blocked ?? '机位不足'}）。`);
  }
  if (target.contaminated > 0) {
    reasons.push(`「${order.name}」有 ${target.contaminated} 批落在未洗的朱砂墨滚上，验印会带红，不能算交清。`);
  }

  for (const glyph of order.word) {
    if ((glyphCapacity(config)[glyph] ?? 0) < 2) {
      const share = orders.filter(other => other.id !== order.id && other.word.includes(glyph));
      if (share.length) reasons.push(`字块「${glyph}」全镇只有 1 枚，与「${share.map(item => item.name).join('、')}」共用同一实物；一只字在同一刻只能上一副版。`);
    }
  }
  const sealed = orders.find(item => item.seal && item.id !== order.id && item.word.some(glyph => order.word.includes(glyph))
    && (sample.holdings.some(holding => holding.waxed && holding.orderId === item.id)));
  if (sealed?.seal) {
    reasons.push(`蜡封：首单头样验过后，「${[...sealed.word].join('')}」被锁到第 ${sealed.seal.releaseSlot} 刻，期间既不能拆版也不能借给别的单。`);
  }
  if (config.washMode === 'skip') {
    reasons.push('洗墨台被设为「跳过洗滚」：朱砂顺墨滚沾到后续黑字，沾色样张不能验过。');
  } else if (config.washStations === 0) {
    reasons.push('洗墨台为 0 座：朱砂印完后无处洗滚，后续黑字无法开印。');
  } else if (sample.washes.length) {
    reasons.push(`朱砂之后要洗滚 ${sample.washes.length} 次，每次占机 ${config.washDuration} 刻（洗墨台 ${config.washStations} 座），这些刻不能开印。`);
  }
  const machineLoad = sample.pulls * printDuration + sample.washes.length * config.washDuration;
  if (machineLoad > config.machines * config.horizon) {
    reasons.push(`本单需 ${machineLoad} 刻机时，印机 ${config.machines} 台 × 时限 ${config.horizon} 刻 = ${config.machines * config.horizon} 刻，超载。`);
  }
  const pullNeed = sample.pulls + sample.outcomes.reduce((sum, item) => sum + item.remaining, 0);
  if (pullNeed > config.quota) reasons.push(`开印配额 ${config.quota} 次不够用：至少要 ${pullNeed} 次拉杆。`);
  if (!reasons.length) reasons.push('资源账面不冲突，但逐批实印的先后次序把最后一批顶过了约期。');
  return { orderId: target.orderId, dueSlot: target.dueSlot, finish: target.finish, reasons };
}

export function planLabel(result: PlanResult) {
  const base = result.strategy === 'sealFirst' ? '先封首单'
    : result.strategy === 'cinnabarFirst' ? '先赶朱砂' : '给晚单留位';
  return `${base} · ${result.copyBias === 'first' ? '先取旧字' : '先取备用字'}`;
}

export function holdingPreview(result: PlanResult) {
  const groups = new Map<string, { glyphs: string[]; ids: string[]; until: number }>();
  for (const holding of result.holdings.filter(item => item.waxed)) {
    const group = groups.get(holding.orderId) ?? { glyphs: [], ids: [], until: 0 };
    group.glyphs.push(holding.glyph);
    group.ids.push(holding.instanceId);
    group.until = Math.max(group.until, holding.until);
    groups.set(holding.orderId, group);
  }
  return [...groups.values()].map(group =>
    `${group.glyphs.join('')}（${group.ids.join(' ') || '无编号'}，第 ${group.until} 刻解封）`);
}

export function planBlocks(result: PlanResult, orders: readonly OrderDef[]) {
  return orders.map(order => {
    const rows = result.tasks.filter(task => task.orderId === order.id);
    const outcome = result.outcomes.find(item => item.orderId === order.id);
    const finish = rows.length ? Math.max(...rows.map(task => task.end)) : null;
    return {
      order, rows: rows.slice().sort((a, b) => a.batch - b.batch),
      finish,
      settled: outcome ? outcome.remaining === 0 && rows.length === 0 : false,
      onTime: outcome?.onTime ?? false,
    };
  });
}
