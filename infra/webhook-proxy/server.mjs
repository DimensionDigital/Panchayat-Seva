import http from "node:http";

const host = process.env.WEBHOOK_PROXY_HOST || "127.0.0.1";
const port = Number(process.env.WEBHOOK_PROXY_PORT || 8080);
const target = new URL(process.env.API_INTERNAL_URL || "http://127.0.0.1:3001");

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/webhook/whatsapp") {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
    return;
  }
  const headers = { ...req.headers, host: target.host };
  const proxy = http.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      method: req.method,
      path: `/webhook/whatsapp${url.search}`,
      headers,
    },
    (upstream) => {
      res.writeHead(upstream.statusCode || 502, upstream.headers);
      upstream.pipe(res);
    },
  );
  proxy.on("error", () => {
    res.writeHead(502, { "content-type": "text/plain" });
    res.end("Webhook upstream unavailable");
  });
  req.pipe(proxy);
});

server.listen(port, host, () => {
  console.log(`Webhook proxy listening on http://${host}:${port}/webhook/whatsapp`);
});
