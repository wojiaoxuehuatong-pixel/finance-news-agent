import express from "express";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT ?? 8787);
const configDir = path.join(__dirname, ".local");
const configPath = path.join(configDir, "config.json");
const distPath = path.join(__dirname, "dist");

const defaultConfig = {
  openaiApiKey: "",
  qwenApiKey: "",
  deepseekApiKey: "",
  kimiApiKey: "",
  modelProvider: "auto",
  modelName: "",
  eastmoneySourceUrl: "https://vipmoney.eastmoney.com/collect/stockranking/pages/ranking9_3/list.html",
  wechatAppId: "",
  wechatAppSecret: "",
  xhsMode: "manual",
  scheduleTime: "08:00",
  wechatPrompt:
    "请把公司研究底稿改写成微信公众号长文。要求：标题克制但有吸引力；结构包含公司一句话、今日热度来源、主营业务、财务质量、行业逻辑、风险提示、结论；语气专业、清楚、适合普通财经读者；所有关键数据保留来源占位；结尾必须包含“本文仅作公开信息整理，不构成任何投资建议”。",
  xhsPrompt:
    "请把公司研究底稿改写成小红书图文笔记。要求：生成1个标题、1段正文、5个标签、6-9张卡片文案；每张卡片标题不超过18字，正文不超过60字；语言短句化、口语化但不夸大；不得出现买入、卖出、稳赚、必涨等荐股表达；必须保留风险提示。",
  compliancePrompt:
    "请检查内容是否存在金融合规风险。重点检查：明确荐股、收益承诺、夸大确定性、未标注风险、数据来源不清、诱导交易。输出风险等级、问题句子、修改建议，并确保内容包含非投资建议声明。",
};

app.use(express.json({ limit: "256kb" }));

async function readConfig() {
  await mkdir(configDir, { recursive: true });
  const envConfig = {
    modelProvider: process.env.MODEL_PROVIDER || "",
    modelName: process.env.MODEL_NAME || "",
    openaiApiKey: process.env.OPENAI_API_KEY || "",
    qwenApiKey: process.env.QWEN_API_KEY || "",
    deepseekApiKey: process.env.DEEPSEEK_API_KEY || "",
    kimiApiKey: process.env.KIMI_API_KEY || "",
  };
  const applyEnv = (config) => ({
    ...config,
    ...Object.fromEntries(Object.entries(envConfig).filter(([, value]) => Boolean(value))),
  });

  if (!existsSync(configPath)) {
    await writeConfig(defaultConfig);
    return applyEnv({ ...defaultConfig });
  }

  const raw = await readFile(configPath, "utf8");
  return applyEnv({ ...defaultConfig, ...JSON.parse(raw) });
}

async function writeConfig(config) {
  await mkdir(configDir, { recursive: true });
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

function redactConfig(config) {
  const secretFields = ["openaiApiKey", "qwenApiKey", "deepseekApiKey", "kimiApiKey", "wechatAppSecret"];
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => [
      key,
      secretFields.includes(key)
        ? { configured: Boolean(value), preview: value ? `${String(value).slice(0, 6)}...${String(value).slice(-4)}` : "" }
        : value,
    ]),
  );
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "research-os-local-api" });
});

app.get("/api/config", async (_req, res, next) => {
  try {
    res.json(redactConfig(await readConfig()));
  } catch (error) {
    next(error);
  }
});

const demoHotNews = [
  {
    id: "demo-rrr-cut",
    title: "央行宣布下调存款准备金率 0.25 个百分点",
    summary: "释放中长期流动性，市场关注对银行理财、债券基金、A股估值、居民存款收益和房贷预期的影响。",
    showTime: "实时样例",
    media: "东方财富快讯样例",
    url: "https://kuaixun.eastmoney.com/",
    source: "fallback",
  },
  {
    id: "demo-a-share-rebound",
    title: "A股午后快速拉升 半导体与券商板块领涨",
    summary: "市场风险偏好阶段性修复，资金关注科技成长和顺周期方向，后续仍需观察成交量与政策预期。",
    showTime: "实时样例",
    media: "东方财富快讯样例",
    url: "https://stock.eastmoney.com/",
    source: "fallback",
  },
  {
    id: "demo-lpr",
    title: "市场预期后续 LPR 仍有下调空间",
    summary: "房贷、银行净息差、债券基金久期和居民资产配置成为关注焦点。",
    showTime: "实时样例",
    media: "东方财富快讯样例",
    url: "https://finance.eastmoney.com/",
    source: "fallback",
  },
];

