import { useEffect, useRef, useState } from "react";
import { api, type FileEntry } from "../api";

function icon(name: string) {
  if (/\.(md|txt)$/i.test(name)) return "📄";
  if (/\.(csv|xlsx?|tsv)$/i.test(name)) return "📊";
  if (/\.(json|ya?ml|xml)$/i.test(name)) return "🗂";
  return "📃";
}

export function FilePanel(props: { projectId: string; reloadKey: number; onChanged?: () => void }) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [sel, setSel] = useState<string>();
  const [preview, setPreview] = useState<{ type: string; content?: string }>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { api.files(props.projectId).then(setFiles); }, [props.projectId, props.reloadKey]);

  useEffect(() => {
    if (sel) api.file(props.projectId, sel).then(setPreview).catch(() => setPreview(undefined));
    else setPreview(undefined);
  }, [sel, props.projectId]);

  async function upload(f: File) { await api.uploadFile(props.projectId, f); props.onChanged?.(); }
  async function del(path: string) {
    if (!confirm(`删除 ${path}？`)) return;
    await api.deleteFile(props.projectId, path);
    if (sel === path) setSel(undefined);
    props.onChanged?.();
  }
  async function rename(path: string) {
    const to = prompt("重命名为：", path);
    if (!to || to === path) return;
    await api.renameFile(props.projectId, path, to);
    if (sel === path) setSel(to);
    props.onChanged?.();
  }

  return (
    <div className="files-panel">
      <div className="files-head">
        📁 文件
        <span style={{ flex: 1 }} />
        <input ref={fileInputRef} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <button className="icon-btn" title="上传文件" onClick={() => fileInputRef.current?.click()}>⤴</button>
      </div>
      <div className="file-list">
        {files.length === 0 && <div className="preview-empty" style={{ paddingTop: 16 }}>暂无文件，点右上角上传</div>}
        {files.filter((f) => !f.isDir).map((f) => (
          <div key={f.path} className={`file-row ${sel === f.path ? "active" : ""}`} onClick={() => setSel(f.path)}>
            <span>{icon(f.name)}</span>
            <span className="fname">{f.path}</span>
            <span className="row-actions">
              <button title="重命名" onClick={(e) => { e.stopPropagation(); rename(f.path); }}>✎</button>
              <button title="删除" onClick={(e) => { e.stopPropagation(); del(f.path); }}>🗑</button>
            </span>
          </div>
        ))}
      </div>
      <div className="file-preview">
        {!sel && <div className="preview-empty">选择文件后可在这里预览<br /><span style={{ fontSize: 12 }}>支持直接查看文本文件</span></div>}
        {sel && preview?.type === "text" && <pre>{preview.content}</pre>}
        {sel && preview?.type === "binary" && <div className="preview-empty">二进制文件，暂不支持预览</div>}
      </div>
    </div>
  );
}
