"use client";

import { useRef, useState } from "react";
import { compressImage } from "@/lib/image-compress";

export type Img = { id: string; url: string };

async function upload(file: File): Promise<Img> {
  const { main } = await compressImage(file);
  const blob = main instanceof File ? main : main.blob;
  const body = new FormData();
  body.append("file", blob, "image");
  const res = await fetch("/api/upload", { method: "POST", body });
  const json = (await res.json().catch(() => ({}))) as { mediaId?: string; url?: string; error?: string };
  if (!res.ok || !json.mediaId || !json.url) throw new Error(json.error || "上传失败");
  return { id: json.mediaId, url: json.url };
}

function Picker({ multiple, onFiles, label, busy }: {
  multiple?: boolean; onFiles: (f: File[]) => void; label: string; busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/webp,image/jpeg,image/png,image/gif"
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className="rounded-lg border border-dashed border-slate-400 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? "上传中…" : label}
      </button>
    </>
  );
}

/** 单张图片（图标、封面）：值放在隐藏字段 name 里 */
export function SingleImage({ name, label, initial, aspect = "aspect-square", hint }: {
  name: string; label: string; initial: Img | null; aspect?: string; hint?: string;
}) {
  const [img, setImg] = useState<Img | null>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div>
      <div className="mb-1 text-sm text-slate-700">{label}</div>
      <input type="hidden" name={name} value={img?.id ?? ""} />
      <div className="flex items-end gap-3">
        <div className={`${aspect} w-32 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200`}>
          {img && <img src={img.url} alt="" className="h-full w-full object-cover" />}
        </div>
        <div className="flex flex-col gap-2">
          <Picker
            label={img ? "更换" : "上传"}
            busy={busy}
            onFiles={async ([f]) => {
              setBusy(true); setErr("");
              try { setImg(await upload(f)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
            }}
          />
          {img && <button type="button" onClick={() => setImg(null)} className="text-left text-sm text-red-600">移除</button>}
        </div>
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
    </div>
  );
}

/** 多张图片（宣传图、截图）：按顺序，值是 JSON 数组放在隐藏字段 name 里 */
export function ImageList({ name, label, initial, max }: { name: string; label: string; initial: Img[]; max: number }) {
  const [imgs, setImgs] = useState<Img[]>(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const move = (i: number, d: number) => setImgs((a) => {
    const b = [...a]; const j = i + d;
    if (j < 0 || j >= b.length) return a;
    [b[i], b[j]] = [b[j], b[i]];
    return b;
  });
  return (
    <div>
      <div className="mb-1 text-sm text-slate-700">{label}（{imgs.length}/{max}）</div>
      <input type="hidden" name={name} value={JSON.stringify(imgs.map((i) => i.id))} />
      <div className="flex flex-wrap gap-3">
        {imgs.map((img, i) => (
          <div key={img.id} className="w-40">
            <div className="aspect-video overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200">
              <img src={img.url} alt="" className="h-full w-full object-cover" />
            </div>
            <div className="mt-1 flex justify-between text-xs">
              <span className="space-x-2">
                <button type="button" onClick={() => move(i, -1)} className="text-slate-600">← 前移</button>
                <button type="button" onClick={() => move(i, 1)} className="text-slate-600">后移 →</button>
              </span>
              <button type="button" onClick={() => setImgs((a) => a.filter((x) => x.id !== img.id))} className="text-red-600">移除</button>
            </div>
          </div>
        ))}
      </div>
      {imgs.length < max && (
        <div className="mt-2">
          <Picker
            multiple
            label="添加图片"
            busy={busy}
            onFiles={async (files) => {
              setBusy(true); setErr("");
              try {
                for (const f of files.slice(0, max - imgs.length)) {
                  const img = await upload(f);
                  setImgs((a) => [...a, img]);
                }
              } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
            }}
          />
        </div>
      )}
      {err && <p className="mt-1 text-sm text-red-600">{err}</p>}
    </div>
  );
}
