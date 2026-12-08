// Antigravity - Background Service Worker (智能词形还原 + 100% 纯净标准 IPA 音标清洗引擎)
importScripts('webdav.js');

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
  str = str.replace(/[()]/g, ''); // 移除括号如 (ə) -> ə, (t) -> t
  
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
  str = str.replace(/:/g, "ː") // 统一为标准长音符 ː
           .replace(/['`]/g, "ˈ") // 统一为标准重音符 ˈ
           .replace(/ˌ/g, "ˌ")
           .replace(/ədiː|ədi/g, "əti");
  
  // 4. 优化开头闭音节与常见辅音组合
  str = str.replace(/^inˈ/g, "ɪnˈ")
           .replace(/^in/g, "ɪn")
           .replace(/^rəˈ/g, "rɪˈ");
  
  str = str.trim();
  return str ? `/${str}/` : "";
}

// 词形还原辅助 (复数/过去式/进行时 自动推导原形)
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

// 屈折词音标智能合成/原形回退
function deriveInflectedPhonetic(basePhonetic, originalWord, baseForm) {
  if (!basePhonetic) return "";
  let p = basePhonetic.trim().replace(/^\/|\/$/g, '');
  const orig = originalWord.toLowerCase();
  const base = baseForm.toLowerCase();
  
  if (orig === base) return `/${p}/`;

  // 过去式 / 过去分词 (ed)
  if (orig.endsWith("ed") && !base.endsWith("ed")) {
    if (p.endsWith("t") || p.endsWith("d")) {
      p += "ɪd";
    } else if (/[p|k|f|s|ʃ|tʃ]/.test(p[p.length - 1])) {
      p += "t";
    } else {
      p += "d";
    }
    return `/${p}/`;
  }

  // 复数 / 第三人称单数 (s/es)
  if (orig.endsWith("s") && !base.endsWith("s")) {
    if (/[s|z|ʃ|ʒ|tʃ|dʒ]/.test(p[p.length - 1])) {
      p += "ɪz";
    } else if (/[p|t|k|f|θ]/.test(p[p.length - 1])) {
      p += "s";
    } else {
      p += "z";
    }
    return `/${p}/`;
  }

  // 现在分词 (ing)
  if (orig.endsWith("ing") && !base.endsWith("ing")) {
    p = p.replace(/e$/, '') + "ɪŋ";
    return `/${p}/`;
  }

  return `/${p}/`;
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

// 划词查词与词典精简引擎：过滤人名/冗余释义、多词性自动分行排版、保留核心前 3 条释义（仅在划词查词/入库时执行）
function cleanAndStreamlineDictDefinition(s) {
  if (!s) return "";
  let str = String(s).replace(/<[^>]+>/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  // 统一全角点号 ． 为半角英文句点 .
  str = str.replace(/\uFF0E/g, ".");

  // 0. 自动规范化中文词性全称（动词./名词./形容词./副词. 等）为标准英文词性缩写 (v./n./adj./adv.)
  str = str.replace(/(?<![a-zA-Z\u4e00-\u9fa5])(及物动词|不及物动词|动词|名词|形容词|副词|代词|介词|连词|感叹词|数词|冠词)[\.．:：\s]+/g, (match, p1) => {
    return normalizePos(p1) + " ";
  });

  // 1. 标准化分号与逗号
  str = str.replace(/;/g, "；").replace(/；\s*/g, "；").replace(/,/g, "，").replace(/，\s*/g, "，");

  // 2. 清理词性缩写后的多余分号逗号并换行 (如 "v.；" -> "v. ")
  const posCleanRegex = /\b((?:n|v|vt|vi|adj|adv|a|ad|prep|conj|pron|art|num|int|interj|aux|abbr|pl|sing|pref|suff|link-v)\.)[；，,;\s]*/gi;
  str = str.replace(posCleanRegex, "$1 ");

  // 识别所有英文常见词性缩写并自动换行
  const posRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)\b((?:n|v|vt|vi|adj|adv|a|ad|prep|conj|pron|art|num|int|interj|aux|abbr|pl|sing|pref|suff|link-v)\.)\s*/gi;
  str = str.replace(posRegex, "\n$1 ");

  // 3. 识别序号列表分项并自动换行 (如 1. 2. 3.)
  const numRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)((\d+[\.、]|\(\d+\)|\[\d+\]|[\u2460-\u2473]))\s*/g;
  str = str.replace(numRegex, "\n$1 ");

  // 4. 识别中文词性与时态衍生标签并自动换行 (必须带冒号或方括号，避免误伤括号内正常的时态说明)
  const metaRegex = /(?<!^)(?<!\n)\s*(?:[；，,;\s]*)((?:\[(?:名|动|形|副|代|介|连|叹|时态|名词|形容词|副词|复数|比较级|最高级|过去式|过去分词|现在分词)\]|【(?:名|动|形|副|代|介|连|叹|时态|名词|形容词|副词|复数|比较级|最高级|过去式|过去分词|现在分词)】|(?:时\s*态|名\s*词|形\s*容\s*词|副\s*词|复\s*数|比较级|最高级|过去式|过去分词|现在分词|第三人称单数)\s*[:：]))\s*/gi;
  str = str.replace(metaRegex, "\n$1 ");

  const rawLines = str.split("\n").map(l => l.trim()).filter(Boolean);
  if (rawLines.length === 0) return "";

  const isNameClause = (text) => /【名】|\[名\]|人名|男子名|女子名|男名|女名|姓氏|教名|（人名）|\(人名\)|（男子名）|\(男子名\)|（女子名）|\(女子名\)|（姓氏）|\(姓氏\)/.test(text);

  // 检查是否包含任何非人名的常规词义
  const hasAnyLexical = rawLines.some(line => {
    if (/^(?:【名】|\[名\])/.test(line)) return false;
    const clauses = line.split(/[；;]/).map(c => c.trim()).filter(Boolean);
    return clauses.some(c => !isNameClause(c));
  });

  // 合并裸词性行（如只有 "v." 的行）与后续子条目，严禁将数字序号识别为词性
  const groupedSections = [];
  let currentGroup = { pos: "", lines: [] };
  const POS_LINE_RE = /^([a-zA-Z\-]+\.|\([a-zA-Z\-]+\)|\[(?:名|动|形|副|代|介|连|叹)\]|【(?:名|动|形|副|代|介|连|叹)】)\s*(.*)$/;

  for (const line of rawLines) {
    if (/^(?:【名】|\[名\])/.test(line) && hasAnyLexical) {
      continue;
    }
    const pm = line.match(POS_LINE_RE);
    if (pm) {
      if (currentGroup.pos || currentGroup.lines.length > 0) {
        groupedSections.push(currentGroup);
      }
      currentGroup = { pos: pm[1], lines: [] };
      if (pm[2].trim()) {
        currentGroup.lines.push(pm[2].trim());
      }
    } else {
      currentGroup.lines.push(line);
    }
  }
  if (currentGroup.pos || currentGroup.lines.length > 0) {
    groupedSections.push(currentGroup);
  }

  const resultLines = [];

  for (const group of groupedSections) {
    if (/^(?:【名】|\[名\])/.test(group.pos) && hasAnyLexical) {
      continue;
    }
    const prefix = group.pos ? (group.pos + " ") : "";
    let clauses = [];

    for (let rawLine of group.lines) {
      let lineText = rawLine.replace(/^[\s；，,;、]+|[\s；，,;、]+$/g, "")
                            .replace(/^(\d+[\.、]|\(\d+\)|\[\d+\]|[\u2460-\u2473])\s*/, "")
                            .trim();
      const colonIdx = lineText.search(/[:：]/);
      if (colonIdx !== -1) {
        const before = lineText.slice(0, colonIdx).trim();
        const after = lineText.slice(colonIdx + 1).trim();
        if (/(?:形式|原型|过去式|过去分词|现在分词|第三人称单数|复数|比较级|最高级)/.test(before)) {
          lineText = before + ": " + after;
        } else if (before && before.length <= 30 && !/[。！!？?]/.test(before)) {
          lineText = before;
        }
      }
      const parts = lineText.split(/[；;]/).map(c => c.trim()).filter(Boolean);
      clauses.push(...parts);
    }

    const filteredClauses = [];
    const seenMeanings = new Set();

    for (let c of clauses) {
      c = c.replace(/^(\d+[\.、]|\(\d+\)|\[\d+\]|[\u2460-\u2473])\s*/, "").trim();
      if (isNameClause(c)) {
        if (hasAnyLexical) {
          continue;
        } else {
          c = c.replace(/（(?:英|美|法|德|意|西|俄|葡|日|拉|朝|波|匈|罗|瑞典|加|塞).*?）|\((?:英|美|法|德|意|西|俄|葡|日|拉|朝|波|匈|罗|瑞典|加|塞).*?\)/g, "");
          c = c.replace(/[（\(](?:人名|男子名|女子名|男名|女名|姓氏|教名|英语姓氏)[）\)]/g, "").trim();
        }
      }
      c = c.replace(/<(?:英|美|澳|古|罕|非正式)>(?:燃气|赛马|英橄|澳橄|板球|棒球跑垒)[^，；;]*/g, "");
      c = c.replace(/^[（\(][a-zA-Z\s]+[）\)]/g, "").trim();
      c = c.replace(/^[\s；，,;、]+|[\s；，,;]+$/g, "").trim();
      if (!c) continue;

      const streamlined = streamlineClauseMeaning(c);
      if (!streamlined) continue;

      const key = streamlined.replace(/[\s，、\(\)（）]/g, "");
      if (seenMeanings.has(key)) continue;
      seenMeanings.add(key);
      filteredClauses.push(streamlined);
    }

    if (filteredClauses.length > 4) {
      filteredClauses.length = 4;
    }

    if (filteredClauses.length > 0) {
      let joined = filteredClauses.join("； ");
      joined = joined.replace(/（\s*）|\(\s*\)/g, "").trim();
      resultLines.push(prefix + joined);
    }
  }

  if (resultLines.length === 0 && rawLines.length > 0) {
    return rawLines[0].replace(/[\s；，,;]+$/g, "");
  }

  return resultLines.join("\n");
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

function streamlineSubClause(text) {
  let s = (text || "").trim();
  s = s.replace(/^(\d+[\.、]|\(\d+\)|\[\d+\]|[\u2460-\u2473])\s*/, "");
  const colonIdx = s.search(/[:：]/);
  if (colonIdx !== -1) {
    const before = s.slice(0, colonIdx).trim();
    const after = s.slice(colonIdx + 1).trim();
    if (/(?:形式|原型|过去式|过去分词|现在分词|第三人称单数|复数|比较级|最高级)/.test(before)) {
      return before + ": " + after;
    }
    if (before && before.length <= 30 && !/[。！!？?]/.test(before)) {
      return before;
    }
  }
  return s;
}

function parseYoudaoTrs(trs) {
  if (!Array.isArray(trs)) return "";
  const rawItems = trs.map(t => (t.tr && t.tr[0] && t.tr[0].l && t.tr[0].l.i) ? t.tr[0].l.i.join("") : "").filter(Boolean);
  
  const results = [];
  let currentPos = "";
  let currentSubMeanings = [];

  const flushPos = () => {
    if (currentPos || currentSubMeanings.length > 0) {
      const posStr = currentPos ? (currentPos.endsWith(".") ? currentPos + " " : currentPos + ". ") : "";
      if (currentSubMeanings.length > 0) {
        results.push(posStr + currentSubMeanings.join("； "));
      } else if (currentPos) {
        results.push(posStr.trim());
      }
      currentPos = "";
      currentSubMeanings = [];
    }
  };

  const posOnlyRegex = /^\s*([a-zA-Z\-]+)[\.．]\s*$/;
  const posPrefixRegex = /^\s*([a-zA-Z\-]+)[\.．]\s*(.*)$/;

  for (let item of rawItems) {
    const onlyMatch = item.match(posOnlyRegex);
    if (onlyMatch) {
      flushPos();
      currentPos = onlyMatch[1] + ".";
      continue;
    }

    const prefixMatch = item.match(posPrefixRegex);
    if (prefixMatch) {
      flushPos();
      currentPos = prefixMatch[1] + ".";
      const cleanSub = streamlineSubClause(prefixMatch[2]);
      if (cleanSub) currentSubMeanings.push(cleanSub);
      continue;
    }

    const cleanSub = streamlineSubClause(item);
    if (cleanSub) {
      currentSubMeanings.push(cleanSub);
    }
  }
  flushPos();
  return results.join("\n");
}

async function queryYoudaoDict(word) {
  const forms = getBaseForms(word);
  
  for (let form of forms) {
    try {
      const url = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(form)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (!resp.ok) continue;
      const data = await resp.json();
      
      let usphone = "";
      let ukphone = "";
      let explain = "";

      // 提取音标 (优先美音 usphone，其次 ukphone，再次 phone)
      if (data.ec && data.ec.word && data.ec.word[0]) {
        const w = data.ec.word[0];
        usphone = w.usphone || w.ukphone || w.phone || "";
        if (w.trs && Array.isArray(w.trs)) {
          explain = parseYoudaoTrs(w.trs);
        }
      }

      if (!usphone && data.simple && data.simple.word && data.simple.word[0]) {
        const w = data.simple.word[0];
        usphone = w.usphone || w.ukphone || w.phone || "";
      }

      if (!explain && data.blng_sents_part) {
        // 如果无简单释义，取词性释义
        if (data.web_trans && data.web_trans["web-translation"]) {
          const transList = data.web_trans["web-translation"].slice(0, 2);
          explain = transList.map(item => item.trans ? item.trans.map(t => t.value).join(", ") : "").join("； ");
        }
      }

      let p = cleanIPA(usphone || ukphone);
      if (form !== word && p) {
        p = deriveInflectedPhonetic(p, word, form);
      }

      const formattedExplain = cleanAndStreamlineDictDefinition(explain);

      if (p || formattedExplain) {
        return {
          phonetic: p,
          definition: formattedExplain
        };
      }
    } catch (e) {}
  }
  return null;
}

function getLangPair(text) {
  return /[\u4e00-\u9fa5]/.test(text) ? "zh-CN|en" : "en|zh-CN";
}

function sanitizeTranslationText(rawText) {
  if (!rawText || typeof rawText !== "string") return "";
  let text = rawText.trim();
  // 消除末尾由 Google Translate 源语言回传（如 [..., "en"]）污染导致的拼接尾巴
  text = text.replace(/([。！？\.\!\?\u4e00-\u9fa5\u201c\u201d\u2018\u2019"'\)）\]】])\s*(?:en|zh|ja|ko|fr|de|es|ru|it|pt)\s*$/i, "$1").trim();
  return text;
}

function parseGoogleTranslateData(data) {
  if (!data) return "";
  if (typeof data === "string") return sanitizeTranslationText(data);

  // 格式 1: { sentences: [{ trans: "..." }, ...] }
  if (data.sentences && Array.isArray(data.sentences)) {
    const combined = data.sentences.map(s => s && s.trans ? s.trans : "").filter(Boolean).join("");
    return sanitizeTranslationText(combined);
  }

  // 格式 2: 数组结构
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0];

    // 情况 2a: data[0] 是字符串 -> data = [ "翻译文本", "en" ]
    if (typeof first === "string") {
      return sanitizeTranslationText(first);
    }

    // 情况 2b: data[0] 是数组
    if (Array.isArray(first)) {
      // 嵌套单句格式: data = [[ "翻译文本", "en" ]]
      if (first.length >= 1 && typeof first[0] === "string" && (first.length === 1 || (first.length === 2 && /^[a-zA-Z\-]{2,5}$/.test(first[1])))) {
        return sanitizeTranslationText(first[0]);
      }
      // gtx 分句分片数组: data[0] = [ [ "分句1", "orig1" ], [ "分句2", "orig2" ] ]
      const pieces = first.map(item => {
        if (Array.isArray(item) && typeof item[0] === "string") return item[0];
        if (typeof item === "string" && !/^[a-zA-Z\-]{2,5}$/.test(item)) return item;
        return "";
      }).filter(Boolean);
      return sanitizeTranslationText(pieces.join(""));
    }
  }

  return "";
}

async function queryGoogleDictChromeEx(text) {
  try {
    const url = `https://translate.googleapis.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=zh-CN&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) return null;
    const data = await resp.json();
    const result = parseGoogleTranslateData(data);
    return result || null;
  } catch (e) {}
  return null;
}

async function queryGoogleClients5(text) {
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=zh-CN&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) return null;
    const data = await resp.json();
    const result = parseGoogleTranslateData(data);
    return result || null;
  } catch (e) {}
  return null;
}

async function queryYoudaoSentence(text) {
  try {
    const url = `https://aidemo.youdao.com/trans?q=${encodeURIComponent(text)}&from=Auto&to=Auto`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data && Array.isArray(data.translation) && data.translation.length > 0) {
      const trans = data.translation.filter(Boolean).join(" ").trim();
      return sanitizeTranslationText(trans);
    }
  } catch (e) {}
  return null;
}

async function queryMyMemoryTranslate(text) {
  try {
    const lp = getLangPair(text);
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${lp}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data && data.responseData && data.responseData.translatedText) {
      const t = data.responseData.translatedText.trim();
      if (!t.startsWith("MYMEMORY WARNING") && !t.includes("INVALID SOURCE LANGUAGE")) return t;
    }
  } catch (e) {}
  return null;
}

async function translateSentenceMultiTier(text) {
  const promises = [
    queryYoudaoSentence(text),
    queryGoogleDictChromeEx(text),
    queryGoogleClients5(text),
    queryGoogleTranslate(text).then(res => (res && res.translation) ? res.translation : null),
    queryMyMemoryTranslate(text)
  ].map(p => p.then(res => {
    const cleaned = sanitizeTranslationText(res);
    if (cleaned && cleaned.length > 0) return cleaned;
    throw new Error("Empty translation");
  }));

  try {
    const winner = await Promise.any(promises);
    return sanitizeTranslationText(winner);
  } catch (e) {
    const fallback = await queryMyMemoryTranslate(text);
    return sanitizeTranslationText(fallback) || "翻译加载失败";
  }
}

async function queryGoogleTranslate(text) {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!resp.ok) return null;
    const data = await resp.json();
    
    let mainTrans = "";
    if (data[0] && data[0][0] && data[0][0][0]) {
      mainTrans = data[0].map(item => item[0]).filter(Boolean).join("").trim();
    }
    
    let dictList = [];
    if (data[1] && Array.isArray(data[1])) {
      data[1].forEach(item => {
        const pos = item[0];
        const terms = item[1];
        if (pos && terms) {
          const stdPos = normalizePos(pos);
          dictList.push(`${stdPos} ${terms.slice(0, 3).join("，")}`);
        }
      });
    }

    let phonetic = "";
    if (data[0] && data[0][1] && data[0][1][3]) {
      phonetic = cleanIPA(data[0][1][3]);
    }

    return {
      translation: mainTrans,
      dictFormatted: dictList.join("； "),
      phonetic: phonetic
    };
  } catch (e) {
    return null;
  }
}

