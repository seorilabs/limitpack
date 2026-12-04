export const MAX_DOCUMENTS = 8;
export const MAX_PAGES = 24;
export const MAX_LIMIT_KB = 20_000;
export const DEFAULT_LIMIT_BYTES = 1_000_000;
export const LIMIT_PRESETS_KB = [200, 500, 1_000, 2_000, 5_000] as const;

export type ImageFormat = "jpeg" | "png";
export type CropEdge = "top" | "right" | "bottom" | "left";
export type Crop = Record<CropEdge, number>;

export interface PhotoSource {
  id: string;
  format: ImageFormat;
  width: number;
  height: number;
}

export interface PhotoPage extends PhotoSource {
  turns: number;
  crop: Crop;
}

export interface PdfOutput {
  id: string;
  bytes: number;
}

export interface PacketDocument {
  id: string;
  name: string;
  limitBytes: number;
  pages: PhotoPage[];
  output?: PdfOutput;
}

export interface Packet {
  schemaVersion: 1;
  documents: PacketDocument[];
  hasExported: boolean;
}

export type DocumentReadiness = "empty" | "edit" | "ready" | "over-limit";
export type SavedFile = { id: string; name: string | null };

export function createPacket(): Packet {
  return { schemaVersion: 1, documents: [], hasExported: false };
}

export function createPage(source: PhotoSource): PhotoPage {
  return { ...source, turns: 0, crop: { top: 0, right: 0, bottom: 0, left: 0 } };
}

export function createDocument(id: string, name: string, pages: PhotoPage[]): PacketDocument {
  return { id, name, pages, limitBytes: DEFAULT_LIMIT_BYTES };
}

export function parseLimitKb(input: string): number | null {
  const trimmed = input.normalize("NFKC").trim();
  const kb = /^\d+$/.test(trimmed) ? Number(trimmed) : 0;
  return kb >= 1 && kb <= MAX_LIMIT_KB ? kb * 1_000 : null;
}

export function fitsPdfLimit(bytes: number, limitBytes: number): boolean {
  return Number.isSafeInteger(bytes) && bytes > 0 && bytes < limitBytes;
}

export function getReadiness(doc: PacketDocument): DocumentReadiness {
  if (doc.pages.length === 0) return "empty";
  if (!doc.output) return "edit";
  return fitsPdfLimit(doc.output.bytes, doc.limitBytes) ? "ready" : "over-limit";
}

export function pageCapacity(packet: Packet): number {
  return MAX_PAGES - packet.documents.reduce((total, doc) => total + doc.pages.length, 0);
}

export function withPages(doc: PacketDocument, pages: PhotoPage[]): PacketDocument {
  return { ...doc, pages, output: undefined };
}

export function movePage(pages: PhotoPage[], index: number, offset: -1 | 1): PhotoPage[] {
  const destination = index + offset;
  if (index < 0 || index >= pages.length || destination < 0 || destination >= pages.length) {
    return pages;
  }
  const order = [...pages];
  const [page] = order.splice(index, 1);
  if (page) order.splice(destination, 0, page);
  return order;
}

export function rotatePage(page: PhotoPage): PhotoPage {
  const { top, right, bottom, left } = page.crop;
  return { ...page, turns: (page.turns + 1) % 4, crop: { top: left, right: top, bottom: right, left: bottom } };
}

export function adjustCrop(page: PhotoPage, edge: CropEdge, amount: number): PhotoPage {
  const inset = Math.round((page.crop[edge] + amount) * 100) / 100;
  return { ...page, crop: { ...page.crop, [edge]: Math.max(0, Math.min(0.35, inset)) } };
}

export function cropRectangle(page: PhotoPage) {
  const sideways = page.turns % 2 === 1;
  const width = sideways ? page.height : page.width;
  const height = sideways ? page.width : page.height;
  const originX = Math.floor(width * page.crop.left);
  const originY = Math.floor(height * page.crop.top);
  return {
    originX,
    originY,
    width: width - originX - Math.floor(width * page.crop.right),
    height: height - originY - Math.floor(height * page.crop.bottom),
  };
}

export function assignExportNames(
  documents: Pick<PacketDocument, "name">[],
  existingNames: string[] = [],
): string[] {
  const used = new Set(existingNames.map((name) => name.normalize("NFC").toLowerCase()));
  return documents.map(({ name }, index) => {
    const safe = name.normalize("NFC")
      .replace(/[\x00-\x1f\\/:*?"<>|]/g, "_")
      .trim().replace(/(?:\.pdf)+$/i, "").replace(/^[. ]+|[. ]+$/g, "");
    const stem = [...safe].slice(0, 56).join("") || "document-" + (index + 1);
    let candidate = stem + ".pdf";
    for (let suffix = 2; used.has(candidate.toLowerCase()); suffix += 1) {
      candidate = stem + " (" + suffix + ").pdf";
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}

export async function prepareIndependentFiles(
  ids: string[],
  write: (id: string, index: number) => Promise<string>,
): Promise<SavedFile[]> {
  const files: SavedFile[] = [];
  for (const [index, id] of ids.entries()) {
    try {
      files.push({ id, name: await write(id, index) });
    } catch {
      files.push({ id, name: null });
    }
  }
  return files;
}
