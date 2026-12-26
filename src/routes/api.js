// src/routes/api.js
import { Router } from 'express';

export function createApiRouter({ state, collector, trader, mteam, version }) {
  const router = Router();

  router.get('/api/state', (_req, res) => {
    // getState 是浅拷贝：只把 config 这一层换掉来脱敏，其余与活 state 共享引用（随即只读序列化，不再整体克隆）
    const safe = state.getState();
    if (safe.config) safe.config = Object.assign({}, safe.config, { apiKey: safe.config.apiKey ? '(set)' : '' });
    res.json(safe);
  });

  router.post('/api/config', async (req, res) => {
    const { apiKey, webBase } = req.body || {};
    const key = String(apiKey || '').trim();
    if (!key) return res.json({ ok: false, reason: 'empty' });
    const v = await mteam.verifyApiKey(key);
    if (!v.ok) return res.json(v);
    await state.update({ config: { apiKey: key, apiBase: v.apiBase, webBase: webBase || '' } });
    if (collector.refreshAll) collector.refreshAll().catch((e) => console.warn('[mcard] refreshAll after config failed', e));  // 首次填 key 触发全量采集
    return res.json({ ok: true });
  });
  router.get('/api/config', (_req, res) => {
    res.json({ hasKey: !!state.getState().config.apiKey });
  });

  router.post('/api/collect', async (req, res) => {
    const { type } = req.body || {};
    try {
      switch (type) {
        case 'market': return res.json(await collector.triggerRefreshRound('manual'));
        case 'trades': return res.json(await collector.ensureMyTrades(true));
        case 'orders': return res.json(await collector.ensureMyOrders(true));
        case 'inventory': return res.json(await collector.ensureInventoryData(true));
        case 'drops': return res.json(await collector.ensureDropStats());
        case 'marketStats': return res.json(await collector.ensureMarketData(true));
        case 'all': return res.json(await collector.refreshAll());
        default: return res.json({ ok: false, reason: 'unknown_type' });
      }
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  router.post('/api/drop-import', async (req, res) => {
    const { json } = req.body || {};
    try {
      res.json(await collector.importDropMessages(String(json || '')));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  router.post('/api/trade', async (req, res) => {
    const { action } = req.body || {};
    try {
      if (action === 'buy') return res.json(await trader.buyCard(req.body));
      if (action === 'sell') return res.json(await trader.sellCard(req.body));
      if (action === 'cancel') return res.json(await trader.cancelOrder(req.body));
      if (action === 'relistBuy') return res.json(await trader.relistBuy(req.body));
      if (action === 'useMech') return res.json(await trader.useMechanism(req.body));
      res.json({ ok: false, reason: 'unknown_action' });
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  router.post('/api/redemption', async (req, res) => {   // 普通卡兑换机制卡（10 换 1）：双重校验在 trader.redemption
    try {
      res.json(await trader.redemption(req.body || {}));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  router.post('/api/totals', async (req, res) => {   // 轻量探测（变化角标）：只拿各接口 total 不写 state，60s 冷却在 collector.probeTotals
    try {
      res.json(await collector.probeTotals(req.body || {}));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  router.get('/api/version', (req, res) => {   // 当前运行版本（侧栏版本行用）
    res.json({ version: version || '' });
  });

  router.get('/api/orderbook', async (req, res) => {
    const { filmId, provenance, rarity } = req.query;
    try {
      res.json(await collector.queryOrderbook(filmId, provenance, rarity));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });
  router.post('/api/search', async (req, res) => {
    const { tags, pageSize } = req.body || {};
    try {
      res.json(await collector.searchMarket(tags, pageSize));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });
  router.post('/api/setconfig', async (req, res) => {
    try {
      res.json(await collector.setConfig(req.body || {}));
    } catch (e) { res.json({ ok: false, error: String(e.message || e) }); }
  });

  return router;
}
