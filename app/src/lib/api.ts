import Constants from "expo-constants";

/**
 * 서버 주소. EXPO_PUBLIC_API_URL이 있으면 그걸 쓰고,
 * 없으면 개발 중 Metro가 떠 있는 PC의 IP + 4000 포트를 쓴다 (폰과 PC가 같은 와이파이일 때).
 */
function resolveBaseUrl() {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, "");
  const host = Constants.expoConfig?.hostUri?.split(":")[0];
  return `http://${host ?? "localhost"}:4000`;
}

export const API_URL = resolveBaseUrl();

export type Contact = { name: string; phone: string };

export type Settings = {
  intervalHours: number;
  activeStartHour: number;
  activeEndHour: number;
  rules: string;
  contacts: Contact[];
  updatedAt: number;
  lockedUntil: number;
  locked: boolean;
};

export type SettingsInput = Pick<
  Settings,
  "intervalHours" | "activeStartHour" | "activeEndHour" | "rules" | "contacts"
>;

export type Meal = {
  id: number;
  photoUrl: string;
  note: string | null;
  foods: string[];
  description: string;
  calories: number | null;
  verdict: "ok" | "violation" | "unknown";
  reason: string;
  createdAt: number;
};

export type Alert = {
  id: number;
  kind: "missed" | "violation";
  contactName: string;
  message: string;
  status: "sent" | "logged" | "failed";
  createdAt: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(`서버에 연결할 수 없어요 (${API_URL})`, 0, {});
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.error ?? `오류가 났어요 (${res.status})`, res.status, body);
  return body as T;
}

export const api = {
  signUp: (name: string) =>
    request<{ id: string; token: string; name: string }>("/users", null, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  me: (token: string) => request<{ id: string; name: string }>("/me", token),
  getSettings: (token: string) => request<Settings | null>("/settings", token),
  saveSettings: (token: string, s: SettingsInput) =>
    request<Settings>("/settings", token, { method: "PUT", body: JSON.stringify(s) }),
  meals: (token: string) => request<Meal[]>("/meals", token),
  alerts: (token: string) => request<Alert[]>("/alerts", token),
  uploadMeal: (token: string, photo: { uri: string; mimeType: string }, note: string) => {
    const form = new FormData();
    // React Native의 FormData는 {uri, name, type} 객체로 파일을 받는다
    form.append("photo", {
      uri: photo.uri,
      name: `meal.${photo.mimeType.split("/")[1] ?? "jpg"}`,
      type: photo.mimeType,
    } as unknown as Blob);
    if (note.trim()) form.append("note", note.trim());
    return request<{ meal: Meal; alerted: { contact: string; status: string } | null }>("/meals", token, {
      method: "POST",
      body: form,
    });
  },
};
