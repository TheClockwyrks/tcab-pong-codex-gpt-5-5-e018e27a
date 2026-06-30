import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { resolve, join, extname, normalize } from "node:path";

const root = resolve(process.argv[2] || "dist");
const preferred = Number(process.env.PORT || 4173);
const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".png", "image/png"],
  [".mp4", "video/mp4"],
]);

function handler(req, res) {
  const url = new URL(req.url || "/", "http://localhost");
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === "/") pathname = "/index.html";
  const candidate = normalize(join(root, pathname));
  if (!candidate.startsWith(root)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const info = statSync(candidate);
    const file = info.isDirectory() ? join(candidate, "index.html") : candidate;
    res.writeHead(200, { "Content-Type": types.get(extname(file)) || "application/octet-stream" });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end("Not found");
  }
}

function listen(port) {
  const server = createServer(handler);
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") listen(port + 1);
    else throw error;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`http://127.0.0.1:${port}`);
  });
}

listen(preferred);
