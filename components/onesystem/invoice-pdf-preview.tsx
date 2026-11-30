"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";

/** Render the actual download PDF, including in browsers without a native PDF viewer. */
export function InvoicePdfPreview({ blob, reference, documentLabel = "Invoice" }: { blob: Blob; reference: string; documentLabel?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let loading: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    setDocument(null); setPageNumber(1); setError(""); setRendering(true);
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const data = new Uint8Array(await blob.arrayBuffer());
        if (cancelled) return;
        loading = pdfjs.getDocument({ data });
        const pdf = await loading.promise;
        if (!cancelled) setDocument(pdf);
      } catch (failure) {
        if (!cancelled) { setError(failure instanceof Error ? failure.message : "PDF preview failed."); setRendering(false); }
      }
    })();
    return () => { cancelled = true; void loading?.destroy(); };
  }, [blob]);

  useEffect(() => {
    if (!document) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    setRendering(true); setError("");
    void (async () => {
      try {
        const page = await document.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const viewport = page.getViewport({ scale: 1.7 });
        const canvas = canvasRef.current;
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        task = page.render({ canvas, viewport });
        await task.promise;
        if (!cancelled) setRendering(false);
      } catch (failure) {
        if (!cancelled) { setError(failure instanceof Error ? failure.message : "PDF page failed to render."); setRendering(false); }
      }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [document, pageNumber]);

  return <div className="grid gap-3">
    {document ? <div className="flex items-center justify-center gap-3 text-sm"><Button variant="outline" size="sm" disabled={pageNumber === 1 || rendering} onClick={() => setPageNumber(n => n - 1)}>Previous page</Button><span>Page {pageNumber} of {document.numPages}</span><Button variant="outline" size="sm" disabled={pageNumber === document.numPages || rendering} onClick={() => setPageNumber(n => n + 1)}>Next page</Button></div> : null}
    {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Preview could not be displayed: {error} You can still download the PDF.</p> : null}
    {rendering ? <p role="status" className="text-center text-sm text-muted-foreground">Rendering PDF...</p> : null}
    <div className="max-h-[65vh] overflow-auto rounded-xl border bg-muted/50 p-3 sm:p-5">
      <canvas ref={canvasRef} role="img" aria-label={`${documentLabel} ${reference}, PDF page ${pageNumber}`} className={`mx-auto h-auto w-full max-w-[794px] bg-white shadow-sm ${rendering || error ? "hidden" : "block"}`} />
    </div>
  </div>;
}
