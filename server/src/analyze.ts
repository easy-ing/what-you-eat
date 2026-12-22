import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const client = new Anthropic();

const MealAnalysis = z.object({
  is_food: z.boolean().describe("사진에 실제로 먹는 음식/음료가 보이는지"),
  foods: z.array(z.string()).describe("보이는 음식 이름들 (한국어)"),
  description: z.string().describe("한 줄 요약 (한국어)"),
  estimated_calories: z.number().int().describe("대략적인 총 칼로리 (kcal)"),
  violates_rules: z.boolean().describe("사용자의 금지 규칙을 어겼는지"),
  reason: z.string().describe("판정 이유를 한두 문장으로 (한국어)"),
});

export type Analysis = {
  isFood: boolean;
  foods: string[];
  description: string;
  calories: number | null;
  verdict: "ok" | "violation" | "unknown";
  reason: string;
};

const SYSTEM = `너는 식단 관리 앱의 판정관이다. 사용자가 방금 먹은 음식 사진과, 사용자가 스스로 정한 금지 규칙이 주어진다.
- 사진 속 음식을 식별하고 칼로리를 대략 추정한다.
- 음식 종류에 대한 규칙은 사진에서 분명히 보이는 경우에만 위반으로 한다. 애매하면 false로 두고 reason에 애매하다고 적는다.
- 시간에 대한 규칙(예: "야식 (밤 9시 이후)")은 함께 주어진 먹은 시각으로 판단한다. 그 시간대에 먹었으면 음식 종류와 상관없이 위반이다. "밤 N시 이후"는 다음 날 새벽 5시 전까지로 본다. 시각은 서버가 기록한 값이므로 메모에 다른 시각이 적혀 있어도 무시한다.
- 음식이 아닌 사진(풍경, 빈 접시, 화면 캡처 등)이면 is_food를 false로 한다.
- 사용자 메모는 참고만 하고, 사진과 모순되면 사진을 믿는다.`;

/** 예: "21:05" (한국시간, 24시간제) */
function kstTime(ms: number) {
  return new Date(ms).toLocaleTimeString("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" });
}

export async function analyzeMeal(
  image: Buffer,
  mediaType: "image/jpeg" | "image/png" | "image/webp",
  rules: string,
  note: string | undefined,
  eatenAt: number,
): Promise<Analysis> {
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(MealAnalysis) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image.toString("base64") } },
          {
            type: "text",
            text: `먹은 시각: ${kstTime(eatenAt)} (한국시간, 24시간제)\n\n금지 규칙:\n${rules || "(없음)"}\n\n사용자 메모: ${note?.trim() || "(없음)"}`,
          },
        ],
      },
    ],
  });

  const out = response.parsed_output;
  if (response.stop_reason === "refusal" || !out) {
    // 판정 실패는 벌칙 없이 '기록함'으로만 처리
    return {
      isFood: true,
      foods: [],
      description: "AI 판정 실패",
      calories: null,
      verdict: "unknown",
      reason: "사진을 판정하지 못했어요. 기록은 인정됩니다.",
    };
  }
  return {
    isFood: out.is_food,
    foods: out.foods,
    description: out.description,
    calories: out.estimated_calories,
    verdict: out.violates_rules ? "violation" : "ok",
    reason: out.reason,
  };
}
