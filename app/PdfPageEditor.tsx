"use client";

import { useEffect, useRef, useState } from "react";

export type PdfEditorSource = {
  id: string;
  file: File;
  pages: number;
};

export type PdfPagePlan = {
  id: string;
  fileId: string;
  fileName: string;
  pageIndex: number;
  rotation: number;
  thumbnail: string;
};

type Props = {
  sources: PdfEditorSource[];
  onChange: (pages: PdfPagePlan[] | null) => void;
  onStatus: (message: string) => void;
};

export default function PdfPageEditor({ sources, onChange, onStatus }: Props) {
  const [opened, setOpened] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pages, setPages] = useState<PdfPagePlan[]>([]);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const sourceKey = sources.map((source) => `${source.id}:${source.pages}`).join("|");
  const previousKey = useRef(sourceKey);

  useEffect(() => {
    if (previousKey.current !== sourceKey) {
      previousKey.current = sourceKey;
      setOpened(false);
      setPages([]);
      onChange(null);
    }
  }, [sourceKey, onChange]);

  function commit(next: PdfPagePlan[]) {
    setPages(next);
    onChange(next.map((page) => ({ ...page, thumbnail: "" })));
  }

  async function openEditor() {
    if (opened) return setOpened(false);
    if (!sources.length) return;
    setOpened(true);
    if (pages.length) return;
    setLoading(true);
    onStatus("페이지 미리보기를 만들고 있습니다…");
    try {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const next: PdfPagePlan[] = [];
      const total = sources.reduce((sum, source) => sum + source.pages, 0);
      let completed = 0;
      for (const source of sources) {
        const pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(await source.file.arrayBuffer()) }).promise;
        for (let pageIndex = 0; pageIndex < pdfDoc.numPages; pageIndex += 1) {
          const page = await pdfDoc.getPage(pageIndex + 1);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1, 150 / base.width) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error("Canvas unavailable");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          next.push({
            id: `${source.id}-${pageIndex}`,
            fileId: source.id,
            fileName: source.file.name,
            pageIndex,
            rotation: 0,
            thumbnail: canvas.toDataURL("image/jpeg", 0.72),
          });
          page.cleanup();
          completed += 1;
          onStatus(`페이지 미리보기 생성 중… ${completed}/${total}`);
        }
        await pdfDoc.destroy();
      }
      setPages(next);
      onChange(next.map((page) => ({ ...page, thumbnail: "" })));
      onStatus(`전체 ${next.length}페이지를 편집할 수 있습니다.`);
    } catch {
      setOpened(false);
      onStatus("페이지 미리보기를 만들지 못했습니다. PDF 상태나 기기 메모리를 확인해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  function rotate(id: string, amount: number) {
    commit(pages.map((page) => page.id === id ? { ...page, rotation: (page.rotation + amount + 360) % 360 } : page));
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    [next[index], next[target]] = [next[target], next[index]];
    commit(next);
  }

  function drop(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    const from = pages.findIndex((page) => page.id === draggedId);
    const to = pages.findIndex((page) => page.id === targetId);
    const next = [...pages];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDraggedId(null);
    commit(next);
  }

  function reset() {
    setPages([]);
    onChange(null);
    setOpened(false);
    onStatus("페이지 편집 내용을 초기화했습니다.");
  }

  return (
    <div className="page-editor-wrap">
      <button className="preview-toggle" type="button" disabled={loading} onClick={() => void openEditor()}>
        <span>▦</span>{loading ? "미리보기 생성 중…" : opened ? "페이지 편집 닫기" : "페이지 미리보기·회전"}
      </button>
      {opened && (
        <div className="page-editor">
          <div className="editor-head">
            <p>드래그로 순서를 바꾸고, 페이지별로 회전하거나 삭제할 수 있습니다.</p>
            <button type="button" onClick={reset}>편집 초기화</button>
          </div>
          {loading ? <div className="thumbnail-loading">썸네일을 순서대로 불러오고 있습니다.</div> : (
            <div className="thumbnail-grid">
              {pages.map((page, index) => (
                <article className="page-thumb" key={page.id} draggable onDragStart={() => setDraggedId(page.id)} onDragOver={(event) => event.preventDefault()} onDrop={() => drop(page.id)}>
                  <div className="thumb-number">{index + 1}</div>
                  <div className="thumb-canvas">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 사용자가 선택한 PDF에서 즉석 생성한 data URL 썸네일 */}
                    <img src={page.thumbnail} alt={`${page.fileName} ${page.pageIndex + 1}페이지`} style={{ transform: `rotate(${page.rotation}deg) scale(${page.rotation % 180 ? 0.72 : 1})` }} />
                  </div>
                  <div className="thumb-source" title={page.fileName}>{sources.length > 1 ? page.fileName : `${page.pageIndex + 1}쪽`}</div>
                  <div className="thumb-actions">
                    <button type="button" onClick={() => rotate(page.id, -90)} aria-label={`${index + 1}페이지 왼쪽 회전`}>↶</button>
                    <button type="button" onClick={() => rotate(page.id, 90)} aria-label={`${index + 1}페이지 오른쪽 회전`}>↷</button>
                    <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`${index + 1}페이지 앞으로 이동`}>←</button>
                    <button type="button" onClick={() => move(index, 1)} disabled={index === pages.length - 1} aria-label={`${index + 1}페이지 뒤로 이동`}>→</button>
                    <button className="delete-page" type="button" onClick={() => commit(pages.filter((item) => item.id !== page.id))} aria-label={`${index + 1}페이지 삭제`}>×</button>
                  </div>
                  {page.rotation !== 0 && <span className="rotation-badge">{page.rotation}°</span>}
                </article>
              ))}
            </div>
          )}
          {!loading && pages.length === 0 && <div className="thumbnail-loading">남은 페이지가 없습니다. 편집 초기화를 눌러 복원하세요.</div>}
        </div>
      )}
    </div>
  );
}
