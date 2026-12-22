import "./env.js";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { analyzeMeal } from "./analyze.js";
import { db, LOCK_MS, type Contact, type Settings, type User } from "./db.js";
import { startScheduler } from "./scheduler.js";
import { alertRandomContact } from "./sms.js";

const UPLOAD_DIR = path.resolve("uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(express.json());
// 개발용: 웹 미리보기(다른 포트)에서 호출 허용
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

type AuthedRequest = Request & { user: User };

function auth(req: Request, res: Response, next: NextFunction) {
  const token = req.header("authorization")?.replace(/^Bearer /, "");
  const user = token && (db.prepare("SELECT * FROM users WHERE token = ?").get(token) as User | undefined);
  if (!user) return res.status(401).json({ error: "로그인이 필요해요" });
  (req as AuthedRequest).user = user;
  next();
}

// ---------- 가입 ----------
app.post("/users", (req, res) => {
  const name = z.string().trim().min(1).max(20).safeParse(req.body?.name);
  if (!name.success) return res.status(400).json({ error: "이름을 입력해 주세요" });
  const user: User = {
    id: crypto.randomUUID(),
    token: crypto.randomBytes(32).toString("hex"),
    name: name.data,
    created_at: Date.now(),
  };
  db.prepare("INSERT INTO users (id, token, name, created_at) VALUES (?, ?, ?, ?)").run(
    user.id,
    user.token,
    user.name,
    user.created_at,
  );
  res.json({ id: user.id, token: user.token, name: user.name });
});

app.get("/me", auth, (req, res) => {
  const { user } = req as AuthedRequest;
  res.json({ id: user.id, name: user.name });
});

// ---------- 설정 (한번 저장하면 7일 잠금) ----------
const SettingsInput = z
  .object({
    intervalHours: z.number().min(1).max(24),
    activeStartHour: z.number().int().min(0).max(23),
    activeEndHour: z.number().int().min(1).max(24),
    rules: z.string().trim().max(1000),
    contacts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(20),
          phone: z.string().regex(/^01[0-9]-?\d{3,4}-?\d{4}$/, "휴대폰 번호 형식이 아니에요"),
        }),
      )
      .min(1, "연락받을 사람을 1명 이상 넣어 주세요")
      .max(10),
  })
  .refine((s) => s.activeEndHour > s.activeStartHour, { message: "확인 종료 시각은 시작보다 늦어야 해요" });

function readSettings(userId: string) {
  const s = db.prepare("SELECT * FROM settings WHERE user_id = ?").get(userId) as Settings | undefined;
  if (!s) return null;
  const contacts = db.prepare("SELECT name, phone FROM contacts WHERE user_id = ?").all(userId) as Pick<
    Contact,
    "name" | "phone"
  >[];
  return {
    intervalHours: s.interval_hours,
    activeStartHour: s.active_start_hour,
    activeEndHour: s.active_end_hour,
    rules: s.rules,
    contacts,
    updatedAt: s.updated_at,
    lockedUntil: s.locked_until,
    locked: Date.now() < s.locked_until,
  };
}

app.get("/settings", auth, (req, res) => {
  res.json(readSettings((req as AuthedRequest).user.id));
});

app.put("/settings", auth, (req, res) => {
  const { user } = req as AuthedRequest;
  const current = readSettings(user.id);
  if (current?.locked) {
    return res.status(423).json({
      error: "설정은 저장 후 7일 동안 바꿀 수 없어요",
      lockedUntil: current.lockedUntil,
    });
  }
  const parsed = SettingsInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const s = parsed.data;
  const now = Date.now();

  db.transaction(() => {
    db.prepare(
      `INSERT INTO settings (user_id, interval_hours, active_start_hour, active_end_hour, rules, updated_at, locked_until)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         interval_hours = excluded.interval_hours, active_start_hour = excluded.active_start_hour,
         active_end_hour = excluded.active_end_hour, rules = excluded.rules,
         updated_at = excluded.updated_at, locked_until = excluded.locked_until`,
    ).run(user.id, s.intervalHours, s.activeStartHour, s.activeEndHour, s.rules, now, now + LOCK_MS);
    db.prepare("DELETE FROM contacts WHERE user_id = ?").run(user.id);
    const insert = db.prepare("INSERT INTO contacts (user_id, name, phone) VALUES (?, ?, ?)");
    for (const c of s.contacts) insert.run(user.id, c.name, c.phone.replace(/\D/g, ""));
  })();

  res.json(readSettings(user.id));
});

