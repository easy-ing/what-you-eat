import { db, type Settings } from "./db.js";
import { alertRandomContact } from "./sms.js";

const KST_OFFSET = 9 * 60 * 60 * 1000; // 한국은 서머타임 없음
const HOUR = 60 * 60 * 1000;

/** now가 속한 한국 날짜의 h시(KST)를 epoch ms로 */
function kstTodayAt(now: number, hour: number) {
  const kst = new Date(now + KST_OFFSET);
  const midnightKst = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
  return midnightKst - KST_OFFSET + hour * HOUR;
}

/**
 * 마지막 기준 시점(마지막 식단 / 마지막 미기록 알림 / 설정 시작 / 오늘 확인 시작) 이후
 * interval_hours가 지나도록 기록이 없으면 무작위 연락처에 문자를 보낸다.
 * 확인 시간대 밖(예: 밤)에는 체크하지 않는다.
 */
export async function checkMissedMeals(now = Date.now()) {
  const rows = db
    .prepare("SELECT s.*, u.name AS user_name FROM settings s JOIN users u ON u.id = s.user_id")
    .all() as (Settings & { user_name: string })[];

  for (const s of rows) {
    const windowStart = kstTodayAt(now, s.active_start_hour);
    const windowEnd = kstTodayAt(now, s.active_end_hour);
    if (now < windowStart || now >= windowEnd) continue;

    const lastMeal =
      (db.prepare("SELECT MAX(created_at) AS t FROM meals WHERE user_id = ?").get(s.user_id) as { t: number | null }).t ?? 0;
    const lastAlert =
      (
        db
          .prepare("SELECT MAX(created_at) AS t FROM alerts WHERE user_id = ? AND kind = 'missed'")
          .get(s.user_id) as { t: number | null }
      ).t ?? 0;

    const reference = Math.max(lastMeal, lastAlert, s.updated_at, windowStart);
    if (now - reference < s.interval_hours * HOUR) continue;

    const hours = Math.floor((now - Math.max(lastMeal, s.updated_at, windowStart)) / HOUR);
    const text = `[What you eat] ${s.user_name}님이 ${hours}시간째 식단을 안 올리고 있어요. 뭐 먹고 있는지 한번 물어봐 주세요!`;
    const result = await alertRandomContact(s.user_id, "missed", text, undefined, now);
    console.log(`[미기록] ${s.user_name} → ${result?.contact ?? "연락처 없음"} (${result?.status})`);
  }
}

export function startScheduler() {
  const every = Number(process.env.CHECK_INTERVAL_MS ?? 60_000);
  setInterval(() => {
    checkMissedMeals().catch((err) => console.error("[스케줄러 오류]", err));
  }, every);
  console.log(`미기록 체크: ${every / 1000}초마다`);
}

