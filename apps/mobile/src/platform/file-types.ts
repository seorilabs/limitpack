import type { ImageFormat, PhotoPage } from "@seorilabs/product-core";

export interface EncodedPage {
  bytes: Uint8Array;
  width: number;
  height: number;
  format: ImageFormat;
}

export interface PdfCandidate {
  bytes: Uint8Array;
  pages: EncodedPage[];
}

export interface ExportFolder {
  name: string;
  write(name: string, outputId: string, expectedBytes: number): Promise<string>;
}

export interface SelectedPhotos {
  pages: PhotoPage[];
  skipped: number;
}

export const MAX_PHOTO_BYTES = 24_000_000;
export const MAX_PHOTO_PIXELS = 32_000_000;

export function photoFormat(header: Uint8Array): ImageFormat | null {
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return png.every((byte, index) => header[index] === byte) ? "png" : null;
}

export function photoDimensionsSupported(width: number, height: number) {
  return Number.isSafeInteger(width) && Number.isSafeInteger(height)
    && width > 0 && height > 0 && width * height <= MAX_PHOTO_PIXELS;
}

let sequence = 0;

export function localId(): string {
  sequence += 1;
  return Date.now().toString(36) + "-" + sequence.toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}
