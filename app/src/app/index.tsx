import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, API_URL, ApiError, type Alert, type Meal, type Settings } from "@/lib/api";
import { useToken } from "@/lib/session";
import { Button, colors, formatTime } from "@/lib/ui";

const HOUR = 3600_000;

function startOfToday(now: number) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** 서버 스케줄러와 같은 규칙으로 다음 마감 계산 (기기 시간대 = 한국 가정) */
function deadlineOf(s: Settings, lastMealAt: number, now: number) {
  const today = startOfToday(now);
  const windowStart = today + s.activeStartHour * HOUR;
  const windowEnd = today + s.activeEndHour * HOUR;
  if (now < windowStart) return { kind: "before" as const, startsAt: windowStart };
  if (now >= windowEnd) return { kind: "done" as const };
  const at = Math.max(lastMealAt, s.updatedAt, windowStart) + s.intervalHours * HOUR;
  if (at >= windowEnd) return { kind: "free" as const, endsAt: windowEnd };
  return { kind: "counting" as const, at };
}

type Upload =
  | { step: "preview"; uri: string; mimeType: string }
  | { step: "sending"; uri: string; mimeType: string }
  | { step: "result"; uri: string; meal: Meal; alertedTo: string | null }
  | { step: "error"; uri: string; mimeType: string; message: string };

