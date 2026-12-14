// Antigravity Vocab - notebook.js (艾宾浩斯 SM-2 记忆算法 + 交互闪卡 + WebDAV 增量云同步 + 智能查词补全 + 真人原声发音)

// ==========================================
// 跨平台存储与环境透明兼容垫片 (Universal Storage & Runtime Polyfill)
// ==========================================
(function() {
  if (typeof window === 'undefined') return;
  if (typeof window.chrome === 'undefined') window.chrome = {};
  if (!window.chrome.storage) window.chrome.storage = {};
  if (!window.chrome.runtime) window.chrome.runtime = {};

  const changeListeners = [];
  if (!window.chrome.storage.onChanged) {
    window.chrome.storage.onChanged = {
      addListener(fn) {
        if (typeof fn === 'function' && !changeListeners.includes(fn)) changeListeners.push(fn);
      },
      removeListener(fn) {
        const idx = changeListeners.indexOf(fn);
        if (idx !== -1) changeListeners.splice(idx, 1);
      }
    };
  }

  function notifyChanges(changes, areaName) {
    for (const fn of changeListeners) {
      try { fn(changes, areaName); } catch (e) { console.error("Storage change listener error:", e); }
    }
  }

  function createStorageArea(prefix, areaName) {
    return {
      get(keys, callback) {
        return new Promise((resolve) => {
          let result = {};
          try {
            if (keys === null || keys === undefined) {
              for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(prefix)) {
                  const subKey = k.slice(prefix.length);
                  try { result[subKey] = JSON.parse(localStorage.getItem(k)); } catch(e) { result[subKey] = localStorage.getItem(k); }
                }
              }
            } else if (typeof keys === 'string') {
              const raw = localStorage.getItem(prefix + keys);
              if (raw !== null) {
                try { result[keys] = JSON.parse(raw); } catch(e) { result[keys] = raw; }
              }
            } else if (Array.isArray(keys)) {
              keys.forEach(k => {
                const raw = localStorage.getItem(prefix + k);
                if (raw !== null) {
                  try { result[k] = JSON.parse(raw); } catch(e) { result[k] = raw; }
                }
              });
            } else if (typeof keys === 'object') {
              Object.keys(keys).forEach(k => {
                const raw = localStorage.getItem(prefix + k);
                if (raw !== null) {
                  try { result[k] = JSON.parse(raw); } catch(e) { result[k] = raw; }
                } else {
                  result[k] = keys[k];
                }
              });
            }
          } catch(e) {
            console.error("Storage get error:", e);
          }
          if (typeof callback === 'function') callback(result);
          resolve(result);
        });
      },
      set(items, callback) {
        return new Promise((resolve) => {
          const changes = {};
          try {
            if (items && typeof items === 'object') {
              Object.keys(items).forEach(k => {
                const oldValueRaw = localStorage.getItem(prefix + k);
                let oldValue = undefined;
                if (oldValueRaw !== null) {
                  try { oldValue = JSON.parse(oldValueRaw); } catch(e) { oldValue = oldValueRaw; }
                }
                const newValue = items[k];
                localStorage.setItem(prefix + k, JSON.stringify(newValue));
                changes[k] = { oldValue, newValue };
              });
            }
          } catch(e) {
            console.error("Storage set error:", e);
          }
          if (Object.keys(changes).length > 0) notifyChanges(changes, areaName);
          if (typeof callback === 'function') callback();
          resolve();
        });
      },
      remove(keys, callback) {
        return new Promise((resolve) => {
          const arr = Array.isArray(keys) ? keys : [keys];
          const changes = {};
          try {
            arr.forEach(k => {
              const oldValueRaw = localStorage.getItem(prefix + k);
              let oldValue = undefined;
              if (oldValueRaw !== null) {
                try { oldValue = JSON.parse(oldValueRaw); } catch(e) { oldValue = oldValueRaw; }
              }
              localStorage.removeItem(prefix + k);
              changes[k] = { oldValue, newValue: undefined };
            });
          } catch(e) {
            console.error("Storage remove error:", e);
          }
          if (Object.keys(changes).length > 0) notifyChanges(changes, areaName);
          if (typeof callback === 'function') callback();
          resolve();
        });
      },
      clear(callback) {
        return new Promise((resolve) => {
          try {
            const toRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith(prefix)) toRemove.push(k);
            }
            toRemove.forEach(k => localStorage.removeItem(k));
          } catch(e) {}
          if (typeof callback === 'function') callback();
          resolve();
        });
      }
    };
  }

  if (!window.chrome.storage.local) {
    window.chrome.storage.local = createStorageArea('agy_local_', 'local');
  }
  if (!window.chrome.storage.sync) {
    window.chrome.storage.sync = createStorageArea('agy_sync_', 'sync');
  }

  // 词性规范化映射引擎：将 Google / 各大接口返回的中英文全称（动词、名词、形容词等）统一转换为国际规范缩写 (v./n./adj./adv.)
  function normalizePos(pos) {
    if (!pos) return "";
    const p = String(pos).trim().toLowerCase().replace(/[\.．:：\[\]【】\(\)（）]/g, "");
    const map = {
      "动词": "v.",
      "动": "v.",
      "verb": "v.",
      "及物动词": "vt.",
      "及物": "vt.",
      "transitive verb": "vt.",
      "不及物动词": "vi.",
      "不及物": "vi.",
      "intransitive verb": "vi.",
      "名词": "n.",
      "名": "n.",
      "noun": "n.",
      "形容词": "adj.",
      "形": "adj.",
      "adjective": "adj.",
      "副词": "adv.",
      "副": "adv.",
      "adverb": "adv.",
      "代词": "pron.",
      "代": "pron.",
      "pronoun": "pron.",
      "介词": "prep.",
      "介": "prep.",
      "preposition": "prep.",
      "连词": "conj.",
      "连": "conj.",
      "conjunction": "conj.",
      "感叹词": "int.",
      "叹": "int.",
      "interjection": "int.",
      "数词": "num.",
      "数": "num.",
      "numeral": "num.",
      "冠词": "art.",
      "冠": "art.",
      "article": "art."
    };
    if (map[p]) return map[p];
    if (map[String(pos).trim()]) return map[String(pos).trim()];
    return p.endsWith(".") ? p : p + ".";
  }

  function universalLookupWord(rawWord, callback) {
    const cleanWord = (rawWord || "").trim();
    if (!cleanWord) {
      if (callback) callback({ word: "", phonetic: "", definition: "", translation: "" });
      return;
    }

    // 1. 本地已存词库极速查询 (0ms 离线体验)
    try {
      if (typeof currentWords !== 'undefined' && Array.isArray(currentWords)) {
        const lower = cleanWord.toLowerCase();
        const hit = currentWords.find(w => (w.text || w.word || "").toLowerCase().trim() === lower);
        if (hit && (hit.trans || hit.definition)) {
          const pho = (typeof extractPhoneticFromItem === 'function') ? extractPhoneticFromItem(hit) : (hit.phonetic || "");
          if (callback) {
            callback({
              word: cleanWord,
              phonetic: pho,
              definition: hit.trans || hit.definition || "",
              translation: hit.trans || hit.definition || ""
            });
            return;
          }
        }
      }
    } catch (e) {}

    let isResolved = false;
    function safeCallback(res) {
      if (isResolved) return;
      isResolved = true;
      if (callback) callback(res);
    }

    // 2. 通道 A: Google GTX (海外/VPN 环境 150ms 极速返回音标 + 翻译 + 词性释义，CORS 开放)
    const fetchGoogle = async () => {
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(cleanWord)}`;
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 1500);
        const resp = await fetch(url, { signal: controller.signal });
        clearTimeout(tid);
        if (!resp.ok) return null;
        const data = await resp.json();
        
        let mainTrans = "";
        if (data[0] && data[0][0] && data[0][0][0]) {
          mainTrans = data[0].map(item => item[0]).filter(Boolean).join("").trim();
        }
        let phonetic = "";
        if (data[0] && data[0][1] && data[0][1][3]) {
          phonetic = data[0][1][3];
        }
        let dictParts = [];
        if (data[1] && Array.isArray(data[1])) {
          data[1].forEach(item => {
            const pos = item[0];
            const terms = item[1];
            if (pos && terms) {
              const stdPos = normalizePos(pos);
              dictParts.push(`${stdPos} ${terms.slice(0, 3).join("，")}`);
            }
          });
        }
        const fullDef = dictParts.length > 0 ? dictParts.join("\n") : mainTrans;
        if (mainTrans || phonetic) {
          return {
            word: cleanWord,
            phonetic: phonetic,
            definition: fullDef || mainTrans,
            translation: mainTrans
          };
        }
      } catch (e) {}
      return null;
    };

    // 3. 通道 B: 有道 AI 翻译 (国内直连无 VPN，CORS 开放，返回精准中文翻译)
    const fetchYoudaoAidemo = async () => {
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 2200);
        const resp = await fetch("https://aidemo.youdao.com/trans", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: `q=${encodeURIComponent(cleanWord)}&from=Auto&to=Auto`,
          signal: controller.signal
        });
        clearTimeout(tid);
        if (!resp.ok) return null;
        const data = await resp.json();
        if (data && data.translation && data.translation[0]) {
          return {
            word: cleanWord,
            definition: data.translation[0],
            translation: data.translation[0],
            phonetic: ""
          };
        }
      } catch (e) {}
      return null;
    };

    // 4. 通道 C: 有道 Suggest JSONP (国内直连无 VPN，通过 script 标签彻底绕过 CORS，返回词性与精简释义)
    const fetchYoudaoJsonp = () => {
      return new Promise((resolve) => {
        const cbName = `__agy_yd_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const tid = setTimeout(() => {
          cleanup();
          resolve(null);
        }, 2200);

        function cleanup() {
          clearTimeout(tid);
          try { delete window[cbName]; } catch (e) {}
          const el = document.getElementById(cbName);
          if (el && el.parentNode) el.parentNode.removeChild(el);
        }

        window[cbName] = function(data) {
          cleanup();
          try {
            if (data && data.data && data.data.entries && data.data.entries[0]) {
              const entry = data.data.entries[0];
              resolve({
                word: cleanWord,
                definition: entry.explain || "",
                translation: entry.explain || "",
                phonetic: ""
              });
              return;
            }
          } catch (e) {}
          resolve(null);
        };

        try {
          const script = document.createElement('script');
          script.id = cbName;
          script.src = `https://dict.youdao.com/suggest?num=1&doctype=json&callback=${cbName}&q=${encodeURIComponent(cleanWord)}`;
          script.onerror = () => { cleanup(); resolve(null); };
          document.body.appendChild(script);
        } catch (e) {
          cleanup();
          resolve(null);
        }
      });
    };

    // 5. 通道 D: Wiktionary API (支持 origin=* 跨域，全球直连提取纯正 IPA 音标)
    const fetchWiktionaryIpa = async () => {
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 2200);
        const url = `https://en.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(cleanWord.toLowerCase())}&prop=wikitext&format=json&origin=*`;
        const resp = await fetch(url, { signal: controller.signal });
        clearTimeout(tid);
        if (!resp.ok) return null;
        const data = await resp.json();
        const wt = (data.parse && data.parse.wikitext && data.parse.wikitext['*']) || "";
        const m = wt.match(/\{\{IPA\|en\|([^}]+)\}\}/);
        if (m && m[1]) {
          const parts = m[1].split('|');
          for (const p of parts) {
            const trimmed = p.trim();
            if ((trimmed.startsWith('/') || trimmed.startsWith('[')) && !trimmed.startsWith('a=') && !trimmed.startsWith('q=')) {
              return trimmed.replace(/^[\/\[]+|[\/\]]+$/g, '');
            }
          }
        }
      } catch (e) {}
      return null;
    };

    // 竞速与智能融合：优先尝试 Google (兼具释义与音标)
    fetchGoogle().then(gRes => {
      if (gRes && (gRes.definition || gRes.translation) && gRes.phonetic) {
        safeCallback(gRes);
      } else {
        // 国内无代理通道：并行请求有道 (获取释义) 与 Wiktionary (获取音标)
        Promise.all([
          Promise.any([fetchYoudaoJsonp(), fetchYoudaoAidemo()]).catch(() => null),
          fetchWiktionaryIpa().catch(() => null)
        ]).then(([transRes, ipaRes]) => {
          const finalDef = (transRes && (transRes.definition || transRes.translation)) || (gRes && (gRes.definition || gRes.translation)) || "";
          const finalPhonetic = ipaRes || (gRes && gRes.phonetic) || "";
          safeCallback({
            word: cleanWord,
            definition: finalDef,
            translation: finalDef,
            phonetic: finalPhonetic
          });
        }).catch(() => {
          safeCallback(gRes || { word: cleanWord, definition: "", phonetic: "" });
        });
      }
    });

    // 3.2 秒全局兜底防呆
    setTimeout(() => {
      safeCallback({ word: cleanWord, definition: "", phonetic: "" });
    }, 3200);
  }

  window.universalLookupWord = window.universalLookupWord || universalLookupWord;

  if (!window.chrome.runtime.sendMessage) {
    window.chrome.runtime.sendMessage = function(msg, callback) {
      if (msg && msg.action === "LOOKUP_WORD") {
        universalLookupWord(msg.word, callback);
        return true;
      }
      if (callback) callback(null);
    };
  }
})();

// 触觉震动反馈 (Haptic Vibration for Mobile Devices)
function triggerHaptic(duration = 12) {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(duration);
    }
  } catch(e) {}
}

let currentWords = [];
let filteredWords = [];
let webdavConfig = null;
let giteeConfig = null;

// 闪卡与艾宾浩斯状态
let cardIndex = 0;
let cardList = [];
let cardRevealed = false;
let currentView = 'table';
let viewBeforeSearch = null; // 记录临时搜索前的视图（如 flashcard）
let isInternalSrsUpdate = false; // 防止 handleSRSFeedback 触发 storage.onChanged 时重置 cardIndex
let isInternalWordEdit = false; // 防止编辑保存单词触发 storage.onChanged 时扰动闪卡
let activeFlashcardEditIndex = -1; // 锁定当前正在编辑的闪卡卡片下标

// 全局 Apple 风格优雅悬浮 Toast 消息组件
let agyToastTimer = null;
function showToast(msg, type = 'info', duration = 2800) {
  try {
    let toastEl = document.getElementById('agyGlobalToast');
    if (!toastEl) {
      if (!document.body) return;
      toastEl = document.createElement('div');
      toastEl.id = 'agyGlobalToast';
      toastEl.style.cssText = `
        position: fixed;
        top: 24px;
        left: 50%;
        transform: translateX(-50%) translateY(-20px);
        z-index: 999999;
        background: rgba(26, 26, 26, 0.94);
        color: #f5f5f7;
        font-size: 13.5px;
        font-weight: 500;
        padding: 10px 22px;
        border-radius: 9999px;
        box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.14);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.28s cubic-bezier(0.16, 1, 0.3, 1), transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);
        display: flex;
        align-items: center;
        gap: 8px;
        white-space: pre-wrap;
        text-align: center;
        max-width: 90vw;
        line-height: 1.4;
      `;
      document.body.appendChild(toastEl);
    }

    // 根据类型定制微边框高亮
    let borderHighlight = 'rgba(255, 255, 255, 0.16)';
    if (type === 'error') borderHighlight = 'rgba(239, 68, 68, 0.5)';
    else if (type === 'success') borderHighlight = 'rgba(16, 185, 129, 0.5)';
    else if (type === 'warning') borderHighlight = 'rgba(245, 158, 11, 0.5)';

    toastEl.style.borderColor = borderHighlight;
    toastEl.innerHTML = msg;
    toastEl.style.opacity = '1';
    toastEl.style.transform = 'translateX(-50%) translateY(0)';

    if (agyToastTimer) clearTimeout(agyToastTimer);
    agyToastTimer = setTimeout(() => {
      if (toastEl) {
        toastEl.style.opacity = '0';
        toastEl.style.transform = 'translateX(-50%) translateY(-20px)';
      }
    }, duration);
  } catch (e) {
    console.warn('showToast error:', e);
  }
}
window.showToast = showToast;
globalThis.showToast = showToast;

// 原生零延迟 Web Audio API 物理微触感音效合成引擎 (Zero-Asset Synthetic Haptics)
const SoundFx = {
  ctx: null,
  enabled: true,

  init() {
    try {
      this.enabled = localStorage.getItem('antigravity_sound_enabled') !== 'false';
    } catch (e) {
      this.enabled = true;
    }
  },

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem('antigravity_sound_enabled', this.enabled ? 'true' : 'false');
    } catch (e) {}
    return this.enabled;
  },

  getCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  },

  // 翻牌微气泡轻音 (Bubble Pop)
  playBubble() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(450, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.045);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch (e) {}
  },

  // 按键轻微触控音 (Soft Click)
  playClick() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1100, now);
      osc.frequency.exponentialRampToValueAtTime(350, now + 0.025);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    } catch (e) {}
  },

  // 「熟练」流光双音和弦 (Success Sparkle Chime)
  playSuccess() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [1046.5, 1318.5, 1567.9]; // C6, E6, G6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = now + idx * 0.055;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.12, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + 0.24);
      });
    } catch (e) {}
  },

  // 「模糊」柔和微谐波 (Soft Harmonic Ping)
  playHard() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now); // D5
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.12);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (e) {}
  },

  // 「忘了」温润低频回弹 (Warm Cushion Thud)
  playForgot() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.12);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (e) {}
  },

  // 连击激励华丽琶音 (Streak Celebratory Chord)
  playStreak() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const chord = [783.99, 1046.5, 1318.51, 1567.98]; // G5, C6, E6, G6
      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startTime = now + idx * 0.048;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);
        gain.gain.setValueAtTime(0.15, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + 0.35);
      });
    } catch (e) {}
  }
};

// 连击激励已根据用户需求彻底移除
function updateComboPill() {}

// 词库与同步统计辅助函数（安全兜底，绝不打断当前进行中的闪卡批次复习）
function updateStats() {}

// 多巴胺微粒子爆破反馈 (Sparkle Particle Burst on Good/Mastered)
function createSparkleBurst(x, y) {
  const colors = ['#FF5E3A', '#FF2A68', '#FFD200', '#10B981', '#007AFF', '#AF52DE'];
  const count = 12;
  for (let i = 0; i < count; i++) {
    const particle = document.createElement('div');
    particle.className = 'sparkle-particle';
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const distance = Math.random() * 45 + 30;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance;
    const size = Math.random() * 5 + 4;
    particle.style.width = `${size}px`;
    particle.style.height = `${size}px`;
    particle.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    particle.style.left = `${x}px`;
    particle.style.top = `${y}px`;
    particle.style.setProperty('--dx', `${dx.toFixed(1)}px`);
    particle.style.setProperty('--dy', `${dy.toFixed(1)}px`);
    document.body.appendChild(particle);
    setTimeout(() => {
      particle.remove();
    }, 620);
  }
}

// ==========================================
// 权威级双模母语原声发音引擎 (PronunciationEngine)
// 支持美式 (US)/英式 (UK) 实时切换、权威真人原声优先、智能短语语流、高保真自然语音降级与 0ms 内存瞬时缓存
// ==========================================
const PronunciationEngine = {
  accent: 'us', // 'us' | 'uk'
  audioCache: new Map(),
  currentAudio: null,
  cachedVoices: [],

  init() {
    // 读取持久化口音偏好
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.get({ pronunciationAccent: 'us' }, (res) => {
          if (res && res.pronunciationAccent) {
            this.accent = res.pronunciationAccent;
            this.updateUI();
          }
        });
      } else {
        const saved = localStorage.getItem('antigravity_accent');
        if (saved) {
          this.accent = saved;
          this.updateUI();
        }
      }
    } catch (e) {
      console.warn('PronunciationEngine init error:', e);
    }

    // 预热 Web Speech 自然合成语音列表
    this.loadVoices();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = () => {
        this.loadVoices();
      };
    }
  },

  loadVoices() {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    this.cachedVoices = window.speechSynthesis.getVoices() || [];
  },

  toggleAccent() {
    this.accent = this.accent === 'us' ? 'uk' : 'us';
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
        chrome.storage.sync.set({ pronunciationAccent: this.accent });
      } else {
        localStorage.setItem('antigravity_accent', this.accent);
      }
    } catch (e) {}
    this.updateUI();
    return this.accent;
  },

  updateUI() {
    const iconEl = document.getElementById('accentMenuIcon');
    const textEl = document.getElementById('accentMenuText');
    const badgeEl = document.getElementById('accentMenuBadge');
    const isUK = this.accent === 'uk';
    if (iconEl) iconEl.innerText = isUK ? '🇬🇧' : '🇺🇸';
    if (textEl) textEl.innerText = isUK ? '英式发音' : '美式发音';
    if (badgeEl) badgeEl.innerText = isUK ? 'UK' : 'US';
  },

  getBestVoice(accent) {
    if (!this.cachedVoices || this.cachedVoices.length === 0) {
      this.loadVoices();
    }
    const targetPrefix = accent === 'uk' ? 'en-gb' : 'en-us';
    const langVoices = this.cachedVoices.filter(v => {
      const l = (v.lang || '').toLowerCase().replace('_', '-');
      return l.startsWith(targetPrefix);
    });

    const pool = langVoices.length > 0 ? langVoices : this.cachedVoices.filter(v => (v.lang || '').toLowerCase().startsWith('en'));
    if (pool.length === 0) return null;

    const preferredNames = accent === 'uk'
      ? ['google uk english female', 'google uk english male', 'daniel (enhanced)', 'daniel', 'oliver', 'serena', 'kate', 'arthur', 'george']
      : ['google us english', 'samantha (enhanced)', 'samantha', 'ava (enhanced)', 'ava', 'allison', 'jenny', 'guy', 'alex', 'victoria'];

    for (const name of preferredNames) {
      const found = pool.find(v => (v.name || '').toLowerCase().includes(name));
      if (found) return found;
    }

    const enhanced = pool.find(v => /enhanced|natural|premium|online/i.test(v.name || ''));
    if (enhanced) return enhanced;

    return pool[0];
  },

  speak(text, triggerEl = null, customAccent = null) {
    if (!text) return;
    const clean = text.trim();
    if (!clean) return;

    const useAccent = customAccent || this.accent || 'us';
    const typeParam = useAccent === 'uk' ? 1 : 2; // 1: 英音, 2: 美音

    // 1. 彻底清除上一次发音遗留的高亮与正在播放状态
    if (this.currentActiveElements && this.currentActiveElements.size > 0) {
      this.currentActiveElements.forEach(el => {
        try { el.classList.remove('playing'); } catch (e) {}
      });
      this.currentActiveElements.clear();
    } else {
      this.currentActiveElements = new Set();
    }
    document.querySelectorAll('.playing').forEach(el => {
      try { el.classList.remove('playing'); } catch (e) {}
    });

    // 视觉声波波形联动
    const activeElements = this.currentActiveElements;
    if (triggerEl) activeElements.add(triggerEl);
    document.querySelectorAll(`.audio-phonetic-trigger[data-word="${clean}" i]`).forEach(el => activeElements.add(el));
    const fcPhoneticEl = document.getElementById('fcPhonetic');
    const fcWordEl = document.getElementById('fcWord');
    if (fcPhoneticEl && fcWordEl && fcWordEl.innerText.trim().toLowerCase() === clean.toLowerCase()) {
      activeElements.add(fcPhoneticEl);
    }
    activeElements.forEach(el => el.classList.add('playing'));

    let stopped = false;
    const stopWave = () => {
      if (stopped) return;
      stopped = true;
      activeElements.forEach(el => {
        try { el.classList.remove('playing'); } catch (e) {}
      });
      activeElements.clear();
    };

    // 终止上一段正在播放的音频及其回调，防止多音频异步竞争
    if (this.currentAudio) {
      try {
        this.currentAudio.onended = null;
        this.currentAudio.onerror = null;
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch (e) {}
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }

    const cacheKey = `${useAccent}_${clean.toLowerCase()}`;

    // 1. 命中 0ms 本地内存音频缓存
    if (this.audioCache.has(cacheKey)) {
      const cached = this.audioCache.get(cacheKey);
      try {
        cached.currentTime = 0;
        this.currentAudio = cached;
        cached.onended = stopWave;
        cached.onerror = () => {
          this.fallbackSpeech(clean, useAccent, stopWave);
        };
        const p = cached.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            this.fallbackSpeech(clean, useAccent, stopWave);
          });
        }
        return;
      } catch (e) {
        this.audioCache.delete(cacheKey);
      }
    }

    // 2. 权威词典真人 MP3（支持标准词条及经典成语短语）
    const audioUrl = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=${typeParam}`;
    const audio = new Audio(audioUrl);
    this.currentAudio = audio;

    let fallbackTriggered = false;
    const runFallback = () => {
      if (fallbackTriggered) return;
      fallbackTriggered = true;
      this.fallbackSpeech(clean, useAccent, stopWave);
    };

    audio.onended = () => {
      this.audioCache.set(cacheKey, audio);
      stopWave();
    };

    audio.onerror = () => {
      runFallback();
    };

    // 2.5s 智能超时保护（防止网络卡顿或短语 500 挂起）
    const timeoutTimer = setTimeout(() => {
      if (audio.readyState === 0 && !stopped) {
        runFallback();
      }
    }, 2500);

    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise.then(() => {
        clearTimeout(timeoutTimer);
        this.audioCache.set(cacheKey, audio);
      }).catch(() => {
        clearTimeout(timeoutTimer);
        runFallback();
      });
    }
  },

  fallbackSpeech(text, accent, onEnd) {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      if (onEnd) onEnd();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = accent === 'uk' ? 'en-GB' : 'en-US';
      u.rate = 0.92;
      u.pitch = 1.0;

      const voice = this.getBestVoice(accent);
      if (voice) u.voice = voice;

      u.onend = () => { if (onEnd) onEnd(); };
      u.onerror = () => { if (onEnd) onEnd(); };
      window.speechSynthesis.speak(u);
    } catch (e) {
      console.warn('SpeechSynthesis error:', e);
      if (onEnd) onEnd();
    }
  }
};

function speakWord(text, triggerEl = null) {
  PronunciationEngine.speak(text, triggerEl);
}

function cleanIPA(s) {
  if (!s) return "";
  let str = s.trim().replace(/^[\/\[]+|[\/\]]+$/g, '').trim();
  
  // 0. 若存在多种并列变体发音（分号/逗号分隔，如 dimension 返回 "daɪ'menʃn; dɪ'menʃn"），默认提取第一种首选标准音标
  if (str.includes(';') || str.includes('；') || str.includes(',')) {
    str = str.split(/[;；,]/)[0].trim().replace(/^[\/\[]+|[\/\]]+$/g, '').trim();
  }

  // 1. 移除结合变音符及多余符号
  str = str.replace(/[\u0300-\u036f]/g, '');
  str = str.replace(/[\x00-\x1f\x7f-\x9f\ufffd]/g, '');
  str = str.replace(/[()]/g, '');
  
  // 2. 将美式 Webster/拼音音标转换为现代国际标准 IPA
  str = str.replace(/ô[r]?|ôr/g, "ɔːr")
           .replace(/ô/g, "ɔː")
           .replace(/yo͞o|yo͝o|yoō|yoo/g, "juː")
           .replace(/o͞o|o͝o|oō|oo/g, "uː")
           .replace(/ō|oʊ/g, "oʊ")
           .replace(/ā/g, "eɪ")
           .replace(/ē/g, "iː")
           .replace(/ī/g, "aɪ")
           .replace(/ä/g, "ɑː");
  
  // 3. 规范化长音符号与重音符号
  str = str.replace(/:/g, "ː")
           .replace(/['`]/g, "ˈ")
           .replace(/ˌ/g, "ˌ")
           .replace(/ədiː|ədi/g, "əti");
  
  // 4. 优化开头闭音节与常见辅音组合
  str = str.replace(/^inˈ/g, "ɪnˈ")
           .replace(/^in/g, "ɪn")
           .replace(/^rəˈ/g, "rɪˈ");
  
  str = str.trim();
  return str ? `/${str}/` : "";
}

