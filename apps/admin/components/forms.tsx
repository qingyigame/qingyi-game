"use client";

import { useActionState, useState, useTransition } from "react";
import { signIn, startEnroll, verifyCode, type Enrollment } from "@/lib/actions";
import { Field, Message, Submit } from "./auth-ui";
import { Turnstile } from "./turnstile";

export function LoginForm({ siteKey }: { siteKey: string }) {
  const [state, action] = useActionState(signIn, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      <Field label="邮箱" name="email" type="email" autoComplete="username" required />
      <Field label="密码" name="password" type="password" autoComplete="current-password" required />
      <Turnstile siteKey={siteKey} resetKey={state} />
      <Submit>下一步</Submit>
    </form>
  );
}

function CodeForm({ factorId }: { factorId?: string }) {
  const [state, action] = useActionState(verifyCode, undefined);
  return (
    <form action={action}>
      <Message state={state} />
      {factorId && <input type="hidden" name="factorId" value={factorId} />}
      <Field
        label="验证器 App 里的 6 位数字"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        autoFocus
        required
      />
      <Submit>验证并进入后台</Submit>
    </form>
  );
}

/** 已绑定：直接输验证码 */
export function VerifyForm() {
  return <CodeForm />;
}

/** 第一次：生成二维码 → 用手机 App 扫 → 输验证码完成绑定 */
export function EnrollForm() {
  const [enroll, setEnroll] = useState<Enrollment | null>(null);
  const [pending, start] = useTransition();

  if (!enroll || "error" in enroll) {
    return (
      <div>
        {enroll && "error" in enroll && <Message state={{ error: enroll.error }} />}
        <ol className="mb-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>手机上装一个验证器 App，例如 Google Authenticator 或 Microsoft Authenticator。</li>
          <li>点下面的按钮生成二维码，用 App 扫一下。</li>
          <li>输入 App 里显示的 6 位数字。</li>
        </ol>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setEnroll(await startEnroll()))}
          className="w-full rounded-lg bg-slate-900 py-2.5 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {pending ? "请稍候…" : "生成二维码"}
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={enroll.qr} alt="两步验证二维码" className="mx-auto mb-3 h-48 w-48 rounded-lg bg-white p-2 ring-1 ring-slate-200" />
      <details className="mb-5 text-center text-sm text-slate-500">
        <summary className="cursor-pointer">扫不了？手动输入密钥</summary>
        <code className="mt-2 block break-all rounded bg-slate-100 px-2 py-1 text-slate-800">{enroll.secret}</code>
      </details>
      <CodeForm factorId={enroll.factorId} />
    </div>
  );
}
