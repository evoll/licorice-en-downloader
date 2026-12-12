import createServer from "cors-proxy";
import "dotenv/config";

const PORT = Number(process.env.PORT || 8787);
const PAGE_ORIGINS = (process.env.PAGE_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean);
const API_HOST = "api-prod.xteink.cc";
const FILE_HOSTS = new Set([
  "overseas-static-file.oss-ap-southeast-1.aliyuncs.com",
  "overseas-cdn-file.xteink.com"
]);
const MAX_FIRMWARE_BYTES = 0x7e0000 + 202;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const requests = new Map();

function rateLimit(req) {
  const key = req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = requests.get(key) || { start: now, count: 0 };
  if (now - entry.start > RATE_WINDOW_MS) {
    entry.start = now;
    entry.count = 0;
  }
  entry.count += 1;
  requests.set(key, entry);
  if (requests.size > 2000) {
    for (const [k, v] of requests) if (now - v.start > RATE_WINDOW_MS) requests.delete(k);
  }
  return entry.count > RATE_MAX ? "Rate limit exceeded" : "";
}
function reject(res, code, message, headers = {}) {
  res.writeHead(code, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify({ error: message }));
  return true;
}
function allowedTarget(req, res) {
  const pathname = req.url || "";
  const origin = req.headers.origin || "";
  if (origin && PAGE_ORIGINS.length && !PAGE_ORIGINS.includes(origin)) return reject(res, 403, "Origin not allowed");
  if (pathname.startsWith("/api/v1/check-update")) {
    if (req.method !== "GET") return reject(res, 405, "Method not allowed", { allow: "GET" });
    const query = new URLSearchParams(pathname.split("?")[1] || "");
    const models = new Set(["ESP32S3_X4_TL_SSD1677", "ESP32S3_X4_CLA_SSD1677"]);
    if (!models.has(query.get("device_type")) || query.get("ota_type") !== "1" ||
        query.get("lng") !== "en" || query.get("device_id") !== "" ||
        query.get("current_version") !== "V0.0.0") return reject(res, 400, "Unsupported update query");
    return false;
  }
  if (pathname.startsWith("/firmware?")) {
    if (req.method !== "GET") return reject(res, 405, "Method not allowed", { allow: "GET" });
    let target;
    try { target = new URL(new URLSearchParams(pathname.split("?")[1]).get("url")); } catch {}
    if (!target || target.protocol !== "https:" || !FILE_HOSTS.has(target.hostname) ||
        !target.pathname.endsWith(".xota") || target.username || target.password ||
        (target.port && target.port !== "443")) return reject(res, 400, "Untrusted firmware URL");
    return false;
  }
  return reject(res, 404, "Not found");
}
const server = createServer({
  proxyHttps: true,
  originWhitelist: PAGE_ORIGINS,
  maxRedirects: 3,
  removeHeaders: ["cookie", "authorization", "proxy-authorization"],
  isEmptyOriginAllowed: false,
  handleInitialRequest: allowedTarget,
  checkRateLimit: rateLimit,
  isAllowedToFollowRedirect: (req, res, proxyReq, proxyRes) => {
    const location = proxyRes.headers.location;
    if (!location) return false;
    let next;
    try { next = new URL(location, req.proxyState.location); } catch { return false; }
    if (next.protocol !== "https:") return false;
    return req.url.startsWith("/api/") ? next.hostname === API_HOST : FILE_HOSTS.has(next.hostname);
  },
  handleResponse: (req, res, proxyReq, proxyRes) => {
    const allowed = req.url.startsWith("/api/") ? new Set([API_HOST]) : FILE_HOSTS;
    if (!allowed.has(req.proxyState.location?.hostname)) return reject(res, 502, "Upstream redirect escaped the allowlist");
    const length = Number(proxyRes.headers["content-length"] || 0);
    if (req.url.startsWith("/firmware?") && length && length > MAX_FIRMWARE_BYTES) return reject(res, 413, "Firmware package exceeds size limit");
    return false;
  }
});
server.listen(PORT, () => console.log(`Licorice restricted CORS bridge listening on :${PORT}`));