function extractPhoneticFromItem(item) {
  if (item.phonetic) return cleanIPA(item.phonetic);
  if (item.notes && item.notes.includes("音标:")) {
    const m = item.notes.match(/音标:\s*(\/[^\n\/]+\/)/);
    if (m) return cleanIPA(m[1]);
  }
  return "";
}

function cleanNotes(notes) {
  if (!notes) return "";
  let s = notes.trim();
  // 清除历史遗留自动拼接的音标格式
  s = s.replace(/音标:\s*\/[^\n\/]+\/\s*/g, "").trim();

  // 智能清洗历史多次同步重复追加的段落
  const paragraphs = s.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  if (paragraphs.length > 1) {
    const uniquePara = Array.from(new Set(paragraphs));
    s = uniquePara.join("\n\n");
  }

  // 智能清洗连续相同行
  const lines = s.split("\n").map(l => l.trim());
  const dedupLines = [];
  for (let i = 0; i < lines.length; i++) {
    if (i === 0 || lines[i] !== lines[i - 1] || lines[i] === "") {
      dedupLines.push(lines[i]);
    }
  }
  return dedupLines.join("\n").trim();
}

const DEFAULT_ARTICLE_SVG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23CC785C' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 19.5A2.5 2.5 0 0 1 6.5 17H20'/><path d='M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'/></svg>";
const EUDIC_BOOK_SVG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23059669' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z'/><path d='M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'/></svg>";

function getSourceFavicon(item) {
  const title = (item.title || "").toLowerCase();
  const url = (item.url || "").toLowerCase();

  // 1. 欧路词典同步来源
  if (title.includes("eudic") || title.includes("欧路") || url.includes("eudic")) {
    return EUDIC_BOOK_SVG;
  }

  // 2. 主流外刊权威 Favicon 映射
  if (title.includes("wsj") || url.includes("wsj.com")) return "https://www.wsj.com/favicon.ico";
  if (title.includes("bloomberg") || url.includes("bloomberg.com")) return "https://www.bloomberg.com/favicon.ico";
  if (title.includes("ft") || title.includes("financial times") || url.includes("ft.com")) return "https://www.ft.com/favicon.ico";
  if (title.includes("economist") || url.includes("economist.com")) return "https://www.economist.com/favicon.ico";
  if (title.includes("reuters") || url.includes("reuters.com")) return "https://www.reuters.com/favicon.ico";
  if (title.includes("nytimes") || url.includes("nytimes.com")) return "https://www.nytimes.com/favicon.ico";
  if (title.includes("guardian") || url.includes("theguardian.com")) return "https://www.theguardian.com/favicon.ico";
  if (title.includes("bbc") || url.includes("bbc.com") || url.includes("bbc.co.uk")) return "https://www.bbc.com/favicon.ico";
  if (title.includes("nature") || url.includes("nature.com")) return "https://www.nature.com/favicon.ico";
  if (title.includes("wired") || url.includes("wired.com")) return "https://www.wired.com/favicon.ico";
  if (title.includes("medium") || url.includes("medium.com")) return "https://medium.com/favicon.ico";
  if (title.includes("substack") || url.includes("substack.com")) return "https://substack.com/favicon.ico";

  // 3. 通用外部 URL 提取
  if (item.url && item.url.startsWith("http")) {
    try {
      const u = new URL(item.url);
      return `https://icons.duckduckgo.com/ip3/${u.hostname}.ico`;
    } catch (e) {}
  }

  // 4. 默认优雅报刊书卷 SVG 徽标 (0 网络依赖，100% 呈现)
  return DEFAULT_ARTICLE_SVG;
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// 常见不规则动词变化表（支持原型与过去式/分词双向智能联想）
const IRREGULAR_VERBS = {
  'be': ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
  'have': ['had', 'having', 'has'],
  'do': ['did', 'done', 'doing', 'does'],
  'go': ['went', 'gone', 'going', 'goes'],
  'say': ['said', 'saying', 'says'],
  'get': ['got', 'gotten', 'getting', 'gets'],
  'make': ['made', 'making', 'makes'],
  'know': ['knew', 'known', 'knowing', 'knows'],
  'think': ['thought', 'thinking', 'thinks'],
  'take': ['took', 'taken', 'taking', 'takes'],
  'see': ['saw', 'seen', 'seeing', 'sees'],
  'come': ['came', 'coming', 'comes'],
  'find': ['found', 'finding', 'finds'],
  'give': ['gave', 'given', 'giving', 'gives'],
  'tell': ['told', 'telling', 'tells'],
  'feel': ['felt', 'feeling', 'feels'],
  'become': ['became', 'becoming', 'becomes'],
  'leave': ['left', 'leaving', 'leaves'],
  'put': ['putting', 'puts'],
  'mean': ['meant', 'meaning', 'means'],
  'keep': ['kept', 'keeping', 'keeps'],
  'let': ['letting', 'lets'],
  'begin': ['began', 'begun', 'beginning', 'begins'],
  'seem': ['seemed', 'seeming', 'seems'],
  'help': ['helped', 'helping', 'helps'],
  'show': ['showed', 'shown', 'showing', 'shows'],
  'hear': ['heard', 'hearing', 'hears'],
  'play': ['played', 'playing', 'plays'],
  'run': ['ran', 'running', 'runs'],
  'move': ['moved', 'moving', 'moves'],
  'live': ['lived', 'living', 'lives'],
  'bring': ['brought', 'bringing', 'brings'],
  'happen': ['happened', 'happening', 'happens'],
  'write': ['wrote', 'written', 'writing', 'writes'],
  'sit': ['sat', 'sitting', 'sits'],
  'stand': ['stood', 'standing', 'stands'],
  'lose': ['lost', 'losing', 'loses'],
  'pay': ['paid', 'paying', 'pays'],
  'meet': ['met', 'meeting', 'meets'],
  'speak': ['spoke', 'spoken', 'speaking', 'speaks'],
  'spend': ['spent', 'spending', 'spends'],
  'grow': ['grew', 'grown', 'growing', 'grows'],
  'win': ['won', 'winning', 'wins'],
  'teach': ['taught', 'teaching', 'teaches'],
  'buy': ['bought', 'buying', 'buys'],
  'send': ['sent', 'sending', 'sends'],
  'build': ['built', 'building', 'builds'],
  'fall': ['fell', 'fallen', 'falling', 'falls'],
  'cut': ['cutting', 'cuts'],
  'sell': ['sold', 'selling', 'sells'],
  'break': ['broke', 'broken', 'breaking', 'breaks'],
  'choose': ['chose', 'chosen', 'choosing', 'chooses'],
  'drive': ['drove', 'driven', 'driving', 'drives'],
  'eat': ['ate', 'eaten', 'eating', 'eats'],
  'fly': ['flew', 'flown', 'flying', 'flies'],
  'forget': ['forgot', 'forgotten', 'forgetting', 'forgets'],
  'hide': ['hid', 'hidden', 'hiding', 'hides'],
  'ride': ['rode', 'ridden', 'riding', 'rides'],
  'ring': ['rang', 'rung', 'ringing', 'rings'],
  'rise': ['rose', 'risen', 'rising', 'rises'],
  'sing': ['sang', 'sung', 'singing', 'sings'],
  'sink': ['sank', 'sunk', 'sinking', 'sinks'],
  'sleep': ['slept', 'sleeping', 'sleeps'],
  'swim': ['swam', 'swum', 'swimming', 'swims'],
  'throw': ['threw', 'thrown', 'throwing', 'throws'],
  'wake': ['woke', 'woken', 'waking', 'wakes'],
  'wear': ['wore', 'worn', 'wearing', 'wears'],
  'withdraw': ['withdrew', 'withdrawn', 'withdrawing', 'withdraws']
};

const POSSESSIVE_SUFFIXES = "(?:['’‘`]s|s['’‘`]|['’‘`])?";
const BOUNDARY_LOOKAHEAD = "(?=\\b|\\s|[.,!?;:\"'’‘`)\\]]|$)";

function getDirectInflections(w) {
  const patterns = new Set();
  patterns.add(escapeRegex(w));

  // 1. 不规则动词查表
  if (IRREGULAR_VERBS[w]) {
    IRREGULAR_VERBS[w].forEach(iv => patterns.add(escapeRegex(iv)));
  }
  for (const [base, forms] of Object.entries(IRREGULAR_VERBS)) {
    if (forms.includes(w)) {
      patterns.add(escapeRegex(base));
      forms.forEach(f => patterns.add(escapeRegex(f)));
    }
  }

  // 2. 超短词 (<= 3 字符，如 cat, run, in)
  if (w.length <= 3) {
    patterns.add(escapeRegex(w) + '(?:s|es|ed|ing|d)?');
    if (/[aeiou][b-df-hj-np-tv-z]$/i.test(w)) {
      const c = w[w.length - 1];
      patterns.add(escapeRegex(w) + c + '(?:ed|ing|er|ers)?');
    }
    return patterns;
  }

  // 3. 常规词（>= 4 字符）：本体 + 屈折后缀
  patterns.add(escapeRegex(w) + '(?:d|ed|s|es|ing|ingly|er|ers|est|or|ors|able|ably|ible|ibly|ive|ively|ions?|ations?|ments?|ness|ly|ful|fully|less|lessly)');

  if (w.endsWith('e')) {
    const stem = w.slice(0, -1);
    patterns.add(escapeRegex(stem) + '(?:ing|ingly|ions?|ations?|ables?|ably|ives?|ively|ors?|ers?)');
  } else if (w.endsWith('y') && !/[aeiou]y$/i.test(w)) {
    const stem = w.slice(0, -1);
    patterns.add(escapeRegex(stem) + 'i(?:ed|es|er|est|able|ables|ably|al|ally|ful|fully)');
    patterns.add(escapeRegex(w) + '(?:ing|ingly|s)?');
  } else if (/[aeiou][b-df-hj-np-tv-z]$/i.test(w) && !/[wyx]$/i.test(w)) {
    const c = w[w.length - 1];
    patterns.add(escapeRegex(w) + c + '(?:ed|ing|er|ers|able)');
  }

  return patterns;
}

function getReverseLemmas(w) {
  const lemmas = new Set();
  if (w.endsWith('ed')) {
    lemmas.add(escapeRegex(w.slice(0, -2)));       // played -> play
    lemmas.add(escapeRegex(w.slice(0, -1)));       // attributed -> attribute
  } else if (w.endsWith('ing')) {
    lemmas.add(escapeRegex(w.slice(0, -3)));       // playing -> play
    lemmas.add(escapeRegex(w.slice(0, -3) + 'e')); // creating -> create
  } else if (w.endsWith('ies')) {
    lemmas.add(escapeRegex(w.slice(0, -3) + 'y')); // applies -> apply
  } else if (w.endsWith('es')) {
    lemmas.add(escapeRegex(w.slice(0, -2)));       // watches -> watch
    lemmas.add(escapeRegex(w.slice(0, -1)));       // creates -> create
  } else if (w.endsWith('s') && !w.endsWith('ss')) {
    lemmas.add(escapeRegex(w.slice(0, -1)));
  }
  return lemmas;
}

function highlightWordInSentence(sentence, word) {
  if (!sentence || !word) return sentence || '';
  const w = word.trim().toLowerCase();
  if (!w) return sentence;

  try {
    // 优先级 1: 精准目标匹配 (含所有格 's, ’s, s', s’)
    // 若句子中已有目标词本身（如 nailed），仅高亮精准词本身，杜绝连带匹配 nails 等同词根其他词
    let tier1Pattern;
    if (w.includes(' ')) {
      const parts = w.split(/\s+/).map(escapeRegex);
      tier1Pattern = parts.join('\\s+');
    } else {
      tier1Pattern = escapeRegex(w);
    }

    const regex1 = new RegExp(`\\b(${tier1Pattern}${POSSESSIVE_SUFFIXES})${BOUNDARY_LOOKAHEAD}`, 'gi');
    if (regex1.test(sentence)) {
      return sentence.replace(regex1, '<span class="highlight">$1</span>');
    }

    // 优先级 2: 目标原型向前屈折形态 (当例句中没有原型，但有过去式/分词等形态，如 attribute -> attributed)
    let tier2PatternStr;
    if (w.includes(' ')) {
      const parts = w.split(/\s+/);
      const firstForms = getDirectInflections(parts[0]);
      const rest = parts.slice(1).map(escapeRegex).join('\\s+');
      const firstGroup = Array.from(firstForms).sort((a, b) => b.length - a.length).join('|');
      tier2PatternStr = `(?:${firstGroup})\\s+${rest}`;
    } else {
      const tier2Forms = getDirectInflections(w);
      tier2PatternStr = Array.from(tier2Forms).sort((a, b) => b.length - a.length).join('|');
    }

    const regex2 = new RegExp(`\\b((?:${tier2PatternStr})${POSSESSIVE_SUFFIXES})${BOUNDARY_LOOKAHEAD}`, 'gi');
    if (regex2.test(sentence)) {
      return sentence.replace(regex2, '<span class="highlight">$1</span>');
    }

    // 优先级 3: 目标屈折词向后倒推原型 (当存入的词是过去式/进行时，如 playing / attributed，而例句中是原型 play / attribute)
    const tier3Lemmas = getReverseLemmas(w);
    if (tier3Lemmas.size > 0) {
      const tier3PatternStr = Array.from(tier3Lemmas).sort((a, b) => b.length - a.length).join('|');
      const regex3 = new RegExp(`\\b((?:${tier3PatternStr})${POSSESSIVE_SUFFIXES})${BOUNDARY_LOOKAHEAD}`, 'gi');
      if (regex3.test(sentence)) {
        return sentence.replace(regex3, '<span class="highlight">$1</span>');
      }
    }

    return sentence;
  } catch (e) {
    return sentence;
  }
}

// 艾宾浩斯记忆等级标签
function getSrsInfo(level = 0) {
  const lv = parseInt(level) || 0;
  if (lv >= 5) return { class: "srs-level-3", label: "已精通", days: 60 };
  if (lv === 4) return { class: "srs-level-3", label: "深度掌握", days: 20 };
  switch (lv) {
    case 3:
      return { class: "srs-level-3", label: "熟练掌握", days: 7 };
    case 2:
      return { class: "srs-level-2", label: "巩固阶段", days: 3 };
    case 1:
      return { class: "srs-level-1", label: "初识阶段", days: 1 };
    default:
      return { class: "srs-level-0", label: "生疏待背", days: 0 };
  }
}

function getStandardJsonList() {
  return currentWords.map(item => ({
    text: item.text || item.word,
    trans: item.trans || item.definition || '',
    phonetic: extractPhoneticFromItem(item),
    context: item.context || item.sentence || '',
    title: item.title || item.sourceTitle || 'Web Article',
    url: item.url || item.sourceUrl || '',
    date: item.date ? (typeof item.date === 'number' ? item.date : new Date(item.date).getTime()) : Date.now(),
    notes: cleanNotes(item.notes),
    srsLevel: item.srsLevel || 0,
    srsNextReview: item.srsNextReview || 0,
    srsReviews: item.srsReviews || 0
  }));
}

let lastSyncDetailError = "";

function updateSyncBadge(status, text, tooltip = "") {
  const dot = document.getElementById('syncDot');
  const txt = document.getElementById('syncText');
  const btn = document.getElementById('btnSyncStatus');
  if (!dot || !txt) return;

  if (status === 'connected') {
    dot.className = "sync-icon-dot active";
    txt.innerText = text || "已同步";
    if (btn) btn.title = tooltip || "坚果云 / 欧路已连接，点击打开同步设置";
  } else if (status === 'syncing') {
    dot.className = "sync-icon-dot active rotating";
    txt.innerText = text || "正在同步中...";
    if (btn) btn.title = tooltip || "正在与云端交换数据...";
  } else {
    dot.className = "sync-icon-dot";
    txt.innerText = text || "未同步";
    if (btn) btn.title = tooltip || (lastSyncDetailError ? `同步异常原因: ${lastSyncDetailError} (点击打开设置)` : "点击打开同步设置");
  }
}

let isFullSyncing = false;
let pendingResyncAfterCurrent = false;

// 写入前防竞态二次合并：如果网络同步耗时期间用户在本地刚修改/新增/删除了单词，
// 二次拉取最新本地存储并与远端结果再次 CRDT 合并，彻底杜绝旧快照回滚覆盖刚保存的修改！
async function commitMergedWordsSafely(mergedList, mergedDeletions, extraStorageFields = {}) {
  const latestLocal = await new Promise(resolve => {
    chrome.storage.local.get({ savedWords: [], deletedWords: {} }, resolve);
  });
  const combinedDeletions = Object.assign({}, mergedDeletions || {});
  for (const [k, ts] of Object.entries(latestLocal.deletedWords || {})) {
    const lk = k.toLowerCase().trim();
    if (lk) combinedDeletions[lk] = Math.max(combinedDeletions[lk] || 0, ts || 0);
  }
  const safeList = (typeof mergeVocabLists === 'function')
    ? mergeVocabLists(latestLocal.savedWords || [], mergedList || [], combinedDeletions, 0)
    : mergedList;

  // 若同步期间本地确实发生了新修改，标记同步结束后立刻补推一次确保云端最新
  if (typeof hasVocabDiff === 'function' && hasVocabDiff(safeList, mergedList)) {
    pendingResyncAfterCurrent = true;
  }

  await new Promise(resolve => {
    chrome.storage.local.set(Object.assign({
      savedWords: safeList,
      deletedWords: combinedDeletions
    }, extraStorageFields), resolve);
  });
  return { safeList, combinedDeletions };
}

// 全量多端融合同步引擎：欧路词典 OpenAPI 增量拉取 + 坚果云 WebDAV 双向合并
async function doFullSync(notifyUser = false) {
  if (isFullSyncing) {
    console.log("已有同步任务正在进行中，已登记完成后自动补推最新修改");
    pendingResyncAfterCurrent = true;
    return;
  }
  const lockAcquired = (typeof SyncLock !== 'undefined') ? await SyncLock.acquire('notebook') : true;
  if (!lockAcquired) {
    console.log("后台正在执行同步任务，已登记稍后自动补推");
    pendingResyncAfterCurrent = true;
    if (notifyUser) showToast('🔄 后台正在同步中，请稍候...', 'info', 2000);
    setTimeout(() => {
      if (pendingResyncAfterCurrent && !isFullSyncing) {
        pendingResyncAfterCurrent = false;
        doFullSync(false);
      }
    }, 3500);
    return;
  }
  isFullSyncing = true;
  updateSyncBadge('syncing', '正在同步中...');

  // 看门狗超时保护：即使遇到极端断网或服务器假死，强制重置状态并释放锁，绝不卡死
  const isWebEnv = !window.chrome?.runtime?.id || (typeof window !== 'undefined' && window.location.protocol.startsWith('http'));
  const timeoutLimit = isWebEnv ? 15000 : 25000;
  const watchdogTimer = setTimeout(() => {
    if (isFullSyncing) {
      console.warn("同步超时触发，重置状态");
      isFullSyncing = false;
      if (typeof SyncLock !== 'undefined') SyncLock.release();
      updateSyncBadge('disconnected', '同步超时');
      if (notifyUser) showToast('⚠️ 网络请求超时，请检查网络或 Gitee/坚果云配置', 'warning', 4000);
    }
  }, timeoutLimit);

  let eudicNewCount = 0;
  let eudicTotalScanned = 0;
  let eudicError = null;
  let hasWebDAV = false;
  let webdavSuccessCount = 0;

  try {
    // 先获取本地删除墓碑表，防止已删除词在欧路拉取中被复活
    const localDelRes = await new Promise(resolve => {
      chrome.storage.local.get({ deletedWords: {} }, resolve);
    });
    const deletions = localDelRes.deletedWords || {};

    // 1. 【云端优先】：先执行 Gitee (码云) 私有仓库双向合并，确保从云端拉取最新的全库单词与例句
    let hasGitee = false;
    let giteeSuccessCount = 0;
    let giteeClient = null;
    if (giteeConfig && giteeConfig.enabled && giteeConfig.owner && giteeConfig.repo && giteeConfig.token) {
      hasGitee = true;
      try {
        const localRes = await new Promise(resolve => {
          chrome.storage.local.get({ savedWords: [], deletedWords: {}, lastGiteeSyncTime: 0 }, resolve);
        });
        const list = localRes.savedWords || [];
        const delMap = localRes.deletedWords || {};
        const lastSync = localRes.lastGiteeSyncTime || 0;

        giteeClient = new GiteeSyncClient(giteeConfig);
        const { mergedList, mergedDeletions, syncTime } = await giteeClient.performSync(list, delMap, lastSync);

        const { safeList } = await commitMergedWordsSafely(mergedList, mergedDeletions, {
          lastGiteeSyncTime: syncTime || Date.now()
        });

        currentWords = safeList;
        giteeSuccessCount = safeList.length;
        if (currentView !== 'flashcard') {
          applyFilter();
        } else {
          syncFlashcardsWithLatestWords(false);
        }
        updateStats();
      } catch (err) {
        console.error("Gitee 同步异常:", err);
        throw err;
      }
    }

    // 2. 【云端优先】：坚果云 WebDAV 双向合并
    let webdavClient = null;
    if (webdavConfig && webdavConfig.enabled && webdavConfig.username && webdavConfig.password) {
      hasWebDAV = true;
      if (isWebEnv) {
        console.warn("手机/Web端因浏览器跨域安全限制(CORS)跳过 WebDAV 直接连接");
        if (!hasGitee) {
          updateSyncBadge('disconnected', '需Gitee同步');
          if (notifyUser) {
            showToast("💡 手机网页版因浏览器跨域限制(CORS)无法直连坚果云，请在「☁️ 同步」中配置 Gitee 码云（国内直连、完全支持手机端）！", 'warning', 6000);
          }
        }
      } else {
        try {
          const localRes = await new Promise(resolve => {
            chrome.storage.local.get({ savedWords: [], deletedWords: {}, lastWebDAVSyncTime: 0 }, resolve);
          });
          const list = localRes.savedWords || [];
          const delMap = localRes.deletedWords || {};
          const lastSync = localRes.lastWebDAVSyncTime || 0;

          webdavClient = new WebDAVClient(webdavConfig);
          const { mergedList, mergedDeletions, syncTime } = await webdavClient.performSync(list, delMap, lastSync);

          const { safeList } = await commitMergedWordsSafely(mergedList, mergedDeletions, {
            lastWebDAVSyncTime: syncTime || Date.now()
          });

          currentWords = safeList;
          webdavSuccessCount = safeList.length;
          if (currentView !== 'flashcard') {
            applyFilter();
          } else {
            syncFlashcardsWithLatestWords(false);
          }
          updateStats();
        } catch (err) {
          console.error("WebDAV 同步异常:", err);
          if (!hasGitee) {
            throw err;
          }
        }
      }
    }

    // 3. 【欧路增量补全】：在云端最新词库的基础上，比对拉取欧路生词本的新词
    const storageData = await new Promise(resolve => {
      chrome.storage.sync.get({ eudicToken: '' }, resolve);
    });

    const token = (storageData.eudicToken || "").trim();
    if (token) {
      try {
        const latestDelRes = await new Promise(resolve => {
          chrome.storage.local.get({ deletedWords: {} }, resolve);
        });
        const activeDeletions = latestDelRes.deletedWords || {};

        const engine = new EudicSyncEngine(token);
        const eudicWords = await engine.fetchAllCategoriesAndWords();
        eudicTotalScanned = eudicWords.length;
        
        const { mergedList, newAddedCount, deletionsMap } = engine.mergeEudicWords(currentWords, eudicWords, activeDeletions);
        eudicNewCount = newAddedCount;
        if (newAddedCount > 0) {
          currentWords = mergedList;
          await new Promise(resolve => {
            chrome.storage.local.set({ savedWords: currentWords, deletedWords: deletionsMap || activeDeletions }, resolve);
          });
          if (currentView !== 'flashcard') {
            applyFilter();
            updateStats();
          } else {
            syncFlashcardsWithLatestWords(false);
            updateStats();
          }

          // 将欧路新入库的词与更新后的墓碑通过标准 performSync 安全回写云端（带 SHA 校验与并发冲突保护）
          const finalDelMap = deletionsMap || activeDeletions;
          if (giteeClient) {
            try {
              const gRes = await giteeClient.performSync(currentWords, finalDelMap, Date.now());
              currentWords = gRes.mergedList;
              giteeSuccessCount = currentWords.length;
              await new Promise(resolve => {
                chrome.storage.local.set({ savedWords: currentWords, deletedWords: gRes.mergedDeletions, lastGiteeSyncTime: gRes.syncTime }, resolve);
              });
            } catch (e) {
              console.warn("欧路新词同步上传 Gitee 告警:", e);
            }
          }
          if (webdavClient && !isWebEnv) {
            try {
              const wRes = await webdavClient.performSync(currentWords, finalDelMap, Date.now());
              currentWords = wRes.mergedList;
              webdavSuccessCount = currentWords.length;
              await new Promise(resolve => {
                chrome.storage.local.set({ savedWords: currentWords, deletedWords: wRes.mergedDeletions, lastWebDAVSyncTime: wRes.syncTime }, resolve);
              });
            } catch (e) {
              console.warn("欧路新词同步上传 WebDAV 告警:", e);
            }
          }
        }
      } catch (err) {
        console.warn("欧路词典自动拉取失败:", err);
        eudicError = err.message;
      }
    }

    // 综合同步结果反馈
    if (hasGitee && hasWebDAV) {
      const badgeText = isWebEnv ? `Gitee已同步 (${giteeSuccessCount} 词)` : `多端已同步 (${currentWords.length} 词)`;
      updateSyncBadge('connected', badgeText);
      if (notifyUser) {
        const msg = isWebEnv 
          ? `🎉 Gitee 码云同步完成！词库共 ${giteeSuccessCount} 词。`
          : `🎉 多端云同步完成！词库共 ${currentWords.length} 词（Gitee & WebDAV 均已同步）`;
        showToast(msg, 'success', 3500);
      }
    } else if (hasGitee) {
      updateSyncBadge('connected', `Gitee已同步 (${giteeSuccessCount} 词)`);
      if (notifyUser) {
        let msg = `🎉 Gitee 码云同步完成！词库共 ${giteeSuccessCount} 词。`;
        if (token && eudicNewCount > 0) msg += `\n• 欧路新增入库: ${eudicNewCount} 词`;
        if (eudicError) msg += `\n⚠️ 欧路提示: ${eudicError}`;
        showToast(msg, 'success', 3500);
      }
    } else if (hasWebDAV) {
      updateSyncBadge('connected', `已同步 (${webdavSuccessCount} 词)`);
      if (notifyUser) {
        let msg = `🎉 同步完成！词库共 ${webdavSuccessCount} 词。`;
        if (token && eudicNewCount > 0) msg += `\n• 欧路新增入库: ${eudicNewCount} 词`;
        if (eudicError) msg += `\n⚠️ 欧路提示: ${eudicError}`;
        showToast(msg, 'success', 3500);
      }
    } else if (token) {
      updateSyncBadge('connected', `欧路已同步 (${currentWords.length} 词)`);
      if (notifyUser) {
        if (eudicError) {
          showToast(`❌ 欧路同步失败: ${eudicError}`, 'error', 4000);
        } else {
          showToast(`🎉 欧路词典同步完成！共扫描 ${eudicTotalScanned} 词，新增入库 ${eudicNewCount} 词。`, 'success', 3500);
        }
      }
    } else {
      updateSyncBadge('disconnected', '未配置同步');
      if (notifyUser) showToast("请先在「☁️ 同步设置」中配置 Gitee、坚果云或欧路词典 Token！", 'warning');
    }
  } catch (err) {
    console.error("同步异常:", err);
    let errMsg = err.message || '网络连接异常';
    let shortTxt = "同步失败";
    let detailAdvice = errMsg;

    if (errMsg.includes('Gitee')) {
      if (errMsg.includes('401')) {
        shortTxt = "Token无效(401)";
        detailAdvice = "Gitee 授权失败 (401)：私人令牌 (Token) 无效或过期，请前往 Gitee【个人设置】->【私人令牌】重新生成并勾选 projects 权限！";
      } else if (errMsg.includes('404')) {
        shortTxt = "仓库未找到(404)";
        detailAdvice = "未找到指定的 Gitee 仓库 (404)：请检查空间地址与仓库名称是否正确，且已在 Gitee 成功新建私有仓库！";
      } else if (errMsg.includes('403')) {
        shortTxt = "权限受限(403)";
        detailAdvice = "Gitee 访问受限 (403)：请确认私人令牌拥有该仓库的读写权限！";
      }
    } else if (errMsg.includes('401') || errMsg.toLowerCase().includes('unauthorized')) {
      shortTxt = "密码错误(401)";
      detailAdvice = "坚果云授权失败 (401)：请检查坚果云用户名与「应用专用密码」是否正确（注意必须在坚果云官网生成“第三方应用密码”，不能使用主账号登录密码）！";
    } else if (errMsg.includes('507') || errMsg.toLowerCase().includes('insufficient storage') || errMsg.includes('存储空间不足')) {
      shortTxt = "空间已满(507)";
      detailAdvice = "坚果云存储空间已满 (507)：坚果云个人存储空间或同步文件夹配额已耗尽，请登录坚果云网页端清理冗余文件或扩容！";
    } else if (errMsg.includes('429') || errMsg.toLowerCase().includes('too many requests') || errMsg.includes('频繁')) {
      shortTxt = "频次受限(429)";
      detailAdvice = "坚果云请求过于频繁 (429)：触发了坚果云 WebDAV 的频次限制，请暂停频繁点击同步，稍等 3~5 分钟后再试！";
    } else if (errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('traffic') || errMsg.includes('流量')) {
      shortTxt = "流量超限";
      detailAdvice = "坚果云当月流量已用尽：坚果云免费版每月仅有 1GB 上传流量，超额后将无法上传写入。建议切换到 Gitee 码云同步，永久免费且无流量限制！";
    } else if (errMsg.includes('403') || errMsg.includes('404') || errMsg.includes('409')) {
      shortTxt = "路径/流量异常";
      const folderName = (webdavConfig && webdavConfig.filePath) ? webdavConfig.filePath.split('/')[0] : 'antigravity';
      detailAdvice = `坚果云同步异常 (${errMsg})：\n1. 若为新配置，坚果云根目录必须先手动新建「${folderName}」文件夹；\n2. 若文件夹已存在，极大概率是坚果云免费版【当月 1GB 上传流量已耗尽】导致写保护！\n建议改用 Gitee 码云同步彻底解决！`;
    } else if (errMsg.includes('超时') || errMsg.toLowerCase().includes('timeout')) {
      shortTxt = "网络超时";
      detailAdvice = "网络连接超时，请检查网络连接或系统代理设置！";
    }

    lastSyncDetailError = detailAdvice;
    updateSyncBadge('disconnected', shortTxt, detailAdvice);
    showToast(`❌ 同步异常: ${detailAdvice}`, 'error', 6000);
  } finally {
    clearTimeout(watchdogTimer);
    isFullSyncing = false;
    window.__lastSyncAttemptTime = Date.now();
    if (typeof SyncLock !== 'undefined') await SyncLock.release();
    if (pendingResyncAfterCurrent) {
      pendingResyncAfterCurrent = false;
      setTimeout(() => doFullSync(false), 350);
    }
  }
}

let flashcardSyncDebounceTimer = null;
let hasPendingFlashcardSync = false;

function scheduleFlashcardSync(delayMs = 10000) {
  hasPendingFlashcardSync = true;
  if (flashcardSyncDebounceTimer) clearTimeout(flashcardSyncDebounceTimer);
  flashcardSyncDebounceTimer = setTimeout(() => {
    flashcardSyncDebounceTimer = null;
    if (hasPendingFlashcardSync) {
      hasPendingFlashcardSync = false;
      doFullSync(false);
    }
  }, delayMs);
}

function flushFlashcardSync() {
  if (flashcardSyncDebounceTimer) {
    clearTimeout(flashcardSyncDebounceTimer);
    flashcardSyncDebounceTimer = null;
  }
  if (hasPendingFlashcardSync) {
    hasPendingFlashcardSync = false;
    doFullSync(false);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && hasPendingFlashcardSync) {
    flushFlashcardSync();
  }
});

