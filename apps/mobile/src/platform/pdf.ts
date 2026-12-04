import { PDFDocument, rgb } from "pdf-lib/cjs";
import { fitsPdfLimit, type PacketDocument, type PhotoPage } from "@seorilabs/product-core";
import type { EncodedPage, PdfCandidate } from "./file-types";

const QUALITY_STEPS = [
  { longEdge: 2200, quality: 0.86 },
  { longEdge: 1900, quality: 0.71 },
  { longEdge: 1600, quality: 0.60 },
  { longEdge: 1400, quality: 0.50 },
  { longEdge: 1200, quality: 0.43 },
] as const;
const MAX_ENCODED_BYTES = 32_000_000;
const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 18;

function checkCancellation(signal: AbortSignal) {
  if (signal.aborted) throw new Error("cancelled");
}

async function writePdf(images: EncodedPage[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("LimitPack PDF");
  for (const image of images) {
    const embedded = await (image.format === "png" ? pdf.embedPng(image.bytes) : pdf.embedJpg(image.bytes));
    const landscape = image.width > image.height;
    const page = pdf.addPage(landscape ? [A4_HEIGHT, A4_WIDTH] : [A4_WIDTH, A4_HEIGHT]);
    const { width, height } = page.getSize();
    const scale = Math.min((width - MARGIN * 2) / image.width, (height - MARGIN * 2) / image.height);
    const fittedWidth = image.width * scale;
    const fittedHeight = image.height * scale;
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
    page.drawImage(embedded, {
      x: (width - fittedWidth) / 2,
      y: (height - fittedHeight) / 2,
      width: fittedWidth,
      height: fittedHeight,
    });
  }
  return pdf.save({ addDefaultPage: false });
}

export async function buildDocumentPdf(
  document: PacketDocument,
  encode: (page: PhotoPage, longEdge: number, quality: number) => Promise<EncodedPage>,
  signal: AbortSignal,
  onProgress: (completed: number, total: number) => void,
): Promise<PdfCandidate> {
  if (!document.pages.length) throw new Error("missing-photos");
  let smallest: PdfCandidate | undefined;
  let completed = 0;
  const total = document.pages.length * QUALITY_STEPS.length;

  for (const step of QUALITY_STEPS) {
    const pages: EncodedPage[] = [];
    let size = 0;
    for (const photo of document.pages) {
      checkCancellation(signal);
      const page = await encode(photo, step.longEdge, step.quality);
      size += page.bytes.length;
      completed += 1;
      onProgress(completed, total);
      if (size > MAX_ENCODED_BYTES) break;
      pages.push(page);
    }
    checkCancellation(signal);
    if (pages.length !== document.pages.length) continue;
    const bytes = await writePdf(pages);
    checkCancellation(signal);
    const candidate = { bytes, pages };
    if (fitsPdfLimit(bytes.length, document.limitBytes)) return candidate;
    if (!smallest || bytes.length <= smallest.bytes.length) smallest = candidate;
  }
  if (!smallest) throw new Error("encoded-images-too-large");
  return smallest;
}
