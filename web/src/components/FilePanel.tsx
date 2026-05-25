import { useEffect, useState } from "react";
import { api, type FileEntry } from "../api";

function icon(name: string) {
  if (/\.(md|txt)$/i.test(name)) return "📄";
  if (/\.(csv|xlsx?|tsv)$/i.test(name)) return "📊";
  if (/\.(json|ya?ml|xml)$/i.test(name)) return "🗂";
  return "📃";
}

export function FilePanel(props: { projectId: string; reloadKey: number }) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [sel, setSel] = useState<string>();
  const [preview, setPreview] = useState<{ type: string; content?: string }>();

  useEffect(() => {
    api.files(props.projectId).then(setFiles);
  }, [props.projectId, props.reloadKey]);

  useEffect(() => {
    if (sel) api.file(props.projectId, sel).then(setPreview).catch(() => setPreview(undefined));
    else setPreview(undefined);
  }, [sel, props.projectId]);

  return (
    <div className="files-panel">
      <div className="files-head">📁 文件</div>
      <div className="file-list">
        {files.length === 0 && <div className="preview-empty" style={{ paddingTop: 16 }}>暂无文件</div>}
        {files.filter((f) => !f.isDir).map((f) => (
          <div
            key={f.path}
            className={`file-row ${sel === f.path ? "active" : ""}`}
            onClick={() => setSel(f.path)}
          >
            <span>{icon(f.name)}</span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.path}</span>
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
