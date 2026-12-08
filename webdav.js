// Antigravity - WebDAV 客户端同步引擎 (100% 逐词双向增量合并，绝不覆盖丢失)

// 带超时的安全网络请求辅助函数 (默认 12 秒超时，彻底杜绝请求无响应假死挂起)
async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    return response;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`网络连接超时 (${Math.round(timeoutMs / 1000)}秒)`);
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}

function cleanIPA(s) {
  if (!s) return "";
  let str = s.trim().replace(/^[\/\[]+|[\/\]]+$/g, '').trim();
  if (str.includes(';') || str.includes('；') || str.includes(',')) {
    str = str.split(/[;；,]/)[0].trim().replace(/^[\/\[]+|[\/\]]+$/g, '').trim();
  }
  str = str.replace(/[\u0300-\u036f]/g, '');
  str = str.replace(/[\x00-\x1f\x7f-\x9f\ufffd]/g, '');
  str = str.replace(/[()]/g, '');
  return str;
}

// 墓碑保留期：2 年（防止离线设备或欧路旧词在 60 天后因墓碑过期而“死灰复燃”）
const TOMBSTONE_TTL_MS = 2 * 365 * 24 * 60 * 60 * 1000;
const TOMBSTONE_MAX_ENTRIES = 20000;

function parseTimestamp(val) {
  if (typeof val === 'number' && !isNaN(val) && val > 0) return val;
  if (typeof val === 'string' && val.trim()) {
    const t = new Date(val).getTime();
    return isNaN(t) ? 0 : t;
  }
  return 0;
}

// 通用词形与英美拼写归一器（独立自包含，供 WebDAV / Gitee / Eudic 同步共享）
function extractBaseForms(word) {
  const w = (word || "").toLowerCase().trim();
  if (!w) return [];
  const forms = new Set([w]);

  // 仅对单个英文词做屈折还原，短语/句子保持原样
  if (/^[a-z\-']+$/.test(w)) {
    // 1. 英美拼写归一
    if (w.endsWith("our") && w.length > 4) forms.add(w.slice(0, -3) + "or");
    if (w.endsWith("or") && w.length > 3) forms.add(w.slice(0, -2) + "our");
    if (w.endsWith("ise") && w.length > 4) forms.add(w.slice(0, -3) + "ize");
    if (w.endsWith("ize") && w.length > 4) forms.add(w.slice(0, -3) + "ise");
    if (w.endsWith("tre") && w.length > 4) forms.add(w.slice(0, -3) + "ter");
    if (w.endsWith("ter") && w.length > 4) forms.add(w.slice(0, -3) + "tre");
    if (w.endsWith("ogue") && w.length > 5) forms.add(w.slice(0, -4) + "og");
    if (w.endsWith("og") && w.length > 3) forms.add(w.slice(0, -2) + "ogue");

    // 2. 复数与第三人称单数 (-ies / -es / -s)
    if (w.endsWith("ies") && w.length > 3) forms.add(w.slice(0, -3) + "y");
    if (w.endsWith("es") && w.length > 3) {
      forms.add(w.slice(0, -2)); // boxes -> box, watches -> watch
      forms.add(w.slice(0, -1)); // cranes -> crane
    }
    if (w.endsWith("s") && !w.endsWith("ss") && w.length > 2) {
      forms.add(w.slice(0, -1)); // scooters -> scooter, excavators -> excavator
    }

    // 3. 过去式 / 过去分词 (-ed)
    if (w.endsWith("ied") && w.length > 4) forms.add(w.slice(0, -3) + "y");
    if (w.endsWith("ed") && w.length > 3) {
      const stem = w.slice(0, -2);
      forms.add(stem);
      forms.add(w.slice(0, -1)); // smiled -> smile
      if (stem.length >= 3) {
        const c1 = stem[stem.length - 1];
        const c2 = stem[stem.length - 2];
        if (c1 === c2 && /[b-df-hj-np-tv-z]/.test(c1)) {
          forms.add(stem.slice(0, -1)); // stopped -> stop
        }
      }
    }

    // 4. 现在分词 / 动名词 (-ing)
    if (w.endsWith("ing") && w.length > 4) {
      const stem = w.slice(0, -3);
      forms.add(stem);
      forms.add(stem + "e"); // making -> make
      if (stem.length >= 3) {
        const c1 = stem[stem.length - 1];
        const c2 = stem[stem.length - 2];
        if (c1 === c2 && /[b-df-hj-np-tv-z]/.test(c1)) {
          forms.add(stem.slice(0, -1)); // dripping -> drip, running -> run
        }
      }
    }
  }

  return Array.from(forms);
}

// 清理过期或超量的删除墓碑表
function pruneDeletionsMap(deletionsMap = {}) {
  const now = Date.now();
  const entries = Object.entries(deletionsMap || {})
    .filter(([k, ts]) => k && typeof ts === 'number' && ts > 0 && (now - ts < TOMBSTONE_TTL_MS));
  if (entries.length > TOMBSTONE_MAX_ENTRIES) {
    entries.sort((a, b) => b[1] - a[1]);
    entries.length = TOMBSTONE_MAX_ENTRIES;
  }
  const cleanMap = {};
  for (const [k, ts] of entries) {
    cleanMap[k.toLowerCase().trim()] = ts;
  }
  return cleanMap;
}

// 全字段精准脏检查：覆盖释义、例句、笔记、音标、时间戳与 SRS 熟练度，杜绝闪卡复习进度漏传
function hasVocabDiff(mergedList = [], remoteList = []) {
  if (mergedList.length !== remoteList.length) return true;
  for (let i = 0; i < mergedList.length; i++) {
    const w = mergedList[i];
    const rw = remoteList[i];
    if (!rw) return true;
    if (
      (w.text || "") !== (rw.text || "") ||
      (w.trans || "") !== (rw.trans || "") ||
      (w.phonetic || "") !== (rw.phonetic || "") ||
      (w.context || "") !== (rw.context || "") ||
      (w.notes || "") !== (rw.notes || "") ||
      (parseInt(w.srsLevel) || 0) !== (parseInt(rw.srsLevel) || 0) ||
      (parseInt(w.srsReviews) || 0) !== (parseInt(rw.srsReviews) || 0) ||
      (w.srsNextReview || 0) !== (rw.srsNextReview || 0) ||
      (parseFloat(w.srsEase) || 2.5) !== (parseFloat(rw.srsEase) || 2.5) ||
      (parseFloat(w.srsInterval) || 0) !== (parseFloat(rw.srsInterval) || 0) ||
      (parseInt(w.srsLapses) || 0) !== (parseInt(rw.srsLapses) || 0) ||
      (w.updatedAt || 0) !== (rw.updatedAt || 0) ||
      (w.date || 0) !== (rw.date || 0)
    ) {
      return true;
    }
  }
  return false;
}

// 跨上下文（Background Service Worker <-> Notebook 页面）分布式租约同步锁
const SyncLock = {
  LOCK_KEY: '__antigravity_sync_lock_until',
  TTL_MS: 35000,
  async acquire(owner = 'unknown') {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return true;
    return new Promise((resolve) => {
      chrome.storage.local.get({ [this.LOCK_KEY]: 0 }, (res) => {
        const now = Date.now();
        const until = res[this.LOCK_KEY] || 0;
        if (until > now) {
          resolve(false);
          return;
        }
        chrome.storage.local.set({ [this.LOCK_KEY]: now + this.TTL_MS }, () => resolve(true));
      });
    });
  },
  async release() {
    if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [this.LOCK_KEY]: 0 }, () => resolve());
    });
  }
};

