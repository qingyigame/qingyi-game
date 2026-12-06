"use client";

import { useActionState, useState } from "react";
import { DEFAULT_AVATAR_COUNT, NICKNAME_MAX, PASSWORD_MIN, defaultAvatarColor } from "@qingyi/shared";
import { createProfile, requestPasswordReset, resetPassword, signIn, signUp } from "@/lib/auth/actions";
import { Field, Message, Submit } from "./auth-ui";
import { Turnstile } from "./turnstile";

export function LoginForm({ next, siteKey }: { next: string; siteKey: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <input type="hidden" name="next" value={next} />
      <Field label="邮箱" name="email" type="email" autoComplete="email" required />
      <Field label="密码" name="password" type="password" autoComplete="current-password" required />
      <Turnstile siteKey={siteKey} resetKey={state} />
      <Submit>登录</Submit>
      <div className="mt-4 flex justify-between text-sm">
        <a href="/register" className="text-blue-600">注册新账号</a>
        <a href="/forgot-password" className="text-slate-500">忘记密码</a>
      </div>
    </form>
  );
}

export function RegisterForm({ siteKey }: { siteKey: string }) {
  const [state, action] = useActionState(signUp, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label="邮箱" name="email" type="email" autoComplete="email" required />
      <Field label={`密码（至少 ${PASSWORD_MIN} 位）`} name="password" type="password" minLength={PASSWORD_MIN} autoComplete="new-password" required />
      <Field label="再输入一次密码" name="password2" type="password" minLength={PASSWORD_MIN} autoComplete="new-password" required />
      <Turnstile siteKey={siteKey} resetKey={state} />
      <Submit>注册</Submit>
      <p className="mt-4 text-center text-sm text-slate-500">
        已有账号？<a href="/login" className="text-blue-600">去登录</a>
      </p>
    </form>
  );
}

export function ForgotForm({ siteKey }: { siteKey: string }) {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label="注册时用的邮箱" name="email" type="email" autoComplete="email" required />
      <Turnstile siteKey={siteKey} resetKey={state} />
      <Submit>发送重置邮件</Submit>
    </form>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(resetPassword, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label={`新密码（至少 ${PASSWORD_MIN} 位）`} name="password" type="password" minLength={PASSWORD_MIN} autoComplete="new-password" required />
      <Field label="再输入一次" name="password2" type="password" minLength={PASSWORD_MIN} autoComplete="new-password" required />
      <Submit>保存新密码</Submit>
    </form>
  );
}

export function OnboardingForm() {
  const [state, action] = useActionState(createProfile, undefined);
  const [avatar, setAvatar] = useState(1);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label={`昵称（2–${NICKNAME_MAX} 个字，30 天内只能改一次）`} name="nickname" maxLength={NICKNAME_MAX} required />
      <p className="mb-2 text-sm text-slate-700">选一个头像（之后可以换成自己的图片）</p>
      <input type="hidden" name="avatar" value={avatar} />
      <div className="mb-6 grid grid-cols-5 gap-3">
        {Array.from({ length: DEFAULT_AVATAR_COUNT }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAvatar(n)}
            aria-label={`默认头像 ${n}`}
            aria-pressed={avatar === n}
            className={`aspect-square rounded-full ring-offset-2 ${avatar === n ? "ring-2 ring-blue-600" : ""}`}
            style={{ background: defaultAvatarColor(n) }}
          />
        ))}
      </div>
      <Submit>完成</Submit>
    </form>
  );
}
