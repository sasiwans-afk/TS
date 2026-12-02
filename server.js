// ระบบเปิดเคส Ticket - Node.js + MongoDB Atlas
const http = require("http");
const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const PORT = process.env.PORT || 3000;
const MONGO_URI = process.env.MONGO_URI;
const INDEX = path.join(__dirname, "public", "index.html");
const STATUS = ["open", "doing", "wait", "done"];
const PRI = ["low", "high", "crit"];
const TEXT = ["title", "name", "cat", "desc", "creator", "ch", "sa", "root", "resolved"];

let dbCol;

// ฟังก์ชันสร้างรหัส TK-0001 ถัดไปจากฐานข้อมูล
async function nextNo() {
  const last = await dbCol.find({}, { projection: { no: 1 } }).sort({ no: -1 }).limit(1).toArray();
  const maxNum = last.length ? (parseInt(last[0].no.slice(3), 10) || 0) : 0;
  return "TK-" + String(maxNum + 1).padStart(4, "0");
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

    if (url === "/api/tickets" && req.method === "GET") {
      const tickets = await dbCol.find({}, { projection: { _id: 0 } }).sort({ created: 1 }).toArray();
      return send(res, 200, tickets);
    }

    if (url === "/api/tickets" && req.method === "POST") {
      const b = clean(await readBody(req));
      if (!b.title || !b.name || !b.desc || !b.creator) return send(res, 400, { error: "ข้อมูลไม่ครบ" });
      const now = Date.now();
      const t = {
        status: "open",
        pri: "low",
        log: [{ t: now, m: "เปิดเคส" }],
        ...b,
        no: await nextNo(),
        created: now,
        upd: now
      };
      await dbCol.insertOne(t);
      delete t._id;
      return send(res, 201, t);
    }

    const m = url.match(/^\/api\/tickets\/(TK-\d+)$/);
    if (m) {
      const no = m[1];
      if (req.method === "PUT") {
        const updates = { ...clean(await readBody(req)), upd: Date.now() };
        const result = await dbCol.findOneAndUpdate(
          { no },
          { $set: updates },
          { returnDocument: "after", projection: { _id: 0 } }
        );
        if (!result) return send(res, 404, { error: "ไม่พบเคส" });
        return send(res, 200, result);
      }
      if (req.method === "DELETE") {
        const result = await dbCol.deleteOne({ no });
        if (result.deletedCount === 0) return send(res, 404, { error: "ไม่พบเคส" });
        return send(res, 200, { ok: true });
      }
    }
    send(res, 404, { error: "Not found" });
  } catch (e) {
    console.error(e);
    send(res, 400, { error: "คำขอไม่ถูกต้อง" });
  }
});

// เชื่อมต่อ MongoDB ก่อนเปิดเซิร์ฟเวอร์
async function start() {
  if (!MONGO_URI) {
    console.error("Error: ไม่พบตัวแปร MONGO_URI ใน Environment Variables");
    process.exit(1);
  }
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  dbCol = client.db("ticket_system").collection("tickets");
  console.log("Connected to MongoDB Atlas!");
  server.listen(PORT, () => console.log("Ticket system running on port " + PORT));
}

start().catch(err => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