async function doWebDAVSync(notifyUser = false) {
  return doFullSync(notifyUser);
}

async function doWebDAVOverwrite(callback = null) {
  if (!webdavConfig || !webdavConfig.enabled || !webdavConfig.username || !webdavConfig.password) {
    if (callback) callback({ success: false, error: '未配置坚果云' });
    return;
  }
  updateSyncBadge('syncing', '正在覆盖上传...');
  try {
    const client = new WebDAVClient(webdavConfig);
    const localRes = await new Promise(r => chrome.storage.local.get({ savedWords: [], deletedWords: {} }, r));
    const list = localRes.savedWords || [];
    const deletions = localRes.deletedWords || {};
    await client.uploadWords(list);
    await client.uploadDeletions(deletions);
    updateSyncBadge('connected', `坚果云已同步 (${list.length} 词)`);
    if (callback) callback({ success: true, count: list.length });
  } catch (err) {
    console.error("WebDAV 覆盖上传失败:", err);
    updateSyncBadge('disconnected', "同步失败");
    if (callback) callback({ success: false, error: err.message });
  }
}

async function doWebDAVPullForce(callback = null) {
  if (!webdavConfig || !webdavConfig.enabled || !webdavConfig.username || !webdavConfig.password) {
    if (callback) callback({ success: false, error: '未配置坚果云' });
    return;
  }
  updateSyncBadge('syncing', '正在拉取云端全量...');
  try {
    const client = new WebDAVClient(webdavConfig);
    const remoteList = await client.downloadWords();
    const remoteDeletions = await client.downloadDeletions();
    await new Promise(r => chrome.storage.local.set({
      savedWords: remoteList,
      deletedWords: remoteDeletions,
      lastWebDAVSyncTime: Date.now()
    }, r));
    currentWords = remoteList;
    applyFilter();
    updateStats();
    updateSyncBadge('connected', `云端已拉取 (${remoteList.length} 词)`);
    if (callback) callback({ success: true, count: remoteList.length });
  } catch (err) {
    console.error("WebDAV 强制拉取失败:", err);
    updateSyncBadge('disconnected', "拉取失败");
    if (callback) callback({ success: false, error: err.message });
  }
}

// 辅助函数：根据 SRS 等级与复习历史获取熟练度圆点颜色、描述及下一档状态
function getMasteryInfo(level, reviews = 0) {
  const lvl = parseInt(level);
  const rev = parseInt(reviews) || 0;

  // 未标记：未设过或未复习过
  if (isNaN(lvl) || (lvl === 0 && rev === 0)) {
    return { class: 'mastery-dot-unmarked', title: '熟练度: ⚪ 未标记 (点击开始标记)', nextLevel: 1 };
  }
  if (lvl === 0) {
    return { class: 'mastery-dot-red', title: '熟练度: 🔴 陌生 (点击切换为学习中)', nextLevel: 1 };
  } else if (lvl >= 1 && lvl <= 2) {
    return { class: 'mastery-dot-orange', title: '熟练度: 🟠 学习中 (点击切换为已掌握)', nextLevel: 3 };
  } else if (lvl >= 3 && lvl <= 4) {
    return { class: 'mastery-dot-green', title: '熟练度: 🟢 已掌握 (点击切换为已精通)', nextLevel: 5 };
  } else {
    return { class: 'mastery-dot-purple', title: '熟练度: 🔵 已精通 (点击重置为未标记)', nextLevel: -1 };
  }
}

// 快速设置某个单词的熟练度 (精准定位到具体单条记录)
function setWordMastery(targetUid, targetLevel) {
  const item = currentWords.find(w => (targetUid && w._uid) ? w._uid === targetUid : (w.text || w.word || "").toLowerCase().trim() === (targetUid || "").toLowerCase().trim());
  if (!item) return;

  const nowTs = Date.now();
  if (targetLevel === -1) {
    item.srsLevel = 0;
    item.srsReviews = 0;
    item.srsNextReview = 0;
  } else {
    item.srsLevel = targetLevel;
    item.srsReviews = Math.max(1, (parseInt(item.srsReviews) || 0) + 1);
    item.srsNextReview = targetLevel === 0 ? 0 : nowTs + (targetLevel * 24 * 3600 * 1000);
  }
  item.updatedAt = nowTs;
  item.srsUpdatedAt = nowTs;

  chrome.storage.local.set({ savedWords: currentWords }, () => {
    applyFilter();
    updateStats();
    doWebDAVSync(false);
  });
}

// 方案 1: 单词关键词精准高亮辅助函数
function highlightSearchMatch(text, query) {
  if (!text) return "";
  if (!query) return escapeHtml(text);
  const q = query.trim();
  if (!q) return escapeHtml(text);
  try {
    const escapedQ = escapeRegex(q);
    const regex = new RegExp(escapedQ, 'gi');
    let result = '';
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      result += escapeHtml(text.substring(lastIndex, match.index));
      result += `<mark class="search-match">${escapeHtml(match[0])}</mark>`;
      lastIndex = regex.lastIndex;
      if (!regex.global) break;
    }
    result += escapeHtml(text.substring(lastIndex));
    return result;
  } catch (e) {
    return escapeHtml(text);
  }
}

// 渲染主表格列表
function renderList(list, query = "") {
  filteredWords = list;
  const tbody = document.getElementById('tableBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  const searchInput = document.getElementById('searchInput');
  const q = typeof query === 'string' ? query.trim() : (searchInput ? searchInput.value.trim() : "");
  
  const tableContainer = document.getElementById('tableContainer') || document.querySelector('.table-container');
  const tableEmptyState = document.getElementById('tableEmptyState');
  const tableHead = document.getElementById('tableHead') || document.querySelector('thead');

  if (list.length === 0) {
    if (q) {
      if (tableContainer) tableContainer.style.display = 'block';
      if (tableEmptyState) tableEmptyState.style.display = 'none';
      if (tableHead) tableHead.style.display = '';
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:60px 20px; font-size:14px;">未检索到包含「<strong>${escapeHtml(q)}</strong>」的生词</td></tr>`;
    } else {
      if (tableContainer) tableContainer.style.display = 'none';
      if (tableEmptyState) {
        tableEmptyState.style.display = 'block';
        const syncBtn = document.getElementById('btnTableEmptySync');
        if (syncBtn) syncBtn.onclick = () => openDavModal();
        const addBtn = document.getElementById('btnTableEmptyAdd');
        if (addBtn) addBtn.onclick = () => openAddModal();
      }
    }
    return;
  }

  if (tableEmptyState) tableEmptyState.style.display = 'none';
  if (tableContainer) tableContainer.style.display = 'block';
  if (tableHead) tableHead.style.display = '';
  
  list.forEach((item) => {
    const wordText = item.text || item.word || "";
    const phonetic = extractPhoneticFromItem(item);
    const transHtml = formatTransHtml(item.trans || item.definition || "");
    const notesText = cleanNotes(item.notes);
    const rawContext = (item.context || item.sentence || "").trim();
    const hasContext = Boolean(rawContext && rawContext !== "暂无上下文例句" && rawContext !== "来自欧路词典同步");
    const contextSentence = hasContext ? highlightWordInSentence(rawContext, wordText) : "暂无上下文例句";
    const sourceTitle = item.title || "Web Article";
    const faviconUrl = getSourceFavicon(item);
    const masteryInfo = getMasteryInfo(item.srsLevel, item.srsReviews);
    
    // 确保每条记录拥有绝对唯一的标识符，杜绝同名重复词混淆
    if (!item._uid) {
      item._uid = 'w_' + (item.date || Date.now()) + '_' + Math.random().toString(36).slice(2, 9);
    }
    const uid = item._uid;

    const wordTitleHtml = highlightSearchMatch(wordText, q);
    const dialect = getDialectLabel(wordText);
    const dialectHtml = dialect ? `<span class="nb-dialect-badge dialect-${dialect === '英式' ? 'uk' : 'us'}" title="${wordText} 属于${dialect}拼写规范">${dialect}</span>` : '';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="vertical-align: middle !important;" class="cell-word">
        <div class="word-cell-wrap">
          <span class="word-title">${wordTitleHtml}${dialectHtml}</span>
          ${phonetic ? `<span class="word-phonetic audio-phonetic-trigger" data-word="${wordText}" title="点击朗读发音">${phonetic}</span>` : ''}
        </div>
      </td>
      <td style="vertical-align: middle !important;" class="cell-context ${hasContext ? '' : 'is-empty'}">
        <div class="salad-context-box ${hasContext ? '' : 'is-empty'}">
          <div class="salad-sentence ${hasContext ? '' : 'is-empty'}">${contextSentence}</div>
        </div>
      </td>
      <td style="vertical-align: middle !important;" class="cell-trans">
        <div class="trans-text">${transHtml}</div>
      </td>
      <td style="vertical-align: middle !important;" class="cell-notes ${notesText ? '' : 'is-empty'}">
        <div class="note-text ${notesText ? '' : 'is-empty'}">${notesText || ''}</div>
      </td>
      <td style="vertical-align: middle !important;" class="cell-actions">
        <div class="action-group">
          <div class="mastery-wrap">
            <button class="mastery-dot-btn btn-mastery-toggle" data-uid="${uid}" data-word="${wordText}" title="${masteryInfo.title}">
              <span class="mastery-dot-glow ${masteryInfo.class}"></span>
            </button>
            <div class="mastery-picker-popup">
              <button class="candy-option btn-candy" data-uid="${uid}" data-level="-1" title="⚪ 设为未标记">
                <span class="candy-dot" style="border: 1.5px dashed #A8A29E; background: transparent;"></span>
              </button>
              <button class="candy-option btn-candy" data-uid="${uid}" data-level="0" title="🔴 陌生 (Lv 0)">
                <span class="candy-dot" style="background: #EF4444; box-shadow: 0 0 5px rgba(239, 68, 68, 0.6);"></span>
              </button>
              <button class="candy-option btn-candy" data-uid="${uid}" data-level="1" title="🟠 学习中 (Lv 1)">
                <span class="candy-dot" style="background: #F59E0B; box-shadow: 0 0 5px rgba(245, 158, 11, 0.6);"></span>
              </button>
              <button class="candy-option btn-candy" data-uid="${uid}" data-level="3" title="🟢 已掌握 (Lv 3)">
                <span class="candy-dot" style="background: #10B981; box-shadow: 0 0 5px rgba(16, 185, 129, 0.6);"></span>
              </button>
              <button class="candy-option btn-candy" data-uid="${uid}" data-level="5" title="🔵 已精通 (Lv 5)">
                <span class="candy-dot" style="background: #6366F1; box-shadow: 0 0 5px rgba(99, 102, 241, 0.6);"></span>
              </button>
            </div>
          </div>
          <div class="card-action-btns" style="display: flex; align-items: center; gap: 8px;">
            <button class="apple-icon-btn btn-edit" data-uid="${uid}" data-word="${wordText}" title="编辑词条与笔记">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </button>
            <button class="apple-icon-btn apple-icon-btn-del btn-del" data-uid="${uid}" data-word="${wordText}" title="删除词条">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  // 点击熟练度圆点：直接展开并锁定微胶囊选择器，方便用户选色
  tbody.querySelectorAll('.btn-mastery-toggle').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const wrap = btn.closest('.mastery-wrap');
      const popup = wrap ? wrap.querySelector('.mastery-picker-popup') : null;
      if (!popup) return;

      const isOpen = popup.classList.contains('open');
      // 先关闭所有其他打开的弹窗
      document.querySelectorAll('.mastery-picker-popup.open').forEach(p => p.classList.remove('open'));
      
      if (!isOpen) {
        popup.classList.add('open');
      }
    };
  });

  // 悬浮糖果胶囊选择器：一键直达选定并自动收起
  tbody.querySelectorAll('.btn-candy').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const targetUid = btn.getAttribute('data-uid');
      const targetLevel = parseInt(btn.getAttribute('data-level'));
      document.querySelectorAll('.mastery-picker-popup.open').forEach(p => p.classList.remove('open'));
      setWordMastery(targetUid, targetLevel);
    };
  });

  tbody.querySelectorAll('.audio-phonetic-trigger').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      speakWord(btn.getAttribute('data-word'), btn);
    };
  });

  tbody.querySelectorAll('.btn-edit').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const targetUid = btn.getAttribute('data-uid');
      const targetWord = btn.getAttribute('data-word');
      const idx = currentWords.findIndex(w => (targetUid && w._uid) ? w._uid === targetUid : (w.text || w.word || "").toLowerCase().trim() === (targetWord || "").toLowerCase().trim());
      if (idx !== -1) {
        openEditModal(idx);
      }
    };
  });

  tbody.querySelectorAll('.btn-del').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const targetUid = btn.getAttribute('data-uid');
      const targetWord = btn.getAttribute('data-word');
      if (!targetUid && !targetWord) return;

      const idx = currentWords.findIndex(w => (targetUid && w._uid) ? w._uid === targetUid : (w.text || w.word || "").toLowerCase().trim() === (targetWord || "").toLowerCase().trim());
      if (idx === -1) return;

      if (confirm(`确定要从生词本中删除「${targetWord}」吗？`)) {
        const cleanTarget = (targetWord || "").toLowerCase().trim();
        // 彻底清除当前词库中该词的所有条目（包括可能的残留重复项）
        currentWords = currentWords.filter(w => {
          if (targetUid && w._uid && w._uid === targetUid) return false;
          if ((w.text || w.word || "").toLowerCase().trim() === cleanTarget) return false;
          return true;
        });

        chrome.storage.local.get({ deletedWords: {} }, (rDel) => {
          const delMap = Object.assign({}, rDel.deletedWords || {});
          if (cleanTarget) delMap[cleanTarget] = Date.now();

          chrome.storage.local.set({ savedWords: currentWords, deletedWords: delMap }, () => {
            doWebDAVOverwrite(); // 立即用删除后的纯净数据覆盖坚果云端并同步上传墓碑

            // 关键：直接同步向欧路词典发送删除指令，彻底抹杀云端残留
            chrome.storage.sync.get({ eudicToken: '' }, (r) => {
              if (r.eudicToken) {
                const engine = new EudicSyncEngine(r.eudicToken);
                engine.deleteWord(targetWord).catch(err => {
                  console.warn(`从欧路同步删除 ${targetWord} 失败:`, err);
                });
                if (cleanTarget !== targetWord) {
                  engine.deleteWord(cleanTarget).catch(() => {});
                }
              }
            });

            applyFilter();
            updateStats();
            showToast(`🗑️ 已永久删除「${targetWord}」`, 'info');
          });
        });
      }
    };
  });
}

// ---------------- 艾宾浩斯交互闪卡系统 (SM-2 SRS + 定量组自测) ----------------
let currentBatchSize = '20'; // 20, 50, 100, all
let batchStats = { forgot: 0, hard: 0, good: 0, completedCount: 0 };
let batchRatedMap = new Map(); // 按词条唯一键去重记录本组各词最终打分 (1|2|3)，防止回看重评或双击导致重复计数提前结束
let batchRequeueSet = new Set(); // 本组内点了「忘了」需要当场回炉巩固的词条集合
let batchRequeueCounts = new Map(); // 每个词本组回炉次数（上限 2 次，防止无限死循环）
let batchInitialRatingMap = new Map(); // 记录每个词本组首次打分，确保结算统计真实反映初始记忆状况
let cardHistoryStack = []; // 真实浏览历史栈（存规范化词形 key），确保「上一个」永远精准回到刚才看过的词（即便该词因「忘了」被后移）
let batchTotalTarget = 20;

function sanitizeTranslationText(rawText) {
  if (!rawText || typeof rawText !== "string") return "";
  let text = rawText.trim();
  text = text.replace(/([。！？\.\!\?\u4e00-\u9fa5\u201c\u201d\u2018\u2019"'\)）\]】])\s*(?:en|zh|ja|ko|fr|de|es|ru|it|pt)\s*$/i, "$1").trim();
  return text;
}

function streamlineClauseMeaning(clause) {
  if (!clause) return "";
  // 1. 如果包含句子标点或长度为长句，严禁误判为词典并列近义词
  if (/[。！？!?]/.test(clause) || clause.length > 35) {
    return clause.replace(/[（\(](?![^）\)]*(?:形式|原型|过去式|过去分词|现在分词|第三人称单数|复数|比较级|最高级))[^）\)]*[）\)]/g, "").trim();
  }

  // 彻底清除干扰记忆与阅读的语境举例括号 (如 （火等）、（感情、兴趣、记忆等）、（责任）、（孩子）、（使）等)
  // 但严格保留时态和屈折变化说明 (如 curb 的过去式)
  let c = clause.replace(/[（\(](?![^）\)]*(?:形式|原型|过去式|过去分词|现在分词|第三人称单数|复数|比较级|最高级))[^）\)]*[）\)]/g, "").trim();
  
  // 2. 将顿号与逗号统一为半角逗号便于分词
  const rawTerms = c.replace(/，/g, ",").replace(/、/g, ",").split(",").map(t => t.trim()).filter(Boolean);
  if (rawTerms.length <= 1) return rawTerms[0] || "";

  // 若切分出的成分包含超过 8 个字的分句，说明这是语法逗号连接的长从句而非词典并列近义词，原样拼接保留
  if (rawTerms.some(t => t.length > 8)) {
    return rawTerms.join("，");
  }

  const uniqueTerms = [];
  for (const term of rawTerms) {
    if (!term) continue;
    const isRedundant = uniqueTerms.some(existing => {
      if (existing === term) return true;
      if (existing.includes(term) || term.includes(existing)) return true;
      // 消除“重新唤起 / 重新激起”、“再点火 / 重新点燃”等叠词同义堆砌
      if (existing.startsWith("重新") && (term.startsWith("重新") || term.startsWith("再") || term.includes("复燃"))) return true;
      if (existing.startsWith("再") && (term.startsWith("再") || term.startsWith("重新"))) return true;
      if (existing.startsWith("使") && term.startsWith("使")) return true;
      return false;
    });
    if (!isRedundant) {
      uniqueTerms.push(term);
    }
  }
  // 每个分号义项内最多保留 2 个精简近义词，避免无限堆砌
  return uniqueTerms.slice(0, 2).join("，");
}

// 智能释义显示排版引擎：多词性 (n./v./adj./adv.)、序号列表与形态衍生 (时态/名词/复数) 自动分行排版 + 纯净释义精炼
function formatTrans(s) {
  if (!s) return "";
  let str = sanitizeTranslationText(String(s)).replace(/<[^>]+>/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  str = str.replace(/\uFF0E/g, ".");

  // 0. 自动规范化中文词性全称（动词./名词./形容词./副词. 等）为标准英文词性缩写 (v./n./adj./adv.)
  str = str.replace(/(?<![a-zA-Z\u4e00-\u9fa5])(及物动词|不及物动词|动词|名词|形容词|副词|代词|介词|连词|感叹词|数词|冠词)[\.．:：\s]+/g, (match, p1) => {
    return (typeof normalizePos === 'function' ? normalizePos(p1) : p1) + " ";
  });

  // 1. 标准化分号与逗号
  str = str.replace(/;/g, "；").replace(/；\s*/g, "；").replace(/,/g, "，").replace(/，\s*/g, "，");

  // 2. 清理词性缩写后的多余分号逗号并换行 (如 "v.；" -> "v. ")
  const posCleanRegex = /\b((?:n|v|vt|vi|adj|adv|a|ad|prep|conj|pron|art|num|int|interj|aux|abbr|pl|sing|pref|suff|link-v)\.)[；，,;\s]*/gi;
  str = str.replace(posCleanRegex, "$1 ");

  // 识别所有英文常见词性缩写并自动换行 (如 vt. vi. n. adj. adv. a. ad. prep. conj. pron. art. num. interj. aux. abbr. pl. sing. pref. suff. link-v. 等)
  const posRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)\b((?:n|v|vt|vi|adj|adv|a|ad|prep|conj|pron|art|num|int|interj|aux|abbr|pl|sing|pref|suff|link-v)\.)\s*/gi;
  str = str.replace(posRegex, "\n$1 ");

  // 3. 识别序号列表分项并自动换行 (如 1. 2. / 1、2、/ (1) (2) / ① ② 等)
  const numRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)((\d+[\.、]|\(\d+\)|\[\d+\]|[\u2460-\u2473]))\s*/g;
  str = str.replace(numRegex, "\n$1 ");

  // 4. 识别中文词性与时态衍生标签并自动换行
  const metaRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)((?:\[(?:名|动|形|副|代|介|连|叹|时态|名词|形容词|副词|复数|比较级|最高级|过去式|过去分词|现在分词)\]|【(?:名|动|形|副|代|介|连|叹|时态|名词|形容词|副词|复数|比较级|最高级|过去式|过去分词|现在分词)】|(?:时\s*态|名\s*词|形\s*容\s*词|副\s*词|复\s*数|比较级|最高级|过去式|过去分词|现在分词|第三人称单数)\s*[:：]))\s*/gi;
  str = str.replace(metaRegex, "\n$1 ");

  const POS_LINE_RE = /^([a-zA-Z\-]+\.|\([a-zA-Z\-]+\)|\[(?:名|动|形|副|代|介|连|叹)\]|【(?:名|动|形|副|代|介|连|叹)】)\s*(.*)$/;
  const rawLines = str.split("\n").map(l => l.trim()).filter(Boolean);

  const refinedLines = [];
  for (const line of rawLines) {
    const pm = line.match(POS_LINE_RE);
    const prefix = pm ? (pm[1] + " ") : "";
    const content = pm ? pm[2] : line;

    if (!pm) {
      // 无词性标签的行（整句、短语或整段释义），原样保留，严禁切分
      refinedLines.push(line);
      continue;
    }

    // 分号切分义项
    const clauses = content.split(/[；;]/).map(c => c.trim()).filter(Boolean);
    const cleanedClauses = [];
    const seen = new Set();

    for (const rawClause of clauses) {
      const streamlined = streamlineClauseMeaning(rawClause);
      if (!streamlined) continue;
      const key = streamlined.replace(/[\s，、]/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      cleanedClauses.push(streamlined);
    }

    // 保留所有去噪去重后的有效义项，避免列表展示时截断用户已保存的义项（如第四个义项被切掉）
    if (cleanedClauses.length > 0) {
      refinedLines.push(prefix + cleanedClauses.join("； "));
    } else if (line) {
      refinedLines.push(line);
    }
  }

  return refinedLines.join("\n");
}

