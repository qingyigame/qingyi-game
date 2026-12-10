-- 兑换码奖励说明上限 100 → 500 字（旧站导入的奖励说明最长 180 字，站长 2026-12-10 确认）
alter table public.redeem_codes drop constraint redeem_codes_reward_check;
alter table public.redeem_codes add constraint redeem_codes_reward_check check (char_length(reward) <= 500);
