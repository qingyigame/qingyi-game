import { supabaseEnv } from "@/lib/supabase/env";
import { getCurrentUser } from "@/lib/supabase/server";
import { RealtimeRefresh } from "./realtime-refresh";

/** 已登录时订阅自己的实时频道 */
export async function Realtime({ events }: { events: string[] }) {
  const user = await getCurrentUser();
  if (!user?.profile) return null;
  const { url, key } = supabaseEnv();
  return <RealtimeRefresh userId={user.id} url={url} anonKey={key} events={events} />;
}