function formatTransHtml(s) {
  const formatted = formatTrans(s);
  if (!formatted) return "";
  const POS_RE = /^([a-zA-Z\-]+\.|\([a-zA-Z\-]+\)|\[(?:名|动|形|副|代|介|连|叹)\]|【(?:名|动|形|副|代|介|连|叹)】)\s*/;
  return formatted.split('\n').map(line => {
    const escaped = escapeHtml(line.trim());
    if (!escaped) return '';
    const m = escaped.match(POS_RE);
    if (m) {
      const posTag = m[1];
      const rest = escaped.slice(m[0].length);
      return `<div class="trans-line trans-line-pos"><span class="trans-pos-tag">${posTag}</span><span class="trans-meaning">${rest}</span></div>`;
    }
    return `<div class="trans-line trans-line-plain">${escaped}</div>`;
  }).filter(Boolean).join('');
}

let sessionTestedWordKeys = new Set(); // 记录当前会话已测试词汇，避免多组自测时频繁重复

// 简化版 FSRS / SM-2 动态记忆调度算法（支持 5 级精通、动态难度因子 ease、最高 180 天长周期）
function computeNextSRS(item, rating, now = Date.now()) {
  const lv = parseInt(item.srsLevel) || 0;
  const rawEase = parseFloat(item.srsEase);
  const ease = (!isNaN(rawEase) && rawEase >= 1.3 && rawEase <= 3.0) ? rawEase : 2.5;
  const prevInterval = parseFloat(item.srsInterval) || (lv >= 3 ? 7 : (lv === 2 ? 3 : (lv === 1 ? 1 : 0)));
  const lapses = parseInt(item.srsLapses) || 0;

  let newLevel = lv;
  let newEase = ease;
  let newInterval = 1;
  let newLapses = lapses;

  if (rating === 1) {
    // 忘了：归零强化，下调难度因子，增加遗忘计数，12 小时后到期
    newLevel = 0;
    newEase = Math.max(1.3, +(ease - 0.2).toFixed(2));
    newInterval = 0.5;
    newLapses = lapses + 1;
  } else if (rating === 2) {
    // 模糊：维持/微升等级，难度因子略降，间隔温和延长 ×1.2
    newLevel = Math.min(4, Math.max(1, lv));
    newEase = Math.max(1.3, +(ease - 0.1).toFixed(2));
    newInterval = prevInterval > 0 ? Math.min(90, +(Math.max(1, prevInterval * 1.2)).toFixed(1)) : 1;
  } else if (rating === 3) {
    // 熟练：解锁 5 级精通体系，难度因子上调，间隔按 SM-2 指数拉长（1 -> 3 -> ~8 -> ~20 -> ~50 -> 180天）
    newLevel = Math.min(5, lv + 1);
    newEase = Math.min(3.0, +(ease + 0.1).toFixed(2));
    if (newLevel === 1) {
      newInterval = 1;
    } else if (newLevel === 2) {
      newInterval = 3;
    } else {
      newInterval = Math.min(180, Math.round(Math.max(3, prevInterval) * newEase));
    }
  }

  return {
    srsLevel: newLevel,
    srsEase: newEase,
    srsInterval: newInterval,
    srsLapses: newLapses,
    srsNextReview: now + newInterval * 24 * 3600 * 1000
  };
}

// 计算单条词卡的相对遗忘紧迫度（结合相对逾期率 overdueDays / interval、顽固易忘词加权与跨设备冷却）
function calculateMemoryUrgency(item, now) {
  const lv = parseInt(item.srsLevel) || 0;
  const nextRev = parseInt(item.srsNextReview) || 0;
  const reviews = parseInt(item.srsReviews) || 0;
  const lapses = parseInt(item.srsLapses) || 0;
  const interval = parseFloat(item.srsInterval) || (lv >= 3 ? 7 : (lv === 2 ? 3 : 1));
  const date = item.date ? (typeof item.date === 'number' ? item.date : new Date(item.date).getTime()) : 0;
  const ageDays = Math.max(0, (now - date) / (86400 * 1000));
  const lastRevAt = parseInt(item.srsUpdatedAt) || 0;
  const hoursSinceRev = lastRevAt > 0 ? (now - lastRevAt) / (3600 * 1000) : 9999;

  let score = 0;
  if (lv > 0 && nextRev > 0 && now >= nextRev) {
    // 1. 到期未复习词：按「相对逾期率 overdueDays / interval」排序，短间隔逾期词遗忘风险最高
    const overdueDays = (now - nextRev) / (86400 * 1000);
    const overdueRatio = overdueDays / Math.max(0.5, interval);
    score = 2000 + Math.min(overdueRatio, 20) * 120 + Math.min(overdueDays, 60) * 8 + Math.min(lapses, 8) * 40;
  } else if (lv === 0) {
    // 2. 零熟练度生词：修复权重倒挂！屡背屡忘的顽固易忘词（lapses > 0 或多次复习仍为 lv0）获得更高抢救权重
    const leechCount = lapses > 0 ? lapses : reviews;
    if (leechCount > 0) {
      score = 1250 + Math.min(leechCount, 10) * 75 + Math.min(ageDays, 120) * 5;
    } else {
      score = 1000 + Math.min(ageDays, 180) * 6;
    }
  } else {
    // 3. 尚未到期的高阶词：距离到期越近分数越高，已精通长间隔词极低打扰
    const daysLeft = nextRev > now ? (nextRev - now) / (86400 * 1000) : 0;
    score = 220 - Math.min(daysLeft, 90) * 2 - lv * 35;
  }

  // 跨设备 6 小时冷却降权：刚刚在手机/电脑评过「模糊/熟练」的词自动退后，避免刚背完立刻复现
  if (lv >= 1 && hoursSinceRev < 6) {
    score -= 1500;
  }

  // 轻微动态扰动，避免每次组卷完全僵化
  score += Math.random() * 45;
  return score;
}

function selectSmartFlashcardBatch(pool, targetN) {
  if (pool.length <= targetN) {
    const res = [...pool];
    for (let i = res.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [res[i], res[j]] = [res[j], res[i]];
    }
    return res;
  }

  const now = Date.now();
  const COOLDOWN_MS = 6 * 3600 * 1000; // 6 小时跨设备复习冷却期

  // 若已测试词数接近池总量，自动重置会话集合
  if (sessionTestedWordKeys.size >= pool.length - Math.min(5, Math.floor(targetN / 2))) {
    sessionTestedWordKeys.clear();
  }

  // 1. 优先过滤掉本会话已测过 + 跨设备 6 小时内刚评过「模糊/熟练」的冷却词
  const freshAndCooled = pool.filter(w => {
    const k = (w.text || w.word || '').toLowerCase().trim();
    if (sessionTestedWordKeys.has(k)) return false;
    const lv = parseInt(w.srsLevel) || 0;
    const lastRev = parseInt(w.srsUpdatedAt) || 0;
    if (lv >= 1 && lastRev > 0 && (now - lastRev) < COOLDOWN_MS) return false;
    return true;
  });
  const freshPool = pool.filter(w => !sessionTestedWordKeys.has((w.text || w.word || '').toLowerCase().trim()));
  const candidatePool = freshAndCooled.length >= targetN ? freshAndCooled : (freshPool.length >= targetN ? freshPool : pool);

  // 2. 分桶 A: 到期应复习词 (按相对逾期率 overdueDays / interval 降序，最危险先抢救)
  const dueReviews = candidatePool.filter(w => (parseInt(w.srsLevel) || 0) > 0 && (parseInt(w.srsNextReview) || 0) <= now);
  dueReviews.sort((a, b) => {
    const intA = parseFloat(a.srsInterval) || 1;
    const intB = parseFloat(b.srsInterval) || 1;
    const ratioA = (now - (parseInt(a.srsNextReview) || 0)) / (intA * 86400 * 1000);
    const ratioB = (now - (parseInt(b.srsNextReview) || 0)) / (intB * 86400 * 1000);
    return ratioB - ratioA;
  });

  // 3. 分桶 B: 顽固易忘词 + 早期沉淀生词 (srsLevel == 0，易忘词优先，其次最早老生词)
  const unmastered = candidatePool.filter(w => (parseInt(w.srsLevel) || 0) === 0);
  const unmasteredPriority = [...unmastered].sort((a, b) => {
    const leechA = (parseInt(a.srsLapses) || 0) || (parseInt(a.srsReviews) || 0);
    const leechB = (parseInt(b.srsLapses) || 0) || (parseInt(b.srsReviews) || 0);
    if (leechA !== leechB) return leechB - leechA;
    const dateA = a.date ? (typeof a.date === 'number' ? a.date : new Date(a.date).getTime()) : 0;
    const dateB = b.date ? (typeof b.date === 'number' ? b.date : new Date(b.date).getTime()) : 0;
    return dateA - dateB;
  });

  // 4. 分桶 C: 近期新增生词 (srsLevel == 0，按加入时间最新优先)
  const unmasteredNewest = [...unmastered].sort((a, b) => {
    const dateA = a.date ? (typeof a.date === 'number' ? a.date : new Date(a.date).getTime()) : 0;
    const dateB = b.date ? (typeof b.date === 'number' ? b.date : new Date(b.date).getTime()) : 0;
    return dateB - dateA;
  });

  // 5. 动态配额：到期复习词积压较多时自动上浮配额（最高 60%），防止复习债务滚雪球；余量分配给易忘老词与新词
  const dueShare = dueReviews.length >= targetN ? 0.60 : (dueReviews.length >= Math.floor(targetN * 0.5) ? 0.50 : 0.35);
  const quotaDue = Math.min(dueReviews.length, Math.max(1, Math.floor(targetN * dueShare)));
  const remainAfterDue = Math.max(0, targetN - quotaDue);
  const quotaOld = Math.min(unmasteredPriority.length, Math.floor(remainAfterDue * 0.60));
  const quotaNew = Math.min(unmasteredNewest.length, Math.max(1, remainAfterDue - quotaOld));

  const selectedSet = new Set();
  const selectedList = [];

  function addCandidates(list, count) {
    let added = 0;
    for (const item of list) {
      const key = (item.text || item.word || '').toLowerCase().trim();
      if (!selectedSet.has(key) && added < count) {
        selectedSet.add(key);
        selectedList.push(item);
        added++;
      }
    }
  }

  addCandidates(dueReviews, quotaDue);
  addCandidates(unmasteredPriority, quotaOld);
  addCandidates(unmasteredNewest, quotaNew);

  // 6. 剩余配额按综合遗忘紧迫度补充（优先从 candidatePool 补，不足时从全 pool 补）
  if (selectedList.length < targetN) {
    const remaining = candidatePool.filter(item => !selectedSet.has((item.text || item.word || '').toLowerCase().trim()));
    remaining.sort((a, b) => calculateMemoryUrgency(b, now) - calculateMemoryUrgency(a, now));
    addCandidates(remaining, targetN - selectedList.length);
  }
  if (selectedList.length < targetN) {
    const fallbackRemaining = pool.filter(item => !selectedSet.has((item.text || item.word || '').toLowerCase().trim()));
    fallbackRemaining.sort((a, b) => calculateMemoryUrgency(b, now) - calculateMemoryUrgency(a, now));
    addCandidates(fallbackRemaining, targetN - selectedList.length);
  }

  // 组内 Fisher-Yates 随机乱序
  for (let i = selectedList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selectedList[i], selectedList[j]] = [selectedList[j], selectedList[i]];
  }

  // 记录选中的词条
  selectedList.forEach(item => {
    const key = (item.text || item.word || '').toLowerCase().trim();
    sessionTestedWordKeys.add(key);
  });

  return selectedList;
}

function updateFlashcardList(resetIndex = false) {
  // 重置完成小结卡片
  const summaryCard = document.getElementById('flashcardSummaryCard');
  const cardBox = document.getElementById('flashcardBox');
  const barUnrevealed = document.getElementById('smartBarUnrevealed');
  const barRevealed = document.getElementById('smartBarRevealed');

  if (summaryCard) summaryCard.style.display = 'none';
  if (cardBox) cardBox.style.display = 'flex';
  if (barUnrevealed) barUnrevealed.style.display = 'flex';
  if (barRevealed) barRevealed.style.display = 'none';

  // 重置统计数据与单词去重打分表、回炉巩固队列
  batchStats = { forgot: 0, hard: 0, good: 0, completedCount: 0 };
  batchRatedMap = new Map();
  batchRequeueSet = new Set();
  batchRequeueCounts = new Map();
  batchInitialRatingMap = new Map();
  cardHistoryStack = [];

  // 核心修复：闪卡自测池仅受熟练度（SRS）筛选器控制，并按规范化单词文本严格去重，确保单组闪卡绝不出现重复词
  const seenPoolKeys = new Set();
  let pool = [];
  for (const item of currentWords) {
    if (!selectedSrsSet.has('all')) {
      const rawLv = parseInt(item.srsLevel) || 0;
      const bucketLv = rawLv >= 3 ? '3' : rawLv.toString();
      if (!selectedSrsSet.has(bucketLv)) continue;
    }
    const normKey = normalizeSearchText(item.text || item.word || '');
    if (!normKey || seenPoolKeys.has(normKey)) continue;
    seenPoolKeys.add(normKey);
    pool.push(Object.assign({}, item, { _isRequeued: false }));
  }
  
  if (currentBatchSize !== 'all') {
    const targetN = parseInt(currentBatchSize) || 20;
    pool = selectSmartFlashcardBatch(pool, targetN);
  } else {
    // 全量模式：整库乱序
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }

  cardList = pool;
  batchTotalTarget = cardList.length;

  if (resetIndex || cardIndex >= cardList.length) {
    cardIndex = 0;
  }
  renderFlashcard();
}

// 核心自愈：将闪卡自测池与最新云端/本地数据库实时同步
function syncFlashcardsWithLatestWords(isForceReset = false) {
  if (!Array.isArray(currentWords) || currentWords.length === 0) return;

  // 1. 只有在强制重置或卡片池为空时，才重新组卷
  if (isForceReset || cardList.length === 0) {
    updateFlashcardList(false);
    return;
  }

  // 2. 词库双向同步或外部数据变更时，绝不重新生成卡片池打乱顺序，而是无缝热修补（Hot-Patch）当前卡片内容
  const uidMap = new Map();
  const wordMap = new Map();
  for (const w of currentWords) {
    if (w._uid) uidMap.set(w._uid, w);
    const k = (w.text || w.word || '').toLowerCase().trim();
    if (k) wordMap.set(k, w);
  }

  let hasChanged = false;
  for (let i = 0; i < cardList.length; i++) {
    const card = cardList[i];
    let fresh = null;
    if (card._uid && uidMap.has(card._uid)) {
      fresh = uidMap.get(card._uid);
    } else {
      const k = (card.text || card.word || '').toLowerCase().trim();
      fresh = wordMap.get(k);
    }
    if (fresh) {
      const isDiff =
        (card.text || card.word) !== (fresh.text || fresh.word) ||
        (card.trans || card.definition) !== (fresh.trans || fresh.definition) ||
        (card.context || card.sentence) !== (fresh.context || fresh.sentence) ||
        card.notes !== fresh.notes ||
        card.phonetic !== fresh.phonetic ||
        card.srsLevel !== fresh.srsLevel;
      if (isDiff) {
        cardList[i] = Object.assign({}, card, fresh);
        hasChanged = true;
      }
    }
  }

  if (cardIndex >= cardList.length) {
    cardIndex = Math.max(0, cardList.length - 1);
  }

  if (hasChanged && currentView === 'flashcard') {
    const summaryCard = document.getElementById('flashcardSummaryCard');
    const isBatchFinished = (summaryCard && summaryCard.style.display === 'flex') ||
                            (batchTotalTarget > 0 && batchStats.completedCount >= batchTotalTarget);
    if (isBatchFinished) {
      showBatchSummary();
    } else if (isStealthMode) {
      renderStealthCard();
    } else {
      renderFlashcard(true); // 严格保留翻转展开状态
    }
  }
}

// ---------------- 摸鱼模式 (VS Code 深度代码伪装 + 企业邮件伪装双模式) ----------------
let isStealthMode = false;
let stealthSubMode = 'code'; // 'code' | 'mail'
let stealthToastTimer = null;

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function showStealthToast(msg) {
  const toast = document.getElementById('stealthToastMsg');
  if (!toast) return;
  toast.innerText = msg;
  toast.style.display = 'inline-block';
  clearTimeout(stealthToastTimer);
  stealthToastTimer = setTimeout(() => {
    if (toast) toast.style.display = 'none';
  }, 1600);
}

function switchStealthSubMode(mode) {
  stealthSubMode = mode;
  const codeView = document.getElementById('stealthCodeView');
  const mailView = document.getElementById('stealthMailView');
  const btnCode = document.getElementById('btnStealthCodeMode');
  const btnMail = document.getElementById('btnStealthMailMode');
  const titleLabel = document.getElementById('stealthTitleBarLabel');
  const shortcutHint = document.getElementById('stealthShortcutHint');

  if (mode === 'mail') {
    if (codeView) codeView.style.display = 'none';
    if (mailView) mailView.style.display = 'flex';
    if (btnCode) btnCode.classList.remove('active');
    if (btnMail) btnMail.classList.add('active');
    if (titleLabel) titleLabel.innerText = 'Outlook (PWA) — Inbox — Language Operations Support';
    if (shortcutHint) shortcutHint.innerText = '按 [Space] 展开邮件附件 | 1拒绝 2待定 3批准 | [Esc] 快速恢复';
  } else {
    if (codeView) codeView.style.display = 'flex';
    if (mailView) mailView.style.display = 'none';
    if (btnCode) btnCode.classList.add('active');
    if (btnMail) btnMail.classList.remove('active');
    if (titleLabel) titleLabel.innerText = 'memoryCache.ts — antigravity-core — Visual Studio Code';
    if (shortcutHint) shortcutHint.innerText = '按 [Space] 展开释义 | 1忘了 2模糊 3熟练 | [Esc] 快速恢复';
  }

  renderStealthCard();
}

function enterStealthMode() {
  if (cardList.length === 0) {
    updateFlashcardList(true);
  }
  isStealthMode = true;
  const overlay = document.getElementById('stealthOverlay');
  if (overlay) overlay.style.display = 'flex';
  switchStealthSubMode(stealthSubMode || 'code');
}

function exitStealthMode() {
  isStealthMode = false;
  const overlay = document.getElementById('stealthOverlay');
  if (overlay) overlay.style.display = 'none';
  if (currentView === 'flashcard') {
    renderFlashcard();
  }
}

function renderStealthCard() {
  if (stealthSubMode === 'mail') {
    renderStealthMailCard();
  } else {
    renderStealthCodeCard();
  }
}

function renderStealthCodeCard() {
  if (cardList.length === 0) return;
  const item = cardList[cardIndex];
  if (!item) return;

  const word = (item.text || item.word || "").trim();
  const safeIdentifier = word.replace(/[^a-zA-Z0-9_$]/g, '_') || 'routine';
  const phonetic = extractPhoneticFromItem(item);
  const trans = formatTrans(item.trans || item.definition || "");
  const notes = cleanNotes(item.notes);
  const context = (item.context || item.sentence || "").trim() || `Core execution context for ${word}.`;
  const srs = getSrsInfo(item.srsLevel || 0);

  const seenCount = batchInitialRatingMap.size;
  const displayIdx = Math.min(batchTotalTarget, Math.max(1, item._isRequeued ? seenCount : seenCount + 1));
  const pct = Math.round((displayIdx / Math.max(1, batchTotalTarget)) * 100);
  const progEl = document.getElementById('stealthProgressStatus');
  if (progEl) {
    const rqTag = batchRequeueSet.size > 0 ? ` (+${batchRequeueSet.size} retry)` : '';
    progEl.innerText = `Tests: ${displayIdx}/${batchTotalTarget}${rqTag} passing (${pct}%)`;
  }
  const bcSym = document.getElementById('stealthBreadcrumbSymbol');
  if (bcSym) {
    bcSym.innerText = `process_${safeIdentifier}()`;
  }

  // 构建逼真的 VS Code TypeScript 编辑器行
  const codeLines = [
    { num: 1, html: `<span class="syn-kwd">import</span> { evaluateSRS, CacheRecord, SRSLevel } <span class="syn-kwd">from</span> <span class="syn-str">"../types/memory"</span>;` },
    { num: 2, html: `<span class="syn-kwd">import</span> { SystemLogger, TelemetryHook } <span class="syn-kwd">from</span> <span class="syn-str">"../utils/telemetry"</span>;` },
    { num: 3, html: `` },
    { num: 4, html: `<span class="syn-comment">/**</span>` },
    { num: 5, html: `<span class="syn-comment"> * @module core/services/memoryCacheService</span>` },
    { num: 6, html: `<span class="syn-comment"> * @currentCycle batch: ${batchTotalTarget} units | compiled: ${pct}%</span>` },
    { num: 7, html: `<span class="syn-comment"> */</span>` },
    { num: 8, html: `<span class="syn-kwd">export class</span> <span class="syn-type">MemoryCacheService</span> {` },
    { num: 9, html: `  <span class="syn-kwd">private readonly</span> <span class="syn-prop">moduleIdentifier</span>: <span class="syn-type">string</span> = <span class="syn-str">"AntigravityCore"</span>;` },
    { num: 10, html: `  <span class="syn-kwd">public static readonly</span> <span class="syn-prop">TARGET_IPA</span>: <span class="syn-type">string</span> = <span class="syn-str">"${escapeHtml(phonetic || '/.../')}"</span>;` },
    { num: 11, html: `` },
    { num: 12, html: `  <span class="syn-comment">/**</span>` },
    { num: 13, html: `   <span class="syn-comment">* Target symbol handler: [ <span class="syn-spec-text" style="font-weight: 700; font-size: 14px;">${escapeHtml(word)}</span> ]</span>` },
    { num: 14, html: `   <span class="syn-comment">* Current Mastery: <span class="syn-ipa">${escapeHtml(srs.label)}</span> (Stage ${item.srsLevel || 0})</span>` },
    { num: 15, html: `   <span class="syn-comment">*</span>` }
  ];

  let nextLineNum = 16;

  if (cardRevealed) {
    // 展开状态：以规范 JSDoc 的 @spec 和 @notes 呈现详细释义与笔记
    const transLines = trans.split('\n').filter(Boolean);
    transLines.forEach(tl => {
      codeLines.push({
        num: nextLineNum++,
        html: `   <span class="syn-comment">* <span class="syn-jsdoc-tag">@spec</span> <span class="syn-spec-text">${escapeHtml(tl)}</span></span>`,
        highlight: true
      });
    });

    if (notes) {
      const noteLines = notes.split('\n').filter(Boolean);
      noteLines.forEach(nl => {
        codeLines.push({
          num: nextLineNum++,
          html: `   <span class="syn-comment">* <span class="syn-jsdoc-tag">@internal_notes</span> <span class="syn-notes-text">${escapeHtml(nl)}</span></span>`,
          highlight: true
        });
      });
    }

    codeLines.push({
      num: nextLineNum++,
      html: `   <span class="syn-comment">* <span class="syn-jsdoc-tag">@folded</span> <span class="stealth-reveal-pill" id="stealthFoldTrigger">折叠释义 (Space)</span></span>`
    });
  } else {
    // 未揭晓状态：显示折叠提示微胶囊，点击或按 Space 展开
    codeLines.push({
      num: nextLineNum++,
      html: `   <span class="syn-comment">* <span class="syn-jsdoc-tag">@specification</span> [JSDoc folded: <span class="stealth-reveal-pill" id="stealthFoldTrigger">按 [Space] 展开规格释义</span>]</span>`,
      highlight: true
    });
  }

  codeLines.push({ num: nextLineNum++, html: `   <span class="syn-comment">*/</span>` });
  codeLines.push({ num: nextLineNum++, html: `  <span class="syn-kwd">public async</span> <span class="syn-fn">process_${safeIdentifier}</span>(<span class="syn-var">contextToken</span>?: <span class="syn-type">string</span>): <span class="syn-type">Promise</span>&lt;<span class="syn-type">CacheRecord</span>&gt; {` });
  codeLines.push({ num: nextLineNum++, html: `    <span class="syn-comment">// Verified context sentence:</span>` });
  codeLines.push({ num: nextLineNum++, html: `    <span class="syn-kwd">const</span> <span class="syn-var">executionSentence</span> = <span class="syn-str">"${escapeHtml(context).replace(/"/g, '\\"')}"</span>;` });
  codeLines.push({ num: nextLineNum++, html: `` });
  codeLines.push({ num: nextLineNum++, html: `    <span class="syn-comment">// Evaluate memory state: [1: RETRY(忘了) | 2: PENDING(模糊) | 3: RESOLVED(熟练)]</span>` });
  codeLines.push({ num: nextLineNum++, html: `    <span class="syn-kwd">return await</span> <span class="syn-fn">evaluateSRS</span>({` });
  codeLines.push({ num: nextLineNum++, html: `      <span class="syn-prop">symbol</span>: <span class="syn-str">"${escapeHtml(word)}"</span>,` });
  codeLines.push({ num: nextLineNum++, html: `      <span class="syn-prop">level</span>: <span class="syn-type">SRSLevel</span>.STAGE_${item.srsLevel || 0},` });
  codeLines.push({ num: nextLineNum++, html: `      <span class="syn-prop">telemetryContext</span>: <span class="syn-var">executionSentence</span>,` });
  codeLines.push({ num: nextLineNum++, html: `      <span class="syn-prop">status</span>: <span class="syn-num">200</span>` });
  codeLines.push({ num: nextLineNum++, html: `    });` });
  codeLines.push({ num: nextLineNum++, html: `  }` });
  codeLines.push({ num: nextLineNum++, html: `}` });

  // 渲染代码行
  const container = document.getElementById('stealthCodeContent');
  if (container) {
    container.innerHTML = codeLines.map(line => `
      <div class="code-line ${line.highlight ? 'highlight-line' : ''}">
        <span class="line-num">${line.num}</span>
        <span class="line-code">${line.html}</span>
      </div>
    `).join('');

    const foldBtn = document.getElementById('stealthFoldTrigger');
    if (foldBtn) {
      foldBtn.onclick = (e) => {
        e.stopPropagation();
        toggleCardReveal();
      };
    }
  }
}

