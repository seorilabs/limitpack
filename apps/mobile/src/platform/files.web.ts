import { createPage, cropRectangle, type PhotoPage } from "@seorilabs/product-core";
import {
  localId, MAX_PHOTO_BYTES, photoDimensionsSupported, photoFormat,
  type EncodedPage, type ExportFolder, type PdfCandidate, type SelectedPhotos,
} from "./file-types";

const STORE = "files";
let database: Promise<IDBDatabase> | undefined;

function openFiles(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("limitpack-development", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

async function writeFiles(change: (store: IDBObjectStore) => void) {
  const db = await openFiles();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    change(tx.objectStore(STORE));
  });
}

async function readFile(key: string): Promise<Blob | undefined> {
  const db = await openFiles();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function browserPhotos(capacity: number): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/jpeg,image/png";
    input.multiple = capacity > 1;
    input.hidden = true;
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener("cancel", () => finish([]), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

async function requireFile(key: string): Promise<Blob> {
  const file = await readFile(key);
  if (!file) throw new Error("file-missing");
  return file;
}

export async function selectPhotos(capacity: number): Promise<SelectedPhotos> {
  const files = await browserPhotos(capacity);
  const photos: { page: PhotoPage; file: File }[] = [];
  for (const file of files.slice(0, capacity)) {
    if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) continue;
    const format = photoFormat(new Uint8Array(await file.slice(0, 8).arrayBuffer()));
    if (!format) continue;
    let image: ImageBitmap;
    try {
      image = await createImageBitmap(file);
    } catch {
      continue;
    }
    const { width, height } = image;
    image.close();
    if (!photoDimensionsSupported(width, height)) continue;
    photos.push({ page: createPage({ id: localId(), format, width, height }), file });
  }
  if (photos.length) {
    await writeFiles((store) => {
      for (const { page, file } of photos) store.put(file, "photo/" + page.id);
    });
  }
  return { pages: photos.map(({ page }) => page), skipped: files.length - photos.length };
}

export async function photoPreview(page: PhotoPage): Promise<string> {
  return URL.createObjectURL(await requireFile("photo/" + page.id));
}

export async function encodePage(page: PhotoPage, longEdge: number, quality: number): Promise<EncodedPage> {
  const image = await createImageBitmap(await requireFile("photo/" + page.id));
  try {
    const rect = cropRectangle(page);
    const sideways = page.turns % 2 === 1;
    const rotatedWidth = sideways ? image.height : image.width;
    const rotatedHeight = sideways ? image.width : image.height;
    const scale = Math.min(1, longEdge / Math.max(rect.width, rect.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("image-context-unavailable");
    ctx.scale(canvas.width / rect.width, canvas.height / rect.height);
    ctx.translate(rotatedWidth / 2 - rect.originX, rotatedHeight / 2 - rect.originY);
    ctx.rotate(page.turns * Math.PI / 2);
    ctx.drawImage(image, -image.width / 2, -image.height / 2);
    const mime = page.format === "png" ? "image/png" : "image/jpeg";
    const result = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("image-encode-failed")), mime, quality);
    });
    return {
      bytes: new Uint8Array(await result.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
      format: page.format,
    };
  } finally {
    image.close();
  }
}

function blobFrom(bytes: Uint8Array, mime: string) {
  return new Blob([new Uint8Array(bytes)], { type: mime });
}

export async function storeOutput(id: string, candidate: PdfCandidate): Promise<number> {
  await writeFiles((store) => {
    for (const [index, page] of candidate.pages.entries()) {
      const blob = blobFrom(page.bytes, "image/" + page.format);
      store.put(blob, "output/" + id + "/" + index);
    }
    store.put(blobFrom(candidate.bytes, "application/pdf"), "output/" + id + "/pdf");
  });
  return outputSize(id);
}

export async function outputPreview(id: string, _page: PhotoPage, index: number): Promise<string> {
  return URL.createObjectURL(await requireFile("output/" + id + "/" + index));
}

export async function outputSize(id: string): Promise<number> {
  return (await readFile("output/" + id + "/pdf"))?.size ?? 0;
}

export async function shareOutput(id: string, name: string, expectedBytes: number) {
  const file = await requireFile("output/" + id + "/pdf");
  if (file.size !== expectedBytes) throw new Error("pdf-missing");
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3_000);
}

export async function chooseExportFolder(): Promise<ExportFolder> {
  // The development browser uses its download destination. Android opens the system folder picker.
  return {
    name: "",
    async write(name, id, expectedBytes) {
      await shareOutput(id, name, expectedBytes);
      return name;
    },
  };
}

export async function pruneFiles(pageIds: string[], outputIds: string[]) {
  const pages = new Set(pageIds);
  const outputs = new Set(outputIds);
  await writeFiles((store) => {
    const cursor = store.openKeyCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      const [kind, id] = String(row.key).split("/");
      if (id && ((kind === "photo" && !pages.has(id)) || (kind === "output" && !outputs.has(id)))) {
        store.delete(row.key);
      }
      row.continue();
    };
  });
}

export async function discardFiles(pages: PhotoPage[], outputIds: string[]) {
  const ids = new Set(outputIds);
  await writeFiles((store) => {
    for (const page of pages) store.delete("photo/" + page.id);
    const cursor = store.openKeyCursor(IDBKeyRange.bound("output/", "output/\uffff"));
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      const id = String(row.key).split("/")[1];
      if (id && ids.has(id)) store.delete(row.key);
      row.continue();
    };
  });
}