// 通用 CRDT (LWW-Element-Set) 双向智能逐词深度合并函数 (WebDAV 与 Gitee 共享算法)
// 核心原则：
// 1. 墓碑时间戳对比：只有 delTime >= itemEffectiveTime 时才删除；若用户在删除后重新收藏 (itemEffectiveTime > delTime)，词条胜出并自动清除旧墓碑。
// 2. 字段级无损合并：优先保留有价值的真实语境例句/释义/笔记，冲突时严格按 updatedAt 最后写入胜出 (LWW)。
// 3. 创建时间锁定：老词合并时取 Math.min(lCreate, rCreate)，绝不因跨设备同步被冲顶。
// 4. SRS 熟练度 LWW：支持跨设备降级（如“熟练”点“忘了”归零），不再被 Math.max 锁死。
function mergeVocabLists(localList = [], remoteList = [], deletionsMap = {}, lastSyncTime = 0) {
  const map = new Map();

  const getItemUpdateTime = (item) => Math.max(parseTimestamp(item.updatedAt), parseTimestamp(item.date));
  const getItemCreateTime = (item) => parseTimestamp(item.date) || parseTimestamp(item.updatedAt) || 0;

  const isKilledByTombstone = (k, item) => {
    const delTime = deletionsMap[k] || 0;
    if (delTime <= 0) return false;
    const itemTime = getItemUpdateTime(item);
    // 严格 LWW-Element-Set 判定：若删除时间 >= 词条最后修改时间，则该词应被删除
    if (delTime >= itemTime) return true;
    // 否则说明用户在删除之后于另一设备显式重新收录了该词，清除过期墓碑
    delete deletionsMap[k];
    return false;
  };

  // 1. 先存入云端所有词
  remoteList.forEach(rItem => {
    const k = (rItem.text || rItem.word || "").toLowerCase().trim();
    if (!k) return;
    if (isKilledByTombstone(k, rItem)) return;
    map.set(k, Object.assign({}, rItem, { text: k }));
  });

  // 2. 逐词比对并合并本地词
  localList.forEach(lItem => {
    const k = (lItem.text || lItem.word || "").toLowerCase().trim();
    if (!k) return;
    if (isKilledByTombstone(k, lItem)) return;

    const lUpdate = getItemUpdateTime(lItem);

    if (!map.has(k)) {
      map.set(k, Object.assign({}, lItem, { text: k }));
    } else {
      const rItem = map.get(k);
      const rUpdate = getItemUpdateTime(rItem);
      const isLocalNewer = lUpdate >= rUpdate;

      const lCreate = getItemCreateTime(lItem);
      const rCreate = getItemCreateTime(rItem);

      const isMeaningfulContext = (c) => {
        if (!c || typeof c !== 'string') return false;
        const s = c.trim();
        return s.length > 0 && s !== "暂无上下文例句" && s !== "来自欧路词典同步";
      };

      // 决胜例句：严格尊重更新时间戳（用户主动编辑或清空例句绝不被旧版本还原），仅防止欧路占位语覆盖真实例句
      const isEudicPlaceholder = (c) => typeof c === 'string' && c.trim() === "来自欧路词典同步";
      let finalContext = "";
      if (lUpdate > rUpdate) {
        finalContext = (isEudicPlaceholder(lItem.context) && isMeaningfulContext(rItem.context)) ? rItem.context : (lItem.context ?? "");
      } else if (rUpdate > lUpdate) {
        finalContext = (isEudicPlaceholder(rItem.context) && isMeaningfulContext(lItem.context)) ? lItem.context : (rItem.context ?? "");
      } else {
        const lHasCtx = isMeaningfulContext(lItem.context);
        const rHasCtx = isMeaningfulContext(rItem.context);
        finalContext = (lHasCtx ? lItem.context : (rHasCtx ? rItem.context : (lItem.context || rItem.context))) || "";
      }

      // 决胜释义：优先保留真实释义，两者都有时严格按 LWW
      const isPlaceholderTrans = (t) => !t || t.trim() === "" || t.trim() === "暂无中文释义" || t.trim() === "暂无释义";
      let finalTrans = "";
      if (!isPlaceholderTrans(lItem.trans) && isPlaceholderTrans(rItem.trans)) {
        finalTrans = lItem.trans;
      } else if (isPlaceholderTrans(lItem.trans) && !isPlaceholderTrans(rItem.trans)) {
        finalTrans = rItem.trans;
      } else {
        finalTrans = (isLocalNewer ? (lItem.trans || rItem.trans) : (rItem.trans || lItem.trans)) || "";
      }

      // 决胜笔记：严格尊重更新时间戳（支持用户主动修改或清空笔记），时间戳相同时优先保留非空
      let finalNotes = "";
      if (lUpdate > rUpdate) {
        finalNotes = lItem.notes !== undefined ? lItem.notes : (rItem.notes || "");
      } else if (rUpdate > lUpdate) {
        finalNotes = rItem.notes !== undefined ? rItem.notes : (lItem.notes || "");
      } else {
        finalNotes = (lItem.notes && lItem.notes.trim()) ? lItem.notes : ((rItem.notes && rItem.notes.trim()) ? rItem.notes : "");
      }

      // 决胜 SRS 熟练度：按 srsUpdatedAt (或 updatedAt) 执行 LWW，确保“忘了/重置”降级操作能正确同步
      const lSrsTime = parseTimestamp(lItem.srsUpdatedAt) || lUpdate;
      const rSrsTime = parseTimestamp(rItem.srsUpdatedAt) || rUpdate;
      const lRev = parseInt(lItem.srsReviews) || 0;
      const rRev = parseInt(rItem.srsReviews) || 0;
      const useLocalSrs = (lSrsTime !== rSrsTime) ? (lSrsTime > rSrsTime) : (lRev >= rRev);

      // 创建时间保护：取真实最早的创建时间，稳固老词原始位置
      const finalDate = (lCreate > 0 && rCreate > 0) ? Math.min(lCreate, rCreate) : (lCreate || rCreate || Date.now());
      const finalSrsUpdatedAt = Math.max(parseTimestamp(lItem.srsUpdatedAt), parseTimestamp(rItem.srsUpdatedAt));

      const mergedWord = {
        text: k,
        trans: finalTrans,
        phonetic: (isLocalNewer ? (lItem.phonetic || rItem.phonetic) : (rItem.phonetic || lItem.phonetic)) || "",
        context: finalContext,
        title: (isLocalNewer ? (lItem.title || rItem.title) : (rItem.title || lItem.title)) || "Web Article",
        url: (isLocalNewer ? (lItem.url || rItem.url) : (rItem.url || lItem.url)) || "",
        date: finalDate,
        updatedAt: Math.max(lUpdate, rUpdate) || Date.now(),
        notes: finalNotes,
        srsLevel: useLocalSrs ? (parseInt(lItem.srsLevel) || 0) : (parseInt(rItem.srsLevel) || 0),
        srsNextReview: useLocalSrs ? (lItem.srsNextReview || 0) : (rItem.srsNextReview || 0),
        srsReviews: useLocalSrs ? lRev : rRev,
        srsEase: useLocalSrs ? (parseFloat(lItem.srsEase) || parseFloat(rItem.srsEase) || 2.5) : (parseFloat(rItem.srsEase) || parseFloat(lItem.srsEase) || 2.5),
        srsInterval: useLocalSrs ? (parseFloat(lItem.srsInterval) || 0) : (parseFloat(rItem.srsInterval) || 0),
        srsLapses: Math.max(parseInt(lItem.srsLapses) || 0, parseInt(rItem.srsLapses) || 0),
        _uid: lItem._uid || rItem._uid || ('w_' + finalDate + '_' + Math.random().toString(36).slice(2, 9))
      };
      if (finalSrsUpdatedAt > 0) {
        mergedWord.srsUpdatedAt = finalSrsUpdatedAt;
      }

      map.set(k, mergedWord);
    }
  });

  // 按创建时间倒序排列（新词在前，老词在后）
  const result = Array.from(map.values());
  result.sort((a, b) => parseTimestamp(b.date) - parseTimestamp(a.date));
  return result;
}