function timeoutSignal(ms = 6500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timer) };
}

async function fetchTextUtf8(url, options = {}) {
  const timeout = timeoutSignal(options.timeoutMs || 6500);
  try {
    const response = await fetch(url, {
      signal: timeout.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126 Safari/537.36",
        Accept: "application/json,text/html,application/xhtml+xml",
        Referer: "https://kuaixun.eastmoney.com/",
        ...(options.headers || {}),
      },
    });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);
    return await response.text();
  } finally {
    timeout.cancel();
  }
}

function stripTags(html = "") {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeFastNewsItem(item, index) {
  const title = item.title || item.Title || item.newsTitle || item.digest || item.Art_Title || item.content || item.NewsTitle || "";
  const summary = item.summary || item.digest || item.content || item.brief || item.Art_Summary || "";
  const url = item.url || item.link || item.newsUrl || item.Art_Url || item.shareUrl || item.infoUrl || "";
  const id = item.id || item.newsId || item.code || item.Art_Code || item.sort || item.realSort || `${Date.now()}-${index}`;
  return {
    id: String(id),
    title: stripTags(title).slice(0, 120),
    summary: stripTags(summary).slice(0, 220),
    showTime: item.showTime || item.time || item.pubtime || item.Art_ShowTime || item.updateTime || "",
    media: item.media || item.source || item.Art_MediaName || "东方财富",
    url,
    source: "eastmoney",
    raw: item,
  };
}

function extractListCandidates(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.data?.list)) return data.data.list;
  if (Array.isArray(data?.data?.items)) return data.data.items;
  if (Array.isArray(data?.data?.fastNewsList)) return data.data.fastNewsList;
  if (Array.isArray(data?.result?.data)) return data.result.data;
  return [];
}

