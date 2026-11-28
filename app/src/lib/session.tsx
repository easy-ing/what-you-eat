import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "./api";

const KEY = "session-token";

// SecureStore는 웹을 지원하지 않음 → 웹 미리보기에서는 localStorage 사용
const store =
  Platform.OS === "web"
    ? {
        getItemAsync: async (k: string) => localStorage.getItem(k),
        setItemAsync: async (k: string, v: string) => localStorage.setItem(k, v),
        deleteItemAsync: async (k: string) => localStorage.removeItem(k),
      }
    : SecureStore;

type Session = {
  ready: boolean;
  token: string | null;
  name: string | null;
  signUp: (name: string) => Promise<void>;
};

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const saved = await store.getItemAsync(KEY);
      if (saved) {
        try {
          const me = await api.me(saved);
          setToken(saved);
          setName(me.name);
        } catch (e) {
          // 서버가 토큰을 모르면(DB 초기화 등) 다시 가입. 네트워크 오류면 토큰은 유지
          if (e instanceof ApiError && e.status === 401) await store.deleteItemAsync(KEY);
          else setToken(saved);
        }
      }
      setReady(true);
    })();
  }, []);

  const signUp = async (n: string) => {
    const res = await api.signUp(n);
    await store.setItemAsync(KEY, res.token);
    setToken(res.token);
    setName(res.name);
  };

  return <SessionContext.Provider value={{ ready, token, name, signUp }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const s = useContext(SessionContext);
  if (!s) throw new Error("SessionProvider 밖에서 useSession을 호출했어요");
  return s;
}

/** 로그인된 화면에서만 사용 */
export function useToken() {
  const { token } = useSession();
  if (!token) throw new Error("로그인이 필요해요");
  return token;
}
