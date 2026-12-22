import { useEffect, useState } from "react";
import { Image, Platform, type ImageStyle, type StyleProp } from "react-native";
import { API_URL, type Meal } from "./api";
import { useToken } from "./session";

/** 식사 사진은 주인만 볼 수 있어서 로그인 토큰을 함께 보내 불러온다 */
export function MealPhoto({ meal, style }: { meal: Meal; style?: StyleProp<ImageStyle> }) {
  const token = useToken();
  const uri = `${API_URL}${meal.photoUrl}`;
  const webUri = useWebPhoto(uri, token);

  const source = Platform.OS === "web" ? { uri: webUri } : { uri, headers: { Authorization: `Bearer ${token}` } };
  return <Image source={source} style={style} />;
}

/** 웹의 이미지는 헤더를 못 보내므로 직접 받아서 임시 주소로 보여준다 (앱에서는 아무것도 안 함) */
function useWebPhoto(uri: string, token: string) {
  const [objectUrl, setObjectUrl] = useState<string>();

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let cancelled = false;
    let created: string | undefined;
    (async () => {
      try {
        const res = await fetch(uri, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const blob = await res.blob();
        if (cancelled) return;
        created = URL.createObjectURL(blob);
        setObjectUrl(created);
      } catch {
        /* 못 불러오면 빈 칸으로 둔다 */
      }
    })();
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
      setObjectUrl(undefined);
    };
  }, [uri, token]);

  return objectUrl;
}
