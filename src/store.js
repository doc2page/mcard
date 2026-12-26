// src/store.js
import Database from 'better-sqlite3';

// 状态按 key 分行存（state_kv：一行一个顶层 key），只写变化的 key。
// 曾整份存一行：state 15MB 时每次落盘都整份序列化 + 重写（容器实测约 250ms），而 99% 是市场数据等大集合、与那次更新无关。
// 旧库（state 表单行）首次打开时一次性迁移；state 表留着，停容器时写一份旧格式快照——旧版本镜像只认那一行，回滚用。
export function openStore(dbPath) {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS state_kv (key TEXT PRIMARY KEY, data TEXT NOT NULL)');

  const selectAll = db.prepare('SELECT key, data FROM state_kv');
  const upsert = db.prepare('INSERT INTO state_kv (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data');
  const del = db.prepare('DELETE FROM state_kv WHERE key = ?');
  const legacySelect = db.prepare('SELECT data FROM state WHERE id = 1');
  const legacyUpsert = db.prepare('INSERT INTO state (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');

  const writeKeys = db.transaction((state, keys) => {
    for (const k of keys) {
      if (state[k] === undefined) del.run(k);
      else upsert.run(k, JSON.stringify(state[k]));
    }
  });

  return {
    loadState() {
      const rows = selectAll.all();
      if (!rows.length) {
        const legacy = legacySelect.get();
        if (!legacy) return null;
        const parsed = JSON.parse(legacy.data);
        writeKeys(parsed, Object.keys(parsed));   // 一次性迁移：旧行拆成多行（单事务，中途断了下次重试）；旧行原样保留
        return parsed;
      }
      const out = {};
      for (const r of rows) out[r.key] = JSON.parse(r.data);
      return out;
    },
    // keys 省略 = 全部 key 都写
    saveState(state, keys) {
      writeKeys(state, keys || Object.keys(state));
    },
    // 旧格式快照：整份写回 state 表那一行（旧版本镜像读它），停容器时调用
    saveLegacySnapshot(state) {
      legacyUpsert.run(JSON.stringify(state));
    },
    close() { db.close(); },
  };
}
