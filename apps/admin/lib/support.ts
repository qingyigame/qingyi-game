export type TicketStatus = "open" | "in_progress" | "waiting_user" | "resolved" | "closed";
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: "待处理", in_progress: "处理中", waiting_user: "等用户回复", resolved: "已解决", closed: "已关闭",
};
export const TICKET_STATUS_COLOR: Record<TicketStatus, string> = {
  open: "bg-red-50 text-red-700", in_progress: "bg-blue-50 text-blue-700", waiting_user: "bg-amber-50 text-amber-700",
  resolved: "bg-emerald-50 text-emerald-700", closed: "bg-slate-100 text-slate-500",
};
export type Brief = { player_code: string; nickname: string } | null;

export function who(user: Brief, guestEmail: string | null): string {
  return user ? `${user.nickname}（${user.player_code}）` : `游客 ${guestEmail ?? ""}`;
}
