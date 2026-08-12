"use client";

import { useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { degrees, PDFDocument } from "pdf-lib";
import PdfPageEditor, { type PdfPagePlan } from "./PdfPageEditor";

type Mode = "merge" | "split" | "image";
type PdfItem = { id: string; file: File; pages: number };
type ImageItem = { id: string; file: File; width: number; height: number };
type PageRange = { start: number; end: number };

const pdfInputAccept = ".pdf,application/pdf";

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function cleanFileName(value: string, fallback: string) {
  const cleaned = value.trim().replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]/g, "-");
  return cleaned || fallback;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readPageCount(file: File) {
  const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  return pdf.getPageCount();
}

async function readImageSize(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => reject(new Error("Image load failed"));
      image.src = url;
    });
  } finally { URL.revokeObjectURL(url); }
}

function parseRanges(text: string, pageCount: number): PageRange[] {
  const parts = text.split(/[\/,\n]+/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) throw new Error("페이지 범위를 입력해 주세요. 예: 1~4 / 5~8");
  return parts.map((part, index) => {
    const match = part.match(/^(\d+)\s*(?:~|-)\s*(\d*)$/);
    const single = part.match(/^\d+$/);
    if (!match && !single) throw new Error(`${index + 1}번째 범위 ‘${part}’의 형식이 올바르지 않습니다.`);
    const start = Number(match?.[1] ?? single?.[0]);
    const end = match?.[2] ? Number(match[2]) : single ? start : pageCount;
    if (start < 1 || end < start || end > pageCount) {
      throw new Error(`${index + 1}번째 범위 ‘${part}’가 전체 ${pageCount}페이지를 벗어납니다.`);
    }
    return { start, end };
  });
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("merge");
  const [mergeFiles, setMergeFiles] = useState<PdfItem[]>([]);
  const [mergePlan, setMergePlan] = useState<PdfPagePlan[] | null>(null);
  const [mergeName, setMergeName] = useState("합본");
  const [splitFile, setSplitFile] = useState<PdfItem | null>(null);
  const [splitPlan, setSplitPlan] = useState<PdfPagePlan[] | null>(null);
  const [splitName, setSplitName] = useState("");
  const [imageFiles, setImageFiles] = useState<PdfItem[]>([]);
  const [imageDpi, setImageDpi] = useState(300);
  const [imageDirection, setImageDirection] = useState<"pdfToPng" | "pngToPdf">("pdfToPng");
  const [pngFiles, setPngFiles] = useState<ImageItem[]>([]);
  const [pngPdfName, setPngPdfName] = useState("이미지_합본");
  const [rangeText, setRangeText] = useState("1~4 / 5~");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const mergeInput = useRef<HTMLInputElement>(null);
  const splitInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const pngInput = useRef<HTMLInputElement>(null);

  const parsedRanges = useMemo(() => {
    if (!splitFile) return [];
    try { return parseRanges(rangeText, splitPlan?.length ?? splitFile.pages); } catch { return []; }
  }, [rangeText, splitFile, splitPlan]);

  async function addMergeFiles(files: FileList | File[]) {
    const selected = Array.from(files).filter((file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    if (!selected.length) return setNotice("PDF 파일만 추가할 수 있습니다.");
    setBusy(true);
    setNotice("PDF를 확인하고 있습니다…");
    try {
      const additions = await Promise.all(selected.map(async (file) => ({
        id: `${file.name}-${file.size}-${file.lastModified}-${crypto.randomUUID()}`,
        file,
        pages: await readPageCount(file),
      })));
      setMergeFiles((current) => [...current, ...additions]);
      setMergePlan(null);
      setNotice(`${additions.length}개 파일을 추가했습니다.`);
    } catch {
      setNotice("열 수 없는 PDF가 있습니다. 암호 설정 또는 파일 손상 여부를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function chooseSplitFile(files: FileList | File[]) {
    const file = Array.from(files)[0];
    if (!file || (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf")) return setNotice("분할할 PDF 한 개를 선택해 주세요.");
    setBusy(true);
    setNotice("전체 페이지 수를 확인하고 있습니다…");
    try {
      const pages = await readPageCount(file);
      setSplitFile({ id: crypto.randomUUID(), file, pages });
      setSplitPlan(null);
      setSplitName(file.name.replace(/\.pdf$/i, ""));
      setRangeText(pages > 4 ? "1~4 / 5~" : `1~${pages}`);
      setNotice(`전체 ${pages}페이지입니다.`);
    } catch {
      setSplitFile(null);
      setNotice("PDF를 열 수 없습니다. 암호 설정 또는 파일 손상 여부를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function addImageFiles(files: FileList | File[]) {
    const selected = Array.from(files).filter((file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"));
    if (!selected.length) return setNotice("PDF 파일만 추가할 수 있습니다.");
    setBusy(true);
    setNotice("PDF의 페이지 수를 확인하고 있습니다…");
    try {
      const additions = await Promise.all(selected.map(async (file) => ({ id: crypto.randomUUID(), file, pages: await readPageCount(file) })));
      setImageFiles((current) => [...current, ...additions]);
      setNotice(`PDF ${additions.length}개를 추가했습니다.`);
    } catch {
      setNotice("열 수 없는 PDF가 있습니다. 암호 설정 또는 파일 손상 여부를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function addPngFiles(files: FileList | File[]) {
    const selected = Array.from(files).filter((file) => file.type === "image/png" || file.name.toLowerCase().endsWith(".png"));
    if (!selected.length) return setNotice("PNG 파일만 추가할 수 있습니다.");
    setBusy(true);
    setNotice("PNG 크기를 확인하고 있습니다…");
    try {
      const additions = await Promise.all(selected.map(async (file) => ({ id: crypto.randomUUID(), file, ...(await readImageSize(file)) })));
      setPngFiles((current) => [...current, ...additions]);
      setNotice(`PNG ${additions.length}개를 추가했습니다.`);
    } catch {
      setNotice("열 수 없는 PNG가 있습니다. 파일 손상 여부를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  function moveFile(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= mergeFiles.length) return;
    setMergeFiles((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function movePng(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= pngFiles.length) return;
    setPngFiles((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function dropReorder(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    setMergeFiles((current) => {
      const from = current.findIndex((item) => item.id === draggedId);
      const to = current.findIndex((item) => item.id === targetId);
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDraggedId(null);
  }

  function updateSplitPlan(plan: PdfPagePlan[] | null) {
    const previousLength = splitPlan?.length ?? splitFile?.pages ?? 0;
    const nextLength = plan?.length ?? splitFile?.pages ?? 0;
    setSplitPlan(plan);
    if (nextLength > 0 && nextLength !== previousLength) setRangeText(nextLength > 4 ? "1~4 / 5~" : `1~${nextLength}`);
  }

  async function mergePdfs() {
    if (mergeFiles.length < 2) return setNotice("합칠 PDF를 두 개 이상 추가해 주세요.");
    if (mergePlan && mergePlan.length === 0) return setNotice("저장할 페이지가 없습니다. 페이지 편집을 초기화해 주세요.");
    setBusy(true);
    setNotice("PDF를 순서대로 합치고 있습니다…");
    try {
      const output = await PDFDocument.create();
      const sources = new Map<string, PDFDocument>();
      for (const item of mergeFiles) sources.set(item.id, await PDFDocument.load(await item.file.arrayBuffer()));
      const plan = mergePlan ?? mergeFiles.flatMap((item) => Array.from({ length: item.pages }, (_, pageIndex) => ({ fileId: item.id, pageIndex, rotation: 0 })));
      for (const item of plan) {
        const source = sources.get(item.fileId);
        if (!source) continue;
        const [page] = await output.copyPages(source, [item.pageIndex]);
        if (item.rotation) page.setRotation(degrees((page.getRotation().angle + item.rotation) % 360));
        output.addPage(page);
      }
      output.setTitle(cleanFileName(mergeName, "합본"));
      output.setProducer("PDF 분할·합본 제작기");
      const bytes = await output.save();
      const name = `${cleanFileName(mergeName, "합본")}.pdf`;
      downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), name);
      setNotice(`완료: ${output.getPageCount()}페이지 PDF를 저장했습니다.`);
    } catch {
      setNotice("PDF를 합치지 못했습니다. 암호가 설정된 파일이 있는지 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function splitPdf() {
    if (!splitFile) return setNotice("분할할 PDF를 먼저 선택해 주세요.");
    if (splitPlan && splitPlan.length === 0) return setNotice("저장할 페이지가 없습니다. 페이지 편집을 초기화해 주세요.");
    let ranges: PageRange[];
    try { ranges = parseRanges(rangeText, splitPlan?.length ?? splitFile.pages); }
    catch (error) { return setNotice(error instanceof Error ? error.message : "페이지 범위를 확인해 주세요."); }
    setBusy(true);
    setNotice("범위별 PDF를 만들고 있습니다…");
    try {
      const source = await PDFDocument.load(await splitFile.file.arrayBuffer());
      const zip = new JSZip();
      const base = cleanFileName(splitName, splitFile.file.name.replace(/\.pdf$/i, ""));
      const plan = splitPlan ?? Array.from({ length: splitFile.pages }, (_, pageIndex) => ({ fileId: splitFile.id, pageIndex, rotation: 0 }));
      for (let i = 0; i < ranges.length; i += 1) {
        const { start, end } = ranges[i];
        const output = await PDFDocument.create();
        for (const item of plan.slice(start - 1, end)) {
          const [page] = await output.copyPages(source, [item.pageIndex]);
          if (item.rotation) page.setRotation(degrees((page.getRotation().angle + item.rotation) % 360));
          output.addPage(page);
        }
        const bytes = await output.save();
        zip.file(`${base}-${i + 1}회_${start}-${end}.pdf`, bytes);
      }
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      downloadBlob(blob, `${base}-분할.zip`);
      setNotice(`완료: PDF ${ranges.length}개를 ZIP으로 저장했습니다.`);
    } catch {
      setNotice("PDF를 분할하지 못했습니다. 파일과 페이지 범위를 다시 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function convertToPng() {
    if (!imageFiles.length) return setNotice("변환할 PDF를 먼저 선택해 주세요.");
    setBusy(true);
    const totalPages = imageFiles.reduce((sum, item) => sum + item.pages, 0);
    let completed = 0;
    try {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const zip = new JSZip();
      for (const item of imageFiles) {
        const bytes = new Uint8Array(await item.file.arrayBuffer());
        const pdfDoc = await pdfjs.getDocument({ data: bytes }).promise;
        const base = cleanFileName(item.file.name.replace(/\.pdf$/i, ""), "PDF");
        const folder = imageFiles.length > 1 ? zip.folder(base)! : zip;
        const width = Math.max(2, String(pdfDoc.numPages).length);
        for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber += 1) {
          const page = await pdfDoc.getPage(pageNumber);
          const viewport = page.getViewport({ scale: imageDpi / 72 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error("Canvas unavailable");
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("PNG conversion failed")), "image/png"));
          folder.file(`${base}${String(pageNumber).padStart(width, "0")}.png`, blob);
          canvas.width = 1;
          canvas.height = 1;
          page.cleanup();
          completed += 1;
          setNotice(`PNG 변환 중… ${completed}/${totalPages}페이지`);
        }
        await pdfDoc.destroy();
      }
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const zipName = imageFiles.length === 1 ? `${cleanFileName(imageFiles[0].file.name.replace(/\.pdf$/i, ""), "PDF")}-PNG.zip` : "PDF-PNG-변환.zip";
      downloadBlob(blob, zipName);
      setNotice(`완료: 총 ${totalPages}페이지를 PNG로 저장했습니다.`);
    } catch {
      setNotice("PNG로 변환하지 못했습니다. 암호 설정 또는 기기 메모리를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  async function convertPngToPdf() {
    if (!pngFiles.length) return setNotice("변환할 PNG를 먼저 선택해 주세요.");
    setBusy(true);
    setNotice("PNG를 순서대로 PDF에 넣고 있습니다…");
    try {
      const output = await PDFDocument.create();
      for (let index = 0; index < pngFiles.length; index += 1) {
        const item = pngFiles[index];
        const embedded = await output.embedPng(await item.file.arrayBuffer());
        const landscape = item.width > item.height;
        const pageWidth = landscape ? 841.89 : 595.28;
        const pageHeight = landscape ? 595.28 : 841.89;
        const margin = 28;
        const scale = Math.min((pageWidth - margin * 2) / embedded.width, (pageHeight - margin * 2) / embedded.height);
        const width = embedded.width * scale;
        const height = embedded.height * scale;
        const page = output.addPage([pageWidth, pageHeight]);
        page.drawImage(embedded, { x: (pageWidth - width) / 2, y: (pageHeight - height) / 2, width, height });
        setNotice(`PDF 제작 중… ${index + 1}/${pngFiles.length}장`);
      }
      output.setTitle(cleanFileName(pngPdfName, "이미지_합본"));
      output.setProducer("PDF 분할·합본 제작기");
      const bytes = await output.save();
      downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${cleanFileName(pngPdfName, "이미지_합본")}.pdf`);
      setNotice(`완료: PNG ${pngFiles.length}장을 PDF로 저장했습니다.`);
    } catch {
      setNotice("PDF로 변환하지 못했습니다. PNG 파일과 기기 메모리를 확인해 주세요.");
    } finally { setBusy(false); }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (mode === "merge") void addMergeFiles(event.dataTransfer.files);
    else if (mode === "split") void chooseSplitFile(event.dataTransfer.files);
    else if (imageDirection === "pdfToPng") void addImageFiles(event.dataTransfer.files);
    else void addPngFiles(event.dataTransfer.files);
  }

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="PDF 제작기 처음으로"><span className="brand-mark">P</span><span>PDF 제작기</span></a>
        <span className="local-badge"><span />기기 안에서 안전하게 처리</span>
      </header>

      <section className="hero" id="top">
        <h1>PDF 분할·합본 제작기</h1>
        <p className="hero-copy">PDF 합치기·나누기와 PDF↔PNG 변환을 한곳에서 처리합니다.</p>
      </section>

      <section className="work-card" aria-label="PDF 작업 영역">
        <div className="mode-tabs" role="tablist" aria-label="작업 선택">
          <button role="tab" aria-selected={mode === "merge"} className={mode === "merge" ? "active" : ""} onClick={() => { setMode("merge"); setNotice(""); }}><span className="tab-icon">＋</span><span><b>PDF 합치기</b><small>여러 파일을 하나로</small></span></button>
          <button role="tab" aria-selected={mode === "split"} className={mode === "split" ? "active" : ""} onClick={() => { setMode("split"); setNotice(""); }}><span className="tab-icon">↗</span><span><b>PDF 나누기</b><small>한 파일을 범위별로</small></span></button>
          <button role="tab" aria-selected={mode === "image"} className={mode === "image" ? "active" : ""} onClick={() => { setMode("image"); setNotice(""); }}><span className="tab-icon">▧</span><span><b>PDF ↔ PNG</b><small>문서와 이미지 변환</small></span></button>
        </div>

        <div className="workspace">
          {mode === "image" && <div className="direction-toggle" aria-label="이미지 변환 방향"><button className={imageDirection === "pdfToPng" ? "active" : ""} onClick={() => { setImageDirection("pdfToPng"); setNotice(""); }}>PDF → PNG</button><button className={imageDirection === "pngToPdf" ? "active" : ""} onClick={() => { setImageDirection("pngToPdf"); setNotice(""); }}>PNG → PDF</button></div>}
          <div className="section-heading"><div><span className="step">01</span><h2>{mode === "merge" ? "합칠 PDF 추가" : mode === "split" ? "나눌 PDF 선택" : imageDirection === "pdfToPng" ? "변환할 PDF 추가" : "PDF로 만들 PNG 추가"}</h2></div><p>{mode === "merge" ? "아래 목록 순서대로 합쳐집니다." : mode === "split" ? "PDF 한 파일만 올릴 수 있습니다." : imageDirection === "pdfToPng" ? "여러 PDF를 한 번에 변환할 수 있습니다." : "아래 목록 순서대로 한 페이지씩 들어갑니다."}</p></div>
          <div className={`drop-zone ${dragOver ? "drag-over" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={handleDrop} onClick={() => (mode === "merge" ? mergeInput : mode === "split" ? splitInput : imageDirection === "pdfToPng" ? imageInput : pngInput).current?.click()} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") (mode === "merge" ? mergeInput : mode === "split" ? splitInput : imageDirection === "pdfToPng" ? imageInput : pngInput).current?.click(); }}>
            <input ref={mergeInput} hidden type="file" accept={pdfInputAccept} multiple onChange={(e) => e.target.files && void addMergeFiles(e.target.files)} />
            <input ref={splitInput} hidden type="file" accept={pdfInputAccept} onChange={(e) => e.target.files && void chooseSplitFile(e.target.files)} />
            <input ref={imageInput} hidden type="file" accept={pdfInputAccept} multiple onChange={(e) => e.target.files && void addImageFiles(e.target.files)} />
            <input ref={pngInput} hidden type="file" accept=".png,image/png" multiple onChange={(e) => e.target.files && void addPngFiles(e.target.files)} />
            <span className="upload-icon">⇧</span><strong>{mode === "image" && imageDirection === "pngToPdf" ? "PNG를 여기에 놓거나 클릭해서 선택" : "PDF를 여기에 놓거나 클릭해서 선택"}</strong><small>{mode === "merge" || mode === "image" ? "여러 파일을 한 번에 선택할 수 있습니다." : "전체 페이지 수를 자동으로 확인합니다."}</small>
          </div>

          {mode === "merge" && mergeFiles.length > 0 && <div className="file-list" aria-label="합칠 파일 순서">
            {mergeFiles.map((item, index) => <div className="file-row" key={item.id} draggable onDragStart={() => setDraggedId(item.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => dropReorder(item.id)}>
              <span className="drag-handle" aria-hidden="true">⠿</span><span className="pdf-chip">PDF</span><span className="file-info"><b>{item.file.name}</b><small>{item.pages}페이지 · {formatBytes(item.file.size)}</small></span>
              <span className="order-buttons"><button onClick={() => moveFile(index, -1)} disabled={index === 0} aria-label="위로 이동">↑</button><button onClick={() => moveFile(index, 1)} disabled={index === mergeFiles.length - 1} aria-label="아래로 이동">↓</button><button className="remove" onClick={() => { setMergeFiles((files) => files.filter((file) => file.id !== item.id)); setMergePlan(null); }} aria-label="파일 삭제">×</button></span>
            </div>)}
            <button className="text-button" onClick={() => mergeInput.current?.click()}>＋ PDF 더 추가</button>
            <PdfPageEditor sources={mergeFiles} onChange={setMergePlan} onStatus={setNotice} />
          </div>}

          {mode === "split" && splitFile && <><div className="selected-file"><span className="pdf-chip">PDF</span><span className="file-info"><b>{splitFile.file.name}</b><small>{formatBytes(splitFile.file.size)}</small></span><strong>전체 {splitPlan?.length ?? splitFile.pages}페이지</strong><button className="remove-file" onClick={() => { setSplitFile(null); setSplitPlan(null); setNotice(""); }} aria-label="파일 삭제">×</button></div><PdfPageEditor sources={[splitFile]} onChange={updateSplitPlan} onStatus={setNotice} /></>}

          {mode === "image" && imageDirection === "pdfToPng" && imageFiles.length > 0 && <div className="file-list">{imageFiles.map((item) => <div className="file-row" key={item.id}><span className="pdf-chip">PDF</span><span className="file-info"><b>{item.file.name}</b><small>{item.pages}페이지 · {formatBytes(item.file.size)}</small></span><button className="remove-file" onClick={() => setImageFiles((files) => files.filter((file) => file.id !== item.id))} aria-label="파일 삭제">×</button></div>)}<button className="text-button" onClick={() => imageInput.current?.click()}>＋ PDF 더 추가</button></div>}

          {mode === "image" && imageDirection === "pngToPdf" && pngFiles.length > 0 && <div className="file-list">{pngFiles.map((item, index) => <div className="file-row" key={item.id}><span className="pdf-chip png">PNG</span><span className="file-info"><b>{item.file.name}</b><small>{item.width}×{item.height}px · {formatBytes(item.file.size)}</small></span><span className="order-buttons"><button onClick={() => movePng(index, -1)} disabled={index === 0} aria-label="위로 이동">↑</button><button onClick={() => movePng(index, 1)} disabled={index === pngFiles.length - 1} aria-label="아래로 이동">↓</button><button className="remove" onClick={() => setPngFiles((files) => files.filter((file) => file.id !== item.id))} aria-label="파일 삭제">×</button></span></div>)}<button className="text-button" onClick={() => pngInput.current?.click()}>＋ PNG 더 추가</button></div>}

          <div className="divider" />
          <div className="section-heading"><div><span className="step">02</span><h2>{mode === "merge" ? "저장 이름 설정" : mode === "split" ? "페이지 범위 설정" : imageDirection === "pdfToPng" ? "PNG 해상도 설정" : "PDF 저장 이름 설정"}</h2></div></div>
          {mode === "merge" ? <label className="field-label">합본 파일 이름<div className="input-suffix"><input value={mergeName} onChange={(e) => setMergeName(e.target.value)} placeholder="예: 통합과학_문제모음" /><span>.pdf</span></div></label> : mode === "split" ? <>
            <label className="field-label">페이지 범위<input className="range-input" value={rangeText} onChange={(e) => setRangeText(e.target.value)} placeholder="1~4 / 5~8 / 9~" /></label>
            <p className="field-help"><b>/</b>로 범위를 구분하세요. 마지막을 <b>9~</b>처럼 쓰면 끝 페이지까지 포함합니다.</p>
            {parsedRanges.length > 0 && <div className="range-preview">{parsedRanges.map((range, i) => <span key={`${range.start}-${range.end}-${i}`}><b>{i + 1}회</b>{range.start}–{range.end}쪽</span>)}</div>}
            <label className="field-label compact">저장 파일 기본 이름<div className="input-suffix"><input value={splitName} onChange={(e) => setSplitName(e.target.value)} placeholder="원본 파일 이름" /><span>-1회…</span></div></label>
          </> : imageDirection === "pdfToPng" ? <label className="field-label">출력 해상도<select className="select-input" value={imageDpi} onChange={(e) => setImageDpi(Number(e.target.value))}><option value={150}>150 DPI · 빠름</option><option value={200}>200 DPI · 보통</option><option value={300}>300 DPI · 선명함</option></select><small className="select-help">300 DPI는 선명하지만 페이지가 많으면 변환 시간이 길고 ZIP 용량이 커집니다.</small></label> : <><label className="field-label">PDF 파일 이름<div className="input-suffix"><input value={pngPdfName} onChange={(e) => setPngPdfName(e.target.value)} placeholder="예: 이미지_합본" /><span>.pdf</span></div></label><p className="field-help">각 PNG를 A4 한 페이지에 맞추며, 가로 이미지는 자동으로 가로 방향 페이지에 배치합니다.</p></>}

          <button className="primary-action" disabled={busy || (mode === "merge" ? mergeFiles.length < 2 || mergePlan?.length === 0 : mode === "split" ? !splitFile || splitPlan?.length === 0 : imageDirection === "pdfToPng" ? imageFiles.length === 0 : pngFiles.length === 0)} onClick={() => void (mode === "merge" ? mergePdfs() : mode === "split" ? splitPdf() : imageDirection === "pdfToPng" ? convertToPng() : convertPngToPdf())}>{busy ? "처리 중…" : mode === "merge" ? "PDF 합쳐서 저장" : mode === "split" ? "분할 PDF ZIP 저장" : imageDirection === "pdfToPng" ? "PNG ZIP 저장" : "PDF로 저장"}<span>→</span></button>
          <div className={`notice ${notice ? "show" : ""}`} aria-live="polite">{notice || "준비"}</div>
        </div>
      </section>

      <section className="feature-strip">
        <article><span>⌁</span><div><b>서버 업로드 없음</b><p>선택한 파일은 기기 밖으로 전송되지 않습니다.</p></div></article>
        <article><span>∞</span><div><b>가입·횟수 제한 없음</b><p>브라우저가 감당하는 범위에서 무료로 사용합니다.</p></div></article>
        <article><span>✓</span><div><b>페이지 수 자동 확인</b><p>범위가 원본을 벗어나면 저장 전에 알려드립니다.</p></div></article>
      </section>
      <footer>PDF 분할·합본 제작기 <span>·</span> 모든 처리는 사용자의 브라우저에서 이루어집니다.</footer>
    </main>
  );
}