async function fetchEastmoneyHotNews() {
  const endpoints = [
    "https://np-weblist.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&pageSize=20",
    "https://np-weblist.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_news&pageSize=20",
    "https://np-listapi.eastmoney.com/comm/web/getFastNewsList?client=web&biz=web_724&pageSize=20",
  ];

  const attempts = await Promise.allSettled(endpoints.map(async (url) => {
    const text = await fetchTextUtf8(url, { timeoutMs: 2500 });
    const jsonText = text.replace(/^[^(]*\(/, "").replace(/\);?$/, "");
    const data = JSON.parse(jsonText);
    const list = extractListCandidates(data).map(normalizeFastNewsItem).filter((item) => item.title);
    return { url, list };
  }));

  for (const attempt of attempts) {
    if (attempt.status === "fulfilled" && attempt.value.list.length) {
      return { source: "eastmoney", list: attempt.value.list };
    }
    if (attempt.status === "rejected") {
      console.warn("Eastmoney fast news endpoint failed:", attempt.reason.message);
    }
  }

  return { source: "fallback", list: demoHotNews };
}

async function fetchNewsDetailFromUrl(url) {
  if (!url || !/^https?:\/\/([a-z0-9-]+\.)?eastmoney\.com\//i.test(url)) {
    return "";
  }
  const html = await fetchTextUtf8(url, { timeoutMs: 3000 });
  const articleMatch =
    html.match(/<div[^>]+id=["']ContentBody["'][^>]*>([\s\S]*?)<\/div>\s*<div/i) ||
    html.match(/<div[^>]+class=["'][^"']*txtinfos[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  return stripTags(articleMatch?.[1] || html).slice(0, 4500);
}

function buildLocalNewsAnalysis(news, audience = "普通投资者") {
  const text = `${news.title}\n${news.content || news.summary || ""}`;
  const keywords = ["降准", "降息", "LPR", "流动性", "半导体", "券商", "地产", "基金", "房贷", "存款", "A股", "债券"].filter((word) => text.includes(word));
  const policy = /降准|降息|LPR|流动性|央行|政策/.test(text);
  const stock = /A股|板块|半导体|券商|指数|涨|跌|资金/.test(text);
  return {
    mode: "local-demo",
    title: news.title,
    topicType: policy ? "宏观政策/流动性事件" : stock ? "市场行情/板块事件" : "综合财经事件",
    oneLine: policy
      ? "这条新闻的核心是资金环境和政策预期变化，影响路径会从银行资金面传导到债券、权益、房贷和居民资产配置。"
      : "这条新闻的核心是市场风险偏好变化，短期看情绪和资金，后续要回到政策兑现和基本面验证。",
    keywords: keywords.length ? keywords.slice(0, 8) : ["政策预期", "资金面", "风险偏好", "资产配置"],
    taskPlan: [
      "识别新闻属于政策、行情、产业还是公司事件",
      "抽取核心变量：利率、资金面、风险偏好、受影响资产",
      "匹配历史相似场景，判断常见传导路径",
      "拆分 C端用户和 B端理财经理的表达方式",
      "输出影响推演、客户话术和合规边界",
    ],
    historyReview: [
      "历史上宽松政策通常先改善市场情绪，但持续性取决于经济数据、信用扩张和企业盈利。",
      "债券类资产对利率预期更敏感，但净值仍会波动，并不等于无风险收益。",
      "权益市场常出现政策预期交易，随后进入基本面和资金持续性验证阶段。",
    ],
    impact: {
      deposit: "存款用户关注利率下行和期限选择，保守资金需要平衡收益与流动性。",
      fund: "债券基金可能受益于利率预期，但要提醒久期波动；权益基金更依赖风险偏好能否延续。",
      mortgage: "房贷用户关注后续 LPR 和银行执行政策，单条新闻不等于房贷立刻下降。",
      stock: "股票用户可关注政策受益方向，但不能把新闻利好直接当成买入信号。",
    },
    scenarios: [
      "乐观：政策继续配合，资金风险偏好改善，权益和顺周期资产关注度提升。",
      "中性：流动性改善但需求恢复偏慢，债券和高股息资产相对更受稳健资金关注。",
      "谨慎：如果实体融资需求不足，短期情绪修复后仍可能回到基本面验证。",
    ],
    managerScript:
      audience === "理财经理"
        ? "客户您好，这条新闻重点不是提示马上买卖，而是说明资金环境和市场预期发生变化。我们可以按您的资金用途拆开看：短期备用金重视流动性，中低风险资金关注债券类产品波动，权益类资金则需要控制仓位和持有周期。所有判断都不构成收益承诺。"
        : "普通用户可以先记住三点：第一，看政策方向；第二，看它影响哪类资产；第三，不要把新闻热度等同于投资建议。",
    compliance: "仅做公开新闻解读，不提供买卖点、目标价和收益承诺；需要保留风险提示和“非投资建议”声明。",
  };
}

app.post("/api/config", async (req, res, next) => {
  try {
    const current = await readConfig();
    const allowed = Object.keys(defaultConfig);
    const nextConfig = { ...current };

    for (const key of allowed) {
      if (!(key in req.body)) continue;
      const value = typeof req.body[key] === "string" ? req.body[key].trim() : req.body[key];
      if (key.toLowerCase().includes("key") || key.toLowerCase().includes("secret")) {
        if (value) nextConfig[key] = value;
      } else {
        nextConfig[key] = value;
      }
    }

    await writeConfig(nextConfig);
    res.json({ ok: true, config: redactConfig(nextConfig) });
  } catch (error) {
    next(error);
  }
});

function buildMockReport(company = "中际旭创", code = "300308") {
  const generatedAt = new Date().toISOString();
  const researchDraft = `今日人气第一是${company}（${code}）。公司处于 AI 算力产业链中高速光模块环节，市场关注点集中在 800G/1.6T 产品迭代、海外云厂商资本开支以及行业供需节奏。

公司主营业务是高速光通信模块，应用于数据中心、云计算和通信网络。近期热度来自 AI 算力建设预期升温，光模块作为算力网络连接环节，受到了资金和产业关注。

从财务质量看，需要重点跟踪营收增长、毛利率变化、经营现金流和客户集中度。高景气行业并不意味着估值风险消失，短期热度也不等同于长期确定性。

风险提示：行业技术迭代较快，客户集中度较高，订单节奏和估值波动都可能影响市场预期。本文仅作公开信息整理，不构成任何投资建议。`;

  return {
    generatedAt,
    company,
    code,
    title: `今日人气第一：${company}，到底在炒什么？`,
    researchDraft,
    titles: [
      `今日人气第一：${company}，到底在炒什么？`,
      `${company}拆解：AI 算力链上的关键一环`,
      `从热度榜第一看${company}的机会与风险`,
    ],
    wechatArticle: `# 今日人气第一：${company}，到底在炒什么？

今天东方财富人气榜第一的是${company}（${code}）。市场关注的核心，不只是股价波动，而是 AI 算力建设背后的高速光模块需求。

## 一、公司是做什么的？

${company}主要提供高速光通信模块，服务于数据中心、云计算和通信网络场景，是 AI 算力基础设施中的连接环节。

## 二、为什么今天热度高？

近期 AI 资本开支预期升温，市场对 800G/1.6T 高速光模块需求的关注度提升，带动相关公司热度上升。

## 三、需要看哪些风险？

需要关注行业周期、技术迭代、客户集中、订单节奏和估值波动。热度升温不代表风险消失。

本文仅作公开信息整理，不构成任何投资建议。`,
    xhsCards: [
      "今日人气第一：资金为什么盯上它？",
      `一句话看懂${company}：高速光模块核心供应商`,
      "增长逻辑：AI 算力建设拉动连接需求",
      "财务重点：看营收、毛利率和现金流",
      "风险提示：周期、客户集中、估值波动",
      "结论：更适合作为产业链观察样本",
    ],
    xhsCaption: `今天拆解东方财富人气榜第一：${company}。它为什么被市场盯上？AI 算力、光模块、财务质量和风险点，一次讲清楚。非投资建议，仅作公开信息整理。`,
    complianceResult: "低风险。已包含非投资建议声明；未发现明确买入、卖出、稳赚、必涨等表达。建议继续保留数据来源和风险提示。",
  };
}

function getModelProvider(config) {
  const preferred = config.modelProvider || "auto";
  const pickModel = (fallback) => config.modelName || fallback;

  if ((preferred === "auto" || preferred === "openai") && config.openaiApiKey) {
    return {
      name: "openai",
      apiKey: config.openaiApiKey,
      baseUrl: "https://api.openai.com/v1",
      model: pickModel("gpt-5.5"),
    };
  }

  if ((preferred === "auto" || preferred === "deepseek") && config.deepseekApiKey) {
    return {
      name: "deepseek",
      apiKey: config.deepseekApiKey,
      baseUrl: "https://api.deepseek.com",
      model: pickModel("deepseek-v4-flash"),
    };
  }

  if ((preferred === "auto" || preferred === "kimi") && config.kimiApiKey) {
    return {
      name: "kimi",
      apiKey: config.kimiApiKey,
      baseUrl: "https://api.moonshot.cn/v1",
      model: pickModel("kimi-k2.6"),
    };
  }

  if ((preferred === "auto" || preferred === "qwen") && config.qwenApiKey) {
    return {
      name: "qwen",
      apiKey: config.qwenApiKey,
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      model: pickModel("qwen-plus"),
    };
  }

  return null;
}

async function callChatModel({ config, messages, json = false, temperature = 0.35 }) {
  const provider = getModelProvider(config);
  if (!provider) {
    throw new Error("NO_MODEL_API_KEY");
  }

  const timeout = timeoutSignal(10000);
  let response;
  try {
    response = await fetch(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      signal: timeout.signal,
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: provider.model,
        messages,
        temperature,
        max_tokens: json ? 6200 : 3600,
        stream: false,
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    });
  } finally {
    timeout.cancel();
  }

  const raw = await response.text();
  if (!response.ok) {
    const detail = raw.slice(0, 500);
    const error = new Error(`MODEL_API_ERROR_${response.status}: ${detail}`);
    error.status = response.status;
    error.provider = provider.name;
    throw error;
  }

  const data = JSON.parse(raw);
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("MODEL_EMPTY_RESPONSE");
  }

  return {
    provider: provider.name,
    model: provider.model,
    content,
    usage: data.usage || null,
  };
}

function extractJsonObject(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("MODEL_JSON_PARSE_ERROR");
    return JSON.parse(match[0]);
  }
}

function normalizeReport(parsed, company, code) {
  const fallback = buildMockReport(company, code);
  return {
    generatedAt: new Date().toISOString(),
    company,
    code,
    title: parsed.title || fallback.title,
    researchDraft: parsed.researchDraft || fallback.researchDraft,
    titles: Array.isArray(parsed.titles) && parsed.titles.length ? parsed.titles.slice(0, 5) : fallback.titles,
    wechatArticle: parsed.wechatArticle || fallback.wechatArticle,
    xhsCards: Array.isArray(parsed.xhsCards) && parsed.xhsCards.length ? parsed.xhsCards.slice(0, 9) : fallback.xhsCards,
    xhsCaption: parsed.xhsCaption || fallback.xhsCaption,
    complianceResult: parsed.complianceResult || fallback.complianceResult,
  };
}

function inferTencentSymbol(code) {
  const normalized = String(code || "").trim().replace(/\D/g, "");
  if (!/^\d{6}$/.test(normalized)) return "";
  if (normalized.startsWith("6")) return `sh${normalized}`;
  if (normalized.startsWith("0") || normalized.startsWith("3")) return `sz${normalized}`;
  if (normalized.startsWith("8") || normalized.startsWith("4")) return `bj${normalized}`;
  return `sz${normalized}`;
}

async function fetchTextGbk(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      Referer: "https://stockapp.finance.qq.com/",
    },
  });
  if (!response.ok) {
    throw new Error(`MARKET_DATA_HTTP_${response.status}`);
  }
  return new TextDecoder("gbk").decode(await response.arrayBuffer());
}