function renderStealthMailCard() {
  if (cardList.length === 0) return;
  const item = cardList[cardIndex];
  if (!item) return;

  const word = (item.text || item.word || "").trim();
  const phonetic = extractPhoneticFromItem(item);
  const trans = formatTrans(item.trans || item.definition || "");
  const notes = cleanNotes(item.notes);
  const context = (item.context || item.sentence || "").trim() || `Core operational context for ${word}.`;
  const seenCount = batchInitialRatingMap.size;
  const displayIdx = Math.min(batchTotalTarget, Math.max(1, item._isRequeued ? seenCount : seenCount + 1));
  const pct = Math.round((displayIdx / Math.max(1, batchTotalTarget)) * 100);

  const progEl = document.getElementById('stealthProgressStatus');
  if (progEl) {
    const rqTag = batchRequeueSet.size > 0 ? ` (+${batchRequeueSet.size} retry)` : '';
    progEl.innerText = `Mail: ${displayIdx}/${batchTotalTarget}${rqTag} reviewed (${pct}%)`;
  }

  const wordTextEl = document.getElementById('mailWordText');
  if (wordTextEl) wordTextEl.innerText = word;

  const wordIpaEl = document.getElementById('mailWordIpa');
  if (wordIpaEl) wordIpaEl.innerText = phonetic ? phonetic : '';

  const contextEl = document.getElementById('mailContextText');
  if (contextEl) contextEl.innerHTML = highlightWordInSentence(context, word);

  const inboxCountEl = document.getElementById('mailInboxCount');
  if (inboxCountEl) inboxCountEl.innerText = batchTotalTarget;

  const detailSubjectEl = document.getElementById('mailDetailSubject');
  if (detailSubjectEl) {
    detailSubjectEl.innerText = `[Action Required] Terminology Spec Review - Item #${cardIndex + 1} (${word})`;
  }

  const cardSubjectEl = document.getElementById('mailCardSubject');
  if (cardSubjectEl) {
    cardSubjectEl.innerText = `[Action Required] Spec #${cardIndex + 1}: ${word}`;
  }

  const cardSnippetEl = document.getElementById('mailCardSnippet');
  if (cardSnippetEl) {
    cardSnippetEl.innerText = `Please verify usage: "${context.slice(0, 42)}..."`;
  }

  const foldTrigger = document.getElementById('mailFoldTrigger');
  const specBox = document.getElementById('mailSpecBox');
  const specTrans = document.getElementById('mailSpecTrans');
  const specNotes = document.getElementById('mailSpecNotes');

  if (cardRevealed) {
    if (foldTrigger) foldTrigger.style.display = 'none';
    if (specBox) specBox.style.display = 'block';
    if (specTrans) specTrans.innerHTML = formatTransHtml(item.trans || item.definition || "");
    if (notes && notes.trim()) {
      if (specNotes) {
        specNotes.style.display = 'block';
        specNotes.innerText = notes;
      }
    } else {
      if (specNotes) specNotes.style.display = 'none';
    }
  } else {
    if (foldTrigger) foldTrigger.style.display = 'flex';
    if (specBox) specBox.style.display = 'none';
  }
}

// 视图切换控制 (支持 table 与 flashcard 纯净双视图)
function switchView(viewName, forceResetFlashcard = false) {
  currentView = viewName;
  if (document.body) {
    document.body.setAttribute('data-current-view', viewName);
  }
  const tableContainer = document.getElementById('viewTableContainer');
  const flashcardContainer = document.getElementById('viewFlashcardContainer');

  const tabTable = document.getElementById('tabTableView');
  const tabCard = document.getElementById('tabFlashcardView');

  if (tableContainer) tableContainer.style.display = viewName === 'table' ? 'block' : 'none';
  if (flashcardContainer) flashcardContainer.style.display = viewName === 'flashcard' ? 'flex' : 'none';

  if (tabTable) tabTable.classList.toggle('active', viewName === 'table');
  if (tabCard) tabCard.classList.toggle('active', viewName === 'flashcard');

  if (viewName === 'table') {
    flushFlashcardSync();
    applyFilter();
  } else if (viewName === 'flashcard') {
    // 核心保障：若已完成整组、卡片池为空或显式要求强制重置，自动拉取最新词库出题；若正在自测中，无缝热修补卡片数据保持进度！
    const summaryCard = document.getElementById('flashcardSummaryCard');
    const isBatchFinished = summaryCard && batchStats.completedCount >= batchTotalTarget && batchTotalTarget > 0;
    if (forceResetFlashcard || cardList.length === 0 || isBatchFinished) {
      updateFlashcardList(true);
    } else {
      syncFlashcardsWithLatestWords(false);
      renderFlashcard();
    }
  }
}

function triggerConfetti() {
  const canvas = document.getElementById('confettiCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.display = 'block';

  const colors = ['#CC785C', '#059669', '#2563EB', '#D97706', '#8B5CF6', '#EC4899'];
  const particles = [];
  for (let i = 0; i < 70; i++) {
    particles.push({
      x: canvas.width / 2 + (Math.random() * 240 - 120),
      y: canvas.height / 2 + 60,
      vx: (Math.random() - 0.5) * 14,
      vy: (Math.random() * -13) - 5,
      size: Math.random() * 7 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 8,
      gravity: 0.36,
      opacity: 1
    });
  }

  let frame = 0;
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.rotation += p.rotSpeed;
      p.opacity -= 0.009;

      if (p.opacity > 0) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
    });

    frame++;
    if (alive && frame < 180) {
      requestAnimationFrame(render);
    } else {
      canvas.style.display = 'none';
    }
  }
  requestAnimationFrame(render);
}

function renderFlashcard(keepRevealState = false) {
  const summaryCard = document.getElementById('flashcardSummaryCard');
  const cardBox = document.getElementById('flashcardBox');
  const barUnrevealed = document.getElementById('smartBarUnrevealed');
  const barRevealed = document.getElementById('smartBarRevealed');

  // 若当前已处于完成小结状态，严禁重绘普通卡片或显示任何评分底栏
  const isBatchFinished = (summaryCard && summaryCard.style.display === 'flex') ||
                          (batchTotalTarget > 0 && batchStats.completedCount >= batchTotalTarget);
  if (isBatchFinished) {
    if (barUnrevealed) barUnrevealed.style.display = 'none';
    if (barRevealed) barRevealed.style.display = 'none';
    if (cardBox) cardBox.style.display = 'none';
    if (summaryCard) summaryCard.style.display = 'flex';
    return;
  }

  if (summaryCard) summaryCard.style.display = 'none';
  if (cardBox) cardBox.style.display = 'flex';

  const shouldStayRevealed = keepRevealState && cardRevealed;

  if (cardList.length === 0) {
    document.getElementById('fcWord').innerText = "暂无自测词汇";
    document.getElementById('fcPhonetic').innerText = "";
    if (currentWords.length === 0) {
      document.getElementById('fcContext').innerHTML = `
        <div style="text-align: center; padding: 6px 0;">
          <div style="font-size: 13.5px; color: var(--text-muted); line-height: 1.6; margin-bottom: 14px;">
            生词本暂无记录，点击下方按钮一键同步 Gitee 词库
          </div>
          <button type="button" class="btn btn-primary" id="btnEmptyFcSync" style="margin: 0 auto; height: 36px; padding: 0 16px; font-size: 12.5px; border-radius: 9px;">🌲 立即配置并同步 Gitee</button>
        </div>
      `;
      const btnSync = document.getElementById('btnEmptyFcSync');
      if (btnSync) btnSync.onclick = () => openDavModal();
    } else {
      document.getElementById('fcContext').innerText = selectedSrsSet.has('all') ? "暂无待复习词汇。" : "恭喜！所选分组下暂无待复习词汇。";
    }
    document.getElementById('fcAnswerBox').style.display = 'none';
    document.getElementById('cardCurrentIndex').innerText = "0";
    document.getElementById('cardTotalCount').innerText = "0";
    document.getElementById('cardProgressFill').style.width = '0%';
    if (barUnrevealed) barUnrevealed.style.display = 'none';
    if (barRevealed) barRevealed.style.display = 'none';
    return;
  }

  if (shouldStayRevealed) {
    if (barUnrevealed) barUnrevealed.style.display = 'none';
    if (barRevealed) barRevealed.style.display = 'flex';
  } else {
    if (barUnrevealed) barUnrevealed.style.display = 'flex';
    if (barRevealed) barRevealed.style.display = 'none';
  }

  if (cardIndex >= cardList.length) cardIndex = 0;
  if (cardIndex < 0) cardIndex = cardList.length - 1;

  const item = cardList[cardIndex];
  if (!item) return;
  const word = item.text || item.word || "";
  const phonetic = extractPhoneticFromItem(item);
  const trans = formatTrans(item.trans || item.definition || "");
  const notes = cleanNotes(item.notes);
  const context = highlightWordInSentence(item.context || item.sentence || "暂无上下文例句", word);
  const srs = getSrsInfo(item.srsLevel || 0);

  document.getElementById('fcWord').innerText = word;
  const fcDialectTag = document.getElementById('fcDialectTag');
  if (fcDialectTag) {
    const dialect = getDialectLabel(word);
    if (dialect) {
      fcDialectTag.innerText = dialect;
      fcDialectTag.className = `nb-dialect-badge dialect-${dialect === '英式' ? 'uk' : 'us'}`;
      fcDialectTag.title = `${word} 属于${dialect}拼写规范`;
      fcDialectTag.style.display = 'inline-block';
    } else {
      fcDialectTag.style.display = 'none';
    }
  }

  document.getElementById('fcPhonetic').innerText = phonetic;
  document.getElementById('fcContext').innerHTML = context;
  document.getElementById('fcTrans').innerHTML = formatTransHtml(item.trans || item.definition || "");

  const badgeEl = document.getElementById('fcSrsBadge');
  badgeEl.className = `srs-badge ${srs.class}`;
  const leechCount = (parseInt(item.srsLapses) || 0);
  const isLeech = leechCount >= 2 || ((parseInt(item.srsLevel) || 0) === 0 && (parseInt(item.srsReviews) || 0) >= 3);
  const curCardKey = normalizeSearchText(word);
  const isRequeuedCard = Boolean(item._isRequeued || (curCardKey && batchRequeueSet.has(curCardKey)));
  const srsLabelText = isLeech ? `${srs.label} · 🔥易忘${leechCount >= 2 ? '×' + leechCount : ''}` : srs.label;
  document.getElementById('fcSrsText').innerText = srsLabelText;

  const notesEl = document.getElementById('fcNotes');
  const notesBody = document.getElementById('fcNotesBody');
  if (notes && notes.trim()) {
    if (notesBody) {
      notesBody.innerText = notes;
    } else {
      notesEl.innerText = notes;
    }
    notesEl.style.display = 'flex';
  } else {
    notesEl.style.display = 'none';
  }

  if (shouldStayRevealed) {
    cardRevealed = true;
    const ansBox = document.getElementById('fcAnswerBox');
    if (ansBox) ansBox.style.display = 'block';
    const hint = document.getElementById('cardHintText');
    if (hint) hint.innerText = isRequeuedCard ? "🔁 错词回炉巩固（不计入本组总数）· 请再次反馈" : "请根据记忆情况进行反馈";
  } else {
    // 重置揭晓状态
    cardRevealed = false;
    const ansBox = document.getElementById('fcAnswerBox');
    if (ansBox) ansBox.style.display = 'none';
    const hint = document.getElementById('cardHintText');
    if (hint) hint.innerText = isRequeuedCard ? "🔁 错词回炉巩固（不计入本组总数）· 点击翻转揭晓" : "点击卡片翻转揭晓释义";
  }

  // 进度指示：严格按「50 个原词中已背词数」计数；回炉复习旧错词时进度冻结不占名额，并在总数旁标注待回炉数
  const seenCount = batchInitialRatingMap.size;
  const displayProgress = isRequeuedCard
    ? Math.min(batchTotalTarget, Math.max(1, seenCount))
    : Math.min(batchTotalTarget, seenCount + 1);
  document.getElementById('cardCurrentIndex').innerText = displayProgress.toString();
  document.getElementById('cardTotalCount').innerText = batchRequeueSet.size > 0
    ? `${batchTotalTarget} (+${batchRequeueSet.size}回炉)`
    : batchTotalTarget.toString();
  const pct = Math.min(100, (displayProgress / Math.max(1, batchTotalTarget)) * 100);
  document.getElementById('cardProgressFill').style.width = `${pct}%`;
}

function showBatchSummary() {
  cardRevealed = false; // 严防任何异步渲染逻辑误判为翻转揭晓状态
  const summaryCard = document.getElementById('flashcardSummaryCard');
  const cardBox = document.getElementById('flashcardBox');
  const barUnrevealed = document.getElementById('smartBarUnrevealed');
  const barRevealed = document.getElementById('smartBarRevealed');

  if (summaryCard && cardBox) {
    cardBox.style.display = 'none';
    if (barUnrevealed) barUnrevealed.style.display = 'none';
    if (barRevealed) barRevealed.style.display = 'none';
    summaryCard.style.display = 'flex';

    document.getElementById('statForgotCount').innerText = batchStats.forgot.toString();
    document.getElementById('statHardCount').innerText = batchStats.hard.toString();
    document.getElementById('statGoodCount').innerText = batchStats.good.toString();
    document.getElementById('summarySubtitle').innerText = `您已完成本组 ${batchTotalTarget} 个单词的艾宾浩斯强化自测！`;

    // 同步满格更新顶部进度条（确保结算时显示 50 / 50 与 100%）
    const curIdxEl = document.getElementById('cardCurrentIndex');
    const totalEl = document.getElementById('cardTotalCount');
    const fillEl = document.getElementById('cardProgressFill');
    if (curIdxEl) curIdxEl.innerText = batchTotalTarget.toString();
    if (totalEl) totalEl.innerText = batchTotalTarget.toString();
    if (fillEl) fillEl.style.width = '100%';

    // 绽放 Apple 级五彩礼花微动效与连击庆祝音
    SoundFx.playStreak();
    triggerConfetti();
  }
}

function toggleCardReveal() {
  // 如果用户当前正在划选例句文本，绝不触发翻转卡片
  const sel = window.getSelection();
  if (sel && sel.toString().trim().length > 0) {
    return;
  }

  cardRevealed = !cardRevealed;
  SoundFx.playBubble();
  const ansBox = document.getElementById('fcAnswerBox');
  const hint = document.getElementById('cardHintText');
  const barUnrevealed = document.getElementById('smartBarUnrevealed');
  const barRevealed = document.getElementById('smartBarRevealed');

  const curItem = cardList[cardIndex];
  const curKey = curItem ? normalizeSearchText((curItem.text || curItem.word) || "") : "";
  const isRequeued = Boolean(curItem && (curItem._isRequeued || (curKey && batchRequeueSet.has(curKey))));

  if (cardRevealed) {
    ansBox.style.display = 'block';
    hint.innerText = isRequeued ? "🔁 错词回炉巩固（不计入本组总数）· 请再次反馈" : "请根据记忆情况进行反馈";
    if (barUnrevealed) barUnrevealed.style.display = 'none';
    if (barRevealed) barRevealed.style.display = 'flex';
  } else {
    ansBox.style.display = 'none';
    hint.innerText = isRequeued ? "🔁 错词回炉巩固（不计入本组总数）· 点击翻转揭晓" : "点击卡片翻转揭晓释义";
    if (barUnrevealed) barUnrevealed.style.display = 'flex';
    if (barRevealed) barRevealed.style.display = 'none';
  }

  if (isStealthMode) {
    renderStealthCard();
  }
}

// 艾宾浩斯 / SM-2 动态记忆反馈处理 (1: 忘了, 2: 模糊, 3: 熟练) + 组内错词回炉巩固
function handleSRSFeedback(rating) {
  triggerHaptic(14);
  if (cardList.length === 0) return;
  const item = cardList[cardIndex];
  if (!item) return;

  if (rating === 1) SoundFx.playForgot();
  else if (rating === 2) SoundFx.playHard();
  else if (rating === 3) SoundFx.playSuccess();

  const nowTs = Date.now();
  const nextSrs = computeNextSRS(item, rating, nowTs);
  item.srsLevel = nextSrs.srsLevel;
  item.srsEase = nextSrs.srsEase;
  item.srsInterval = nextSrs.srsInterval;
  item.srsLapses = nextSrs.srsLapses;
  item.srsNextReview = nextSrs.srsNextReview;
  item.srsReviews = (parseInt(item.srsReviews) || 0) + 1;
  item.updatedAt = nowTs;
  item.srsUpdatedAt = nowTs;

  // 按规范化单词文本去重记录本组打分与错词回炉状态（避免 _uid 变化或重复拷贝导致同一词出现两次）
  const getCardBatchKey = (c) => normalizeSearchText((c && (c.text || c.word)) || "");
  const cardKey = getCardBatchKey(item);
  let movedCurrentCard = false;

  if (cardKey) {
    if (!batchInitialRatingMap.has(cardKey)) {
      batchInitialRatingMap.set(cardKey, rating);
    }
    batchRatedMap.set(cardKey, rating);

    if (rating === 1) {
      // 忘了：将当前卡片原地「移位」到 6 张卡之后回炉巩固（绝不拷贝出第二张重复卡，cardList 始终保持 100% 唯一词）
      const rqCount = batchRequeueCounts.get(cardKey) || 0;
      if (rqCount < 2) {
        batchRequeueCounts.set(cardKey, rqCount + 1);
        batchRequeueSet.add(cardKey);
        const [movedCard] = cardList.splice(cardIndex, 1);
        movedCard._isRequeued = true;
        const insertPos = Math.min(cardList.length, cardIndex + 6);
        cardList.splice(insertPos, 0, movedCard);
        movedCurrentCard = true;
      } else {
        batchRequeueSet.delete(cardKey);
        item._isRequeued = false;
      }
    } else {
      // 模糊或熟练：从回炉队列中毕业
      batchRequeueSet.delete(cardKey);
      item._isRequeued = false;
    }
  }

  // 结算统计基于每个词本组「首次记忆反馈」（真实反映你最初忘了/模糊/熟练的数量）
  let forgotCnt = 0, hardCnt = 0, goodCnt = 0;
  for (const r of batchInitialRatingMap.values()) {
    if (r === 1) forgotCnt++;
    else if (r === 2) hardCnt++;
    else if (r === 3) goodCnt++;
  }
  batchStats.forgot = forgotCnt;
  batchStats.hard = hardCnt;
  batchStats.good = goodCnt;
  batchStats.completedCount = Math.max(0, batchRatedMap.size - batchRequeueSet.size);

  // 同步更新主词库中的该词（剔除临时 _isRequeued 标记）
  const realIdx = currentWords.findIndex(w => (w.text || w.word) === (item.text || item.word));
  if (realIdx !== -1) {
    const cleanPatch = Object.assign({}, item);
    delete cleanPatch._isRequeued;
    currentWords[realIdx] = Object.assign(currentWords[realIdx], cleanPatch);
    isInternalSrsUpdate = true;
    chrome.storage.local.set({ savedWords: currentWords }, () => {
      setTimeout(() => { isInternalSrsUpdate = false; }, 300);
      scheduleFlashcardSync(10000); // 10 秒防抖合并上传，大幅减少 Gitee commit 频次并提升移动端流畅度
    });
  }

  // 仅当本组所有词均已背过 且 所有回炉错词均已巩固通过 时才结束本组
  if (batchRatedMap.size >= batchTotalTarget && batchRequeueSet.size === 0) {
    batchStats.completedCount = batchTotalTarget;
    flushFlashcardSync(); // 整组完成时立即合并推送本组全部复习成果到云端
    if (isStealthMode) {
      if (stealthSubMode === 'mail') {
        showStealthToast(`🎉 All ${batchTotalTarget} mail review items completed!`);
      } else {
        showStealthToast(`🎉 All ${batchTotalTarget} tests compiled & passed!`);
      }
    } else {
      showBatchSummary();
    }
    return;
  }

  // 记录当前刚评分的词到真实浏览历史栈，确保点击「上一个」能精准回到刚才看过的词（即便该词因「忘了」被移位到后面）
  if (cardKey && cardHistoryStack[cardHistoryStack.length - 1] !== cardKey) {
    cardHistoryStack.push(cardKey);
    if (cardHistoryStack.length > 200) cardHistoryStack.shift();
  }

  // 平滑切换到下一张尚未通过的卡片（若当前卡已后移，则从当前下标 cardIndex 起找，避免跳过紧邻下一张新词）
  const startStep = movedCurrentCard ? 0 : 1;
  let nextIdx = (cardIndex + startStep) % cardList.length;
  for (let step = startStep; step < cardList.length + startStep; step++) {
    const candidate = (cardIndex + step) % cardList.length;
    const cKey = getCardBatchKey(cardList[candidate]);
    if (cKey && (!batchRatedMap.has(cKey) || batchRequeueSet.has(cKey))) {
      nextIdx = candidate;
      break;
    }
  }
  cardIndex = nextIdx;
  if (isStealthMode) {
    renderStealthCard();
  } else {
    renderFlashcard();
  }
}

function nextCard() {
  if (cardList.length === 0) return;
  const curItem = cardList[cardIndex];
  const curKey = curItem ? normalizeSearchText((curItem.text || curItem.word) || "") : "";
  if (curKey && cardHistoryStack[cardHistoryStack.length - 1] !== curKey) {
    cardHistoryStack.push(curKey);
    if (cardHistoryStack.length > 200) cardHistoryStack.shift();
  }
  cardIndex = (cardIndex + 1) % cardList.length;
  if (isStealthMode) {
    renderStealthCard();
  } else {
    renderFlashcard();
  }
}

function prevCard() {
  if (cardList.length === 0) return;
  let targetIdx = -1;
  while (cardHistoryStack.length > 0) {
    const prevKey = cardHistoryStack.pop();
    const foundIdx = cardList.findIndex(c => normalizeSearchText((c.text || c.word) || "") === prevKey);
    if (foundIdx !== -1 && foundIdx !== cardIndex) {
      targetIdx = foundIdx;
      break;
    }
  }
  if (targetIdx !== -1) {
    cardIndex = targetIdx;
  } else {
    cardIndex = (cardIndex - 1 + cardList.length) % cardList.length;
  }
  if (isStealthMode) {
    renderStealthCard();
  } else {
    renderFlashcard();
  }
}

function shuffleCards() {
  if (cardList.length <= 1) return;
  cardHistoryStack = [];
  for (let i = cardList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cardList[i], cardList[j]] = [cardList[j], cardList[i]];
  }
  cardIndex = 0;
  renderFlashcard();
  const current = cardList[0];
  if (current) speakWord(current.text || current.word, document.getElementById('fcPhonetic'));
}

let selectedSrsSet = new Set(['all']); // 支持多选熟练度过滤
let isVariantFilterActive = false; // 是否处于词根变体检索筛选模式
let isNoContextFilterActive = false; // 是否处于无例句生词筛选模式

// 判定词条是否缺少真实语境例句（为空、仅空白、或为系统占位默认文本）
function isNoContextWord(item) {
  if (!item) return false;
  const ctx = (item.context || item.sentence || "").trim();
  return !ctx || ctx === "来自欧路词典同步" || ctx === "暂无上下文例句";
}

// 词根屈折变体衍生词提取算法 (支持常规屈折变体与英美拼写互通)
function getBaseForms(word) {
  const w = (word || "").toLowerCase().trim();
  if (!w) return [];
  const forms = [w];
  
  // 1. 英美拼写系统规则归一 (UK <-> US Spelling)
  // -our <-> -or (colour <-> color, flavour <-> flavor, honour <-> honor, labour <-> labor, rumour <-> rumor, etc.)
  if (w.endsWith("our") && w.length > 4) forms.push(w.slice(0, -3) + "or");
  if (w.endsWith("or") && w.length > 3) forms.push(w.slice(0, -2) + "our");
  
  // -ise / -ising / -ised <-> -ize / -izing / -ized (organise <-> organize, realise <-> realize)
  if (w.endsWith("ise") && w.length > 4) forms.push(w.slice(0, -3) + "ize");
  if (w.endsWith("ize") && w.length > 4) forms.push(w.slice(0, -3) + "ise");
  if (w.endsWith("ised") && w.length > 5) {
    forms.push(w.slice(0, -4) + "ized");
    forms.push(w.slice(0, -4) + "ise");
    forms.push(w.slice(0, -4) + "ize");
  }
  if (w.endsWith("ized") && w.length > 5) {
    forms.push(w.slice(0, -4) + "ised");
    forms.push(w.slice(0, -4) + "ize");
    forms.push(w.slice(0, -4) + "ise");
  }
  if (w.endsWith("ising") && w.length > 6) {
    forms.push(w.slice(0, -5) + "izing");
    forms.push(w.slice(0, -5) + "ise");
    forms.push(w.slice(0, -5) + "ize");
  }
  if (w.endsWith("izing") && w.length > 6) {
    forms.push(w.slice(0, -5) + "ising");
    forms.push(w.slice(0, -5) + "ize");
    forms.push(w.slice(0, -5) + "ise");
  }

  // -re <-> -er (theatre <-> theater, centre <-> center, metre <-> meter, fibre <-> fiber)
  if (w.endsWith("tre") && w.length > 4) forms.push(w.slice(0, -3) + "ter");
  if (w.endsWith("ter") && w.length > 4) forms.push(w.slice(0, -3) + "tre");
  if (w.endsWith("bre") && w.length > 4) forms.push(w.slice(0, -3) + "ber");
  if (w.endsWith("ber") && w.length > 4) forms.push(w.slice(0, -3) + "bre");

  // -ogue <-> -og (catalogue <-> catalog, dialogue <-> dialog)
  if (w.endsWith("ogue") && w.length > 5) forms.push(w.slice(0, -4) + "og");
  if (w.endsWith("og") && w.length > 3) forms.push(w.slice(0, -2) + "ogue");

  // 2. 屈折词尾变换与英美重叠双辅音还原 (如 fuel -> fuelled / fueled, travel -> travelled / traveled)
  // 复数与第三人称单数
  if (w.endsWith("ies") && w.length > 3) forms.push(w.slice(0, -3) + "y");
  if (w.endsWith("es") && w.length > 3) forms.push(w.slice(0, -2));
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 2) forms.push(w.slice(0, -1));

  // 过去式 / 过去分词 (-ed)
  if (w.endsWith("ed") && w.length > 3) {
    const stemEd = w.slice(0, -2);
    forms.push(stemEd); // played -> play, traveled -> travel
    forms.push(w.slice(0, -1)); // smiled -> smile (stem + e)

    // 检测英式重叠双辅音脱落 (如 fuelled -> fuel, cancelled -> cancel, stopped -> stop, planned -> plan)
    if (stemEd.length >= 3) {
      const lastChar = stemEd[stemEd.length - 1];
      const secondLastChar = stemEd[stemEd.length - 2];
      if (lastChar === secondLastChar && /[b-df-hj-np-tv-z]/.test(lastChar)) {
        forms.push(stemEd.slice(0, -1)); // fuelled -> fuel, stopped -> stop
      }
    }
  }

  // 现在分词 / 动名词 (-ing)
  if (w.endsWith("ing") && w.length > 4) {
    const stemIng = w.slice(0, -3);
    forms.push(stemIng); // traveling -> travel, playing -> play
    forms.push(stemIng + "e"); // writing -> write, wiping -> wipe
    if (stemIng.endsWith("y")) forms.push(stemIng.slice(0, -1) + "ie");

    // 检测英式重叠双辅音脱落 (如 fuelling -> fuel, travelling -> travel, stopping -> stop)
    if (stemIng.length >= 3) {
      const lastChar = stemIng[stemIng.length - 1];
      const secondLastChar = stemIng[stemIng.length - 2];
      if (lastChar === secondLastChar && /[b-df-hj-np-tv-z]/.test(lastChar)) {
        forms.push(stemIng.slice(0, -1)); // fuelling -> fuel, stopping -> stop
      }
    }
  }

  return [...new Set(forms)];
}