class WebDAVClient {
  constructor(config = {}) {
    this.serverUrl = (config.serverUrl || "https://dav.jianguoyun.com/dav/").replace(/\/+$/, '') + '/';
    this.username = (config.username || "").trim();
    this.password = (config.password || "").trim();
    this.filePath = (config.filePath || "antigravity/antigravity.json").replace(/^\/+/, '').trim();
  }

  getAuthHeader() {
    if (!this.username || !this.password) return "";
    return "Basic " + btoa(unescape(encodeURIComponent(this.username + ":" + this.password)));
  }

  getFullUrl() {
    return encodeURI(this.serverUrl + this.filePath);
  }

  getFolderUrl() {
    const parts = this.filePath.split('/');
    if (parts.length > 1) {
      parts.pop();
      return encodeURI(this.serverUrl + parts.join('/') + '/');
    }
    return this.serverUrl;
  }

  // 1. 确保云端目录存在 (MKCOL)
  async ensureDirectory() {
    const folderUrl = this.getFolderUrl();
    if (folderUrl === this.serverUrl) return true;

    try {
      const resp = await fetchWithTimeout(folderUrl, {
        method: "MKCOL",
        headers: {
          "Authorization": this.getAuthHeader()
        }
      }, 8000);
      return resp.status === 201 || resp.status === 405 || resp.status === 200;
    } catch (e) {
      console.warn("MKCOL error:", e);
      return false;
    }
  }

