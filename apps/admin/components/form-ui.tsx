"use client";

import { useFormStatus } from "react-dom";

const box = "w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const { label, hint, ...input } = props;
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-sm text-slate-700">{label}</span>
      <input {...input} className={box} />
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  const { label, hint, ...input } = props;
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-sm text-slate-700">{label}</span>
      <textarea {...input} className={box} />
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function SubmitButton({ children, variant = "primary", confirm, name, value }: {
  children: React.ReactNode; variant?: "primary" | "secondary" | "danger"; confirm?: string; name?: string; value?: string;
}) {
  const { pending } = useFormStatus();
  const cls = {
    primary: "bg-slate-900 text-white hover:bg-slate-700",
    secondary: "border border-slate-300 text-slate-700 hover:bg-slate-50",
    danger: "border border-red-300 text-red-700 hover:bg-red-50",
  }[variant];
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
      className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${cls}`}
    >
      {pending ? "请稍候…" : children}
    </button>
  );
}