// 智能英式/美式拼写感知提取
function getDialectLabel(word) {
  const w = (word || "").toLowerCase().trim();
  if (!w) return "";
  
  // 1. -l- 动词英式双写 ll (fuelled/fuelling)，美式单写 l (fueled/fueling)
  const singleLStems = ["fuel", "travel", "cancel", "signal", "dial", "model", "label", "rival", "equal", "rebel", "marvel", "patrol", "jewel", "initial", "total", "distil", "fulfil"];
  for (const stem of singleLStems) {
    if (w === stem + "ed" || w === stem + "ing") return "美式";
    if (w === stem + "led" || w === stem + "ling") return "英式";
  }

  // 2. -our (英) vs -or (美)
  if (w.endsWith("our") && w.length > 4 && !["flour", "scour", "devour"].includes(w)) return "英式";
  if (w.endsWith("or") && ["color", "flavor", "honor", "labor", "rumor", "armor", "behavior", "humor", "neighbor", "favor", "harbor", "vigor"].includes(w)) return "美式";

  // 3. -re (英) vs -er (美)
  if (w.endsWith("re") && ["theatre", "centre", "metre", "fibre", "litre", "calibre", "sombre", "lustre"].includes(w)) return "英式";
  if (w.endsWith("er") && ["theater", "center", "meter", "fiber", "liter", "caliber", "somber", "luster"].includes(w)) return "美式";

  // 4. -ise / -ised / -ising (英) vs -ize / -ized / -izing (美)
  const isIsePattern = /(?:ised|ising|ise)$/.test(w);
  const isIzePattern = /(?:ized|izing|ize)$/.test(w);
  if (isIsePattern || isIzePattern) {
    // 永远不区分英美的固有单词（无论英式美式拼写完全一致，绝非变体）
    const invariantRoots = [
      "bruise", "cruise", "disguise", "surprise", "promise", "compromise",
      "enterprise", "exercise", "premise", "advise", "devise", "revise",
      "supervise", "improvise", "televise", "franchise", "surmise", "apprise",
      "comprise", "chastise", "excise", "incise", "concise", "precise",
      "paradise", "expertise", "merchandise", "noise", "poise", "tortoise",
      "turquoise", "otherwise", "clockwise", "likewise", "praise", "raise",
      "rise", "wise", "chemise", "size", "prize", "seize", "capsize", "assize"
    ];

    const isInvariant = invariantRoots.some(root => {
      const rootBase = root.replace(/e$/, '');
      return w === root || w === root + 's' || w === root + 'd' || w === rootBase + 'ed' || w === rootBase + 'ing';
    });

    if (!isInvariant && w.length > 4) {
      if (isIsePattern) return "英式";
      if (isIzePattern) return "美式";
    }
  }

  // 5. -ogue (英) vs -og (美)
  if (w.endsWith("ogue") && ["catalogue", "dialogue", "monologue", "prologue", "analogue"].includes(w)) return "英式";
  if (w.endsWith("og") && ["catalog", "dialog", "monolog", "prolog", "analog"].includes(w)) return "美式";

  // 6. -programme (英) vs -program (美)
  if (w === "programme" || w === "programmes") return "英式";
  if (w === "program" || w === "programs") return "美式";

  // 7. -ence (英) vs -ense (美)
  if (["defence", "offence", "licence", "pretence"].includes(w)) return "英式";
  if (["defense", "offense", "license", "pretense"].includes(w)) return "美式";

  return "";
}

// 扫描全库找出所有词根重复变体群组
function findWordVariantClusters(list) {
  const clusters = [];
  const visitedIndices = new Set();

  list.forEach((item, i) => {
    if (visitedIndices.has(i)) return;
    const w = (item.text || item.word || "").toLowerCase().trim();
    if (!w) return;

    const matchedIndices = [i];
    const forms = getBaseForms(w);

    list.forEach((other, oIdx) => {
      if (oIdx === i || visitedIndices.has(oIdx)) return;
      const ow = (other.text || other.word || "").toLowerCase().trim();
      if (!ow) return;
      const oForms = getBaseForms(ow);
      const isRelated = forms.some(f => oForms.includes(f) || ow === f || w === oForms[0]);
      if (isRelated) {
        matchedIndices.push(oIdx);
      }
    });

    if (matchedIndices.length > 1) {
      matchedIndices.forEach(idx => visitedIndices.add(idx));
      // 将群组内的词按照词长或词根匹配进行排序：词根原型在前，变体在后
      const groupWords = matchedIndices.map(idx => list[idx]);
      groupWords.sort((a, b) => {
        const wa = (a.text || a.word || '').toLowerCase();
        const wb = (b.text || b.word || '').toLowerCase();
        return wa.length - wb.length || wa.localeCompare(wb);
      });
      clusters.push(groupWords);
    }
  });

  return clusters;
}

// 退出词根变体筛选模式
function exitVariantFilterMode() {
  isVariantFilterActive = false;
  const banner = document.getElementById('variantFilterBanner');
  if (banner) banner.style.display = 'none';
  applyFilter();
}

// 退出无例句生词筛选模式
function exitNoContextFilterMode() {
  isNoContextFilterActive = false;
  const banner = document.getElementById('noContextFilterBanner');
  if (banner) banner.style.display = 'none';
  applyFilter();
}

// 彻底清理不可见零宽字符、软连字符（外刊/PDF复制极易携带）与多余空白
function normalizeSearchText(s) {
  return String(s || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function applyFilter() {
  if (isVariantFilterActive) {
    // 词根变体筛选模式：计算并展示所有变体列表
    const clusters = findWordVariantClusters(currentWords);
    const flattened = [];
    clusters.forEach(cluster => {
      cluster.forEach(item => flattened.push(item));
    });
    filteredWords = flattened;
    const banner = document.getElementById('variantFilterBanner');
    const bannerText = document.getElementById('variantFilterText');
    if (banner && bannerText) {
      banner.style.display = 'flex';
      bannerText.innerHTML = `已检索到 <strong>${clusters.length}</strong> 组（共 <strong>${flattened.length}</strong> 词）词根重复变体`;
    }
    const noCtxBanner = document.getElementById('noContextFilterBanner');
    if (noCtxBanner) noCtxBanner.style.display = 'none';
    renderList(flattened, "");
    return;
  }

  const varBanner = document.getElementById('variantFilterBanner');
  if (varBanner) varBanner.style.display = 'none';

  if (isNoContextFilterActive) {
    // 无例句词筛选模式
    const noCtxWords = currentWords.filter(item => isNoContextWord(item));
    filteredWords = noCtxWords;
    const banner = document.getElementById('noContextFilterBanner');
    const bannerText = document.getElementById('noContextFilterText');
    if (banner && bannerText) {
      banner.style.display = 'flex';
      bannerText.innerHTML = `已筛选出 <strong>${noCtxWords.length}</strong> 个缺少语境例句的生词`;
    }
    renderList(noCtxWords, "");
    return;
  }

  const noCtxBanner = document.getElementById('noContextFilterBanner');
  if (noCtxBanner) noCtxBanner.style.display = 'none';

  const searchInput = document.getElementById('searchInput');
  const rawQ = searchInput ? searchInput.value : "";
  const q = normalizeSearchText(rawQ);
  const qBaseForms = q ? getBaseForms(q) : [];

  // 方案 1: 检索状态下为表格容器添加 .is-searching 类名，例句高亮优雅降权
  const viewTableContainer = document.getElementById('viewTableContainer');
  if (viewTableContainer) {
    viewTableContainer.classList.toggle('is-searching', q.length > 0);
  }

  const filtered = currentWords.filter(item => {
    // 文本匹配：支持子串匹配 + 不可见字符清洗 + 词根变体/英美拼写双向匹配（与“添加新词”查重逻辑 100% 对齐）
    const wordText = normalizeSearchText(item.text || item.word || '');
    let matchText = !q || wordText.includes(q);
    if (!matchText && qBaseForms.length > 1) {
      matchText = qBaseForms.some(bf => bf && (wordText === bf || wordText.includes(bf)));
    }
    if (!matchText && q.length >= 3) {
      const itemForms = getBaseForms(wordText);
      matchText = itemForms.some(bf => bf && bf.includes(q));
    }

    // 熟练度多选匹配（Lv.3 熟练掌握同时覆盖新升级的 Lv.4 深度掌握与 Lv.5 已精通）
    let matchSrs = true;
    if (!selectedSrsSet.has('all')) {
      const rawLv = parseInt(item.srsLevel) || 0;
      const bucketLv = rawLv >= 3 ? '3' : rawLv.toString();
      matchSrs = selectedSrsSet.has(bucketLv);
    }

    return matchText && matchSrs;
  });

  filteredWords = filtered;
  renderList(filtered, q);
}

function saveAndRefresh() {
  chrome.storage.local.set({ savedWords: currentWords }, () => {
    doFullSync(false);
    applyFilter();
  });
}

// 模态弹窗管理
const modal = document.getElementById('editModal');
const vocabForm = document.getElementById('vocabForm');
const modalTitle = document.getElementById('modalTitle');
const editIndexInput = document.getElementById('editIndex');
const autoFillStatus = document.getElementById('wordAutoFillStatus');
const modalSubmitBtn = document.getElementById('modalSubmitBtn');

const davModal = document.getElementById('webdavModal');
const davForm = document.getElementById('davForm');

let originalEditingWord = "";

function openAddModal() {
  modalTitle.innerText = "添加新词条";
  if (modalSubmitBtn) modalSubmitBtn.innerText = "保存入库";
  editIndexInput.value = "-1";
  const editUidInput = document.getElementById('editUid');
  if (editUidInput) editUidInput.value = "";
  originalEditingWord = "";
  vocabForm.reset();
  if (autoFillStatus) autoFillStatus.style.display = "none";
  const variantWarn = document.getElementById('wordVariantWarning');
  if (variantWarn) variantWarn.style.display = "none";
  modal.style.display = "flex";
  document.getElementById('inputWord').focus();
}

function openEditModal(idx) {
  modalTitle.innerText = "编辑生词与笔记";
  if (modalSubmitBtn) modalSubmitBtn.innerText = "保存修改";
  editIndexInput.value = idx.toString();
  const item = currentWords[idx];
  if (!item) return;

  const variantWarn = document.getElementById('wordVariantWarning');
  if (variantWarn) variantWarn.style.display = "none";

  const editUidInput = document.getElementById('editUid');
  if (editUidInput) editUidInput.value = item._uid || "";

  originalEditingWord = (item.text || item.word || "").trim();
  document.getElementById('inputWord').value = item.text || item.word || "";
  document.getElementById('inputPhonetic').value = extractPhoneticFromItem(item);
  document.getElementById('inputTrans').value = item.trans || item.definition || "";
  document.getElementById('inputContext').value = item.context || item.sentence || "";
  document.getElementById('inputNotes').value = cleanNotes(item.notes);

  modal.style.display = "flex";
}

function closeModal() {
  modal.style.display = "none";
  activeFlashcardEditIndex = -1;
}

function switchSyncTab(tabName) {
  const tabs = [
    { name: 'gitee', btn: document.getElementById('tabBtnGitee'), panel: document.getElementById('panelGitee') },
    { name: 'webdav', btn: document.getElementById('tabBtnWebdav'), panel: document.getElementById('panelWebdav') },
    { name: 'eudic', btn: document.getElementById('tabBtnEudic'), panel: document.getElementById('panelEudic') }
  ];
  tabs.forEach(t => {
    if (!t.btn || !t.panel) return;
    const isActive = t.name === tabName;
    t.panel.style.display = isActive ? 'block' : 'none';
    if (isActive) {
      t.btn.classList.add('active');
      t.btn.style.background = t.name === 'gitee' ? '#c2410c' : 'var(--claude-terracotta)';
      t.btn.style.color = '#fff';
      t.btn.style.border = 'none';
      t.btn.style.fontWeight = '600';
    } else {
      t.btn.classList.remove('active');
      t.btn.style.background = 'var(--bg-card)';
      t.btn.style.color = 'var(--text-main)';
      t.btn.style.border = '1px solid var(--border-warm)';
      t.btn.style.fontWeight = '500';
    }
  });
}

function openDavModal() {
  chrome.storage.sync.get({ giteeConfig: null, webdavConfig: null, eudicToken: "" }, (r) => {
    if (r.giteeConfig) {
      giteeConfig = r.giteeConfig;
      const urlEl = document.getElementById('giteeRepoUrl');
      if (urlEl) {
        if (giteeConfig.repoUrl) {
          urlEl.value = giteeConfig.repoUrl;
        } else if (giteeConfig.owner && giteeConfig.repo) {
          urlEl.value = `https://gitee.com/${giteeConfig.owner}/${giteeConfig.repo}`;
        }
      }
      if (document.getElementById('giteeToken')) document.getElementById('giteeToken').value = giteeConfig.token || "";
      if (document.getElementById('giteePath')) document.getElementById('giteePath').value = giteeConfig.filePath || "antigravity.json";
      if (document.getElementById('giteeEnable')) document.getElementById('giteeEnable').checked = (giteeConfig.enabled !== false);
    }
    if (r.webdavConfig) {
      webdavConfig = r.webdavConfig;
      if (document.getElementById('davServer')) document.getElementById('davServer').value = webdavConfig.serverUrl || "https://dav.jianguoyun.com/dav/";
      if (document.getElementById('davUsername')) document.getElementById('davUsername').value = webdavConfig.username || "";
      if (document.getElementById('davPassword')) document.getElementById('davPassword').value = webdavConfig.password || "";
      if (document.getElementById('davPath')) document.getElementById('davPath').value = webdavConfig.filePath || "antigravity/antigravity.json";
      if (document.getElementById('davEnable')) document.getElementById('davEnable').checked = !!webdavConfig.enabled;
    }
    const eudicInp = document.getElementById('eudicTokenInput');
    if (eudicInp && r.eudicToken) {
      eudicInp.value = r.eudicToken;
    }
    // 智能默认选项卡：若仅 WebDAV 开启，停留在 WebDAV；否则默认展示推荐的 Gitee
    if (r.webdavConfig && r.webdavConfig.enabled && (!r.giteeConfig || !r.giteeConfig.enabled)) {
      switchSyncTab('webdav');
    } else {
      switchSyncTab('gitee');
    }
  });
  davModal.style.display = "flex";
}

function closeDavModal() {
  davModal.style.display = "none";
}

// ---------------- 主题外观系统 (跟随系统 / 浅色模式 / 黑色模式) ----------------
let currentThemeMode = 'system'; // 'system' | 'light' | 'dark'

function applyThemeMode(mode) {
  currentThemeMode = mode || 'system';
  try {
    localStorage.setItem('antigravity_theme', currentThemeMode);
  } catch (e) {}

  const isDark = currentThemeMode === 'dark' || (currentThemeMode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', currentThemeMode);
  document.documentElement.setAttribute('data-applied-theme', isDark ? 'dark' : 'light');

  document.querySelectorAll('.theme-item').forEach(item => {
    const val = item.getAttribute('data-theme-val');
    const isSelected = val === currentThemeMode;
    item.classList.toggle('selected', isSelected);
    const ck = item.querySelector('.check-mark');
    if (ck) ck.remove();
    if (isSelected) {
      item.insertAdjacentHTML('beforeend', '<span class="check-mark">✓</span>');
    }
  });
}

function initCard3DTilt() {
  // 闪卡卡片保持绝对平稳，不随鼠标移动发生 3D 倾斜或上下位移
  const card = document.getElementById('flashcardBox');
  if (card) {
    card.style.transform = 'none';
  }
}

function initTheme() {
  chrome.storage.sync.get({ themeMode: 'system' }, (res) => {
    applyThemeMode(res.themeMode || 'system');
  });

  // 监听系统深色模式动态切换 (当处于“跟随系统”时实时响应)
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (currentThemeMode === 'system') {
      document.documentElement.setAttribute('data-applied-theme', e.matches ? 'dark' : 'light');
    }
  });

  // 监听其他标签页或弹窗中的主题修改
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.themeMode) {
      applyThemeMode(changes.themeMode.newValue || 'system');
    }
  });

  const btnMoreMenu = document.getElementById('btnMoreMenu');
  const moreDropdownMenu = document.getElementById('moreDropdownMenu');
  if (btnMoreMenu && moreDropdownMenu) {
    btnMoreMenu.onclick = (e) => {
      e.stopPropagation();
      const isOpen = moreDropdownMenu.style.display === 'flex';
      // 关闭其他可能打开的下拉浮层
      const srsMenu = document.getElementById('srsDropdownMenu');
      if (srsMenu) srsMenu.style.display = 'none';
      moreDropdownMenu.style.display = isOpen ? 'none' : 'flex';
    };

    document.addEventListener('click', () => {
      moreDropdownMenu.style.display = 'none';
    });

    moreDropdownMenu.querySelectorAll('.theme-item').forEach(item => {
      item.onclick = (e) => {
        e.stopPropagation();
        const val = item.getAttribute('data-theme-val') || 'system';
        applyThemeMode(val);
        chrome.storage.sync.set({ themeMode: val });
        moreDropdownMenu.style.display = 'none';
      };
    });

    // 触感微音效开关初始化与绑定
    const menuToggleSound = document.getElementById('menuToggleSound');
    const soundMenuIcon = document.getElementById('soundMenuIcon');
    const soundMenuCheck = document.getElementById('soundMenuCheck');

    const updateSoundUI = () => {
      const isEnabled = SoundFx.enabled;
      if (soundMenuIcon) soundMenuIcon.innerText = isEnabled ? '🔊' : '🔇';
      if (soundMenuCheck) soundMenuCheck.style.display = isEnabled ? 'inline' : 'none';
    };

    SoundFx.init();
    updateSoundUI();

    if (menuToggleSound) {
      menuToggleSound.onclick = (e) => {
        e.stopPropagation();
        SoundFx.toggle();
        updateSoundUI();
        if (SoundFx.enabled) {
          SoundFx.playSuccess();
        }
      };
    }

    // 发音口音切换 (美音/英音) 初始化与绑定
    const menuToggleAccent = document.getElementById('menuToggleAccent');
    PronunciationEngine.updateUI();

    if (menuToggleAccent) {
      menuToggleAccent.onclick = (e) => {
        e.stopPropagation();
        const newAccent = PronunciationEngine.toggleAccent();
        if (typeof showToast === 'function') {
          showToast(`已切换为${newAccent === 'uk' ? '英式发音 🇬🇧' : '美式发音 🇺🇸'}`);
        }
        if (typeof SoundFx !== 'undefined' && SoundFx.enabled) {
          SoundFx.playClick();
        }
      };
    }
  }
}

