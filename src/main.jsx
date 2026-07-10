import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Banknote,
  BarChart3,
  Bot,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  Gauge,
  History,
  KeyRound,
  Landmark,
  LineChart,
  Loader2,
  MessageSquareText,
  Newspaper,
  PieChart,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  UserRound,
  WalletCards,
} from "lucide-react";
import "./styles.css";

const fallbackAnalysis = {
  title: "请选择一条东方财富热点新闻",
  topicType: "等待新闻选择",
  oneLine: "左侧会自动加载东方财富热点新闻，点击任意新闻后，系统会抓取内容并生成 AI 深度解读。",
  keywords: ["东方财富", "热点新闻", "AI解读", "结构化输出"],
  taskPlan: ["获取热点新闻", "抓取新闻详情", "识别新闻类型", "拆解影响路径", "输出话术和风控提示"],
  historyReview: ["等待选择新闻后生成历史复盘。"],
  impact: {
    deposit: "等待分析。",
    fund: "等待分析。",
    mortgage: "等待分析。",
    stock: "等待分析。",
  },
  scenarios: ["等待选择新闻后生成乐观推演。", "等待选择新闻后生成中性推演。", "等待选择新闻后生成谨慎推演。"],
  managerScript: "选择一条新闻后生成可直接发送给客户的理财经理话术。",
  compliance: "默认不提供买卖建议、目标价或收益承诺。",
};

