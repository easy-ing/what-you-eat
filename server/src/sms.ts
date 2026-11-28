import crypto from "node:crypto";
import { db, type Contact } from "./db.js";

type SendResult = "sent" | "logged" | "failed";

/** 솔라피 SMS 발송. 키가 없으면 콘솔에만 찍는다 (개발용). */
async function sendSms(to: string, text: string): Promise<SendResult> {
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SOLAPI_SENDER: from } = process.env;
  if (!key || !secret || !from) {
    console.log(`[SMS 미발송·로그] → ${to}\n${text}\n`);
    return "logged";
  }
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", secret).update(date + salt).digest("hex");
  try {
    const res = await fetch("https://api.solapi.com/messages/v4/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${signature}`,
      },
      body: JSON.stringify({ message: { to: to.replace(/\D/g, ""), from, text } }),
    });
    if (!res.ok) {
      console.error("[SMS 실패]", res.status, await res.text());
      return "failed";
    }
    return "sent";
  } catch (err) {
    console.error("[SMS 실패]", err);
    return "failed";
  }
}

/** 지정한 연락처 중 한 명을 무작위로 골라 문자를 보내고 기록한다. */
export async function alertRandomContact(
  userId: string,
  kind: "missed" | "violation",
  text: string,
  mealId?: number,
  now = Date.now(),
) {
  const contacts = db.prepare("SELECT * FROM contacts WHERE user_id = ?").all(userId) as Contact[];
  if (contacts.length === 0) return null;
  const pick = contacts[crypto.randomInt(contacts.length)];
  const status = await sendSms(pick.phone, text);
  db.prepare(
    `INSERT INTO alerts (user_id, kind, contact_name, contact_phone, message, status, meal_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(userId, kind, pick.name, pick.phone, text, status, mealId ?? null, now);
  return { contact: pick.name, status };
}