async function smartLookup(text) {
  const cleanText = (text || "").trim();
  if (!cleanText) {
    return {
      word: "",
      phonetic: "",
      definition: "暂无内容"
    };
  }

  const isWord = cleanText.split(/\s+/).length <= 2;

  if (isWord) {
    try {
      const [youdaoRes, googleRes] = await Promise.allSettled([
        queryYoudaoDict(cleanText),
        queryGoogleDictChromeEx(cleanText)
      ]);

      const yd = youdaoRes.status === "fulfilled" ? youdaoRes.value : null;
      const gg = googleRes.status === "fulfilled" ? googleRes.value : null;

      const finalPhonetic = (yd && yd.phonetic) || "";
      const finalDef = (yd && yd.definition) || (gg && typeof gg === "string" ? cleanAndStreamlineDictDefinition(gg) : "") || "";

      if (finalDef) {
        return {
          word: cleanText,
          phonetic: finalPhonetic,
          definition: cleanAndStreamlineDictDefinition(finalDef)
        };
      }
    } catch (e) {}
  }

  // 长句、短语或词典未收录词：调用三路高可用并发容灾翻译引擎
  try {
    const finalTrans = await translateSentenceMultiTier(cleanText);
    return {
      word: cleanText,
      phonetic: "",
      definition: finalTrans || "翻译加载失败"
    };
  } catch (e) {
    return {
      word: cleanText,
      phonetic: "",
      definition: "网络连接超时，请检查网络"
    };
  }
}