function Stat({ icon: Icon, label, value, hint }) {
  return (
    <article className="stat">
      <span className="stat-icon">
        <Icon size={18} />
      </span>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return String(value)
    .split(/\n|；|;/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function App() {
  const [newsList, setNewsList] = useState([]);
  const [selectedNews, setSelectedNews] = useState(null);
  const [analysis, setAnalysis] = useState(fallbackAnalysis);
  const [audience, setAudience] = useState("普通投资者");
  const [loadingNews, setLoadingNews] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [newsStatus, setNewsStatus] = useState("正在连接东方财富实时新闻源...");
  const [analysisStatus, setAnalysisStatus] = useState("等待选择新闻");
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState({
    modelProvider: "auto",
    modelName: "",
    openaiApiKey: "",
    deepseekApiKey: "",
    qwenApiKey: "",
    kimiApiKey: "",
  });
  const [configured, setConfigured] = useState({});

  useEffect(() => {
    loadConfig();
    loadHotNews();
  }, []);

  async function loadConfig() {
    try {
      const response = await fetch("/api/config");
      if (!response.ok) throw new Error("config unavailable");
      const data = await response.json();
      setConfigured(data);
      setConfig((current) => ({
        ...current,
        modelProvider: data.modelProvider || "auto",
        modelName: data.modelName || "",
      }));
      if (data.runtime === "cloudflare-pages") {
        setAnalysisStatus("Cloudflare 部署环境请在 Pages 环境变量中配置模型 Key");
      }
    } catch {
      setConfigured({});
    }
  }

  async function saveConfig(event) {
    event.preventDefault();
    setAnalysisStatus("正在保存模型配置...");
    try {
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!response.ok) throw new Error("save failed");
      const data = await response.json();
      setConfigured(data.config);
      setConfig((current) => ({
        ...current,
        openaiApiKey: "",
        deepseekApiKey: "",
        qwenApiKey: "",
        kimiApiKey: "",
      }));
      setAnalysisStatus(data.notPersisted ? data.message : "模型配置已保存，下一次解读将自动调用大模型");
    } catch {
      setAnalysisStatus("配置保存失败，请确认本地服务运行正常");
    }
  }

  async function loadHotNews() {
    setLoadingNews(true);
    setNewsStatus("正在拉取东方财富实时热点新闻...");
    try {
      const response = await fetch("/api/eastmoney/hot-news");
      if (!response.ok) throw new Error("news fetch failed");
      const data = await response.json();
      setNewsList(data.list || []);
      setNewsStatus(data.message || "热点新闻已更新");
      if (!selectedNews && data.list?.[0]) {
        handleSelectNews(data.list[0]);
      }
    } catch {
      setNewsStatus("新闻源暂不可用，请稍后刷新");
    } finally {
      setLoadingNews(false);
    }
  }

  async function handleSelectNews(news) {
    setSelectedNews(news);
    setAnalyzing(true);
    setAnalysisStatus("正在抓取新闻详情并调用 AI 深度解读...");
    try {
      const detailResponse = await fetch("/api/eastmoney/news-detail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ news }),
      });
      if (!detailResponse.ok) throw new Error("detail failed");
      const detailData = await detailResponse.json();
      const fullNews = detailData.news;
      setSelectedNews(fullNews);

      const analysisResponse = await fetch("/api/generate/news-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ news: fullNews, audience }),
      });
      if (!analysisResponse.ok) throw new Error("analysis failed");
      const analysisData = await analysisResponse.json();
      setAnalysis({ ...fallbackAnalysis, ...analysisData.analysis });
      setAnalysisStatus(analysisData.message || "AI 深度解读已生成");
    } catch {
      setAnalysisStatus("解读失败，已保留当前内容；可刷新热点新闻后重试");
    } finally {
      setAnalyzing(false);
    }
  }

  useEffect(() => {
    if (selectedNews) {
      handleSelectNews(selectedNews);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience]);

  const tickerItems = useMemo(() => {
    const titles = newsList.slice(0, 8).map((item) => item.title);
    return titles.length ? titles : ["东方财富热点新闻接入中", "AI深度解读待命", "合规话术自动生成", "历史事件复盘"];
  }, [newsList]);

  const impact = analysis.impact || fallbackAnalysis.impact;
  const impactCards = [
    { icon: Banknote, title: "存款用户", text: impact.deposit },
    { icon: PieChart, title: "基金/理财", text: impact.fund },
    { icon: Building2, title: "房贷用户", text: impact.mortgage },
    { icon: LineChart, title: "股票用户", text: impact.stock },
  ];

  return (
    <main className="app">
      <div className="market-ticker" aria-hidden="true">
        <div>
          {tickerItems.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <div className="product-mark">
            <Radio size={20} />
            <span>东方财富实时热点 · AI 深度解读 Agent</span>
          </div>
          <h1>自动获取热点新闻，点击即生成金融级复盘解读</h1>
          <p>
            不需要手动输入新闻。系统自动拉取东方财富热点快讯，售前演示时点击一条新闻，即可展示 Agent 的新闻抓取、任务拆解、历史复盘、多维推演和理财经理话术生成能力。
          </p>
          <div className="hero-actions">
            <button onClick={loadHotNews} className="primary" disabled={loadingNews}>
              {loadingNews ? <Loader2 className="spin" size={18} /> : <RefreshCw size={18} />}
              {loadingNews ? "刷新中" : "刷新热点新闻"}
            </button>
            <button onClick={() => setShowConfig((value) => !value)} className="secondary">
              <Settings size={18} />
              大模型配置
            </button>
          </div>
          <p className="status-line">{newsStatus}</p>
        </div>

        <div className="agent-card">
          <div className="matrix-lines" aria-hidden="true">
            {Array.from({ length: 18 }).map((_, index) => (
              <i key={index} style={{ "--delay": `${index * 90}ms`, "--x": `${6 + index * 5}%` }} />
            ))}
          </div>
          <div className="agent-card-head">
            <span>Realtime Agent Core</span>
            <b>{analyzing ? "ANALYZING" : "READY"}</b>
          </div>
          <div className="agent-orbit">
            <div>
              {analyzing ? <Loader2 className="spin" size={42} /> : <Bot size={42} />}
              <strong>{newsList.length || "--"}</strong>
              <span>热点新闻队列</span>
            </div>
          </div>
          <div className="mini-flow">
            <span>实时新闻</span>
            <ArrowRight size={16} />
            <span>自动抓取</span>
            <ArrowRight size={16} />
            <span>AI解读</span>
          </div>
        </div>
      </section>

      {showConfig ? (
        <section className="config-panel">
          <div className="section-title">
            <KeyRound size={20} />
            <div>
              <p>MODEL CONFIG</p>
              <h2>大模型配置</h2>
            </div>
          </div>
          <form className="config-form" onSubmit={saveConfig}>
            <label>
              模型供应商
              <select value={config.modelProvider} onChange={(event) => setConfig((current) => ({ ...current, modelProvider: event.target.value }))}>
                <option value="auto">自动选择已配置 Key</option>
                <option value="openai">OpenAI</option>
                <option value="deepseek">DeepSeek</option>
                <option value="qwen">通义千问</option>
                <option value="kimi">Kimi</option>
              </select>
            </label>
            <label>
              模型名称
              <input value={config.modelName} onChange={(event) => setConfig((current) => ({ ...current, modelName: event.target.value }))} placeholder="可选，例如 gpt-5.5 / deepseek-chat / qwen-plus" />
            </label>
            <label>
              OpenAI Key {configured.openaiApiKey?.configured ? `已配置：${configured.openaiApiKey.preview}` : ""}
              <input type="password" value={config.openaiApiKey} onChange={(event) => setConfig((current) => ({ ...current, openaiApiKey: event.target.value }))} placeholder="sk-..." />
            </label>
            <label>
              DeepSeek Key {configured.deepseekApiKey?.configured ? `已配置：${configured.deepseekApiKey.preview}` : ""}
              <input type="password" value={config.deepseekApiKey} onChange={(event) => setConfig((current) => ({ ...current, deepseekApiKey: event.target.value }))} placeholder="可选" />
            </label>
            <label>
              通义千问 Key {configured.qwenApiKey?.configured ? `已配置：${configured.qwenApiKey.preview}` : ""}
              <input type="password" value={config.qwenApiKey} onChange={(event) => setConfig((current) => ({ ...current, qwenApiKey: event.target.value }))} placeholder="可选" />
            </label>
            <label>
              Kimi Key {configured.kimiApiKey?.configured ? `已配置：${configured.kimiApiKey.preview}` : ""}
              <input type="password" value={config.kimiApiKey} onChange={(event) => setConfig((current) => ({ ...current, kimiApiKey: event.target.value }))} placeholder="可选" />
            </label>
            <button className="primary" type="submit">保存模型配置</button>
          </form>
        </section>
      ) : null}

      <section className="console">
        <aside className="input-panel news-panel">
          <div className="section-title">
            <Newspaper size={20} />
            <div>
              <p>EASTMONEY LIVE</p>
              <h2>东方财富热点新闻</h2>
            </div>
          </div>
          <div className="segment">
            {["普通投资者", "理财经理", "展厅观众"].map((item) => (
              <button key={item} className={audience === item ? "selected" : ""} onClick={() => setAudience(item)}>
                {item}
              </button>
            ))}
          </div>
          <div className="news-list">
            {newsList.map((item) => (
              <button key={item.id} className={selectedNews?.id === item.id ? "news-item active" : "news-item"} onClick={() => handleSelectNews(item)}>
                <span>{item.showTime || "实时"}</span>
                <strong>{item.title}</strong>
                <small>{item.media || "东方财富"} · {item.source === "fallback" ? "演示样例" : "实时获取"}</small>
              </button>
            ))}
          </div>
        </aside>

        <section className="output-panel">
          <div className="metrics">
            <Stat icon={Target} label="新闻类型" value={analysis.topicType} hint="AI 自动识别" />
            <Stat icon={Gauge} label="解读链路" value="抓取+复盘+推演" hint={analysisStatus} />
            <Stat icon={ShieldCheck} label="合规策略" value="非荐股" hint="默认金融风控" />
          </div>

          <article className="result-card summary-card">
            <div className="card-head">
              <div>
                <p>SELECTED NEWS</p>
                <h2>{selectedNews?.title || "等待选择新闻"}</h2>
              </div>
              {selectedNews?.url ? (
                <a className="open-link" href={selectedNews.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={18} />
                </a>
              ) : (
                <BadgeCheck size={22} />
              )}
            </div>
            <p>{selectedNews?.content || selectedNews?.summary || "点击左侧东方财富新闻后，这里会展示抓取到的新闻摘要或正文。"}</p>
            <div className="keyword-row">
              {asList(analysis.keywords).map((word) => (
                <span key={word}>{word}</span>
              ))}
            </div>
          </article>

          <article className="result-card summary-card">
            <div className="card-head">
              <div>
                <p>AI DEEP READ</p>
                <h2>一句话深度解读</h2>
              </div>
              {analyzing ? <Loader2 className="spin" size={22} /> : <BadgeCheck size={22} />}
            </div>
            <p>{analysis.oneLine}</p>
          </article>

          <div className="grid-two">
            <article className="result-card">
              <div className="card-head">
                <div>
                  <p>AGENT PLAN</p>
                  <h2>自主任务拆解</h2>
                </div>
                <ClipboardList size={22} />
              </div>
              <div className="step-list">
                {asList(analysis.taskPlan).map((item, index) => (
                  <div key={item}>
                    <b>{index + 1}</b>
                    <span>
                      <strong>{item}</strong>
                      <small>Agent 自动完成</small>
                    </span>
                    <CheckCircle2 size={17} />
                  </div>
                ))}
              </div>
            </article>

            <article className="result-card">
              <div className="card-head">
                <div>
                  <p>HISTORY REVIEW</p>
                  <h2>历史事件复盘</h2>
                </div>
                <History size={22} />
              </div>
              <div className="case-list">
                {asList(analysis.historyReview).map((item, index) => (
                  <div key={item}>
                    <strong>{String(index + 1).padStart(2, "0")}</strong>
                    <span>相似场景</span>
                    <p>{item}</p>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <article className="result-card">
            <div className="card-head">
              <div>
                <p>MULTI IMPACT</p>
                <h2>对不同资产和用户的实操影响</h2>
              </div>
              <WalletCards size={22} />
            </div>
            <div className="impact-grid">
              {impactCards.map((card) => {
                const Icon = card.icon;
                return (
                  <section key={card.title}>
                    <Icon size={22} />
                    <div>
                      <h3>{card.title}</h3>
                      <span>影响拆解</span>
                    </div>
                    <p>{card.text}</p>
                  </section>
                );
              })}
            </div>
          </article>

          <div className="grid-two">
            <article className="result-card">
              <div className="card-head">
                <div>
                  <p>SCENARIO</p>
                  <h2>三种情景推演</h2>
                </div>
                <BarChart3 size={22} />
              </div>
              <div className="scenario-list">
                {asList(analysis.scenarios).map((item, index) => (
                  <div key={item}>
                    {index === 0 ? <TrendingUp size={18} /> : index === 1 ? <Landmark size={18} /> : <TrendingDown size={18} />}
                    <strong>{index === 0 ? "乐观" : index === 1 ? "中性" : "谨慎"}</strong>
                    <p>{item}</p>
                  </div>
                ))}
              </div>
            </article>

            <article className="result-card">
              <div className="card-head">
                <div>
                  <p>B SIDE SCRIPT</p>
                  <h2>理财经理客户话术</h2>
                </div>
                <MessageSquareText size={22} />
              </div>
              <p className="script">{analysis.managerScript}</p>
            </article>
          </div>

          <article className="result-card compliance">
            <div className="card-head">
              <div>
                <p>COMPLIANCE</p>
                <h2>金融合规输出边界</h2>
              </div>
              <AlertTriangle size={22} />
            </div>
            <div className="compliance-grid">
              <span><CheckCircle2 size={16} /> 只做公开新闻解读</span>
              <span><CheckCircle2 size={16} /> 不给买卖点和目标价</span>
              <span><CheckCircle2 size={16} /> 不承诺收益、不暗示稳赚</span>
              <span><CheckCircle2 size={16} /> 强制加入风险提示</span>
            </div>
            <p>{analysis.compliance}</p>
          </article>
        </section>
      </section>

      <section className="value-band">
        <article>
          <UserRound size={24} />
          <h2>C端价值</h2>
          <p>用户无需阅读长篇专业新闻，点击热点即可获得存款、基金、房贷、股票影响解读。</p>
        </article>
        <article>
          <BriefcaseBusiness size={24} />
          <h2>B端价值</h2>
          <p>理财经理自动生成客户话术，适合客户群发、投教材料初稿和展厅互动演示。</p>
        </article>
        <article>
          <FileText size={24} />
          <h2>产品差异化</h2>
          <p>从实时新闻抓取到主动拆解、复盘和推演，体现 Agent 区别于 FAQ 客服的能力。</p>
        </article>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