export default function Home() {
  const token = useToken();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [settings, setSettings] = useState<Settings | null | undefined>(undefined);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [now, setNow] = useState(Date.now());
  const [upload, setUpload] = useState<Upload | null>(null);
  const [note, setNote] = useState("");
  const [detail, setDetail] = useState<Meal | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, m, a] = await Promise.all([api.getSettings(token), api.meals(token), api.alerts(token)]);
      if (!s) return router.replace("/setup");
      setSettings(s);
      setMeals(m);
      setAlerts(a);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [token, router]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setLoadError("카메라 권한이 필요해요. 설정에서 허용해 주세요.");
      return;
    }
    // 앨범 선택은 일부러 막음: 예전 사진으로 인증하는 걸 방지
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5 });
    if (result.canceled) return;
    const a = result.assets[0];
    setNote("");
    setUpload({ step: "preview", uri: a.uri, mimeType: a.mimeType ?? "image/jpeg" });
  };

  const send = async () => {
    if (!upload || (upload.step !== "preview" && upload.step !== "error")) return;
    const { uri, mimeType } = upload;
    setUpload({ step: "sending", uri, mimeType });
    try {
      const { meal, alerted } = await api.uploadMeal(token, { uri, mimeType }, note);
      setUpload({ step: "result", uri, meal, alertedTo: alerted?.contact ?? null });
      load();
    } catch (e) {
      const reason = e instanceof ApiError && typeof e.body.reason === "string" ? `\n${e.body.reason}` : "";
      setUpload({ step: "error", uri, mimeType, message: (e as Error).message + reason });
    }
  };

  const today = startOfToday(now);
  const todayMeals = meals.filter((m) => m.createdAt >= today).reverse();
  const todayAlerts = alerts.filter((a) => a.createdAt >= today).length;
  const deadline = settings ? deadlineOf(settings, meals[0]?.createdAt ?? 0, now) : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.topBar}>
        <Text style={styles.logo}>What you eat</Text>
        <Pressable onPress={() => router.push("/rules")} hitSlop={12} style={styles.gear}>
          <Text style={{ fontSize: 22 }}>⚙️</Text>
        </Pressable>
      </View>

      {/* 가운데: 타이머 */}
      <View style={styles.center}>
        <Countdown deadline={deadline} now={now} />
        {todayAlerts > 0 && (
          <Text style={styles.alertLine}>오늘 문자 {todayAlerts}건 나갔어요</Text>
        )}
        {loadError && <Text style={styles.errorLine}>{loadError}</Text>}
      </View>

      {/* 카메라 버튼 */}
      <Pressable onPress={takePhoto} style={({ pressed }) => [styles.camera, pressed && { transform: [{ scale: 0.97 }] }]}>
        <Text style={styles.cameraIcon}>📸</Text>
        <Text style={styles.cameraText}>지금 먹는 거 인증</Text>
      </Pressable>

      {/* 오늘 기록 */}
      <View style={{ gap: 8 }}>
        <Text style={styles.sectionLabel}>오늘</Text>
        {todayMeals.length === 0 ? (
          <Text style={styles.empty}>아직 기록이 없어요</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {todayMeals.map((m) => (
              <Pressable key={m.id} onPress={() => setDetail(m)} style={{ alignItems: "center", gap: 4 }}>
                <Image
                  source={{ uri: `${API_URL}${m.photoUrl}` }}
                  style={[styles.thumb, m.verdict === "violation" && { borderColor: colors.danger, borderWidth: 3 }]}
                />
                <Text style={[styles.thumbLabel, m.verdict === "violation" && { color: colors.danger }]}>
                  {m.verdict === "violation" ? "위반" : formatTime(m.createdAt)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {/* 업로드 흐름 */}
      <Modal visible={!!upload} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setUpload(null)}>
        {upload && (
          <View style={styles.sheet}>
            <Image source={{ uri: upload.uri }} style={styles.preview} />
            {upload.step === "result" ? (
              <ResultView meal={upload.meal} alertedTo={upload.alertedTo} onClose={() => setUpload(null)} />
            ) : (
              <View style={{ gap: 12 }}>
                {upload.step === "error" && <Text style={styles.errorBox}>{upload.message}</Text>}
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="메모 (선택)"
                  maxLength={200}
                  editable={upload.step !== "sending"}
                  style={styles.input}
                />
                <Button
                  title={upload.step === "error" ? "다시 보내기" : "이걸로 인증하기"}
                  onPress={send}
                  loading={upload.step === "sending"}
                />
                <Button title="다시 찍기" variant="ghost" onPress={takePhoto} disabled={upload.step === "sending"} />
              </View>
            )}
          </View>
        )}
      </Modal>

      {/* 기록 상세 */}
      <Modal visible={!!detail} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetail(null)}>
        {detail && (
          <View style={styles.sheet}>
            <Image source={{ uri: `${API_URL}${detail.photoUrl}` }} style={styles.preview} />
            <ResultView meal={detail} onClose={() => setDetail(null)} />
          </View>
        )}
      </Modal>
    </View>
  );
}

function Countdown({ deadline, now }: { deadline: ReturnType<typeof deadlineOf> | null; now: number }) {
  if (!deadline) return <Text style={styles.caption}> </Text>;

  if (deadline.kind === "counting") {
    const left = deadline.at - now;
    if (left <= 0) {
      return (
        <>
          <Text style={[styles.caption, { color: colors.danger }]}>마감 지남</Text>
          <Text style={[styles.bigMsg, { color: colors.danger }]}>지금 바로{"\n"}올리세요</Text>
          <Text style={styles.caption}>곧 문자가 나갈 수 있어요</Text>
        </>
      );
    }
    const h = Math.floor(left / HOUR);
    const m = Math.floor((left % HOUR) / 60_000);
    const urgent = left < HOUR;
    const c = urgent ? colors.danger : colors.text;
    return (
      <>
        <Text style={styles.caption}>다음 마감까지</Text>
        <Text style={[styles.timer, { color: c }]}>
          {h > 0 && (
            <>
              {h}
              <Text style={styles.timerUnit}>시간 </Text>
            </>
          )}
          {m}
          <Text style={styles.timerUnit}>분</Text>
        </Text>
        <Text style={styles.caption}>{formatTime(deadline.at)}까지 올리면 돼요</Text>
      </>
    );
  }

  const [title, sub] =
    deadline.kind === "before"
      ? ["아직 쉬는 시간", `${formatTime(deadline.startsAt)}부터 확인 시작`]
      : deadline.kind === "free"
        ? ["오늘은 여유", `${formatTime(deadline.endsAt)}까지 더 마감 없음`]
        : ["오늘 끝 🌙", "내일 또 봐요"];
  return (
    <>
      <Text style={styles.bigMsg}>{title}</Text>
      <Text style={styles.caption}>{sub}</Text>
    </>
  );
}

function ResultView({ meal, alertedTo, onClose }: { meal: Meal; alertedTo?: string | null; onClose: () => void }) {
  const bad = meal.verdict === "violation";
  const unknown = meal.verdict === "unknown";
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.verdict, { backgroundColor: bad ? colors.dangerSoft : colors.primarySoft }]}>
        <Text style={[styles.verdictTitle, { color: bad ? colors.danger : unknown ? colors.warn : colors.primary }]}>
          {bad ? "🚨 규칙 위반" : unknown ? "기록됨 (판정 불가)" : "✅ 통과"}
        </Text>
        <Text style={styles.verdictBody}>
          {meal.description}
          {meal.calories ? ` · 약 ${meal.calories}kcal` : ""}
        </Text>
        <Text style={styles.verdictReason}>{meal.reason}</Text>
        {bad && alertedTo && <Text style={[styles.verdictBody, { fontWeight: "700" }]}>→ {alertedTo}님에게 문자가 갔어요</Text>}
      </View>
      <Button title="확인" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 20, gap: 20 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { fontSize: 20, fontWeight: "800", color: colors.text },
  gear: { padding: 4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  caption: { fontSize: 16, color: colors.sub, textAlign: "center" },
  timer: { fontSize: 72, fontWeight: "800", letterSpacing: -2 },
  timerUnit: { fontSize: 28, fontWeight: "700", letterSpacing: 0 },
  bigMsg: { fontSize: 40, fontWeight: "800", color: colors.text, textAlign: "center", lineHeight: 50 },
  alertLine: {
    marginTop: 12,
    fontSize: 14,
    fontWeight: "600",
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
  errorLine: { marginTop: 8, fontSize: 13, color: colors.danger, textAlign: "center" },
  camera: {
    backgroundColor: colors.primary,
    borderRadius: 24,
    paddingVertical: 26,
    alignItems: "center",
    gap: 4,
  },
  cameraIcon: { fontSize: 36 },
  cameraText: { fontSize: 19, fontWeight: "800", color: "#fff" },
  sectionLabel: { fontSize: 14, fontWeight: "700", color: colors.sub },
  empty: { fontSize: 14, color: colors.faint, paddingVertical: 24 },
  thumb: { width: 72, height: 72, borderRadius: 14, backgroundColor: colors.line },
  thumbLabel: { fontSize: 12, fontWeight: "600", color: colors.sub },
  sheet: { flex: 1, padding: 20, gap: 16, backgroundColor: colors.bg },
  preview: { width: "100%", aspectRatio: 1, borderRadius: 20, backgroundColor: colors.line },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
  },
  errorBox: { color: colors.danger, backgroundColor: colors.dangerSoft, padding: 12, borderRadius: 12, fontSize: 14 },
  verdict: { borderRadius: 16, padding: 16, gap: 6 },
  verdictTitle: { fontSize: 20, fontWeight: "800" },
  verdictBody: { fontSize: 15, color: colors.text },
  verdictReason: { fontSize: 14, color: colors.sub, lineHeight: 20 },
});