function storageLocalGet(defaults) {
  return new Promise(resolve => chrome.storage.local.get(defaults, resolve));
}
function storageLocalSet(items) {
  return new Promise(resolve => chrome.storage.local.set(items, resolve));
}
function storageSyncGet(defaults) {
  return new Promise(resolve => chrome.storage.sync.get(defaults, resolve));
}

async function commitBgMergedSafely(mergedList, mergedDeletions, extraFields = {}) {
  const latestLocal = await storageLocalGet({ savedWords: [], deletedWords: {} });
  const combinedDeletions = Object.assign({}, mergedDeletions || {});
  for (const [k, ts] of Object.entries(latestLocal.deletedWords || {})) {
    const lk = k.toLowerCase().trim();
    if (lk) combinedDeletions[lk] = Math.max(combinedDeletions[lk] || 0, ts || 0);
  }
  const safeList = mergeVocabLists(latestLocal.savedWords || [], mergedList || [], combinedDeletions, 0);
  await storageLocalSet(Object.assign({
    savedWords: safeList,
    deletedWords: combinedDeletions
  }, extraFields));
  return safeList;
}

async function syncGiteeOnce() {
  const { giteeConfig: cfg } = await storageSyncGet({ giteeConfig: null });
  if (!cfg || !cfg.enabled || !cfg.owner || !cfg.repo || !cfg.token) return false;
  try {
    const localRes = await storageLocalGet({ savedWords: [], deletedWords: {}, lastGiteeSyncTime: 0 });
    const client = new GiteeSyncClient(cfg);
    const { mergedList, mergedDeletions, syncTime } = await client.performSync(
      localRes.savedWords || [],
      localRes.deletedWords || {},
      localRes.lastGiteeSyncTime || 0
    );
    await commitBgMergedSafely(mergedList, mergedDeletions, {
      lastGiteeSyncTime: syncTime || Date.now()
    });
    return true;
  } catch (err) {
    console.warn("Gitee Auto Sync warning:", err);
    return false;
  }
}