  getDeletionsUrl() {
    const delPath = this.filePath.replace(/\.json$/i, '_deleted.json');
    return encodeURI(this.serverUrl + (delPath === this.filePath ? this.filePath + '.deleted.json' : delPath));
  }

  // 2. 从云端拉取已有数据 (GET)
  async downloadWords() {
    let url = this.getFullUrl();
    let resp = await fetchWithTimeout(url, {
      method: "GET",
      headers: {
        "Authorization": this.getAuthHeader(),
        "Cache-Control": "no-cache"
      }
    }, 12000);

    if (resp.status === 404) {
      return []; // 云端尚无文件，返回空数组
    }
    if (!resp.ok) {
      throw new Error(`WebDAV GET failed (${resp.status}): ${resp.statusText}`);
    }

    const text = await resp.text();
    if (!text || !text.trim()) return [];
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      throw new Error(`云端数据解析失败: ${err.message}`);
    }
  }

  // 2.1 从云端拉取删除墓碑记录 (Tombstones GET)
  async downloadDeletions() {
    const url = this.getDeletionsUrl();
    try {
      const resp = await fetchWithTimeout(url, {
        method: "GET",
        headers: {
          "Authorization": this.getAuthHeader(),
          "Cache-Control": "no-cache"
        }
      }, 10000);
      if (resp.status === 404) return {};
      if (!resp.ok) return {};
      const text = await resp.text();
      if (!text || !text.trim()) return {};
      const parsed = JSON.parse(text);
      return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
      console.warn("downloadDeletions warning:", e);
      return {};
    }
  }

  // 3. 上传全量数据到云端 (PUT)
  async uploadWords(wordsList) {
    await this.ensureDirectory();
    const url = this.getFullUrl();
    const jsonStr = JSON.stringify(wordsList, null, 2);

    const resp = await fetchWithTimeout(url, {
      method: "PUT",
      headers: {
        "Authorization": this.getAuthHeader(),
        "Content-Type": "application/json; charset=utf-8"
      },
      body: jsonStr
    }, 15000);

    if (resp.status === 200 || resp.status === 201 || resp.status === 204) {
      return true;
    }

    let bodyText = "";
    try {
      bodyText = (await resp.text()).slice(0, 300);
    } catch (e) {}
    let reason = resp.statusText || bodyText || "";
    if (resp.status === 507) {
      reason = "507 存储空间不足 (Insufficient Storage)";
    } else if (resp.status === 429) {
      reason = "429 请求过于频繁 (Too Many Requests)";
    } else if (resp.status === 403) {
      reason = "403 禁止写入 (Forbidden) - 坚果云免费版当月 1GB 上传流量已耗尽（或应用密码为只读权限）";
    }
    throw new Error(`WebDAV PUT failed (${resp.status}): ${reason}`);
  }

  // 3.1 上传删除墓碑记录到云端 (Tombstones PUT)
  async uploadDeletions(deletionsMap = {}) {
    await this.ensureDirectory();
    const url = this.getDeletionsUrl();
    const cleanMap = pruneDeletionsMap(deletionsMap);
    const jsonStr = JSON.stringify(cleanMap, null, 2);
    try {
      await fetchWithTimeout(url, {
        method: "PUT",
        headers: {
          "Authorization": this.getAuthHeader(),
          "Content-Type": "application/json; charset=utf-8"
        },
        body: jsonStr
      }, 10000);
    } catch (e) {
      console.warn("uploadDeletions warning:", e);
    }
    return cleanMap;
  }

  // 4. 双向智能逐词深度合并 (Two-way Deep Word-by-Word Merge with Deletion Tombstones & Timeline)
  mergeWords(localList = [], remoteList = [], deletionsMap = {}, lastSyncTime = 0) {
    return mergeVocabLists(localList, remoteList, deletionsMap, lastSyncTime);
  }

  // 5. 执行一次完整的遵从墓碑规则与增量时间线的双向增量同步 (Sync)
  async performSync(localList = [], localDeletions = {}, lastSyncTime = 0) {
    // 1. 先安全拉取云端已有词库与删除墓碑表
    const remoteList = await this.downloadWords();
    const remoteDeletions = await this.downloadDeletions();

    // 2. 双向合并删除墓碑表（保留最新删除时间戳，2年长效保护）
    const mergedDeletions = Object.assign({}, remoteDeletions);
    for (const [k, ts] of Object.entries(localDeletions || {})) {
      const lk = k.toLowerCase().trim();
      if (lk) mergedDeletions[lk] = Math.max(mergedDeletions[lk] || 0, ts || 0);
    }

    // 3. 遵从 CRDT 墓碑时间戳规则的双向字段级深度合并（可能会自动清除被重新收藏词的过期墓碑）
    const mergedList = this.mergeWords(localList || [], remoteList || [], mergedDeletions, lastSyncTime);

    // 4. 全字段精准脏检查 (Smart Dirty Check)
    const isWordsChanged = hasVocabDiff(mergedList, remoteList);
    const isDeletionsChanged = Object.keys(mergedDeletions).length !== Object.keys(remoteDeletions).length ||
      Object.entries(mergedDeletions).some(([k, ts]) => remoteDeletions[k] !== ts);

    let cleanedDeletions = mergedDeletions;
    if (isWordsChanged) {
      await this.uploadWords(mergedList);
    }
    if (isDeletionsChanged) {
      cleanedDeletions = await this.uploadDeletions(mergedDeletions);
    }

    return {
      mergedList,
      mergedDeletions: cleanedDeletions,
      syncTime: Date.now()
    };
  }
}

