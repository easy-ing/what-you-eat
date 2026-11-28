import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { useSession } from "@/lib/session";
import { Button, colors } from "@/lib/ui";

export default function Welcome() {
  const { signUp } = useSession();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      await signUp(name.trim());
    } catch (e) {
      Alert.alert("가입 실패", (e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ gap: 12 }}>
        <Text style={styles.title}>What you eat</Text>
        <Text style={styles.body}>
          먹은 걸 사진으로 올리세요.{"\n"}안 올리거나 규칙을 어기면,{"\n"}당신이 고른 사람 중 한 명에게 문자가 갑니다.
        </Text>
      </View>
      <View style={{ gap: 12 }}>
        <Text style={styles.label}>문자에 표시될 내 이름</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="예: 지민"
          maxLength={20}
          style={styles.input}
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        <Button title="시작하기" onPress={submit} loading={loading} disabled={!name.trim()} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, paddingTop: 120, paddingBottom: 48, justifyContent: "space-between", backgroundColor: colors.bg },
  title: { fontSize: 40, fontWeight: "800", color: colors.text },
  body: { fontSize: 17, lineHeight: 26, color: colors.sub },
  label: { fontSize: 14, color: colors.sub },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 14,
    fontSize: 17,
  },
});