function initNotebookApp() {
  initTheme();
  initCard3DTilt();
  PronunciationEngine.init();

  chrome.storage.sync.get({ giteeConfig: null, webdavConfig: null, eudicToken: '' }, (res) => {
    giteeConfig = res.giteeConfig;
    webdavConfig = res.webdavConfig;
    const hasGitee = giteeConfig && giteeConfig.enabled && giteeConfig.owner && giteeConfig.repo && giteeConfig.token;
    const hasWebDAV = webdavConfig && webdavConfig.enabled;
    const hasEudic = !!(res.eudicToken && res.eudicToken.trim());
    if (hasGitee) {
      updateSyncBadge('connected', 'Gitee已就绪');
      doFullSync(false);
    } else if (hasWebDAV) {
      updateSyncBadge('connected', 'WebDAV已就绪');
      doFullSync(false);
    } else if (hasEudic) {
      updateSyncBadge('connected', '欧路已就绪');
      doFullSync(false);
    }
  });

  // 读取本地生词库并结合墓碑记录执行自愈净化
  chrome.storage.local.get({ savedWords: [], deletedWords: {} }, (res) => {
    const list = res.savedWords || [];
    const delMap = res.deletedWords || {};
    let needSave = false;

    // 滤除在用户删除墓碑表中登记的死词，防止历史遗留脏数据在界面中出现
    const validList = list.filter(item => {
      const k = (item.text || item.word || "").toLowerCase().trim();
      if (k && delMap[k]) {
        needSave = true;
        return false;
      }
      return true;
    });

    currentWords = validList.map(item => {
      item.notes = cleanNotes(item.notes);
      if (item.phonetic) item.phonetic = cleanIPA(item.phonetic);
      if (item.text && item.text !== item.text.toLowerCase()) {
        item.text = item.text.toLowerCase();
        needSave = true;
      }
      if (item.word && item.word !== item.word.toLowerCase()) {
        item.word = item.word.toLowerCase();
        needSave = true;
      }
      if (typeof item.srsLevel === 'undefined') item.srsLevel = 0;
      if (!item._uid) {
        item._uid = 'w_' + (item.date || Date.now()) + '_' + Math.random().toString(36).slice(2, 9);
        needSave = true;
      }
      return item;
    });
    if (needSave) {
      chrome.storage.local.set({ savedWords: currentWords });
    }
    
    applyFilter();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.savedWords) {
      currentWords = changes.savedWords.newValue || [];
      if (!isInternalSrsUpdate && !isInternalWordEdit) {
        if (currentView !== 'flashcard') {
          applyFilter();
        } else {
          syncFlashcardsWithLatestWords(false);
        }
      }
    }
  });

  // 手机端/Web 端核心自愈：前台唤醒、页面聚焦与网络恢复时自动静默核对同步
  function checkAndAutoSyncOnResume(source = 'resume') {
    const now = Date.now();
    const lastAttempt = window.__lastSyncAttemptTime || 0;
    // 距离上次同步超过 8 秒，切回前台或网络重连时自动发起一次静默全量同步
    if (now - lastAttempt > 8000 && !isFullSyncing) {
      console.log(`[AutoSync] 触发前台唤醒/网络重连自动同步 (${source})`);
      doFullSync(false);
    }
  }

  // 1. 监听手机息屏/应用切回前台
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkAndAutoSyncOnResume('visibilitychange');
    }
  });

  // 2. 监听窗口/标签页获得焦点
  window.addEventListener('focus', () => {
    checkAndAutoSyncOnResume('focus');
  });

  // 3. 监听网络断网恢复连接
  window.addEventListener('online', () => {
    console.log('[AutoSync] 检测到网络已恢复连接，立即同步');
    checkAndAutoSyncOnResume('online');
  });

  // 添加新词输入框防抖智能联想与失焦查词补全
  let autoLookupTimeout = null;
  function handleWordInputAutoFill(val) {
    const text = (val || "").trim();
    if (!text || text.length < 2) {
      if (autoFillStatus) autoFillStatus.style.display = 'none';
      return;
    }

    if (autoFillStatus) {
      autoFillStatus.innerText = "✨ 正在智能联想音标与释义...";
      autoFillStatus.style.display = 'inline';
    }

    // 智能词根原型感知检测 (仅在“添加新词条”模式下生效)
    const variantWarn = document.getElementById('wordVariantWarning');
    const variantWarnText = document.getElementById('variantWarningText');
    const btnSwitchToRoot = document.getElementById('btnSwitchToRootEdit');

    if (editIndexInput.value === "-1") {
      const lowerWord = normalizeSearchText(text);
      
      // 1. 优先检测生词库中是否已存在完全相同的生词 (彻底解决新增词条漏查重的问题)
      const exactIdx = currentWords.findIndex(w => normalizeSearchText(w.text || w.word || "") === lowerWord);
      if (exactIdx !== -1) {
        const exactItem = currentWords[exactIdx];
        const srsLv = exactItem.srsLevel !== undefined ? exactItem.srsLevel : 0;
        const lvName = getSrsInfo(srsLv).label;
        if (variantWarn && variantWarnText && btnSwitchToRoot) {
          variantWarnText.innerHTML = `⚠️ 词库中已收录该生词 <strong>「${exactItem.text || exactItem.word}」</strong> (${lvName})`;
          btnSwitchToRoot.innerText = "改为编辑已有词条";
          btnSwitchToRoot.style.background = "#E11D48";
          btnSwitchToRoot.onclick = () => {
            SoundFx.playClick();
            openEditModal(exactIdx);
          };
          variantWarn.style.display = 'block';
        }
        if (autoFillStatus) {
          autoFillStatus.innerText = `⚠️ 已在生词库 (${lvName})`;
          autoFillStatus.style.display = 'inline';
        }
        
        // 自动将已有词条的释义、音标、例句和笔记带出，避免用户重复输入
        const phoneticInp = document.getElementById('inputPhonetic');
        const transInp = document.getElementById('inputTrans');
        const contextInp = document.getElementById('inputContext');
        const notesInp = document.getElementById('inputNotes');
        if (phoneticInp && !phoneticInp.value.trim() && exactItem.phonetic) phoneticInp.value = exactItem.phonetic;
        if (transInp && !transInp.value.trim() && exactItem.trans) transInp.value = exactItem.trans;
        if (contextInp && !contextInp.value.trim() && exactItem.context) contextInp.value = exactItem.context;
        if (notesInp && !notesInp.value.trim() && exactItem.notes) notesInp.value = exactItem.notes;
      } else {
        // 2. 若无完全同名词，检测词根变体/原型 (如输入 deficits，库中已有 deficit)
        const forms = getBaseForms(lowerWord);
        let foundRootItem = null;
        let foundRootIdx = -1;

        for (const f of forms) {
          if (f === lowerWord) continue;
          const idx = currentWords.findIndex(w => (w.text || w.word || "").toLowerCase().trim() === f);
          if (idx !== -1) {
            foundRootItem = currentWords[idx];
            foundRootIdx = idx;
            break;
          }
        }

        if (foundRootItem && variantWarn && variantWarnText && btnSwitchToRoot) {
          const rootWord = foundRootItem.text || foundRootItem.word || "";
          const srsLv = foundRootItem.srsLevel !== undefined ? foundRootItem.srsLevel : 0;
          const lvName = ["生疏待背", "初识阶段", "巩固阶段", "熟练掌握"][srsLv] || `Lv.${srsLv}`;
          variantWarnText.innerHTML = `💡 检测到词库中已存在原型词条 <strong>「${rootWord}」</strong> (${lvName})`;
          btnSwitchToRoot.innerText = "改为编辑已有原型";
          btnSwitchToRoot.style.background = "#D97706";
          btnSwitchToRoot.onclick = () => {
            SoundFx.playClick();
            openEditModal(foundRootIdx);
          };
          variantWarn.style.display = 'block';
        } else if (variantWarn) {
          variantWarn.style.display = 'none';
        }
      }
    } else if (variantWarn) {
      variantWarn.style.display = 'none';
    }

    if (autoFillStatus) {
      autoFillStatus.innerText = "🔍 正在联网查询音标与释义...";
      autoFillStatus.style.display = 'block';
    }

    chrome.runtime.sendMessage({ action: "LOOKUP_WORD", word: text }, (res) => {
      if (!res) {
        if (autoFillStatus) autoFillStatus.style.display = 'none';
        return;
      }
      const phoneticInp = document.getElementById('inputPhonetic');
      const transInp = document.getElementById('inputTrans');
      
      let filledAny = false;
      if (res.phonetic && phoneticInp && (!phoneticInp.value.trim() || editIndexInput.value === "-1")) {
        phoneticInp.value = cleanIPA(res.phonetic);
        filledAny = true;
      }
      if ((res.definition || res.translation) && transInp && (!transInp.value.trim() || editIndexInput.value === "-1")) {
        transInp.value = res.definition || res.translation || "";
        filledAny = true;
      }
      if (autoFillStatus) {
        if (filledAny || res.phonetic || res.definition || res.translation) {
          autoFillStatus.innerText = "✓ 已自动补全音标与释义";
          autoFillStatus.style.display = 'block';
          setTimeout(() => {
            if (autoFillStatus) autoFillStatus.style.display = 'none';
          }, 2200);
        } else {
          autoFillStatus.style.display = 'none';
        }
      }
    });
  }

  const inputWordEl = document.getElementById('inputWord');
  if (inputWordEl) {
    inputWordEl.addEventListener('input', (e) => {
      clearTimeout(autoLookupTimeout);
      autoLookupTimeout = setTimeout(() => {
        handleWordInputAutoFill(e.target.value);
      }, 300);
    });
    inputWordEl.addEventListener('blur', (e) => {
      handleWordInputAutoFill(e.target.value);
    });
  }

  // Tab 切换事件 (笔记本 / 闪卡自测 纯净双模式)
  document.getElementById('tabTableView').onclick = () => {
    SoundFx.playClick();
    viewBeforeSearch = null; // 用户主动点击切换到列表，解除临时搜索回退状态
    switchView('table');
  };
  document.getElementById('tabFlashcardView').onclick = () => {
    SoundFx.playClick();
    viewBeforeSearch = null; // 用户主动点击切换到闪卡，解除临时搜索回退状态
    switchView('flashcard');
  };

  // 闪卡自测事件与移动端滑动手势支持 (Swipe Left/Right & Tap to Flip)
  const fcBoxEl = document.getElementById('flashcardBox');
  if (fcBoxEl) {
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;
    let didSwipe = false;

    fcBoxEl.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
        didSwipe = false;
      }
    }, { passive: true });

    fcBoxEl.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length === 1) {
        const deltaX = e.touches[0].clientX - touchStartX;
        const deltaY = e.touches[0].clientY - touchStartY;
        if (Math.abs(deltaX) > 28 && Math.abs(deltaX) > Math.abs(deltaY) * 1.3) {
          didSwipe = true;
        }
      }
    }, { passive: true });

    fcBoxEl.addEventListener('touchend', (e) => {
      if (e.changedTouches && e.changedTouches.length === 1) {
        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = e.changedTouches[0].clientY - touchStartY;
        const deltaTime = Date.now() - touchStartTime;

        if (Math.abs(deltaX) > 42 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2 && deltaTime < 550) {
          didSwipe = true;
          triggerHaptic(10);
          if (deltaX < 0) {
            // 左滑 -> 下一张卡片 (Next)
            const nextBtn = document.getElementById('btnCardNext');
            if (nextBtn) nextBtn.click();
          } else {
            // 右滑 -> 上一张卡片 (Prev)
            const prevBtn = document.getElementById('btnCardPrev');
            if (prevBtn) prevBtn.click();
          }
        }
      }
    }, { passive: true });

    fcBoxEl.onclick = (e) => {
      if (didSwipe) {
        didSwipe = false;
        return;
      }
      toggleCardReveal();
    };
  }

  // 闪卡实时编辑按钮 (点击打开编辑窗，保存即时重绘当前卡片)
  const btnFcEdit = document.getElementById('btnFcEdit');
  if (btnFcEdit) {
    btnFcEdit.onclick = (e) => {
      e.stopPropagation(); // 绝对阻止卡片翻转
      SoundFx.playClick();
      if (cardList.length === 0) return;
      activeFlashcardEditIndex = cardIndex; // 锁死当前编辑的闪卡卡片下标
      const item = cardList[cardIndex];
      if (!item) return;
      const targetWord = item.text || item.word;
      const realIdx = currentWords.findIndex(w => (w._uid && item._uid && w._uid === item._uid) || (w.date && item.date && w.date === item.date) || ((w.text || w.word || '').toLowerCase().trim() === (targetWord || '').toLowerCase().trim()));
      if (realIdx !== -1) {
        openEditModal(realIdx);
      }
    };
  }
  
  const btnRevealCard = document.getElementById('btnRevealCard');
  if (btnRevealCard) {
    btnRevealCard.onclick = (e) => {
      e.stopPropagation();
      toggleCardReveal();
    };
  }

  document.getElementById('btnCardNext').onclick = (e) => {
    e.stopPropagation();
    SoundFx.playClick();
    nextCard();
  };
  document.getElementById('btnCardPrev').onclick = (e) => {
    e.stopPropagation();
    SoundFx.playClick();
    prevCard();
  };
  document.getElementById('btnCardShuffle').onclick = (e) => {
    e.stopPropagation();
    SoundFx.playClick();
    shuffleCards();
  };
  
  const fcAudioPill = document.getElementById('fcAudioPill');
  if (fcAudioPill) {
    fcAudioPill.onclick = (e) => {
      e.stopPropagation();
      const w = document.getElementById('fcWord').innerText;
      speakWord(w, document.getElementById('fcPhonetic') || fcAudioPill);
    };
  }

  // 闪卡定量自测 Tabs (10 / 20 / 50 / 全部)
  const batchTabs = document.querySelectorAll('.batch-tab');
  batchTabs.forEach(tab => {
    tab.onclick = () => {
      SoundFx.playClick();
      batchTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentBatchSize = tab.getAttribute('data-size');
      updateFlashcardList(true);
    };
  });

  const btnRestartBatch = document.getElementById('btnRestartBatch');
  if (btnRestartBatch) {
    btnRestartBatch.onclick = () => {
      SoundFx.playClick();
      updateFlashcardList(true);
    };
  }

  const btnBackToTable = document.getElementById('btnBackToTable');
  if (btnBackToTable) {
    btnBackToTable.onclick = () => {
      SoundFx.playClick();
      switchView('table');
    };
  }

  // 摸鱼模式触发入口与退出按钮绑定
  const btnEnterStealth = document.getElementById('btnEnterStealth');
  if (btnEnterStealth) {
    btnEnterStealth.onclick = (e) => {
      e.stopPropagation();
      enterStealthMode();
    };
  }
  const stealthCloseBtn = document.getElementById('stealthCloseBtn');
  if (stealthCloseBtn) stealthCloseBtn.onclick = exitStealthMode;
  const stealthExitHint = document.getElementById('stealthExitHint');
  if (stealthExitHint) stealthExitHint.onclick = exitStealthMode;
  const stealthExitTrigger = document.getElementById('stealthExitTrigger');
  if (stealthExitTrigger) stealthExitTrigger.onclick = exitStealthMode;

  // 摸鱼模式子视图切换 (代码模式 vs 邮件模式)
  const btnStealthCodeMode = document.getElementById('btnStealthCodeMode');
  if (btnStealthCodeMode) {
    btnStealthCodeMode.onclick = (e) => {
      e.stopPropagation();
      switchStealthSubMode('code');
    };
  }
  const btnStealthMailMode = document.getElementById('btnStealthMailMode');
  if (btnStealthMailMode) {
    btnStealthMailMode.onclick = (e) => {
      e.stopPropagation();
      switchStealthSubMode('mail');
    };
  }

  // 摸鱼邮件模式内操作与反馈按钮绑定
  const mailFoldTrigger = document.getElementById('mailFoldTrigger');
  if (mailFoldTrigger) {
    mailFoldTrigger.onclick = (e) => {
      e.stopPropagation();
      toggleCardReveal();
    };
  }
  const mailActiveItem = document.getElementById('mailCardActiveItem');
  if (mailActiveItem) {
    mailActiveItem.onclick = (e) => {
      e.stopPropagation();
      toggleCardReveal();
    };
  }

  const btnMailSrs0 = document.getElementById('btnMailSrs0');
  if (btnMailSrs0) {
    btnMailSrs0.onclick = (e) => {
      e.stopPropagation();
      handleSRSFeedback(1);
      showStealthToast('[Mail Review: REJECTED (生疏)]');
    };
  }
  const btnMailSrs1 = document.getElementById('btnMailSrs1');
  if (btnMailSrs1) {
    btnMailSrs1.onclick = (e) => {
      e.stopPropagation();
      handleSRSFeedback(2);
      showStealthToast('[Mail Review: PENDING (模糊)]');
    };
  }
  const btnMailSrs3 = document.getElementById('btnMailSrs3');
  if (btnMailSrs3) {
    btnMailSrs3.onclick = (e) => {
      e.stopPropagation();
      handleSRSFeedback(3);
      showStealthToast('[Mail Review: APPROVED (熟练)]');
    };
  }

  const btnMailPrev = document.getElementById('btnMailPrev');
  if (btnMailPrev) {
    btnMailPrev.onclick = (e) => {
      e.stopPropagation();
      prevCard();
    };
  }
  const btnMailNext = document.getElementById('btnMailNext');
  if (btnMailNext) {
    btnMailNext.onclick = (e) => {
      e.stopPropagation();
      nextCard();
    };
  }

  const btnMailReply = document.getElementById('btnMailReply');
  if (btnMailReply) {
    btnMailReply.onclick = (e) => {
      e.stopPropagation();
      showStealthToast('[Mail System: Draft reply generated]');
    };
  }
  const btnMailForward = document.getElementById('btnMailForward');
  if (btnMailForward) {
    btnMailForward.onclick = (e) => {
      e.stopPropagation();
      showStealthToast('[Mail System: Forward window opened]');
    };
  }
  const btnMailArchive = document.getElementById('btnMailArchive');
  if (btnMailArchive) {
    btnMailArchive.onclick = (e) => {
      e.stopPropagation();
      showStealthToast('[Mail System: Archived to team box]');
      nextCard();
    };
  }

  // 艾宾浩斯自测反馈按键点击
  document.getElementById('btnSrsAgain').onclick = (e) => {
    e.stopPropagation();
    handleSRSFeedback(1);
  };
  document.getElementById('btnSrsHard').onclick = (e) => {
    e.stopPropagation();
    handleSRSFeedback(2);
  };
  document.getElementById('btnSrsGood').onclick = (e) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || (rect.left + rect.width / 2);
    const y = e.clientY || (rect.top + rect.height / 2);
    createSparkleBurst(x, y);
    handleSRSFeedback(3);
  };

  // 全局键盘快捷键 (支持常规与摸鱼双模式全键盘操作)
  document.addEventListener('keydown', (e) => {
    if (modal.style.display === 'flex' || davModal.style.display === 'flex') return;

    // 摸鱼模式极速老板键 (按 Esc 瞬间退出隐藏)
    if (e.code === 'Escape' && isStealthMode) {
      e.preventDefault();
      exitStealthMode();
      return;
    }

    // Alt + M 快捷键快速切换摸鱼模式
    if (e.altKey && e.code === 'KeyM') {
      e.preventDefault();
      if (isStealthMode) {
        exitStealthMode();
      } else {
        enterStealthMode();
      }
      return;
    }

    if (document.activeElement === document.getElementById('searchInput')) return;

    // 摸鱼模式专属键盘操作 (极度逼真无痕体验)
    if (isStealthMode) {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        toggleCardReveal();
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        e.preventDefault();
        handleSRSFeedback(1);
        showStealthToast(stealthSubMode === 'mail' ? '[Mail Review: REJECTED (生疏)]' : '[Git Commit: Memory REJECT (0)]');
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        e.preventDefault();
        handleSRSFeedback(2);
        showStealthToast(stealthSubMode === 'mail' ? '[Mail Review: PENDING (模糊)]' : '[Git Commit: Memory PENDING (1)]');
      } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
        e.preventDefault();
        handleSRSFeedback(3);
        showStealthToast(stealthSubMode === 'mail' ? '[Mail Review: APPROVED (熟练)]' : '[Git Commit: Memory RESOLVED (3)]');
      } else if (e.code === 'ArrowRight' || e.code === 'ArrowDown' || e.code === 'KeyD' || e.code === 'KeyJ') {
        e.preventDefault();
        nextCard();
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp' || e.code === 'KeyA' || e.code === 'KeyK') {
        e.preventDefault();
        prevCard();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        if (cardList[cardIndex]) {
          speakWord(cardList[cardIndex].text || cardList[cardIndex].word, document.getElementById('fcPhonetic'));
        }
      }
      return;
    }

    if (currentView === 'flashcard') {
      if (e.code === 'Space') {
        e.preventDefault();
        toggleCardReveal();
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        e.preventDefault();
        if (!cardRevealed) toggleCardReveal();
        handleSRSFeedback(1);
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        e.preventDefault();
        if (!cardRevealed) toggleCardReveal();
        handleSRSFeedback(2);
      } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
        e.preventDefault();
        if (!cardRevealed) toggleCardReveal();
        const goodBtn = document.getElementById('btnSrsGood');
        if (goodBtn) {
          const rect = goodBtn.getBoundingClientRect();
          createSparkleBurst(rect.left + rect.width / 2, rect.top + rect.height / 2);
        }
        handleSRSFeedback(3);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        nextCard();
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        prevCard();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        const w = document.getElementById('fcWord').innerText;
        speakWord(w, document.getElementById('fcPhonetic'));
      }
    }
  });

  // 闪卡纯净音标点击朗读
  const fcPhoneticEl = document.getElementById('fcPhonetic');
  if (fcPhoneticEl) {
    fcPhoneticEl.onclick = (e) => {
      e.stopPropagation();
      const w = document.getElementById('fcWord').innerText;
      speakWord(w, fcPhoneticEl);
    };
  }

  // 状态胶囊点击：点击图标立即触发手动刷新，点击胶囊文本打开设置面板
  const btnSyncStatus = document.getElementById('btnSyncStatus');
  const syncDotEl = document.getElementById('syncDot');

  if (syncDotEl) {
    syncDotEl.onclick = (e) => {
      e.stopPropagation();
      triggerHaptic(12);
      syncDotEl.classList.add('rotating');
      doWebDAVSync(true).finally(() => {
        syncDotEl.classList.remove('rotating');
      });
    };
  }

  if (btnSyncStatus) {
    btnSyncStatus.onclick = openDavModal;
  }
  document.getElementById('davModalClose').onclick = closeDavModal;

  // 欧路词典 (Eudic) 一键拉取合并
  const btnEudicSync = document.getElementById('btnEudicSync');
  if (btnEudicSync) {
    btnEudicSync.onclick = async (e) => {
      e.preventDefault();
      const token = (document.getElementById('eudicTokenInput') ? document.getElementById('eudicTokenInput').value : "").trim();
      if (!token) {
        alert("请先填写欧路词典授权 Token（可点击右上角「👉 获取授权 Token」在欧路开放平台一键生成）。");
        return;
      }

      const statusEl = document.getElementById('eudicSyncStatus');
      btnEudicSync.disabled = true;
      btnEudicSync.innerText = "⏳ 正在拉取欧路生词...";
      if (statusEl) statusEl.innerText = "正在连接欧路 OpenAPI...";

      try {
        chrome.storage.sync.set({ eudicToken: token });

        const engine = new EudicSyncEngine(token);
        if (statusEl) statusEl.innerText = "正在验证授权并扫描全部分类生词本...";
        const eudicWords = await engine.fetchAllCategoriesAndWords();

        if (statusEl) statusEl.innerText = `已拉取 ${eudicWords.length} 词，正在比对合并...`;
        const localDelRes = await new Promise(r => chrome.storage.local.get({ deletedWords: {} }, r));
        const delMap = localDelRes.deletedWords || {};
        const { mergedList, newAddedCount, totalEudicScanned, deletionsMap } = engine.mergeEudicWords(currentWords, eudicWords, delMap);

        currentWords = mergedList;
        chrome.storage.local.set({ savedWords: currentWords, deletedWords: deletionsMap || delMap }, () => {
          applyFilter();
          updateStats();
          doWebDAVSync(false);
          alert(`🎉 欧路词典同步成功！\n\n• 扫描欧路生词: ${totalEudicScanned} 个\n• 成功新增入库: ${newAddedCount} 个未收录单词\n• 当前生词库总量: ${currentWords.length} 个\n\n新数据已自动同步至坚果云多端漫游！`);
          if (statusEl) statusEl.innerText = `已同步: 新增 ${newAddedCount} 词 (总计: ${currentWords.length})`;
        });
      } catch (err) {
        alert(`❌ 欧路词典同步失败: ${err.message}`);
        if (statusEl) statusEl.innerText = `同步失败: ${err.message}`;
      } finally {
        btnEudicSync.disabled = false;
        btnEudicSync.innerText = "📥 立即从欧路词典拉取合并";
      }
    };
  }

  // Gitee 码云与多同步源选项卡交互绑定
  const tabBtnGitee = document.getElementById('tabBtnGitee');
  const tabBtnWebdav = document.getElementById('tabBtnWebdav');
  const tabBtnEudic = document.getElementById('tabBtnEudic');
  if (tabBtnGitee) tabBtnGitee.onclick = () => switchSyncTab('gitee');
  if (tabBtnWebdav) tabBtnWebdav.onclick = () => switchSyncTab('webdav');
  if (tabBtnEudic) tabBtnEudic.onclick = () => switchSyncTab('eudic');

  // 智能解析仓库网址（如用户直接粘贴 https://gitee.com/freshwater-sea/english 自动拆分空间与仓库名）
  function parseGiteeRepoUrl(input) {
    if (!input || typeof input !== 'string') return null;
    let str = input.trim();
    str = str.replace(/\.git$/i, '').replace(/\/+$/, '');

    // 匹配 SSH: git@gitee.com:owner/repo
    let m = str.match(/gitee\.com:([^\/\s]+)\/([^\/\s]+)/i);
    if (!m) {
      // 匹配 HTTP(S): https://gitee.com/owner/repo
      m = str.match(/gitee\.com\/([^\/\s]+)\/([^\/\s]+)/i);
    }
    if (!m) {
      // 匹配直接的 owner/repo 格式
      m = str.match(/^([a-zA-Z0-9_\-\.]+)\/([a-zA-Z0-9_\-\.]+)$/);
    }

    if (m && m[1] && m[2]) {
      return { owner: m[1].trim(), repo: m[2].trim() };
    }
    return null;
  }

  function getGiteeConfigFromForm() {
    const rawUrl = (document.getElementById('giteeRepoUrl')?.value || '').trim();
    const token = (document.getElementById('giteeToken')?.value || '').trim();
    const filePath = (document.getElementById('giteePath')?.value || 'antigravity.json').trim();
    const enabled = document.getElementById('giteeEnable')?.checked ?? true;

    if (!rawUrl) {
      alert("请填写 Gitee 仓库网址！\n例如：https://gitee.com/freshwater-sea/english");
      return null;
    }
    const parsed = parseGiteeRepoUrl(rawUrl);
    if (!parsed) {
      alert("请输入有效的 Gitee 仓库网址或空间/仓库路径！\n例如：https://gitee.com/freshwater-sea/english");
      return null;
    }
    if (!token) {
      alert("请填写 Gitee 私人令牌 (Token)！");
      return null;
    }

    return {
      repoUrl: rawUrl.startsWith('http') ? rawUrl : `https://gitee.com/${parsed.owner}/${parsed.repo}`,
      owner: parsed.owner,
      repo: parsed.repo,
      token: token,
      filePath: filePath,
      enabled: enabled
    };
  }

  const giteeTestBtn = document.getElementById('giteeTestBtn');
  if (giteeTestBtn) {
    giteeTestBtn.onclick = () => {
      const cfg = getGiteeConfigFromForm();
      if (!cfg) return;
      giteeConfig = cfg;
      chrome.storage.sync.set({ giteeConfig: cfg }, () => {
        doFullSync(true);
      });
    };
  }

  const giteeForm = document.getElementById('giteeForm');
  if (giteeForm) {
    giteeForm.onsubmit = (e) => {
      e.preventDefault();
      const cfg = getGiteeConfigFromForm();
      if (!cfg) return;
      giteeConfig = cfg;
      chrome.storage.sync.set({ giteeConfig: cfg }, () => {
        closeDavModal();
        doFullSync(true);
      });
    };
  }

  document.getElementById('davTestBtn').onclick = () => {
    const cfg = {
      serverUrl: document.getElementById('davServer').value.trim(),
      username: document.getElementById('davUsername').value.trim(),
      password: document.getElementById('davPassword').value.trim(),
      filePath: document.getElementById('davPath').value.trim(),
      enabled: document.getElementById('davEnable').checked
    };
    webdavConfig = cfg;
    chrome.storage.sync.set({ webdavConfig: cfg }, () => {
      doWebDAVSync(true);
    });
  };

  davForm.onsubmit = (e) => {
    e.preventDefault();
    const cfg = {
      serverUrl: document.getElementById('davServer').value.trim(),
      username: document.getElementById('davUsername').value.trim(),
      password: document.getElementById('davPassword').value.trim(),
      filePath: document.getElementById('davPath').value.trim(),
      enabled: document.getElementById('davEnable').checked
    };
    webdavConfig = cfg;
    chrome.storage.sync.set({ webdavConfig: cfg }, () => {
      closeDavModal();
      doWebDAVSync(true);
    });
  };

  document.getElementById('modalClose').onclick = closeModal;
  document.getElementById('modalCancel').onclick = closeModal;
  document.getElementById('btnAddWord').onclick = openAddModal;

  vocabForm.onsubmit = (e) => {
    e.preventDefault();
    try {
      let idx = parseInt(editIndexInput.value);
      const editUidEl = document.getElementById('editUid');
      const editUid = editUidEl ? editUidEl.value : "";
      if (editUid && idx >= 0) {
        const foundIdx = currentWords.findIndex(w => w._uid === editUid);
        if (foundIdx !== -1) {
          idx = foundIdx;
        }
      }

      const word = document.getElementById('inputWord').value.trim().toLowerCase();
      const phonetic = document.getElementById('inputPhonetic').value.trim();
      const trans = document.getElementById('inputTrans').value.trim();
      const context = document.getElementById('inputContext').value.trim();
      const notes = document.getElementById('inputNotes').value.trim();
      const existingItem = (idx >= 0 && currentWords[idx]) ? currentWords[idx] : null;

      if (!word) {
        alert('请输入单词或短语');
        return;
      }
      if (!trans) {
        alert('请输入释义');
        return;
      }

      if (idx === -1) {
        const cleanWord = word.toLowerCase().trim();

        // 1. 完全同名词查重拦截：生词库中已存在该词条时，弹出明确确认，绝不静默覆盖洗掉复习进度
        const exactIdx = currentWords.findIndex(w => (w.text || w.word || "").toLowerCase().trim() === cleanWord);
        if (exactIdx !== -1) {
          const exactItem = currentWords[exactIdx];
          const srsLv = exactItem.srsLevel !== undefined ? exactItem.srsLevel : 0;
          const lvName = ["生疏待背", "初识阶段", "巩固阶段", "熟练掌握"][srsLv] || `Lv.${srsLv}`;
          const shouldMerge = confirm(
            `💡 词库查重提醒：\n\n` +
            `生词库中已收录该单词「${exactItem.text || exactItem.word}」！\n` +
            `• 当前阶段：${lvName} (已复习 ${exactItem.srsReviews || 0} 次)\n` +
            `• 原有释义：${exactItem.trans || '暂无'}\n\n` +
            `点击【确定】：保留原有学习进度与时间，将本次录入的释义、例句与笔记合并更新到该词条；\n` +
            `点击【取消】：返回重新修改单词。`
          );

          if (!shouldMerge) {
            return;
          }

          if (trans) exactItem.trans = trans;
          if (phonetic) exactItem.phonetic = cleanIPA(phonetic);
          if (context) {
            if (!exactItem.context) {
              exactItem.context = context;
            } else if (!exactItem.context.includes(context)) {
              exactItem.context = exactItem.context + "\n" + context;
            }
          }
          if (notes) {
            if (!exactItem.notes) {
              exactItem.notes = notes;
            } else if (!exactItem.notes.includes(notes)) {
              exactItem.notes = exactItem.notes + "；" + notes;
            }
          }
          exactItem.updatedAt = Date.now();

          chrome.storage.local.get({ deletedWords: {} }, (rDel) => {
            const delMap = Object.assign({}, rDel.deletedWords || {});
            if (delMap[cleanWord]) {
              delete delMap[cleanWord];
            }
            chrome.storage.local.set({ savedWords: currentWords, deletedWords: delMap }, () => {
              closeModal();
              saveAndRefresh();
              doWebDAVSync(false);
              try {
                if (SoundFx && typeof SoundFx.playSuccess === 'function') SoundFx.playSuccess();
                if (typeof showToast === 'function') {
                  showToast(`✨ 已成功将内容合并更新至已有词条「${exactItem.text || exactItem.word}」！`, 'success');
                }
              } catch (tErr) {
                console.warn(tErr);
              }
            });
          });
          return;
        }

        // 2. 词根原型查重：检测词库中是否已收录其原型 (如输入 deficits，库中已有 deficit)
        const forms = getBaseForms(cleanWord);
        let rootIdx = -1;
        
        for (const f of forms) {
          if (f === cleanWord) continue;
          const found = currentWords.findIndex(w => (w.text || w.word || "").toLowerCase().trim() === f);
          if (found !== -1) {
            rootIdx = found;
            break;
          }
        }

        if (rootIdx !== -1) {
          const rootItem = currentWords[rootIdx];
          const rootWord = rootItem.text || rootItem.word || forms[1];
          const shouldMerge = confirm(
            `💡 智能词根归一提醒：\n\n` +
            `词库中已收录该词的原型「${rootWord}」！\n\n` +
            `点击【确定】：将本次录入的例句、笔记与释义自动融合更新到原型「${rootWord}」中（推荐，避免重复冗余）；\n` +
            `点击【取消】：仍将「${word}」作为独立条目录入。`
          );

          if (shouldMerge) {
            // 将新例句与笔记融合进原型词条
            if (context) {
              rootItem.context = rootItem.context ? (rootItem.context + "\n" + context) : context;
            }
            if (notes) {
              rootItem.notes = rootItem.notes ? (rootItem.notes + "；" + notes) : notes;
            }
            if (!rootItem.trans && trans) {
              rootItem.trans = trans;
            }
            if (!rootItem.phonetic && phonetic) {
              rootItem.phonetic = cleanIPA(phonetic);
            }
            rootItem.updatedAt = Date.now();

            closeModal();
            saveAndRefresh();
            try {
              if (SoundFx && typeof SoundFx.playSuccess === 'function') SoundFx.playSuccess();
              if (typeof showToast === 'function') {
                showToast(`✨ 已成功将内容智能融合更新至原型「${rootWord}」！`, 'success');
              }
            } catch (toastErr) {
              console.warn("Toast notice suppressed:", toastErr);
            }
            return;
          }
        }

        // 手动添加独立新词条：计算全库最高时间戳，确保新加入的词必定排在最顶端（第 1 位）
        const maxExistingDate = currentWords.reduce((max, w) => {
          const t = typeof w.date === 'number' ? w.date : (w.date ? new Date(w.date).getTime() : 0);
          return Math.max(max, t);
        }, 0);
        const newDate = Math.max(Date.now(), maxExistingDate + 1);

        const newItem = {
          text: word,
          trans: trans,
          phonetic: cleanIPA(phonetic),
          context: context,
          title: "手动录入",
          url: "",
          date: newDate,
          updatedAt: Date.now(),
          notes: notes,
          srsLevel: 0,
          srsNextReview: 0,
          srsReviews: 0,
          _uid: 'w_' + newDate + '_' + Math.random().toString(36).slice(2, 9)
        };

        // 若库中已存在同名单词，先完全清理旧记录再置顶更新 (防止重复条目堆积)
        chrome.storage.local.get({ deletedWords: {} }, (rDel) => {
          const delMap = Object.assign({}, rDel.deletedWords || {});
          if (delMap[cleanWord]) {
            delete delMap[cleanWord]; // 重新收录时移除历史删除标记
          }
          currentWords = currentWords.filter(w => (w.text || w.word || "").toLowerCase().trim() !== cleanWord);
          currentWords.unshift(newItem);
          chrome.storage.local.set({ savedWords: currentWords, deletedWords: delMap }, () => {
            closeModal();
            saveAndRefresh();
            try {
              if (typeof showToast === 'function') {
                showToast(`✨ 生词「${word}」已成功收录入库！`, 'success');
              }
            } catch (tErr) {
              console.warn(tErr);
            }
          });
        });
      } else {
        // 2. 编辑修改已有单词（即便修改了单词本体拼写，如 halted 改为 halt）：原地更新原词条，严格保留原有 date 创建时间，顺序绝对不变
        const oldWordText = originalEditingWord || (existingItem ? (existingItem.text || existingItem.word) : "");
        const isWordRenamed = oldWordText && oldWordText.toLowerCase().trim() !== word.toLowerCase().trim();

        const originalDate = existingItem ? (existingItem.date || Date.now()) : Date.now();
        const originalUid = existingItem ? existingItem._uid : (editUid || ('w_' + originalDate + '_' + Math.random().toString(36).slice(2, 9)));
        // 严格单调递增 updatedAt（即便另一台设备时钟略超前，用户显式保存也必定胜出，绝不被旧云端覆盖回滚）
        const prevTs = Math.max(
          typeof existingItem?.updatedAt === 'number' ? existingItem.updatedAt : 0,
          typeof originalDate === 'number' ? originalDate : (originalDate ? new Date(originalDate).getTime() || 0 : 0)
        );
        const strictlyNewerTs = Math.max(Date.now(), prevTs + 1000);
        const updatedItem = Object.assign({}, existingItem || {}, {
          text: word,
          trans: trans,
          phonetic: cleanIPA(phonetic),
          context: context,
          title: existingItem ? (existingItem.title || "") : "",
          url: existingItem ? (existingItem.url || "") : "",
          date: originalDate, // 核心：保持原创建时间戳，牢牢锁定在原有位置！
          updatedAt: strictlyNewerTs,
          notes: notes,
          srsLevel: existingItem ? (existingItem.srsLevel || 0) : 0,
          srsNextReview: existingItem ? (existingItem.srsNextReview || 0) : 0,
          srsReviews: existingItem ? (existingItem.srsReviews || 0) : 0,
          _uid: originalUid
        });

        currentWords[idx] = updatedItem;

        // 闪卡场景防御性锁定：锁定当前卡片下标并原地更新卡片数据
        const lockedCardIdx = (activeFlashcardEditIndex >= 0 && activeFlashcardEditIndex < cardList.length)
          ? activeFlashcardEditIndex
          : cardIndex;

        closeModal();

        // 仅在闪卡界面下编辑当前卡片时，即时热更新当前卡片并保持展示与翻转状态
        if (currentView === 'flashcard' && cardList.length > 0 && lockedCardIdx >= 0 && lockedCardIdx < cardList.length) {
          cardList[lockedCardIdx] = Object.assign({}, cardList[lockedCardIdx], updatedItem);
          cardIndex = lockedCardIdx; // 锁死下标，绝不跳题
          if (isStealthMode) {
            renderStealthCard();
          } else {
            renderFlashcard(true); // 保持翻转与答案状态
          }
        }

        // 屏蔽由当前编辑保存触发的 storage.onChanged 扰动
        isInternalWordEdit = true;

        if (isWordRenamed) {
          // 单词本体被重命名：
          const cleanOld = (oldWordText || "").toLowerCase().trim();
          const cleanNew = (word || "").toLowerCase().trim();
          chrome.storage.local.get({ deletedWords: {} }, (rDel) => {
            const delMap = Object.assign({}, rDel.deletedWords || {});
            if (cleanOld) delMap[cleanOld] = Date.now();
            if (cleanNew && delMap[cleanNew]) delete delMap[cleanNew]; // 确保新重命名的单词绝不被历史墓碑误杀

            chrome.storage.local.set({ savedWords: currentWords, deletedWords: delMap }, () => {
              setTimeout(() => { isInternalWordEdit = false; }, 300);
              // 关键：立即执行权威多端同步 (Gitee 与 WebDAV 均双向合并并上报墓碑)
              doFullSync(false);

              // 同步向欧路词典发送删除旧词指令
              chrome.storage.sync.get({ eudicToken: '' }, (r) => {
                if (r.eudicToken && cleanOld) {
                  const engine = new EudicSyncEngine(r.eudicToken);
                  engine.deleteWord(cleanOld).catch(e => console.warn(e));
                }
              });

              applyFilter();
              updateStats();
              try {
                if (typeof showToast === 'function') {
                  showToast(`✨ 已成功将「${oldWordText}」修改为「${word}」`, 'success');
                }
              } catch (tErr) {
                console.warn(tErr);
              }
            });
          });
        } else {
          chrome.storage.local.set({ savedWords: currentWords }, () => {
            setTimeout(() => { isInternalWordEdit = false; }, 300);
            doFullSync(false);
            applyFilter();
          });
          try {
            if (typeof showToast === 'function') {
              showToast(`✨ 词条「${word}」修改已保存！`, 'success');
            }
          } catch (tErr) {
            console.warn(tErr);
          }
        }
      }
    } catch (err) {
      console.error('保存词条失败:', err);
      if (err && err.message && (err.message.includes('showToast') || err.message.includes('Toast'))) {
        console.warn('Toast display suppressed error:', err);
      } else {
        alert('保存词条失败: ' + (err && err.message ? err.message : String(err)));
      }
    }
  };

  const exportBtn = document.getElementById('menuExportJson') || document.getElementById('btnExportJson');
  if (exportBtn) {
    exportBtn.onclick = (e) => {
      if (e) e.stopPropagation();
      const moreMenu = document.getElementById('moreDropdownMenu');
      if (moreMenu) moreMenu.style.display = 'none';
      const blob = new Blob([JSON.stringify(getStandardJsonList(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'antigravity.json';
      a.click();
      URL.revokeObjectURL(url);
    };
  }

  // 📱 PWA 添加到手机主屏幕引导与原生安装触发
  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  const installPwaBtn = document.getElementById('menuInstallPwa');
  if (installPwaBtn) {
    installPwaBtn.onclick = async (e) => {
      if (e) e.stopPropagation();
      const moreMenu = document.getElementById('moreDropdownMenu');
      if (moreMenu) moreMenu.style.display = 'none';

      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          showToast('🎉 已成功将 Antigravity 添加到主屏幕！', 'success');
        }
        deferredInstallPrompt = null;
      } else {
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
        if (isIOS) {
          showToast('📱 iOS 全屏使用指引：\n点击 Safari 底部的「分享」图标 ➔ 向上滑动选择「添加到主屏幕」即可！', 'info', 4500);
        } else {
          showToast('📱 手机全屏使用指引：\n点击浏览器右上角「⋮」菜单 ➔ 选择「添加到主屏幕」或「安装应用」即可！', 'info', 4000);
        }
      }
    };
  }

  // 🔍 词根变体检索菜单项与合并处理
  const menuFindVariants = document.getElementById('menuFindVariants');
  if (menuFindVariants) {
    menuFindVariants.onclick = (e) => {
      if (e) e.stopPropagation();
      const moreMenu = document.getElementById('moreDropdownMenu');
      if (moreMenu) moreMenu.style.display = 'none';

      const clusters = findWordVariantClusters(currentWords);
      if (!clusters || clusters.length === 0) {
        showToast('🎉 词库检查完毕：未发现任何词根重复变体，词库极其纯净！');
        return;
      }

      // 切换至列表视图
      if (currentView === 'flashcard') {
        switchView('table');
      }

      isVariantFilterActive = true;
      applyFilter();
    };
  }

  // 退出词根变体筛选
  const btnCloseVariantFilter = document.getElementById('btnCloseVariantFilter');
  if (btnCloseVariantFilter) {
    btnCloseVariantFilter.onclick = (e) => {
      if (e) e.stopPropagation();
      SoundFx.playClick();
      exitVariantFilterMode();
    };
  }

  // 一键合并所有词根变体到原型
  const btnMergeAllVariants = document.getElementById('btnMergeAllVariants');
  if (btnMergeAllVariants) {
    btnMergeAllVariants.onclick = (e) => {
      if (e) e.stopPropagation();
      SoundFx.playClick();

      const clusters = findWordVariantClusters(currentWords);
      if (!clusters || clusters.length === 0) {
        showToast('未发现需要合并的变体');
        exitVariantFilterMode();
        return;
      }

      const totalItems = clusters.reduce((acc, c) => acc + c.length, 0);
      const msg = `确定将检索到的 ${clusters.length} 组（共 ${totalItems} 词）词根变体智能合并到原型中吗？\n\n` +
        `• 原型词将完整保留并智能吸收变体中更丰富的例句语境与笔记\n` +
        `• 艾宾浩斯熟练度将保留群组中的最高级别\n` +
        `• 冗余变体词将被清理并自动同步至本地与云端`;

      if (!confirm(msg)) return;

      // 执行智能合并
      const uidsToRemove = new Set();
      let mergedCount = 0;

      clusters.forEach(cluster => {
        // cluster[0] 为排序后的原型词
        const baseItem = cluster[0];
        const baseWord = (baseItem.text || baseItem.word || "").toLowerCase();

        // 收集群组中所有例句与笔记
        const contexts = cluster.map(c => (c.context || "").trim()).filter(Boolean);
        const notes = cluster.map(c => (c.notes || "").trim()).filter(Boolean);
        const maxSrs = Math.max(...cluster.map(c => parseInt(c.srsLevel) || 0));

        // 如果原型的 context 为空或变体有更长的非空 context，优先选用
        if (contexts.length > 0) {
          // 挑选一个包含关键词的最完整例句
          const bestContext = contexts.find(c => c.toLowerCase().includes(baseWord)) || contexts[0];
          baseItem.context = bestContext;
        }

        // 合并笔记（去重）
        if (notes.length > 0) {
          const uniqueNotes = [...new Set(notes)];
          baseItem.notes = uniqueNotes.join("；");
        }

        baseItem.srsLevel = maxSrs;

        // 其余变体标记为待移除
        const wordsToDelete = [];
        for (let i = 1; i < cluster.length; i++) {
          const v = cluster[i];
          const uid = v._uid || `${v.text || v.word}_${v.dateAdded}`;
          uidsToRemove.add(uid);
          const wName = (v.text || v.word || "").toLowerCase().trim();
          if (wName) wordsToDelete.push(wName);
          mergedCount++;
        }
      });

      // 从 currentWords 中滤除冗余变体
      currentWords = currentWords.filter(item => {
        const uid = item._uid || `${item.text || item.word}_${item.dateAdded}`;
        return !uidsToRemove.has(uid);
      });

      // 保存删除墓碑并权威覆盖坚果云端，确保其他电脑绝对不再复活旧变体
      chrome.storage.local.get({ deletedWords: {} }, (res) => {
        const delMap = Object.assign({}, res.deletedWords || {});
        const now = Date.now();
        wordsToDelete.forEach(w => { delMap[w] = now; });

        chrome.storage.local.set({ savedWords: currentWords, deletedWords: delMap }, () => {
          doWebDAVOverwrite(); // 关键：权威覆盖坚果云并同步上传删除墓碑

          // 关键：同时从欧路生词本中同步彻底抹除这些冗余变体
          chrome.storage.sync.get({ eudicToken: '' }, (r) => {
            if (r.eudicToken) {
              const engine = new EudicSyncEngine(r.eudicToken);
              wordsToDelete.forEach(w => engine.deleteWord(w).catch(() => {}));
            }
          });

          exitVariantFilterMode();
          applyFilter();
          updateStats();
          SoundFx.playSuccess();
          showToast(`✨ 成功合并 ${clusters.length} 组词根变体，清理了 ${mergedCount} 个冗余词！`, 'success');
        });
      });
    };
  }

  // 📚 无例句生词筛选处理函数 (快速筛选出所有缺少真实语境例句的单词)
  function triggerNoContextFilter() {
    const noCtxWords = currentWords.filter(item => isNoContextWord(item));
    if (!noCtxWords || noCtxWords.length === 0) {
      showToast('🎉 词库检查完毕：所有生词均拥有完整真实语境例句！');
      return;
    }

    if (currentView === 'flashcard') {
      switchView('table');
    }

    isVariantFilterActive = false;
    isNoContextFilterActive = true;
    applyFilter();
  }

  // 1. 右上角「⋯」菜单中的「筛选无例句单词」项
  const menuFindNoContext = document.getElementById('menuFindNoContext') || document.getElementById('menuFindEudicNoContext');
  if (menuFindNoContext) {
    menuFindNoContext.onclick = (e) => {
      if (e) e.stopPropagation();
      const moreMenu = document.getElementById('moreDropdownMenu');
      if (moreMenu) moreMenu.style.display = 'none';
      triggerNoContextFilter();
    };
  }

  // 2. 坚果云与欧路同步设置弹窗中的「筛选无例句单词」按钮
  const btnFilterNoContext = document.getElementById('btnFilterNoContext') || document.getElementById('btnFilterEudicNoContext');
  if (btnFilterNoContext) {
    btnFilterNoContext.onclick = (e) => {
      if (e) e.stopPropagation();
      SoundFx.playClick();
      closeDavModal();
      triggerNoContextFilter();
    };
  }

  // 3. 退出无例句筛选模式
  const btnCloseNoContextFilter = document.getElementById('btnCloseNoContextFilter') || document.getElementById('btnCloseEudicFilter');
  if (btnCloseNoContextFilter) {
    btnCloseNoContextFilter.onclick = (e) => {
      if (e) e.stopPropagation();
      SoundFx.playClick();
      exitNoContextFilterMode();
    };
  }

  // 苹果风格自定义多选下拉菜单交互 (宽度固定为 122px，绝不拉伸走形)
  const srsDropdownBtn = document.getElementById('srsDropdownBtn');
  const srsDropdownMenu = document.getElementById('srsDropdownMenu');
  const currentSrsDot = document.getElementById('currentSrsDot');
  const currentSrsLabel = document.getElementById('currentSrsLabel');

  if (srsDropdownBtn && srsDropdownMenu) {
    srsDropdownBtn.onclick = (e) => {
      e.stopPropagation();
      const moreMenu = document.getElementById('moreDropdownMenu');
      if (moreMenu) moreMenu.style.display = 'none';
      const isOpen = srsDropdownMenu.style.display === 'flex';
      srsDropdownMenu.style.display = isOpen ? 'none' : 'flex';
    };

    document.addEventListener('click', () => {
      srsDropdownMenu.style.display = 'none';
      document.querySelectorAll('.mastery-picker-popup.open').forEach(p => p.classList.remove('open'));
    });

    srsDropdownMenu.querySelectorAll('.dropdown-item').forEach(item => {
      item.onclick = (e) => {
        e.stopPropagation();
        const val = item.getAttribute('data-value');

        if (val === 'all') {
          selectedSrsSet = new Set(['all']);
        } else {
          selectedSrsSet.delete('all');
          if (selectedSrsSet.has(val)) {
            selectedSrsSet.delete(val);
          } else {
            selectedSrsSet.add(val);
          }

          if (selectedSrsSet.size === 0 || (selectedSrsSet.has('0') && selectedSrsSet.has('1') && selectedSrsSet.has('2') && selectedSrsSet.has('3'))) {
            selectedSrsSet = new Set(['all']);
          }
        }

        // 同步每项的勾选 UI 状态
        srsDropdownMenu.querySelectorAll('.dropdown-item').forEach(i => {
          const iVal = i.getAttribute('data-value');
          const isSelected = selectedSrsSet.has(iVal);
          
          i.classList.toggle('selected', isSelected);
          const ck = i.querySelector('.check-mark');
          if (ck) ck.remove();
          if (isSelected) {
            i.insertAdjacentHTML('beforeend', '<span class="check-mark">✓</span>');
          }
        });

        // 动态计算按钮文案与圆点 (固定精炼文案，宽度永不抖动拉伸)
        if (selectedSrsSet.has('all')) {
          currentSrsDot.className = "dropdown-dot dot-all";
          currentSrsLabel.innerText = "全部熟练度";
        } else if (selectedSrsSet.size === 1) {
          const onlyVal = Array.from(selectedSrsSet)[0];
          currentSrsDot.className = `dropdown-dot dot-${onlyVal}`;
          switch (onlyVal) {
            case '0': currentSrsLabel.innerText = "生疏待背"; break;
            case '1': currentSrsLabel.innerText = "初识阶段"; break;
            case '2': currentSrsLabel.innerText = "巩固阶段"; break;
            case '3': currentSrsLabel.innerText = "熟练掌握"; break;
          }
        } else {
          currentSrsDot.className = "dropdown-dot dot-all";
          currentSrsLabel.innerText = `已选 ${selectedSrsSet.size} 项`;
        }

        applyFilter();
        if (currentView === 'flashcard') {
          updateFlashcardList(true);
        }
      };
    });
  }

  const searchInput = document.getElementById('searchInput');
  const searchBoxWrap = document.getElementById('searchBoxWrap');
  const btnSearchClear = document.getElementById('btnSearchClear');

  function updateSearchClearState() {
    const hasVal = searchInput && searchInput.value.length > 0;
    if (searchBoxWrap) {
      searchBoxWrap.classList.toggle('has-text', hasVal);
    }
  }

  // 退出搜索状态并优雅恢复现场
  function exitSearchState() {
    if (searchInput) {
      searchInput.value = '';
    }
    updateSearchClearState();
    applyFilter();

    // 若此前是从闪卡自测模式发起的单词检索，退出搜索时自动无缝回归闪卡现场，进度100%保留！
    if (viewBeforeSearch === 'flashcard') {
      viewBeforeSearch = null;
      switchView('flashcard');
    }
  }

  if (searchInput) {
    const triggerSearchUpdate = () => {
      if (isVariantFilterActive) {
        isVariantFilterActive = false;
        const banner = document.getElementById('variantFilterBanner');
        if (banner) banner.style.display = 'none';
      }
      if (isNoContextFilterActive) {
        isNoContextFilterActive = false;
        const banner = document.getElementById('noContextFilterBanner');
        if (banner) banner.style.display = 'none';
      }
      updateSearchClearState();

      if (normalizeSearchText(searchInput.value).length > 0) {
        // 若用户在闪卡界面中在搜索框输入内容，记录原始视图并自动切换到列表以展示检索词条
        if (currentView === 'flashcard') {
          viewBeforeSearch = 'flashcard';
          switchView('table');
        } else {
          applyFilter();
        }
      } else {
        // 输入框内容被完全删空
        applyFilter();
      }
    };
    searchInput.addEventListener('input', triggerSearchUpdate);
    searchInput.addEventListener('compositionend', triggerSearchUpdate);
    searchInput.addEventListener('change', triggerSearchUpdate);

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (isVariantFilterActive) {
          isVariantFilterActive = false;
          const banner = document.getElementById('variantFilterBanner');
          if (banner) banner.style.display = 'none';
        }
        if (isNoContextFilterActive) {
          isNoContextFilterActive = false;
          const banner = document.getElementById('noContextFilterBanner');
          if (banner) banner.style.display = 'none';
        }
        exitSearchState();
        searchInput.blur();
      }
    });

    searchInput.addEventListener('blur', () => {
      // 当输入框内容为空失焦且此前来自闪卡模式，自动优雅回退到闪卡自测现场
      if (searchInput.value.trim().length === 0 && viewBeforeSearch === 'flashcard') {
        exitSearchState();
      }
    });
  }

  if (btnSearchClear) {
    btnSearchClear.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      SoundFx.playClick();
      if (isVariantFilterActive) {
        isVariantFilterActive = false;
        const banner = document.getElementById('variantFilterBanner');
        if (banner) banner.style.display = 'none';
      }
      if (isNoContextFilterActive) {
        isNoContextFilterActive = false;
        const banner = document.getElementById('noContextFilterBanner');
        if (banner) banner.style.display = 'none';
      }
      exitSearchState();
    });
  }

  // 支持 URL Hash 快捷路由 (如 #flashcard 或 #settings)，手机端默认优先呈现沉浸自测闪卡
  const isMobileScreen = window.innerWidth <= 768;
  if (window.location.hash === '#flashcard') {
    switchView('flashcard');
  } else if (window.location.hash === '#settings') {
    openDavModal();
  } else if (isMobileScreen) {
    switchView('flashcard');
  } else {
    switchView('table');
  }

  // ---------------- 笔记本内嵌即时划词查词与双击查词引擎 ----------------
  let nbTriggerIcon = document.getElementById('nb-trigger-icon');
  let nbPopupCard = document.getElementById('nb-vocab-popup');
  let nbSelectedText = "";

  function showNbTrigger(rect, text) {
    nbSelectedText = text;
    if (!nbTriggerIcon) nbTriggerIcon = document.getElementById('nb-trigger-icon');
    if (!nbTriggerIcon) return;

    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;

    nbTriggerIcon.style.left = `${Math.max(10, rect.right + scrollX + 4)}px`;
    nbTriggerIcon.style.top = `${Math.max(10, rect.top + scrollY - 24)}px`;
    nbTriggerIcon.style.display = 'flex';
  }

  function hideNbTrigger() {
    if (nbTriggerIcon) nbTriggerIcon.style.display = 'none';
  }

  function showNbCard(rect, text) {
    hideNbTrigger();
    if (!nbPopupCard) nbPopupCard = document.getElementById('nb-vocab-popup');
    if (!nbPopupCard) return;

    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;
    const cardWidth = 280;
    const estimatedHeight = 130;

    let targetX = rect ? rect.left + scrollX : scrollX + 20;
    let targetY = rect ? rect.bottom + scrollY + 8 : scrollY + 20;

    if (targetX + cardWidth > window.innerWidth + scrollX - 16) {
      targetX = window.innerWidth + scrollX - cardWidth - 16;
    }
    if (targetX < scrollX + 16) targetX = scrollX + 16;

    if (rect && (rect.bottom + estimatedHeight > window.innerHeight) && (rect.top - estimatedHeight > 0)) {
      targetY = rect.top + scrollY - estimatedHeight - 8;
    }

    nbPopupCard.style.left = `${Math.round(targetX)}px`;
    nbPopupCard.style.top = `${Math.round(targetY)}px`;
    nbPopupCard.style.display = 'block';

    document.getElementById('nbWord').innerText = text;
    document.getElementById('nbPhonetic').innerText = "";
    document.getElementById('nbSpeakPill').style.display = 'none';
    document.getElementById('nbLoading').style.display = 'flex';
    document.getElementById('nbDefinition').style.display = 'none';

    chrome.runtime.sendMessage({ action: "LOOKUP_WORD", word: text }, (res) => {
      document.getElementById('nbLoading').style.display = 'none';
      const defEl = document.getElementById('nbDefinition');
      const phoEl = document.getElementById('nbPhonetic');
      const speakPill = document.getElementById('nbSpeakPill');

      if (res && res.phonetic) {
        phoEl.innerText = cleanIPA(res.phonetic);
        speakPill.style.display = 'inline-flex';
        speakPill.onclick = (e) => {
          e.stopPropagation();
          speakWord(text, speakPill);
        };
      }

      const rawDef = (res && (res.definition || res.translation)) || "暂无权威释义";
      defEl.innerText = formatTrans(rawDef);
      defEl.style.display = 'block';
    });
  }

  function hideNbCard() {
    if (nbPopupCard) nbPopupCard.style.display = 'none';
  }

  if (nbTriggerIcon) {
    nbTriggerIcon.onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    nbTriggerIcon.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        showNbCard(rect, nbSelectedText);
      }
    };
  }

  if (nbPopupCard) {
    nbPopupCard.onmousedown = (e) => e.stopPropagation();
    nbPopupCard.onclick = (e) => e.stopPropagation();
  }

  document.addEventListener('mouseup', (e) => {
    if (modal.style.display === 'flex' || davModal.style.display === 'flex') return;
    if (nbTriggerIcon && nbTriggerIcon.contains(e.target)) return;
    if (nbPopupCard && nbPopupCard.contains(e.target)) return;

    const selection = window.getSelection();
    const selectedText = selection.toString().trim();

    if (selectedText && selectedText.length >= 1 && selectedText.length <= 250 && selection.rangeCount > 0) {
      const anchor = selection.anchorNode;
      const parentEl = anchor ? (anchor.nodeType === 3 ? anchor.parentElement : anchor) : null;
      const isInsideContext = parentEl && (
        parentEl.closest('.flashcard-context') ||
        parentEl.closest('.note-text') ||
        parentEl.closest('.table-container')
      );

      if (isInsideContext) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          hideNbCard();
          showNbTrigger(rect, selectedText);
          return;
        }
      }
    }

    hideNbTrigger();
  });

  document.addEventListener('mousedown', (e) => {
    if (nbTriggerIcon && !nbTriggerIcon.contains(e.target)) {
      hideNbTrigger();
    }
    if (nbPopupCard && !nbPopupCard.contains(e.target)) {
      hideNbCard();
    }
  });

  // 双击例句中的单词直接秒查
  document.addEventListener('dblclick', (e) => {
    if (modal.style.display === 'flex' || davModal.style.display === 'flex') return;
    const target = e.target;
    const isInsideContext = target.closest('.flashcard-context') || target.closest('.note-text') || target.closest('.table-container');
    if (isInsideContext) {
      const sel = window.getSelection();
      const text = sel.toString().trim();
      if (text && text.length >= 1 && text.length <= 50) {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        showNbCard(rect, text);
      }
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initNotebookApp);
} else {
  initNotebookApp();
}