// 欧路词典 (Eudic) OpenAPI 智能双向同步引擎
class EudicSyncEngine {
  constructor(token = "") {
    let t = (token || "").trim();
    if (t && !t.startsWith("NIS ") && !t.startsWith("Bearer ")) {
      t = `NIS ${t}`;
    }
    this.authHeader = t;
  }

  // 1. 获取所有生词本分类
  async getCategories() {
    if (!this.authHeader) throw new Error("请先填写欧路词典授权 Token");
    const resp = await fetchWithTimeout("https://api.frdic.com/api/open/v1/studylist/category?language=en", {
      headers: {
        "Authorization": this.authHeader,
        "Content-Type": "application/json"
      }
    }, 8000);
    if (!resp.ok) {
      if (resp.status === 401) throw new Error("欧路 Token 无效或已过期，请在 my.eudic.net 重新获取");
      throw new Error(`欧路 API 连接失败 (${resp.status}): ${resp.statusText}`);
    }
    const data = await resp.json();
    return data && data.data ? data.data : [];
  }

  // 2. 分页递归拉取指定生词本的所有单词 (欧路 API 按时间升序返回，必须全量翻页拉取，每页最多 100 词，上限 50 页)
  async fetchAllWords(categoryId = "0") {
    let page = 0;
    let allWords = [];
    const pageSize = 100;

    while (page <= 50) {
      const url = `https://api.frdic.com/api/open/v1/studylist/words?language=en&category_id=${encodeURIComponent(categoryId)}&page=${page}&page_size=${pageSize}`;
      const resp = await fetchWithTimeout(url, {
        headers: {
          "Authorization": this.authHeader,
          "Content-Type": "application/json"
        }
      }, 10000);
      if (!resp.ok) {
        throw new Error(`拉取欧路生词本数据失败 (${resp.status}): ${resp.statusText}`);
      }
      const resData = await resp.json();
      const list = (resData && resData.data) ? resData.data : [];
      if (!list || list.length === 0) break;

      allWords = allWords.concat(list);

      if (list.length < pageSize) break;
      page++;
    }

    return allWords;
  }

  // 3. 自动多分类并行扫描并汇总全量单词 (Promise.all 并发极速提速)
  async fetchAllCategoriesAndWords() {
    let categories = [];
    try {
      categories = await this.getCategories();
    } catch (e) {
      console.warn("获取欧路生词本分类列表失败，降级为默认分类:", e);
    }

    const categoryIds = new Set(["0"]);
    if (Array.isArray(categories)) {
      categories.forEach(c => {
        if (c && c.id !== undefined && c.id !== null) {
          categoryIds.add(String(c.id));
        }
      });
    }

    const catArray = Array.from(categoryIds);
    const fetchPromises = catArray.map(catId => 
      this.fetchAllWords(catId).catch(err => {
        console.warn(`拉取生词本分类 ${catId} 失败:`, err);
        return [];
      })
    );

    const results = await Promise.all(fetchPromises);
    const wordMap = new Map();

    results.forEach(words => {
      words.forEach(w => {
        const key = (w.word || w.text || w.key || "").toLowerCase().trim();
        if (key && !wordMap.has(key)) {
          wordMap.set(key, w);
        }
      });
    });

    return Array.from(wordMap.values());
  }