// ---------- 식단 업로드 ----------
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

app.post("/meals", auth, upload.single("photo"), async (req, res) => {
  const { user } = req as AuthedRequest;
  const file = req.file;
  if (!file) return res.status(400).json({ error: "사진이 필요해요" });
  if (!MEDIA_TYPES.includes(file.mimetype as MediaType)) {
    return res.status(400).json({ error: "jpg/png/webp 사진만 올릴 수 있어요" });
  }
  const settings = readSettings(user.id);
  if (!settings) return res.status(400).json({ error: "먼저 설정을 저장해 주세요" });
  const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 200) : undefined;

  const now = Date.now(); // 판정에 쓴 시각과 기록 시각을 같게
  let analysis;
  try {
    analysis = await analyzeMeal(file.buffer, file.mimetype as MediaType, settings.rules, note, now);
  } catch (err) {
    console.error("[AI 판정 오류]", err);
    return res.status(502).json({ error: "AI 판정 중 오류가 났어요. 다시 시도해 주세요" });
  }

  // 음식이 아닌 사진은 기록으로 인정하지 않음 (미기록 타이머가 리셋되지 않음)
  if (!analysis.isFood) {
    return res.status(422).json({ error: "음식 사진으로 인정되지 않았어요", reason: analysis.reason });
  }

  const ext = file.mimetype.split("/")[1].replace("jpeg", "jpg");
  const filename = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), file.buffer);

  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO meals (user_id, photo_path, note, foods, description, calories, verdict, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      user.id,
      filename,
      note ?? null,
      JSON.stringify(analysis.foods),
      analysis.description,
      analysis.calories,
      analysis.verdict,
      analysis.reason,
      now,
    );
  const mealId = Number(lastInsertRowid);

  let alerted: { contact: string; status: string } | null = null;
  if (analysis.verdict === "violation") {
    const text = `[What you eat] ${user.name}님이 규칙을 어기고 먹었어요: ${analysis.description}\n(${analysis.reason})\n한마디 해주세요!`;
    alerted = await alertRandomContact(user.id, "violation", text, mealId);
  }

  res.json({ meal: mealRow(mealId), alerted });
});

type MealRow = {
  id: number;
  photo_path: string;
  note: string | null;
  foods: string;
  description: string;
  calories: number | null;
  verdict: string;
  reason: string;
  created_at: number;
};

function toMeal(m: MealRow) {
  return {
    id: m.id,
    photoUrl: `/meals/${m.id}/photo`,
    note: m.note,
    foods: JSON.parse(m.foods) as string[],
    description: m.description,
    calories: m.calories,
    verdict: m.verdict,
    reason: m.reason,
    createdAt: m.created_at,
  };
}

function mealRow(id: number) {
  return toMeal(db.prepare("SELECT * FROM meals WHERE id = ?").get(id) as MealRow);
}

app.get("/meals", auth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM meals WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
    .all((req as AuthedRequest).user.id) as MealRow[];
  res.json(rows.map(toMeal));
});

// 사진은 올린 본인만 볼 수 있다. 남의 사진은 있는지조차 알 수 없게 똑같이 404
app.get("/meals/:id/photo", auth, (req, res) => {
  const row = db
    .prepare("SELECT photo_path FROM meals WHERE id = ? AND user_id = ?")
    .get(req.params.id, (req as AuthedRequest).user.id) as { photo_path: string } | undefined;
  if (!row) return res.status(404).json({ error: "사진을 찾을 수 없어요" });
  res.sendFile(row.photo_path, { root: UPLOAD_DIR, cacheControl: false, headers: { "Cache-Control": "private, no-cache" } }, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: "사진을 찾을 수 없어요" });
  });
});

app.get("/alerts", auth, (req, res) => {
  const rows = db
    .prepare(
      "SELECT id, kind, contact_name AS contactName, message, status, created_at AS createdAt FROM alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
    )
    .all((req as AuthedRequest).user.id);
  res.json(rows);
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, "0.0.0.0", () => {
  console.log(`서버 실행 중: http://localhost:${port}`);
  if (!process.env.SOLAPI_API_KEY) console.log("SOLAPI 키 없음 → 문자는 실제 발송 없이 콘솔에만 출력됩니다");
  startScheduler();
});