async function resolveStockQuery(query) {
  const input = String(query || "").trim();
  if (!input) return { symbol: "sz300308", code: "300308", name: "中际旭创" };

  const codeSymbol = inferTencentSymbol(input);
  if (codeSymbol) {
    return { symbol: codeSymbol, code: codeSymbol.slice(2), name: "" };
  }

  const url = `https://smartbox.gtimg.cn/s3/?q=${encodeURIComponent(input)}&t=all`;
  const text = await fetchTextGbk(url);
  const match = text.match(/v_hint="([^"]*)"/);
  const first = match?.[1]?.split("^")?.[0] || "";
  const fields = first.split("~");
  if (fields.length < 3 || !fields[0] || !fields[1]) {
    throw new Error(`STOCK_NOT_FOUND:${input}`);
  }

  return {
    symbol: `${fields[0]}${fields[1]}`,
    code: fields[1],
    name: fields[2].replace(/\\u([\dA-Fa-f]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16))),
  };
}

async function fetchTencentQuote(query) {
  const resolved = await resolveStockQuery(query);
  const text = await fetchTextGbk(`https://qt.gtimg.cn/q=${resolved.symbol}`);
  const match = text.match(/="([^"]*)"/);
  if (!match) throw new Error(`QUOTE_NOT_FOUND:${resolved.symbol}`);
  const fields = match[1].split("~");
  if (!fields[1] || !fields[2]) throw new Error(`QUOTE_EMPTY:${resolved.symbol}`);

  return {
    source: "Tencent Finance realtime quote",
    symbol: resolved.symbol,
    name: fields[1] || resolved.name,
    code: fields[2] || resolved.code,
    price: fields[3],
    previousClose: fields[4],
    open: fields[5],
    volumeLots: fields[36],
    turnoverWan: fields[37],
    turnoverRate: fields[38],
    peTtm: fields[39],
    timestamp: fields[30],
    change: fields[31],
    changePercent: fields[32],
    high: fields[33],
    low: fields[34],
    amplitude: fields[43],
    marketCapYi: fields[44],
    circulatingMarketCapYi: fields[45],
    pb: fields[46],
  };
}

