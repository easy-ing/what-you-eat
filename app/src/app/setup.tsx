import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type Contact } from "@/lib/api";
import { useToken } from "@/lib/session";
import { Button, Card, Chip, colors, Stepper } from "@/lib/ui";

const PRESETS = ["야식 (밤 9시 이후)", "튀김", "라면", "탄산·설탕음료", "과자", "술", "디저트·빵", "패스트푸드"];
const STEPS = ["시간", "금지 음식", "연락처", "확인"] as const;

export default function Setup() {
  const token = useToken();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [intervalHours, setIntervalHours] = useState(5);
  const [startHour, setStartHour] = useState(8);
  const [endHour, setEndHour] = useState(22);
  const [banned, setBanned] = useState<string[]>(["야식 (밤 9시 이후)"]);
  const [custom, setCustom] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([{ name: "", phone: "" }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 다시 설정하는 경우 이전 값으로 채워둠
  useEffect(() => {
    api.getSettings(token).then((s) => {
      if (!s) return;
      if (s.locked) return router.replace("/rules");
      setIntervalHours(s.intervalHours);
      setStartHour(s.activeStartHour);
      setEndHour(s.activeEndHour);
      setBanned(s.rules ? s.rules.split(", ").filter(Boolean) : []);
      setContacts(s.contacts);
    }, () => {});
  }, [token, router]);

  const toggle = (item: string) =>
    setBanned((b) => (b.includes(item) ? b.filter((x) => x !== item) : [...b, item]));

  const addCustom = () => {
    const v = custom.trim();
    if (v && !banned.includes(v)) setBanned([...banned, v]);
    setCustom("");
  };

  const validContacts = contacts.filter((c) => c.name.trim() && c.phone.replace(/\D/g, "").length >= 10);
  const canNext = [true, banned.length > 0, validContacts.length > 0, true][step];

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.saveSettings(token, {
        intervalHours,
        activeStartHour: startHour,
        activeEndHour: endHour,
        rules: banned.join(", "),
        contacts: validContacts,
      });
      router.replace("/");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const customs = banned.filter((b) => !PRESETS.includes(b));

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        {step > 0 ? (
          <Pressable onPress={() => setStep(step - 1)} hitSlop={12}>
            <Text style={styles.back}>‹ 이전</Text>
          </Pressable>
        ) : router.canGoBack() ? (
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.back}>✕</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Text style={styles.progress}>
          {step + 1} / {STEPS.length}
        </Text>
      </View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${((step + 1) / STEPS.length) * 100}%` }]} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {step === 0 && (
          <>
            <Text style={styles.q}>몇 시간 동안 안 올리면{"\n"}문자를 보낼까요?</Text>
            <Stepper value={intervalHours} onChange={setIntervalHours} min={1} max={12} unit="시간" />
            <Text style={[styles.q, { marginTop: 24 }]}>언제부터 언제까지{"\n"}확인할까요?</Text>
            <Text style={styles.hint}>자는 시간은 빼 주세요</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Stepper value={startHour} onChange={setStartHour} min={0} max={endHour - 1} unit="시" compact />
              </View>
              <Text style={styles.hint}>~</Text>
              <View style={{ flex: 1 }}>
                <Stepper value={endHour} onChange={setEndHour} min={startHour + 1} max={24} unit="시" compact />
              </View>
            </View>
          </>
        )}

        {step === 1 && (
          <>
            <Text style={styles.q}>뭘 끊을까요?</Text>
            <Text style={styles.hint}>AI가 사진을 보고 이걸 먹었으면 바로 문자를 보내요</Text>
            <View style={styles.chips}>
              {[...PRESETS, ...customs].map((p) => (
                <Chip key={p} label={p} selected={banned.includes(p)} onPress={() => toggle(p)} />
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                value={custom}
                onChangeText={setCustom}
                onSubmitEditing={addCustom}
                placeholder="직접 입력 (예: 떡볶이)"
                maxLength={30}
                returnKeyType="done"
                style={[styles.input, { flex: 1 }]}
              />
              <Button title="추가" variant="ghost" onPress={addCustom} disabled={!custom.trim()} />
            </View>
          </>
        )}

        {step === 2 && (
          <>
            <Text style={styles.q}>누구한테 문자를{"\n"}보낼까요?</Text>
            <Text style={styles.hint}>이 중 한 명이 무작위로 받아요. 미리 말해 두세요!</Text>
            {contacts.map((c, i) => (
              <Card key={i} style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <TextInput
                    value={c.name}
                    onChangeText={(t) => setContacts(contacts.map((x, j) => (j === i ? { ...x, name: t } : x)))}
                    placeholder="이름 (예: 엄마)"
                    maxLength={20}
                    style={[styles.input, { flex: 1 }]}
                  />
                  {contacts.length > 1 && (
                    <Pressable onPress={() => setContacts(contacts.filter((_, j) => j !== i))} hitSlop={10}>
                      <Text style={styles.remove}>삭제</Text>
                    </Pressable>
                  )}
                </View>
                <TextInput
                  value={c.phone}
                  onChangeText={(t) => setContacts(contacts.map((x, j) => (j === i ? { ...x, phone: t } : x)))}
                  placeholder="010-0000-0000"
                  keyboardType="phone-pad"
                  maxLength={13}
                  style={styles.input}
                />
              </Card>
            ))}
            {contacts.length < 10 && (
              <Button title="+ 한 명 더" variant="ghost" onPress={() => setContacts([...contacts, { name: "", phone: "" }])} />
            )}
          </>
        )}

        {step === 3 && (
          <>
            <Text style={styles.q}>이대로 시작할까요?</Text>
            <Card style={{ gap: 14 }}>
              <Summary label="규칙">
                {startHour}시~{endHour}시 사이, {intervalHours}시간 동안 안 올리면 문자
              </Summary>
              <Summary label="금지">{banned.join(", ")}</Summary>
              <Summary label="받는 사람">{validContacts.map((c) => c.name).join(", ")} 중 무작위 1명</Summary>
            </Card>
            <View style={styles.lockNote}>
              <Text style={styles.lockText}>🔒 시작하면 7일 동안 바꿀 수 없어요</Text>
            </View>
            {error && <Text style={styles.error}>{error}</Text>}
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        {step < STEPS.length - 1 ? (
          <Button title="다음" onPress={() => setStep(step + 1)} disabled={!canNext} />
        ) : (
          <Button title="시작하기" onPress={save} loading={saving} />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Summary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.sumLabel}>{label}</Text>
      <Text style={styles.sumText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingBottom: 12 },
  back: { fontSize: 17, color: colors.primary, fontWeight: "600" },
  progress: { fontSize: 14, color: colors.sub, fontWeight: "600" },
  bar: { height: 4, backgroundColor: colors.line, marginHorizontal: 20, borderRadius: 2 },
  barFill: { height: 4, backgroundColor: colors.primary, borderRadius: 2 },
  body: { padding: 20, paddingTop: 32, gap: 14 },
  q: { fontSize: 26, fontWeight: "800", color: colors.text, lineHeight: 34 },
  hint: { fontSize: 15, color: colors.sub },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
  },
  remove: { color: colors.danger, fontSize: 14, fontWeight: "600" },
  sumLabel: { fontSize: 13, fontWeight: "700", color: colors.sub },
  sumText: { fontSize: 17, color: colors.text, lineHeight: 24 },
  lockNote: { backgroundColor: "#FFF7E6", borderRadius: 12, padding: 14 },
  lockText: { fontSize: 15, fontWeight: "700", color: colors.warn, textAlign: "center" },
  error: { color: colors.danger, fontSize: 14, textAlign: "center" },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
});