  // 4. 欧路生词比对当前词库，按 Antigravity 标准格式智能去重合并
  // 核心防复活与防置顶机制：
  // 1. 精确词 + 词根变体双重查重（如库中已有 scooter/crane/drip，绝不把欧路的 scooters/cranes/dripping 当新词重复入库）
  // 2. 精确词 + 词根变体双重墓碑校验（仅当欧路真实 add_time 明确晚于删除时间 5 秒以上才允许重新收录）
  // 3. 忠实保留欧路真实 add_time 作为创建时间，彻底杜绝历史老词被伪造为 Date.now() 强行冲顶
  mergeEudicWords(existingWords = [], eudicRawList = [], deletionsMap = {}) {
    const existingMap = new Map();
    existingWords.forEach(w => {
      const k = (w.text || w.word || "").toLowerCase().trim();
      if (k) existingMap.set(k, w);
    });

    const newItems = [];
    const now = Date.now();

    eudicRawList.forEach((item, rawIdx) => {
      const wText = (item.word || item.text || item.key || "").trim();
      if (!wText) return;
      const k = wText.toLowerCase();
      const baseForms = extractBaseForms(k);

      // 欧路官方 API 字段: phon, exp, context_line
      let p = (item.phon || item.phonetic || item.symbol || "").trim();
      if (p && !p.startsWith('/')) p = `/${p}/`;

      let exp = (item.exp || item.trans || item.explanation || item.definition || "").trim();
      exp = exp.replace(/<[^>]+>/g, '').replace(/[\r\n]+/g, '； ').trim();

      let ctx = (item.context_line || item.context || item.sentence || "").replace(/<[^>]+>/g, '').trim();

      // 1. 查重：精确匹配或词根原型匹配（如 scooters -> scooter, cranes -> crane, dripping -> drip）
      let matchedExisting = existingMap.get(k) || null;
      if (!matchedExisting && baseForms.length > 1) {
        for (const bf of baseForms) {
          if (existingMap.has(bf)) {
            matchedExisting = existingMap.get(bf);
            break;
          }
        }
      }

      if (matchedExisting) {
        // 核心保护：库中已有该词或其原型，仅安全补充缺失字段，绝不重复建词或篡改创建时间
        if (!matchedExisting.phonetic && p) {
          matchedExisting.phonetic = cleanIPA(p);
        }
        const hasOldCtx = matchedExisting.context && matchedExisting.context.trim() && matchedExisting.context !== "来自欧路词典同步" && matchedExisting.context !== "暂无上下文例句";
        if (!hasOldCtx && ctx) {
          matchedExisting.context = ctx;
        }
        const hasOldTrans = matchedExisting.trans && matchedExisting.trans.trim() && matchedExisting.trans !== "暂无中文释义" && matchedExisting.trans !== "暂无释义";
        if (!hasOldTrans && exp) {
          matchedExisting.trans = exp;
        }
        return;
      }

      // 2. 删除墓碑检测（同时检测原词与所有词根变体）
      let maxDelTime = 0;
      if (deletionsMap) {
        for (const bf of baseForms) {
          if (deletionsMap[bf] && deletionsMap[bf] > maxDelTime) {
            maxDelTime = deletionsMap[bf];
          }
        }
      }
      const addTime = parseTimestamp(item.add_time);

      if (maxDelTime > 0) {
        // 仅当欧路拥有明确且严格晚于删除时间（含 5 秒时钟偏移缓冲）的 add_time 时，才视为用户主动重新添加
        if (addTime > 0 && addTime > maxDelTime + 5000) {
          for (const bf of baseForms) {
            if (deletionsMap[bf]) delete deletionsMap[bf];
          }
        } else {
          return;
        }
      }

      // 3. 忠实使用欧路真实添加时间（无有效 add_time 时才退回当前时间），避免历史旧词强行置顶
      const finalItemDate = (addTime > 0 && addTime <= now + 60000) ? addTime : (now - rawIdx);
      const newItem = {
        text: k,
        trans: exp || "暂无中文释义",
        phonetic: cleanIPA(p),
        context: ctx || "来自欧路词典同步",
        title: "欧路词典 (Eudic)",
        url: "https://dict.eudic.net",
        date: finalItemDate,
        updatedAt: Math.max(finalItemDate, now),
        notes: "",
        srsLevel: 0,
        srsNextReview: 0,
        srsReviews: 0,
        _uid: 'w_' + finalItemDate + '_' + Math.random().toString(36).slice(2, 9)
      };
      newItems.push(newItem);
      existingMap.set(k, newItem);
    });

    // 按真实创建时间倒序排列（保持与全库统一排序，彻底消除伪造时间戳置顶问题）
    const resultList = [...newItems, ...existingWords];
    resultList.sort((a, b) => parseTimestamp(b.date) - parseTimestamp(a.date));

    return {
      mergedList: resultList,
      newAddedCount: newItems.length,
      totalEudicScanned: eudicRawList.length,
      deletionsMap: deletionsMap
    };
  }

  // 5. 从欧路生词本中同步删除指定单词
  async deleteWord(word = "") {
    if (!this.authHeader || !word) return;
    const cleanWord = word.trim();
    let categories = [];
    try {
      categories = await this.getCategories();
    } catch (e) {}

    const categoryIds = new Set(["0"]);
    if (Array.isArray(categories)) {
      categories.forEach(c => {
        if (c && c.id !== undefined && c.id !== null) {
          categoryIds.add(String(c.id));
        }
      });
    }

    for (const catId of categoryIds) {
      try {
        await fetchWithTimeout("https://api.frdic.com/api/open/v1/studylist/words", {
          method: "DELETE",
          headers: {
            "Authorization": this.authHeader,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            id: String(catId),
            category_id: String(catId),
            language: "en",
            word: cleanWord,
            words: [cleanWord, cleanWord.toLowerCase()]
          })
        }, 8000);
      } catch (err) {
        console.warn(`从欧路生词本分类 ${catId} 删除单词 ${cleanWord} 异常:`, err);
      }
    }
  }

  // 6. 向欧路生词本中同步新增单词 (支持单个或批量，秒级实时推入)
  async addWords(words = [], categoryId = "0") {
    if (!this.authHeader) return { success: false, error: "未配置欧路 Token" };
    const list = (Array.isArray(words) ? words : [words])
      .map(w => (typeof w === 'string' ? w : (w.text || w.word || "")).trim())
      .filter(Boolean);
    if (list.length === 0) return { success: true, count: 0 };

    // 欧路官方 API 限制单次批量添加最多 50 词，自动按 50 分批处理
    const batchSize = 50;
    for (let i = 0; i < list.length; i += batchSize) {
      const batch = list.slice(i, i + batchSize);
      try {
        const resp = await fetchWithTimeout("https://api.frdic.com/api/open/v1/studylist/words", {
          method: "POST",
          headers: {
            "Authorization": this.authHeader,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            id: String(categoryId || "0"),
            category_id: String(categoryId || "0"),
            language: "en",
            words: batch
          })
        }, 10000);
        if (!resp.ok) {
          console.warn(`向欧路生词本添加单词失败 (${resp.status}):`, resp.statusText);
        }
      } catch (err) {
        console.warn("向欧路添加单词网络异常:", err);
      }
    }
    return { success: true, count: list.length };
  }

  async addWord(word = "", categoryId = "0") {
    return this.addWords([word], categoryId);
  }
}