function formatMarketDataForPrompt(data) {
  return `数据源：${data.source}
证券：${data.name}（${data.code}，${data.symbol}）
行情时间：${data.timestamp}
最新价：${data.price}
涨跌额：${data.change}
涨跌幅：${data.changePercent}%
今开：${data.open}
昨收：${data.previousClose}
最高：${data.high}
最低：${data.low}
成交量（手）：${data.volumeLots}
成交额（万元）：${data.turnoverWan}
换手率：${data.turnoverRate}%
振幅：${data.amplitude}%
总市值（亿元）：${data.marketCapYi}
流通市值（亿元）：${data.circulatingMarketCapYi}
市盈率TTM：${data.peTtm}
市净率：${data.pb}`;
}

app.get("/api/stock/quote", async (req, res, next) => {
  try {
    const marketData = await fetchTencentQuote(req.query?.query || req.query?.code || req.query?.name || "300308");
    res.json({ ok: true, marketData });
  } catch (error) {
    next(error);
  }
});

app.get("/api/eastmoney/hot-news", async (_req, res, next) => {
  try {
    const result = await fetchEastmoneyHotNews();
    res.json({
      ok: true,
      source: result.source,
      updatedAt: new Date().toISOString(),
      list: result.list.slice(0, 20),
      message: result.source === "eastmoney" ? "已获取东方财富实时快讯。" : "东方财富实时接口暂不可用，已启用演示样例。",
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/eastmoney/news-detail", async (req, res, next) => {
  try {
    const news = req.body?.news || {};
    let content = news.content || news.summary || "";
    if (news.source !== "fallback") {
      try {
        const detail = await fetchNewsDetailFromUrl(news.url);
        if (detail && detail.length > content.length) content = detail;
      } catch (error) {
        console.warn("Eastmoney detail fetch failed:", error.message);
      }
    }
    res.json({
      ok: true,
      news: {
        ...news,
        content: content || news.summary || news.title || "",
      },
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/generate/news-analysis", async (req, res, next) => {
  try {
    const config = await readConfig();
    const news = req.body?.news || {};
    const audience = req.body?.audience || "普通投资者";
    const provider = getModelProvider(config);

    if (!provider) {
      res.json({
        ok: true,
        mode: "local-demo",
        message: "未配置大模型 API Key，已使用本地结构化演示解读。",
        analysis: buildLocalNewsAnalysis(news, audience),
      });
      return;
    }

    try {
      const modelResponse = await callChatModel({
        config,
        json: true,
        temperature: 0.28,
        messages: [
          {
            role: "system",
            content:
              "你是银行和券商场景的财经新闻复盘解读Agent。你必须基于用户提供的新闻标题、来源、时间、正文进行分析，不得编造具体行情或财务数字。输出要通俗、结构化、适合普通投资者和理财经理演示。禁止给出买卖建议、目标价、收益承诺。必须保留风险提示。严格输出JSON，不要输出Markdown代码块。",
          },
          {
            role: "user",
            content: `目标受众：${audience}

新闻标题：${news.title || ""}
新闻时间：${news.showTime || ""}
新闻来源：${news.media || "东方财富"}
新闻链接：${news.url || ""}
新闻正文：
${news.content || news.summary || ""}

请输出 JSON，字段必须包含：
{
  "title": "新闻标题",
  "topicType": "新闻类型，例如宏观政策/市场行情/产业事件/公司事件",
  "oneLine": "一句话通俗解读",
  "keywords": ["5-8个关键词"],
  "taskPlan": ["Agent如何自主拆解任务，5步"],
  "historyReview": ["历史相似事件复盘，3-4条，不得编造精确数字"],
  "impact": {
    "deposit": "对存款用户的影响",
    "fund": "对基金/理财用户的影响",
    "mortgage": "对房贷/购房用户的影响",
    "stock": "对股票用户的影响"
  },
  "scenarios": ["乐观推演", "中性推演", "谨慎推演"],
  "managerScript": "银行理财经理可以直接发给客户的话术，克制、合规、通俗",
  "compliance": "合规检查和边界提示"
}`,
          },
        ],
      });

      res.json({
        ok: true,
        mode: "model",
        provider: modelResponse.provider,
        model: modelResponse.model,
        usage: modelResponse.usage,
        message: `已调用 ${modelResponse.provider} / ${modelResponse.model} 生成 AI 深度解读。`,
        analysis: extractJsonObject(modelResponse.content),
      });
    } catch (error) {
      console.warn("Model news analysis failed, using local fallback:", error.message);
      res.json({
        ok: true,
        mode: "model-fallback",
        message: "大模型暂不可用或响应超时，已使用本地结构化解读兜底。",
        analysis: buildLocalNewsAnalysis(news, audience),
      });
    }
  } catch (error) {
    next(error);
  }
});

app.post("/api/generate/company-analysis", async (req, res, next) => {
  try {
    const config = await readConfig();
    const marketData = await fetchTencentQuote(req.body?.query || req.body?.code || req.body?.company || "300308");
    const company = marketData.name;
    const code = marketData.code;
    const provider = getModelProvider(config);

    if (!provider) {
      res.status(400).json({
        ok: false,
        mode: "missing-api-key",
        message: "未检测到模型 API Key，请先在系统设置里配置 DeepSeek/OpenAI/Kimi/Qwen API Key。",
      });
      return;
    }

    const modelResponse = await callChatModel({
      config,
      json: true,
      messages: [
        {
          role: "system",
          content:
            "你是严谨的A股上市公司深度研究助理。你需要输出结构完整、信息密度高、适合发布前人工审核的公司拆解。你只能基于用户给出的公司名称、股票代码、真实行情快照和公开信息常识做分析，不得编造具体财务数字。没有数据时必须写“需要进一步核验财报/公告数据”。所有投资相关表述必须克制，必须提示非投资建议。请严格输出JSON，不要输出Markdown代码块。",
        },
        {
          role: "user",
          content: `请为东方财富热度榜第一股票生成公司拆解内容。

公司：${company}
股票代码：${code}
真实行情数据：
${formatMarketDataForPrompt(marketData)}

请输出 JSON，字段必须包含：
{
  "title": "文章标题",
  "researchDraft": "完整公司深度研究底稿，至少2200字，必须分段并包含：1. 一句话结论；2. 今日热度和行情解读；3. 公司主营业务和收入来源拆解；4. 所处产业链位置、上游/下游/核心客户类型；5. 行业趋势和需求驱动；6. 竞争格局和可能的护城河；7. 财务观察框架，说明应重点核验哪些财报指标；8. 估值观察框架，说明PE/PB/市值位置如何解读但不得给目标价；9. 近期潜在催化因素；10. 核心风险；11. 需要继续核验的数据清单；12. 非投资建议声明。要求信息密度高，不能只写泛泛介绍。",
  "titles": ["3-5个标题备选"],
  "wechatArticle": "适配微信公众号的深度长文，至少2200字，不能只是researchDraft摘要，必须有完整文章开头、分节小标题、业务拆解、产业链分析、行情数据解读、财务观察框架、估值观察框架、风险提示、待核验数据清单、数据来源说明和非投资建议声明。提示词要求：${config.wechatPrompt}",
  "xhsCards": ["8-9张小红书图文卡片文案，每条不超过90字，覆盖公司定位、热度原因、业务拆解、产业链、财务关注、催化因素、风险、结论"],
  "xhsCaption": "适配小红书的标题/正文/标签，提示词要求：${config.xhsPrompt}",
  "complianceResult": "合规检查结果，提示词要求：${config.compliancePrompt}"
}

注意：
1. 不要写“建议买入/卖出”“稳赚”“必涨”“目标价”。
2. 不要编造具体财务数据。如果没有数据，用“需要进一步核验财报数据”。
3. 真实行情数据只能用于解释当日市场表现，不能推出投资建议。
4. 内容用于公众号和小红书发布前审核，宁可写“待核验”，也不要编造事实。
5. 公司拆解要有研究框架和判断链条，避免空泛口号。`,
        },
      ],
    });

    const parsed = extractJsonObject(modelResponse.content);
    const report = normalizeReport(parsed, company, code);

    res.json({
      ok: true,
      mode: "model",
      provider: modelResponse.provider,
      model: modelResponse.model,
      usage: modelResponse.usage,
      message: `已调用 ${modelResponse.provider} / ${modelResponse.model} 生成真实模型结果。`,
      marketData,
      report,
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/generate/workspace", async (req, res, next) => {
  try {
    const config = await readConfig();
    const type = req.body?.type || "titles";
    const draft = req.body?.draft || buildMockReport().researchDraft;
    const company = req.body?.company || "中际旭创";
    const code = req.body?.code || "300308";
    const prompts = {
      titles: "请基于底稿生成3个适合财经内容的标题。只输出标题，每行一个。",
      wechat: `请基于底稿改写为微信公众号深度长文，至少1800字。必须包含：公司一句话、热度来源、主营业务、产业链位置、行业逻辑、财务观察、估值观察、催化因素、风险提示、数据待核验清单、非投资建议声明。${config.wechatPrompt}`,
      xhs: `请基于底稿改写为小红书图文内容。${config.xhsPrompt}`,
      compliance: `请基于底稿做详细合规检查。输出风险等级、问题句子、为什么有风险、建议替代表达、是否缺少数据来源、是否缺少非投资建议声明。${config.compliancePrompt}`,
    };

    const modelResponse = await callChatModel({
      config,
      temperature: type === "titles" ? 0.55 : 0.35,
      messages: [
        {
          role: "system",
          content: "你是财经内容编辑和金融合规审核助手。必须避免明确荐股和收益承诺，内容需适配发布平台。",
        },
        {
          role: "user",
          content: `公司：${company}（${code}）

任务：${prompts[type] || prompts.titles}

底稿：
${draft}`,
        },
      ],
    });

    res.json({
      ok: true,
      type,
      inputLength: draft.length,
      provider: modelResponse.provider,
      model: modelResponse.model,
      usage: modelResponse.usage,
      content: modelResponse.content,
    });
  } catch (error) {
    next(error);
  }
});

if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*splat", (_req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.type("text").send("Run `npm run build` first, or use `npm run dev` for the frontend.");
  });
}

app.use((error, _req, res, _next) => {
  console.error(error);
  const message = error?.message || "local_config_error";
  if (message.startsWith("STOCK_NOT_FOUND")) {
    res.status(404).json({ ok: false, error: "stock_not_found", message: "没有找到匹配的股票，请输入更准确的公司名称或 6 位股票代码。" });
    return;
  }
  if (message.startsWith("MARKET_DATA") || message.startsWith("QUOTE_")) {
    res.status(502).json({ ok: false, error: "market_data_unavailable", message: "真实行情数据源暂时不可用，请稍后重试。" });
    return;
  }
  if (message === "NO_MODEL_API_KEY") {
    res.status(400).json({ ok: false, error: "missing_model_api_key", message: "未配置模型 API Key。" });
    return;
  }
  res.status(500).json({ ok: false, error: "server_error", message: message.slice(0, 300) });
});

app.listen(port, () => {
  console.log(`Local API running at http://localhost:${port}`);
  if (existsSync(distPath)) {
    console.log(`App available at http://localhost:${port}`);
  }
});
