import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

export const colors = {
  bg: "#F7F5F0",
  card: "#FFFFFF",
  text: "#1F1D1A",
  sub: "#6B665E",
  faint: "#A39E95",
  line: "#E4E0D8",
  primary: "#2F6B4F",
  primarySoft: "#E3EEE8",
  danger: "#C2412D",
  dangerSoft: "#F8E4E0",
  warn: "#B7791F",
};

export function Button({
  title,
  onPress,
  variant = "primary",
  loading,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const bg = variant === "primary" ? colors.primary : variant === "danger" ? colors.danger : "transparent";
  const fg = variant === "ghost" ? colors.primary : "#fff";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        variant === "ghost" && { borderWidth: 1, borderColor: colors.line },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  unit,
  compact,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  unit: string;
  compact?: boolean;
}) {
  const btn = [styles.stepBtn, compact && { paddingHorizontal: 12 }];
  return (
    <View style={styles.stepper}>
      <Pressable
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={[btn, value <= min && { opacity: 0.3 }]}
        hitSlop={8}
      >
        <Text style={styles.stepTxt}>−</Text>
      </Pressable>
      <Text style={[styles.stepVal, compact && { fontSize: 26 }]} numberOfLines={1}>
        {value}
        <Text style={styles.stepUnit}>{unit}</Text>
      </Text>
      <Pressable
        disabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
        style={[btn, value >= max && { opacity: 0.3 }]}
        hitSlop={8}
      >
        <Text style={styles.stepTxt}>+</Text>
      </Pressable>
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
    >
      <Text style={[styles.chipText, selected && { color: "#fff" }]}>
        {selected ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

export function formatTime(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatDateTime(ms: number) {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${formatTime(ms)}`;
}

const styles = StyleSheet.create({
  button: { paddingVertical: 16, paddingHorizontal: 18, borderRadius: 14, alignItems: "center" },
  buttonText: { fontSize: 17, fontWeight: "700" },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 6,
  },
  stepBtn: { paddingHorizontal: 22, paddingVertical: 8 },
  stepTxt: { fontSize: 28, color: colors.primary, fontWeight: "500" },
  stepVal: { fontSize: 32, fontWeight: "800", color: colors.text },
  stepUnit: { fontSize: 18, fontWeight: "600", color: colors.sub },
  chip: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 15, fontWeight: "600", color: colors.text },
});