// UTF-8 安全 Base64 编解码辅助函数
function utf8ToBase64(str) {
  try {
    return btoa(unescape(encodeURIComponent(str)));
  } catch (e) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf-8').toString('base64');
    }
    throw e;
  }
}

function base64ToUtf8(b64Str) {
  try {
    const cleanB64 = (b64Str || "").replace(/\s/g, '');
    return decodeURIComponent(escape(atob(cleanB64)));
  } catch (e) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(b64Str, 'base64').toString('utf-8');
    }
    throw e;
  }
}

// Gitee (码云) OpenAPI v5 仓库文件双向增量同步引擎 (国内 100% 直连、无月流量限制、自带 Git 历史版本)
class GiteeSyncClient {
  constructor(config = {}) {
    this.owner = (config.owner || "").trim();
    this.repo = (config.repo || "").trim();
    this.token = (config.token || "").trim();
    this.filePath = (config.filePath || "antigravity.json").replace(/^\/+/, '').trim();
  }

  getDeletionsPath() {
    const p = this.filePath;
    return p.replace(/\.json$/i, '_deleted.json');
  }

  // 1. 获取文件内容与 Git SHA (GET)
  async getFile(path) {
    if (!this.owner || !this.repo || !this.token) {
      throw new Error("请先完整填写 Gitee 仓库所有者、仓库名与私人令牌 (Token)");
    }
    const url = `https://gitee.com/api/v5/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/contents/${encodeURI(path)}?access_token=${encodeURIComponent(this.token)}`;

    let resp = null;
    let lastErr = null;
    // 增加针对 Gitee 偶发性 502/503/504 网关波动的自愈重试机制 (最多重试 2 次)
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        resp = await fetchWithTimeout(url, {
          method: "GET",
          headers: {
            "Accept": "application/json"
          }
        }, 12000);

        // 如果是 502 Bad Gateway / 503 / 504，可能是 Gitee 服务器临时波动，休眠 800ms 后重试
        if (resp && [502, 503, 504].includes(resp.status) && attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 800));
          continue;
        }
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 800));
          continue;
        }
        throw err;
      }
    }

    if (!resp) {
      throw lastErr || new Error("Gitee 网络请求失败");
    }

    if (resp.status === 404) {
      return null; // 文件不存在
    }
    if (resp.status === 401) {
      throw new Error("Gitee 私人令牌 (Token) 无效或已过期，请在 Gitee 设置中检查");
    }
    if (resp.status === 403) {
      throw new Error("Gitee 访问受限 (403): 请确认私人令牌勾选了 projects 读写权限");
    }
    if ([502, 503, 504].includes(resp.status)) {
      throw new Error(`Gitee 官方服务器暂时繁忙或维护中 (${resp.status} ${resp.statusText})，请稍候重试`);
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new Error(`Gitee GET 失败 (${resp.status}): ${resp.statusText} ${text.slice(0, 100)}`);
    }

    const data = await resp.json();
    if (!data || !data.content) {
      return { sha: data ? data.sha : null, content: "" };
    }
    const decoded = base64ToUtf8(data.content);
    return {
      sha: data.sha,
      content: decoded
    };
  }

  // 2. 保存文件 (无 SHA 时 POST 创建，有 SHA 时 PUT 更新，自动处理并发冲突)
  async saveFile(path, contentStr, sha = null, message = "Antigravity Sync [skip ci]") {
    if (!this.owner || !this.repo || !this.token) {
      throw new Error("请先完整填写 Gitee 仓库所有者、仓库名与私人令牌 (Token)");
    }
    const url = `https://gitee.com/api/v5/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/contents/${encodeURI(path)}`;
    const b64 = utf8ToBase64(contentStr);

    const payload = {
      access_token: this.token,
      content: b64,
      message: message
    };
    let method = "POST";
    if (sha) {
      method = "PUT";
      payload.sha = sha;
    }

    let resp = await fetchWithTimeout(url, {
      method: method,
      headers: {
        "Content-Type": "application/json;charset=UTF-8"
      },
      body: JSON.stringify(payload)
    }, 15000);

    // 智能冲突自愈：若 POST 报 400/409 说明文件已存在，或 PUT 报 SHA 不匹配，重新获取最新 SHA 并重试更新
    if (!resp.ok && (resp.status === 400 || resp.status === 409 || resp.status === 422)) {
      try {
        const latestFile = await this.getFile(path);
        if (latestFile && latestFile.sha) {
          payload.sha = latestFile.sha;
          resp = await fetchWithTimeout(url, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json;charset=UTF-8"
            },
            body: JSON.stringify(payload)
          }, 15000);
        }
      } catch (retryErr) {
        console.warn("Gitee retry PUT error:", retryErr);
      }
    }

    // 智能处理 502/503/504 服务器波动重试
    if (!resp.ok && [502, 503, 504].includes(resp.status)) {
      await new Promise(r => setTimeout(r, 1000));
      try {
        resp = await fetchWithTimeout(url, {
          method: method,
          headers: {
            "Content-Type": "application/json;charset=UTF-8"
          },
          body: JSON.stringify(payload)
        }, 15000);
      } catch (retryErr) {
        console.warn("Gitee retry saveFile error:", retryErr);
      }
    }

    if (resp.status === 401) {
      throw new Error("Gitee 私人令牌 (Token) 无效或无写入权限，请确认勾选了 projects 权限");
    }
    if ([502, 503, 504].includes(resp.status)) {
      throw new Error(`Gitee 官方服务器暂时繁忙或维护中 (${resp.status} ${resp.statusText})，请稍候重试`);
    }
    if (!resp.ok) {
      let errBody = "";
      try { errBody = await resp.text(); } catch (e) {}
      throw new Error(`Gitee 保存文件失败 (${resp.status}): ${resp.statusText} ${errBody.slice(0, 150)}`);
    }

    const resJson = await resp.json().catch(() => ({}));
    return (resJson && resJson.content) ? resJson.content.sha : (sha || "updated");
  }

  // 3. 拉取远端生词库
  async downloadWords() {
    const res = await this.getFile(this.filePath);
    if (!res || !res.content || !res.content.trim()) {
      return { list: [], sha: res ? res.sha : null };
    }
    try {
      const parsed = JSON.parse(res.content);
      return {
        list: Array.isArray(parsed) ? parsed : [],
        sha: res.sha
      };
    } catch (err) {
      throw new Error(`Gitee 云端生词文件 JSON 解析失败: ${err.message}`);
    }
  }

  // 4. 拉取远端删除墓碑表
  async downloadDeletions() {
    try {
      const res = await this.getFile(this.getDeletionsPath());
      if (!res || !res.content || !res.content.trim()) {
        return { deletions: {}, sha: res ? res.sha : null };
      }
      const parsed = JSON.parse(res.content);
      return {
        deletions: (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {},
        sha: res.sha
      };
    } catch (e) {
      console.warn("Gitee downloadDeletions warning:", e);
      return { deletions: {}, sha: null };
    }
  }

  // 5. 上传生词库
  async uploadWords(wordsList, sha = null) {
    const jsonStr = JSON.stringify(wordsList, null, 2);
    const msg = `Antigravity Sync: ${wordsList.length} words [skip ci]`;
    return await this.saveFile(this.filePath, jsonStr, sha, msg);
  }

  // 6. 上传删除墓碑表（2 年长效保护）
  async uploadDeletions(deletionsMap = {}, sha = null) {
    const cleanMap = pruneDeletionsMap(deletionsMap);
    const jsonStr = JSON.stringify(cleanMap, null, 2);
    const msg = `Antigravity Tombstones: ${Object.keys(cleanMap).length} items [skip ci]`;
    try {
      const newSha = await this.saveFile(this.getDeletionsPath(), jsonStr, sha, msg);
      return { cleanedDeletions: cleanMap, sha: newSha };
    } catch (e) {
      console.warn("Gitee uploadDeletions warning:", e);
      return { cleanedDeletions: cleanMap, sha: sha };
    }
  }

  // 7. 执行完整的遵从 CRDT 墓碑规则的双向增量同步
  async performSync(localList = [], localDeletions = {}, lastSyncTime = 0) {
    // 1. 获取远端数据
    const remoteWordsRes = await this.downloadWords();
    const remoteList = remoteWordsRes.list || [];
    let wordsSha = remoteWordsRes.sha;

    const remoteDeletionsRes = await this.downloadDeletions();
    const remoteDeletions = remoteDeletionsRes.deletions || {};
    let delSha = remoteDeletionsRes.sha;

    // 2. 双向合并删除墓碑表（归一化小写 key，保留最新删除时间戳）
    const mergedDeletions = Object.assign({}, remoteDeletions);
    for (const [k, ts] of Object.entries(localDeletions || {})) {
      const lk = k.toLowerCase().trim();
      if (lk) mergedDeletions[lk] = Math.max(mergedDeletions[lk] || 0, ts || 0);
    }

    // 3. 遵从 CRDT 墓碑时间戳规则的双向字段级深度合并
    const mergedList = mergeVocabLists(localList || [], remoteList || [], mergedDeletions, lastSyncTime);

    // 4. 全字段精准脏检查（覆盖 SRS、笔记、例句、释义等所有字段）
    const isWordsChanged = hasVocabDiff(mergedList, remoteList);
    const isDeletionsChanged = Object.keys(mergedDeletions).length !== Object.keys(remoteDeletions).length ||
      Object.entries(mergedDeletions).some(([k, ts]) => remoteDeletions[k] !== ts);

    let cleanedDeletions = mergedDeletions;
    if (isWordsChanged) {
      wordsSha = await this.uploadWords(mergedList, wordsSha);
    }
    if (isDeletionsChanged) {
      const delRes = await this.uploadDeletions(mergedDeletions, delSha);
      cleanedDeletions = delRes.cleanedDeletions;
    }

    return {
      mergedList,
      mergedDeletions: cleanedDeletions,
      syncTime: Date.now()
    };
  }
}

if (typeof module !== 'undefined') {
  module.exports = { WebDAVClient, EudicSyncEngine, GiteeSyncClient, SyncLock, mergeVocabLists, extractBaseForms, hasVocabDiff, pruneDeletionsMap, utf8ToBase64, base64ToUtf8 };
}
