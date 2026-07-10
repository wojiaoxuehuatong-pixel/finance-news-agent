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

const defaultConfig = {
  modelProvider: "auto",
  modelName: "",
  openaiApiKey: "",
  deepseekApiKey: "",
  qwenApiKey: "",
  kimiApiKey: "",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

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
        "User-Agent": "Mozilla/5.0 AppleWebKit/537.36 Chrome/126 Safari/537.36",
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

  const attempts = await Promise.allSettled(
    endpoints.map(async (url) => {
      const text = await fetchTextUtf8(url, { timeoutMs: 2500 });
      const jsonText = text.replace(/^[^(]*\(/, "").replace(/\);?$/, "");
      const data = JSON.parse(jsonText);
      const list = extractListCandidates(data).map(normalizeFastNewsItem).filter((item) => item.title);
      return { url, list };
    }),
  );

  for (const attempt of attempts) {
    if (attempt.status === "fulfilled" && attempt.value.list.length) {
      return { source: "eastmoney", list: attempt.value.list };
    }
  }

  return { source: "fallback", list: demoHotNews };
}

async function fetchNewsDetailFromUrl(url) {
  if (!url || !/^https?:\/\/([a-z0-9-]+\.)?eastmoney\.com\//i.test(url)) return "";
  const html = await fetchTextUtf8(url, { timeoutMs: 3000 });
  const articleMatch =
    html.match(/<div[^>]+id=["']ContentBody["'][^>]*>([\s\S]*?)<\/div>\s*<div/i) ||
    html.match(/<div[^>]+class=["'][^"']*txtinfos[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  return stripTags(articleMatch?.[1] || html).slice(0, 4500);
}

function readConfig(env = {}) {
  return {
    ...defaultConfig,
    modelProvider: env.MODEL_PROVIDER || env.modelProvider || defaultConfig.modelProvider,
    modelName: env.MODEL_NAME || env.modelName || defaultConfig.modelName,
    openaiApiKey: env.OPENAI_API_KEY || "",
    deepseekApiKey: env.DEEPSEEK_API_KEY || "",
    qwenApiKey: env.QWEN_API_KEY || "",
    kimiApiKey: env.KIMI_API_KEY || "",
  };
}

function redactConfig(config) {
  const secretFields = ["openaiApiKey", "qwenApiKey", "deepseekApiKey", "kimiApiKey"];
  return Object.fromEntries(
    Object.entries(config).map(([key, value]) => [
      key,
      secretFields.includes(key)
        ? { configured: Boolean(value), preview: value ? `${String(value).slice(0, 6)}...${String(value).slice(-4)}` : "" }
        : value,
    ]),
  );
}

function getModelProvider(config) {
  const preferred = config.modelProvider || "auto";
  const pickModel = (fallback) => config.modelName || fallback;

  if ((preferred === "auto" || preferred === "openai") && config.openaiApiKey) {
    return { name: "openai", apiKey: config.openaiApiKey, baseUrl: "https://api.openai.com/v1", model: pickModel("gpt-5.5") };
  }
  if ((preferred === "auto" || preferred === "deepseek") && config.deepseekApiKey) {
    return { name: "deepseek", apiKey: config.deepseekApiKey, baseUrl: "https://api.deepseek.com", model: pickModel("deepseek-v4-flash") };
  }
  if ((preferred === "auto" || preferred === "kimi") && config.kimiApiKey) {
    return { name: "kimi", apiKey: config.kimiApiKey, baseUrl: "https://api.moonshot.cn/v1", model: pickModel("kimi-k2.6") };
  }
  if ((preferred === "auto" || preferred === "qwen") && config.qwenApiKey) {
    return { name: "qwen", apiKey: config.qwenApiKey, baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: pickModel("qwen-plus") };
  }
  return null;
}

async function callChatModel({ config, messages, json: jsonMode = false, temperature = 0.35 }) {
  const provider = getModelProvider(config);
  if (!provider) throw new Error("NO_MODEL_API_KEY");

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
        max_tokens: jsonMode ? 6200 : 3600,
        stream: false,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
    });
  } finally {
    timeout.cancel();
  }

  const raw = await response.text();
  if (!response.ok) throw new Error(`MODEL_API_ERROR_${response.status}: ${raw.slice(0, 500)}`);
  const data = JSON.parse(raw);
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("MODEL_EMPTY_RESPONSE");
  return { provider: provider.name, model: provider.model, content, usage: data.usage || null };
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

async function handleNewsAnalysis(request, env) {
  const config = readConfig(env);
  const body = await request.json().catch(() => ({}));
  const news = body.news || {};
  const audience = body.audience || "普通投资者";
  const provider = getModelProvider(config);

  if (!provider) {
    return json({
      ok: true,
      mode: "local-demo",
      message: "未配置大模型 API Key，已使用本地结构化演示解读。",
      analysis: buildLocalNewsAnalysis(news, audience),
    });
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

    return json({
      ok: true,
      mode: "model",
      provider: modelResponse.provider,
      model: modelResponse.model,
      usage: modelResponse.usage,
      message: `已调用 ${modelResponse.provider} / ${modelResponse.model} 生成 AI 深度解读。`,
      analysis: extractJsonObject(modelResponse.content),
    });
  } catch (error) {
    return json({
      ok: true,
      mode: "model-fallback",
      message: "大模型暂不可用或响应超时，已使用本地结构化解读兜底。",
      analysis: buildLocalNewsAnalysis(news, audience),
    });
  }
}

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "GET" && path === "/api/health") {
    return json({ ok: true, service: "finance-news-agent-cloudflare", runtime: "cloudflare-pages" });
  }

  if (request.method === "GET" && path === "/api/config") {
    return json({ ...redactConfig(readConfig(env)), runtime: "cloudflare-pages", configMode: "environment" });
  }

  if (request.method === "POST" && path === "/api/config") {
    return json({
      ok: true,
      notPersisted: true,
      config: { ...redactConfig(readConfig(env)), runtime: "cloudflare-pages", configMode: "environment" },
      message: "Cloudflare 生产环境不在页面保存 API Key，请在 Cloudflare Pages 的 Environment variables 中配置。",
    });
  }

  if (request.method === "GET" && path === "/api/eastmoney/hot-news") {
    const result = await fetchEastmoneyHotNews();
    return json({
      ok: true,
      source: result.source,
      updatedAt: new Date().toISOString(),
      list: result.list.slice(0, 20),
      message: result.source === "eastmoney" ? "已获取东方财富实时快讯。" : "东方财富实时接口暂不可用，已启用演示样例。",
    });
  }

  if (request.method === "POST" && path === "/api/eastmoney/news-detail") {
    const body = await request.json().catch(() => ({}));
    const news = body.news || {};
    let content = news.content || news.summary || "";
    if (news.source !== "fallback") {
      try {
        const detail = await fetchNewsDetailFromUrl(news.url);
        if (detail && detail.length > content.length) content = detail;
      } catch {
        // Keep the summary when the source blocks detail scraping.
      }
    }
    return json({ ok: true, news: { ...news, content: content || news.summary || news.title || "" } });
  }

  if (request.method === "POST" && path === "/api/generate/news-analysis") {
    return handleNewsAnalysis(request, env);
  }

  return json({ ok: false, error: "not_found", message: "API route not found." }, 404);
}

export async function onRequest({ request, env }) {
  try {
    return await handleRequest(request, env);
  } catch (error) {
    return json({ ok: false, error: "server_error", message: String(error?.message || error).slice(0, 300) }, 500);
  }
}
