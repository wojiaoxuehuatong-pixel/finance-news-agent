import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { onRequest } from "./functions/api/[[path]].js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT ?? 8787);
const distPath = path.join(__dirname, "dist");

app.use("/api", express.raw({ type: () => true, limit: "512kb" }), async (req, res) => {
  try {
    const protocol = req.headers["x-forwarded-proto"] || "http";
    const host = req.headers.host || `localhost:${port}`;
    const requestUrl = `${protocol}://${host}${req.originalUrl}`;
    const headers = new Headers();

    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
      else if (value !== undefined) headers.set(name, value);
    }

    const hasBody = !["GET", "HEAD"].includes(req.method);
    const request = new Request(requestUrl, {
      method: req.method,
      headers,
      ...(hasBody && req.body?.length ? { body: req.body } : {}),
    });

    const response = await onRequest({ request, env: process.env });
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: "local_adapter_error", message: error?.message || "本地接口调用失败" });
  }
});

app.use(express.static(distPath));
app.use((_req, res) => res.sendFile(path.join(distPath, "index.html")));

app.listen(port, () => {
  console.log(`财经解读Agent本地服务：http://localhost:${port}`);
});
