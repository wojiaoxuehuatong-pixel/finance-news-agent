# 财经新闻复盘解读 Agent

面向售前演示、展厅交互和产品功能展示的轻量化金融 Agent。系统自动获取东方财富热点新闻，用户点击新闻后即可生成结构化 AI 深度解读，无需手工粘贴新闻内容。

## 核心能力

- 自动获取东方财富热点新闻
- 点击新闻查看摘要或正文
- 接入 DeepSeek、OpenAI、通义千问或 Kimi
- 自动拆解分析任务和影响路径
- 生成历史事件复盘与三种情景推演
- 分析存款、基金、房贷和股票用户影响
- 生成银行理财经理客户沟通话术
- 自动加入非荐股、非收益承诺等合规边界
- 新闻源暂不可用时自动切换演示样例

## 项目结构

```text
src/                         前端页面与样式
functions/api/[[path]].js    Cloudflare Pages Functions 后端
server.mjs                   本地 Node.js 后端
doc/财经新闻复盘解读Agent/    产品说明
doc/Cloudflare部署说明/       公网部署说明
```

## 本地运行

```bash
npm install
npm run local
```

打开：

```text
http://localhost:8787/
```

## 大模型配置

复制 `.env.example` 中的配置项，并至少提供一个模型 API Key。真实 Key 不要提交到 GitHub。

本地页面也支持通过“大模型配置”进行设置，配置保存在：

```text
.local/config.json
```

`.local` 已加入 `.gitignore`，不会上传到代码仓库。

## Cloudflare 部署

该仓库可以直接连接 Cloudflare Pages：

```text
Framework preset: Vite
Build command: npm run build
Build output directory: dist
Root directory: 留空
```

生产环境的大模型 API Key 需要配置在 Cloudflare 的环境变量中，详细步骤见 `doc/Cloudflare部署说明/部署说明.md`。

## 合规说明

本项目用于公开财经新闻解读和投资者教育演示，不提供具体买卖建议、目标价或收益承诺，输出内容不构成投资建议。
