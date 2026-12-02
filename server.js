// ระบบเปิดเคส Ticket - Node.js (ไม่ใช้ไลบรารีภายนอก)
// เก็บข้อมูลที่ data/tickets.json  |  รัน: node server.js  |  เปิด http://localhost:3000
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const DATA = path.join(__dirname, "data", "tickets.json");
const INDEX = path.join(__dirname, "public", "index.html");
const STATUS = ["open", "doing", "wait", "done"];
const PRI = ["low", "high", "crit"];
const TEXT = ["title", "name", "cat", "desc", "creator", "ch", "sa", "root", "resolved"];

fs.mkdirSync(path.dirname(DATA), { recursive: true });
let tickets = [];
try { tickets = JSON.parse(fs.readFileSync(DATA, "utf8")); } catch {}

function persist() {
  fs.writeFileSync(DATA + ".tmp", JSON.stringify(tickets, null, 2));
  fs.renameSync(DATA + ".tmp", DATA);
}

function nextNo() {
  const n = tickets.reduce((m, t) => Math.max(m, parseInt(t.no.slice(3), 10) || 0), 0) + 1;
  return "TK-" + String(n).padStart(4, "0");
}

// คัดเฉพาะฟิลด์ที่อนุญาต และจำกัดความยาว
function clean(b) {
  const o = {};
  for (const k of TEXT) if (typeof b[k] === "string") o[k] = b[k].trim().slice(0, 5000);
  if (STATUS.includes(b.status)) o.status = b.status;
  if (PRI.includes(b.pri)) o.pri = b.pri;
  if (Array.isArray(b.log))
    o.log = b.log.slice(-500).map(l => ({ t: Number(l.t) || Date.now(), m: String(l.m || "").slice(0, 5000) }));
  return o;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = "";
    req.on("data", c => { d += c; if (d.length > 1e6) { reject(new Error("too large")); req.destroy(); } });
    req.on("end", () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); } });
  });
}

function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  try {
    if (req.method === "GET" && (url === "/" || url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(fs.readFileSync(INDEX));
    }
    if (url === "/api/tickets" && req.method === "GET") return send(res, 200, tickets);

    if (url === "/api/tickets" && req.method === "POST") {
      const b = clean(await readBody(req));
      if (!b.title || !b.name || !b.desc || !b.creator) return send(res, 400, { error: "ข้อมูลไม่ครบ" });
      const now = Date.now();
      const t = { status: "open", pri: "low", log: [{ t: now, m: "เปิดเคส" }], ...b, no: nextNo(), created: now, upd: now };
      tickets.push(t);
      persist();
      return send(res, 201, t);
    }

    const m = url.match(/^\/api\/tickets\/(TK-\d+)$/);
    if (m) {
      const i = tickets.findIndex(t => t.no === m[1]);
      if (i < 0) return send(res, 404, { error: "ไม่พบเคส" });
      if (req.method === "PUT") {
        tickets[i] = { ...tickets[i], ...clean(await readBody(req)), upd: Date.now() };
        persist();
        return send(res, 200, tickets[i]);
      }
      if (req.method === "DELETE") {
        tickets.splice(i, 1);
        persist();
        return send(res, 200, { ok: true });
      }
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 400, { error: "คำขอไม่ถูกต้อง" });
  }
});

server.listen(PORT, () => console.log("Ticket system running at http://localhost:" + PORT));
