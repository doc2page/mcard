// src/state.js
import { RARITIES, deepMerge, isPlainObj } from './lib/shared.js';

const DEFAULT_STATE = {
  config: {
    rarities: RARITIES,
    listPageSize: 10,
    maxPriceByRarity: { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 },
    mechTypes: [],
    maxPriceByMech: { mana_voucher: 0, single_free: 0, vip_7d: 0 },
    presets: [],
    viewMode: 'price',
    searchTags: [],
    directed: true,   // 定向搜索开关（关闭=暂时回常规市场，词条保留；跨设备同步）
    budget: { total: 0, spent: 0 },
    lang: null,
    apiKey: '',
    apiBase: '',
    webBase: '',
    lockedCards: [],
  },
  isRoundRunning: false,
  buckets: {},
  mechBucket: { lastReqId: 0, items: [], time: null, count: 0 },
  history: [],
  stats: { total: 0, misses: 0, lastRoundTime: null, lastError: null },
  round: null,
  profile: null,
  buyHistory: [],
  ordersAll: [],
  ordersTotal: 0,
  dropStats: {
    since: '', lastMsgDate: '', messages: [], feedCards: [], lastFeedAt: 0, summary: null, msgTotal: 0,
  },
  bonus: null,
  cardLogs: [],
  cardLogSummary: null,
  cancelFailedOrders: [],
  marketHistory: [],
  redemptions: [],   // 兑换历史：[{ recipeId, mechType, count, at }]（本地记录，前端统计卡展示）
  inventory: [],
  mechInventory: [],
  inventoryTotal: 0,
  inventoryFetchedAt: 0,
};

// 瞬时态：只在进程内有意义，update 时写了它们不落盘（SSE 照常推送）
const TRANSIENT_KEYS = new Set(['isRoundRunning', 'round', 'refreshRequested']);

export function createState({ store }) {
  const loaded = store.loadState();
  let state = loaded ? mergeDefaults(loaded) : structuredClone(DEFAULT_STATE);
  const subscribers = new Set();

  function mergeDefaults(loaded) {
    const out = Object.assign(structuredClone(DEFAULT_STATE), loaded);
    out.config = Object.assign({}, DEFAULT_STATE.config, loaded.config || {});
    return out;
  }

  return {
    // 浅拷贝：顶层各 key 的值与活 state 共享引用，不克隆。安全前提：写入一律「整体替换」（update 传新值），
    // 拿到副本后不得就地改其内部（要改先 slice / Object.assign 出新值）；唯一就地改写口是 mutate。
    // 曾用 structuredClone：state 15MB 时一次 261ms（容器实测），每个 M-TEAM 请求取 apiBase/proxy/apiKey 要 3 次 = 0.78s 主线程阻塞。
    getState() { return Object.assign({}, state); },
    // 原子读改写：fn 直接在活 state[key] 上修改（不经 getState 副本），同步执行无并发窗口。
    // 「getState 副本 → 改 → update 写回」模式在多写源并发时会互相覆盖丢更新
    // （如 dropStats：采集 feed 增量与手动导入同时进行，后写覆盖先写）。双写源的 key 一律用 mutate。
    mutate(key, fn) {
      fn(state[key]);
      store.saveState(state, [key]);
      const evt = { type: 'state', patch: { [key]: state[key] } };
      for (const cb of subscribers) cb(evt);
    },
    async update(patch) {
      for (const k of Object.keys(patch)) {
        if (k === 'config' && isPlainObj(state.config) && isPlainObj(patch.config)) {
          state.config = deepMerge(state.config, patch.config);
        } else {
          state[k] = patch[k];
        }
      }
      // 只写 patch 里出现的非瞬时 key（store 按 key 分行存）：瞬时态（进程内才有意义，启动时重置，见 server.js createStoreState）
      // 不落盘——一轮市场刷新这类更新十来次；市场数据那 12MB 也只在它自己更新时才写
      const saved = Object.keys(patch).filter((k) => !TRANSIENT_KEYS.has(k));
      if (saved.length) store.saveState(state, saved);
      const evt = { type: 'state', patch };
      for (const cb of subscribers) cb(evt);
    },
    subscribe(cb) { subscribers.add(cb); return () => subscribers.delete(cb); },
  };
}