async function syncWebDAVOnce() {
  const { webdavConfig: cfg } = await storageSyncGet({ webdavConfig: null });
  if (!cfg || !cfg.enabled || !cfg.username || !cfg.password) return false;
  try {
    const localRes = await storageLocalGet({ savedWords: [], deletedWords: {}, lastWebDAVSyncTime: 0 });
    const client = new WebDAVClient(cfg);
    const { mergedList, mergedDeletions, syncTime } = await client.performSync(
      localRes.savedWords || [],
      localRes.deletedWords || {},
      localRes.lastWebDAVSyncTime || 0
    );
    await commitBgMergedSafely(mergedList, mergedDeletions, {
      lastWebDAVSyncTime: syncTime || Date.now()
    });
    return true;
  } catch (err) {
    console.warn("WebDAV Auto Sync warning:", err);
    return false;
  }
}

let unifiedSyncInFlight = false;
let unifiedSyncDebounceTimer = null;

// 核心【单写者串行 + 分布式租约锁】多端同步管线：
// 严格顺序：Gitee -> WebDAV -> (可选) Eudic -> 若有新增再回写云端
// 彻底杜绝多云并行竞态覆盖与脑裂问题
async function runUnifiedSync({ includeEudic = false } = {}) {
  if (unifiedSyncInFlight) return false;
  const acquired = await SyncLock.acquire('background');
  if (!acquired) return false;

  unifiedSyncInFlight = true;
  try {
    // 1. 云端优先：严格串行拉取与合并（绝不并行覆盖 storage）
    await syncGiteeOnce();
    await syncWebDAVOnce();

    // 2. 欧路增量补全（仅在拉取完最新云端词库与墓碑后执行）
    if (includeEudic) {
      const { eudicToken } = await storageSyncGet({ eudicToken: '' });
      const token = (eudicToken || '').trim();
      if (token) {
        try {
          const localRes = await storageLocalGet({ savedWords: [], deletedWords: {} });
          const currentList = localRes.savedWords || [];
          const deletions = Object.assign({}, localRes.deletedWords || {});
          const engine = new EudicSyncEngine(token);
          const eudicWords = await engine.fetchAllCategoriesAndWords();
          const { mergedList, newAddedCount, deletionsMap } = engine.mergeEudicWords(currentList, eudicWords, deletions);

          if (newAddedCount > 0) {
            await storageLocalSet({
              savedWords: mergedList,
              deletedWords: deletionsMap || deletions
            });
            console.log(`[Eudic AutoSync] 新增 ${newAddedCount} 个生词，总计 ${mergedList.length} 词`);
            // 通过标准 performSync 安全回写云端（带 SHA 与墓碑同步）
            await syncGiteeOnce();
            await syncWebDAVOnce();
          }
        } catch (e) {
          console.warn("Eudic auto sync warning:", e);
        }
      }
    }
    return true;
  } finally {
    unifiedSyncInFlight = false;
    await SyncLock.release();
  }
}

