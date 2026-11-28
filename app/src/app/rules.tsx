import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { api, type Alert, type Settings } from "@/lib/api";
import { useToken } from "@/lib/session";
import { Button, Card, colors, formatDateTime } from "@/lib/ui";

const STATUS = { sent: "", logged: " · 테스트(미발송)", failed: " · 발송 실패" } as const;

export default function Rules() {
  const token = useToken();
  const router = useRouter();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      Promise.all([api.getSettings(token), api.alerts(token)]).then(
        ([s, a]) => {
          setSettings(s);
          setAlerts(a);
        },
        (e) => setError((e as Error).message),
      );
    }, [token]),
  );

  if (!settings) {
    return <Text style={[styles.sub, { padding: 20 }]}>{error ?? ""}</Text>;
  }

  const daysLeft = Math.ceil((settings.lockedUntil - Date.now()) / 86_400_000);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} contentInsetAdjustmentBehavior="automatic">
      <Card style={{ gap: 16 }}>
        <Row label="규칙">
          {settings.activeStartHour}시~{settings.activeEndHour}시 사이, {settings.intervalHours}시간 동안 안 올리면 문자
        </Row>
        <Row label="금지">{settings.rules || "없음"}</Row>
        <Row label="받는 사람">{settings.contacts.map((c) => c.name).join(", ")} 중 무작위 1명</Row>
      </Card>

      {settings.locked ? (
        <View style={styles.lock}>
          <Text style={styles.lockText}>🔒 {daysLeft}일 뒤에 바꿀 수 있어요</Text>
          <Text style={styles.lockSub}>{formatDateTime(settings.lockedUntil)}까지 잠김</Text>
        </View>
      ) : (
        <Button title="규칙 다시 정하기" onPress={() => router.push("/setup")} />
      )}

      <Text style={styles.section}>보낸 문자</Text>
      {alerts.length === 0 ? (
        <Text style={styles.sub}>아직 없어요. 잘하고 있어요 👍</Text>
      ) : (
        alerts.map((a) => (
          <View key={a.id} style={styles.alert}>
            <Text style={styles.alertTitle}>
              {a.kind === "missed" ? "⏰ 안 올림" : "🚨 규칙 위반"} → {a.contactName}
            </Text>
            <Text style={styles.sub}>
              {formatDateTime(a.createdAt)}
              {STATUS[a.status]}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "700", color: colors.sub },
  value: { fontSize: 17, color: colors.text, lineHeight: 24 },
  lock: { backgroundColor: "#FFF7E6", borderRadius: 14, padding: 16, alignItems: "center", gap: 2 },
  lockText: { fontSize: 16, fontWeight: "800", color: colors.warn },
  lockSub: { fontSize: 13, color: colors.sub },
  section: { fontSize: 14, fontWeight: "700", color: colors.sub, marginTop: 8 },
  sub: { fontSize: 13, color: colors.sub },
  alert: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10, gap: 2 },
  alertTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
});
