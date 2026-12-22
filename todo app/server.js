import express from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { q, init } from "./db.js";

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));
const WEEK = 7 * 864e5;
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const fail = (res, code, error) => res.status(code).json({ error });
const clean = (v) => (typeof v === "string" ? v.trim().slice(0, 500) : "");
const token = (req) => /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
const cookie = (req, res, value, maxAge) =>
  res.cookie("sid", value, { httpOnly: true, sameSite: "lax", secure: req.secure, maxAge });

app.use(async (req, res, next) => {
  const t = token(req);
  if (t) [req.user] = await q("SELECT u.id, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=$1 AND expires>now()", [sha(t)]);
  next();
});

async function startSession(req, res, user) {
  const t = crypto.randomBytes(32).toString("hex");
  await q("INSERT INTO sessions VALUES($1,$2,$3)", [sha(t), user.id, new Date(Date.now() + WEEK)]);
  cookie(req, res, t, WEEK);
  res.json({ email: user.email });
}

const tries = new Map();
setInterval(() => tries.clear(), 15 * 60e3).unref();
function creds(req, res, next) {
  const n = (tries.get(req.ip) || 0) + 1;
  tries.set(req.ip, n);
  if (n > 30) return fail(res, 429, "Too many attempts. Try again in 15 minutes.");
  req.email = clean(req.body?.email).toLowerCase();
  req.password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!req.email || !req.password) return fail(res, 400, "Enter both email and password.");
  next();
}

app.post("/api/signup", creds, async (req, res) => {
  if (!/^\S+@\S+\.\S+$/.test(req.email)) return fail(res, 400, "Enter a valid email address.");
  if (req.password.length < 8 || Buffer.byteLength(req.password) > 72) return fail(res, 400, "Use a password of 8 to 72 characters.");
  const [user] = await q("INSERT INTO users(email,hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id,email", [req.email, await bcrypt.hash(req.password, 12)]);
  if (!user) return fail(res, 409, "An account with this email already exists.");
  await startSession(req, res, user);
});
app.post("/api/login", creds, async (req, res) => {
  const [user] = await q("SELECT * FROM users WHERE email=$1", [req.email]);
  if (!user || !(await bcrypt.compare(req.password, user.hash))) return fail(res, 401, "Wrong email or password.");
  await startSession(req, res, user);
});
app.post("/api/logout", async (req, res) => {
  if (token(req)) await q("DELETE FROM sessions WHERE token=$1", [sha(token(req))]);
  res.clearCookie("sid").json({});
});

// Everything below needs a signed-in user
app.use("/api", (req, res, next) => (req.user ? next() : fail(res, 401, "Please log in.")));
const id = (v) => (/^\d{1,9}$/.test(v) ? Number(v) : 0);
const owned = "list_id IN (SELECT id FROM lists WHERE user_id=$2)";
const send = (res, row) => (row ? res.json(row) : fail(res, 404, "Not found."));

app.get("/api/me", (req, res) => res.json(req.user));
app.get("/api/lists", async (req, res) => {
  res.json(await q(`SELECT l.id, l.name, COALESCE(json_agg(json_build_object('id',i.id,'text',i.text,'done',i.done) ORDER BY i.done, i.id) FILTER (WHERE i.id IS NOT NULL), '[]') AS items
    FROM lists l LEFT JOIN items i ON i.list_id=l.id WHERE l.user_id=$1 GROUP BY l.id ORDER BY l.id`, [req.user.id]));
});
app.post("/api/lists", async (req, res) => {
  const name = clean(req.body?.name);
  if (!name) return fail(res, 400, "Give the list a name.");
  send(res, (await q("INSERT INTO lists(user_id,name) VALUES($1,$2) RETURNING id", [req.user.id, name]))[0]);
});
app.patch("/api/lists/:id", async (req, res) => {
  const name = clean(req.body?.name);
  if (!name) return fail(res, 400, "Give the list a name.");
  send(res, (await q("UPDATE lists SET name=$3 WHERE id=$1 AND user_id=$2 RETURNING id", [id(req.params.id), req.user.id, name]))[0]);
});
app.delete("/api/lists/:id", async (req, res) => {
  send(res, (await q("DELETE FROM lists WHERE id=$1 AND user_id=$2 RETURNING id", [id(req.params.id), req.user.id]))[0]);
});
app.post("/api/lists/:id/items", async (req, res) => {
  const text = clean(req.body?.text);
  if (!text) return fail(res, 400, "Type something to add.");
  send(res, (await q("INSERT INTO items(list_id,text) SELECT id,$3 FROM lists WHERE id=$1 AND user_id=$2 RETURNING id", [id(req.params.id), req.user.id, text]))[0]);
});
app.patch("/api/items/:id", async (req, res) => {
  const text = req.body?.text === undefined ? null : clean(req.body.text);
  const done = typeof req.body?.done === "boolean" ? req.body.done : null;
  if (text === "") return fail(res, 400, "Item text can't be empty.");
  send(res, (await q(`UPDATE items SET text=COALESCE($3,text), done=COALESCE($4,done) WHERE id=$1 AND ${owned} RETURNING id`, [id(req.params.id), req.user.id, text, done]))[0]);
});
app.delete("/api/items/:id", async (req, res) => {
  send(res, (await q(`DELETE FROM items WHERE id=$1 AND ${owned} RETURNING id`, [id(req.params.id), req.user.id]))[0]);
});

const page = (res) => res.set("Cache-Control", "no-store").sendFile("index.html", { root: "public" });
app.get("/", (req, res) => (req.user ? page(res) : res.redirect("/login")));
app.get(["/login", "/signup"], (req, res) => (req.user ? res.redirect("/") : page(res)));
app.get("/about", (req, res) => page(res));
app.use(express.static("public"));
app.use((err, req, res, next) => { console.error(err); fail(res, err.status || 500, "Something went wrong. Try again."); });

await init();
app.listen(process.env.PORT || 3000, () => console.log("Running"));