function autoSyncAll(isDebounce = false) {
  if (isDebounce) {
    if (unifiedSyncDebounceTimer) clearTimeout(unifiedSyncDebounceTimer);
    unifiedSyncDebounceTimer = setTimeout(() => {
      runUnifiedSync({ includeEudic: false });
    }, 15000);
    return Promise.resolve(true);
  }
  return runUnifiedSync({ includeEudic: false });
}

function autoSyncEudic() {
  return runUnifiedSync({ includeEudic: true });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "LOOKUP_WORD") {
    const cleanWord = (request.word || "").trim().toLowerCase();
    const strippedWord = cleanWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    
    // 并行检查本地数据库是否已收录（包括精确词、去标点词或词根原型）
    chrome.storage.local.get({ savedWords: [] }, (localRes) => {
      const savedList = (localRes && localRes.savedWords) || [];
      const exactItem = savedList.find(x => {
        const wt = (x.text || x.word || "").toLowerCase().trim();
        return wt === cleanWord || (strippedWord && wt === strippedWord);
      });
      const isSaved = !!exactItem;
      const existingNotes = exactItem ? (exactItem.notes || "") : "";

      // 词根原型检测：若用户划了复数/过去式/进行时等变体词，检索词库中是否已收录其词根原型
      const baseForms = getBaseForms(strippedWord || cleanWord);
      let canonicalRootItem = null;
      if (!exactItem && baseForms.length > 1) {
        const targetWord = strippedWord || cleanWord;
        for (const bf of baseForms) {
          if (bf === targetWord) continue;
          const found = savedList.find(x => (x.text || x.word || "").toLowerCase().trim() === bf);
          if (found) {
            canonicalRootItem = found;
            break;
          }
        }
      }

      smartLookup(request.word)
        .then(result => {
          const safeResult = result || { word: request.word, phonetic: "", definition: "暂无释义" };
          safeResult.isSaved = isSaved;
          safeResult.savedNotes = existingNotes;
          if (canonicalRootItem) {
            safeResult.canonicalRoot = canonicalRootItem.text || canonicalRootItem.word;
            safeResult.isRootSaved = true;
            safeResult.canonicalItem = canonicalRootItem;
          } else {
            safeResult.isRootSaved = false;
          }
          sendResponse(safeResult);
        })
        .catch(err => {
          sendResponse({
            word: request.word,
            phonetic: "",
            definition: "查询超时，请重试",
            isSaved: isSaved,
            savedNotes: existingNotes,
            isRootSaved: !!canonicalRootItem,
            canonicalRoot: canonicalRootItem ? (canonicalRootItem.text || canonicalRootItem.word) : null
          });
        });
    });
    return true;
  }

  if (request.action === "UNSAVE_WORD") {
    const cleanWord = (request.word || "").trim().toLowerCase();
    chrome.storage.local.get({ savedWords: [], deletedWords: {} }, (result) => {
      let list = result.savedWords || [];
      const delMap = Object.assign({}, result.deletedWords || {});
      if (cleanWord) delMap[cleanWord] = Date.now();
      list = list.filter(x => (x.text || x.word || "").toLowerCase().trim() !== cleanWord);
      chrome.storage.local.set({ savedWords: list, deletedWords: delMap }, () => {
        autoSyncAll(false);
        chrome.storage.sync.get({ eudicToken: '' }, (r) => {
          if (r.eudicToken) {
            const engine = new EudicSyncEngine(r.eudicToken);
            engine.deleteWord(cleanWord).catch(e => console.warn(e));
          }
        });
        sendResponse({ success: true, count: list.length });
      });
    });
    return true;
  }

  if (request.action === "SAVE_WORD") {
    const payload = request.data;
    // 无论划词单词首字母是否大写，入库一律全部转为小写存储
    const cleanWord = (payload.text || payload.word || "").trim().toLowerCase();

    chrome.storage.local.get({ savedWords: [], deletedWords: {} }, (result) => {
      const list = result.savedWords || [];
      const delMap = Object.assign({}, result.deletedWords || {});

      // 智能词形关联检测：优先完全匹配 cleanWord；若未命中，自动检索是否已收录该词的原型词条 (如 deficits -> deficit, halted -> halt)
      let existsIndex = list.findIndex(x => (x.text || x.word || "").toLowerCase().trim() === cleanWord);
      const baseForms = getBaseForms(cleanWord);
      let canonicalWord = cleanWord;

      if (existsIndex === -1 && baseForms.length > 1) {
        for (const bf of baseForms) {
          const lowerBf = bf.toLowerCase();
          if (lowerBf === cleanWord) continue;
          const bIdx = list.findIndex(x => (x.text || x.word || "").toLowerCase().trim() === lowerBf);
          if (bIdx !== -1) {
            existsIndex = bIdx;
            canonicalWord = (list[bIdx].text || list[bIdx].word || lowerBf).toLowerCase();
            break;
          }
        }
      }
      
      let prevItem = existsIndex !== -1 ? list[existsIndex] : null;

      // 划词新收录/重新收藏：计算最高时间戳，确保新添加词条必定排在生词本最上方（第 1 位）
      const maxExistingDate = list.reduce((max, w) => {
        const t = typeof w.date === 'number' ? w.date : (w.date ? new Date(w.date).getTime() : 0);
        return Math.max(max, t);
      }, 0);
      const newDate = Math.max(Date.now(), maxExistingDate + 1);

      const item = {
        text: canonicalWord.toLowerCase(),
        trans: payload.trans || payload.definition || (prevItem ? prevItem.trans : ""),
        phonetic: cleanIPA(payload.phonetic || (prevItem ? prevItem.phonetic : "")),
        context: payload.context || payload.sentence || (prevItem ? prevItem.context : ""),
        title: payload.title || payload.sourceTitle || (prevItem ? prevItem.title : "Web Article"),
        url: payload.url || payload.sourceUrl || (prevItem ? prevItem.url : ""),
        date: newDate,
        updatedAt: Date.now(),
        notes: payload.notes !== undefined ? payload.notes : (prevItem ? prevItem.notes : ""),
        srsLevel: (prevItem && prevItem.srsLevel !== undefined) ? prevItem.srsLevel : (payload.srsLevel !== undefined ? payload.srsLevel : 0),
        srsNextReview: (prevItem && prevItem.srsNextReview !== undefined) ? prevItem.srsNextReview : (payload.srsNextReview || 0),
        srsReviews: (prevItem && prevItem.srsReviews !== undefined) ? prevItem.srsReviews : (payload.srsReviews || 0),
        _uid: (prevItem && prevItem._uid) ? prevItem._uid : ('w_' + newDate + '_' + Math.random().toString(36).slice(2, 9))
      };

      if (existsIndex !== -1) {
        list.splice(existsIndex, 1);
      }
      list.unshift(item);

      // 用户显式重新收藏该词时，清除其删除墓碑，允许其正常保存与漫游
      const lowerCanonical = canonicalWord.toLowerCase().trim();
      const lowerClean = cleanWord.toLowerCase().trim();
      if (delMap[lowerCanonical]) delete delMap[lowerCanonical];
      if (delMap[lowerClean]) delete delMap[lowerClean];
      
      chrome.storage.local.set({ savedWords: list, deletedWords: delMap }, () => {
        autoSyncAll(true); // 划词启用 20 秒智能防抖
        sendResponse({ success: true, count: list.length });

        // 若当前单词缺少音标，后台自动发起多源音标补充
        if (!item.phonetic && cleanWord.split(/\s+/).length <= 2) {
          queryYoudaoDict(cleanWord).then(ydRes => {
            if (ydRes && ydRes.phonetic) {
              chrome.storage.local.get({ savedWords: [] }, (r2) => {
                const curList = r2.savedWords || [];
                const target = curList.find(x => (x.text || x.word || "").toLowerCase().trim() === cleanWord.toLowerCase());
                if (target && !target.phonetic) {
                  target.phonetic = cleanIPA(ydRes.phonetic);
                  chrome.storage.local.set({ savedWords: curList }, () => {
                    autoSyncAll(true);
                  });
                }
              });
            }
          }).catch(() => {});
        }
      });
    });

    return true;
  }

  if (request.action === "MANUAL_WEBDAV_SYNC") {
    chrome.storage.local.get({ savedWords: [], deletedWords: {}, lastWebDAVSyncTime: 0 }, async (localRes) => {
      const list = localRes.savedWords || [];
      const deletions = localRes.deletedWords || {};
      const lastSync = localRes.lastWebDAVSyncTime || 0;
      try {
        const client = new WebDAVClient(request.config);
        const { mergedList, mergedDeletions, syncTime } = await client.performSync(list, deletions, lastSync);
        chrome.storage.local.set({
          savedWords: mergedList,
          deletedWords: mergedDeletions,
          lastWebDAVSyncTime: syncTime || Date.now()
        }, () => {
          sendResponse({ success: true, count: mergedList.length });
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    });
    return true;
  }

  if (request.action === "OVERWRITE_WEBDAV_SYNC") {
    chrome.storage.local.get({ savedWords: [], deletedWords: {} }, async (localRes) => {
      const list = localRes.savedWords || [];
      const deletions = localRes.deletedWords || {};
      try {
        const client = new WebDAVClient(request.config);
        await client.uploadWords(list);
        await client.uploadDeletions(deletions);
        sendResponse({ success: true, count: list.length });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    });
    return true;
  }

  if (request.action === "PULL_WEBDAV_FORCE") {
    (async () => {
      try {
        const client = new WebDAVClient(request.config);
        const remoteList = await client.downloadWords();
        const remoteDeletions = await client.downloadDeletions();
        chrome.storage.local.set({ savedWords: remoteList, deletedWords: remoteDeletions }, () => {
          sendResponse({ success: true, count: remoteList.length });
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  // Gitee 码云手动与强制同步动作
  if (request.action === "MANUAL_GITEE_SYNC") {
    chrome.storage.local.get({ savedWords: [], deletedWords: {}, lastGiteeSyncTime: 0 }, async (localRes) => {
      const list = localRes.savedWords || [];
      const deletions = localRes.deletedWords || {};
      const lastSync = localRes.lastGiteeSyncTime || 0;
      try {
        const client = new GiteeSyncClient(request.config);
        const { mergedList, mergedDeletions, syncTime } = await client.performSync(list, deletions, lastSync);
        chrome.storage.local.set({
          savedWords: mergedList,
          deletedWords: mergedDeletions,
          lastGiteeSyncTime: syncTime || Date.now()
        }, () => {
          sendResponse({ success: true, count: mergedList.length });
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    });
    return true;
  }

  if (request.action === "OVERWRITE_GITEE_SYNC") {
    chrome.storage.local.get({ savedWords: [], deletedWords: {} }, async (localRes) => {
      const list = localRes.savedWords || [];
      const deletions = localRes.deletedWords || {};
      try {
        const client = new GiteeSyncClient(request.config);
        await client.uploadWords(list);
        await client.uploadDeletions(deletions);
        sendResponse({ success: true, count: list.length });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    });
    return true;
  }

  if (request.action === "PULL_GITEE_FORCE") {
    (async () => {
      try {
        const client = new GiteeSyncClient(request.config);
        const remoteWordsRes = await client.downloadWords();
        const remoteDeletionsRes = await client.downloadDeletions();
        chrome.storage.local.set({
          savedWords: remoteWordsRes.list || [],
          deletedWords: remoteDeletionsRes.deletions || {},
          lastGiteeSyncTime: Date.now()
        }, () => {
          sendResponse({ success: true, count: (remoteWordsRes.list || []).length });
        });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }
});

// 后台周期性静默同步 (每 30 分钟单管线串行同步 Gitee -> WebDAV -> 欧路)
try {
  if (chrome.alarms) {
    chrome.alarms.create('antigravity_auto_sync', { periodInMinutes: 30 });
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === 'antigravity_auto_sync') {
        runUnifiedSync({ includeEudic: true });
      }
    });
  }
} catch (e) {}

// 浏览器启动 / 插件安装初始化时发起一次串行静默同步
chrome.runtime.onInstalled.addListener(() => {
  runUnifiedSync({ includeEudic: true });
});

if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    runUnifiedSync({ includeEudic: true });
  });
}
