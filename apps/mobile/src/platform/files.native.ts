import { Directory, File, FileMode, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { createPage, cropRectangle, type PhotoPage } from "@seorilabs/product-core";
import {
  localId, MAX_PHOTO_BYTES, photoDimensionsSupported, photoFormat,
  type EncodedPage, type ExportFolder, type PdfCandidate, type SelectedPhotos,
} from "./file-types";

const root = new Directory(Paths.document, "limitpack");
const originals = new Directory(root, "photos");
const outputs = new Directory(root, "output");

function suffix(format: "jpeg" | "png") {
  return format === "jpeg" ? ".jpg" : ".png";
}

function outputFolder(id: string) {
  return new Directory(outputs, id);
}

function pdfFile(id: string) {
  return new File(outputFolder(id), "document.pdf");
}

function tryDelete(item: File | Directory) {
  try {
    if (item.exists) item.delete();
  } catch {
    // A removed provider grant or a purged cache can make cleanup unavailable.
  }
}

export async function selectPhotos(capacity: number): Promise<SelectedPhotos> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: capacity > 1,
    selectionLimit: capacity,
    quality: 1,
    exif: false,
    base64: false,
  });
  if (result.canceled) return { pages: [], skipped: 0 };
  originals.create({ intermediates: true, idempotent: true });
  const pages: PhotoPage[] = [];
  for (const asset of result.assets) {
    let source: File | undefined;
    try {
      if (pages.length >= capacity || !photoDimensionsSupported(asset.width, asset.height)) continue;
      source = new File(asset.uri);
      if (source.size <= 0 || source.size > MAX_PHOTO_BYTES) continue;
      const handle = source.open(FileMode.ReadOnly);
      let header: Uint8Array;
      try {
        header = await handle.readBytes(8);
      } finally {
        await handle.close();
      }
      const format = photoFormat(header);
      if (!format) continue;
      const id = localId();
      await source.copy(new File(originals, id + suffix(format)));
      pages.push(createPage({ id, format, width: asset.width, height: asset.height }));
    } catch {
      // The rest of the selection can still be used.
    } finally {
      const pickerCache = new Directory(Paths.cache, "ImagePicker").uri.replace(/\/?$/, "/");
      if (source?.uri.startsWith(pickerCache)) {
        tryDelete(source);
      }
    }
  }
  return { pages, skipped: result.assets.length - pages.length };
}

export async function photoPreview(page: PhotoPage): Promise<string> {
  const file = new File(originals, page.id + suffix(page.format));
  if (!file.exists) throw new Error("photo-missing");
  return file.uri;
}

export async function encodePage(page: PhotoPage, longEdge: number, quality: number): Promise<EncodedPage> {
  const context = ImageManipulator.manipulate(await photoPreview(page));
  try {
    if (page.turns) context.rotate(page.turns * 90);
    const crop = cropRectangle(page);
    if (Object.values(page.crop).some((edge) => edge > 0)) context.crop(crop);
    const currentEdge = Math.max(crop.width, crop.height);
    if (currentEdge > longEdge) {
      const scale = longEdge / currentEdge;
      context.resize({ width: Math.max(1, Math.round(crop.width * scale)), height: Math.max(1, Math.round(crop.height * scale)) });
    }
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({
        format: page.format === "png" ? SaveFormat.PNG : SaveFormat.JPEG,
        compress: quality,
      });
      const file = new File(saved.uri);
      try {
        return { bytes: await file.bytes(), width: saved.width, height: saved.height, format: page.format };
      } finally {
        tryDelete(file);
      }
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

export async function storeOutput(id: string, candidate: PdfCandidate): Promise<number> {
  const folder = outputFolder(id);
  folder.create({ intermediates: true });
  try {
    for (const [index, preview] of candidate.pages.entries()) {
      const file = new File(folder, String(index) + suffix(preview.format));
      file.create();
      await file.write(preview.bytes);
    }
    const pdf = pdfFile(id);
    pdf.create();
    await pdf.write(candidate.bytes);
    if (pdf.size !== candidate.bytes.length) throw new Error("pdf-write-incomplete");
    return pdf.size;
  } catch (error) {
    tryDelete(folder);
    throw error;
  }
}

export async function outputPreview(id: string, page: PhotoPage, index: number): Promise<string> {
  const file = new File(outputFolder(id), String(index) + suffix(page.format));
  if (!file.exists) throw new Error("preview-missing");
  return file.uri;
}

export async function outputSize(id: string): Promise<number> {
  return pdfFile(id).size;
}

export async function shareOutput(id: string, name: string, expectedBytes: number) {
  const file = pdfFile(id);
  if (file.size !== expectedBytes || !await Sharing.isAvailableAsync()) throw new Error("share-unavailable");
  const shareDirectory = new Directory(Paths.cache, "limitpack-share", id);
  shareDirectory.create({ intermediates: true, idempotent: true });
  const copy = new File(shareDirectory, name);
  tryDelete(copy);
  await file.copy(copy);
  await Sharing.shareAsync(copy.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
}

export async function chooseExportFolder(): Promise<ExportFolder | null> {
  let selected: Directory;
  try {
    selected = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.message)) return null;
    throw error;
  }
  const name = "LimitPack-" + localId();
  const folder = selected.createDirectory(name);
  return {
    name,
    async write(filename, id, expectedBytes) {
      const source = pdfFile(id);
      if (source.size !== expectedBytes) throw new Error("pdf-missing");
      const target = folder.createFile(filename, "application/pdf");
      try {
        await target.write(await source.bytes());
        if (target.size !== expectedBytes) throw new Error("copy-incomplete");
        return filename;
      } catch (error) {
        tryDelete(target);
        throw error;
      }
    },
  };
}

export async function pruneFiles(pageIds: string[], outputIds: string[]) {
  const pages = new Set(pageIds);
  const results = new Set(outputIds);
  if (originals.exists) {
    for (const file of originals.list()) {
      if (!pages.has(file.name.replace(/\.(jpg|png)$/, ""))) tryDelete(file);
    }
  }
  if (outputs.exists) {
    for (const folder of outputs.list()) {
      if (!results.has(folder.name)) tryDelete(folder);
    }
  }
  const shares = new Directory(Paths.cache, "limitpack-share");
  if (shares.exists) {
    for (const folder of shares.list()) {
      if (!results.has(folder.name)) tryDelete(folder);
    }
  }
}

export async function discardFiles(pages: PhotoPage[], outputIds: string[]) {
  for (const page of pages) tryDelete(new File(originals, page.id + suffix(page.format)));
  for (const id of outputIds) {
    tryDelete(outputFolder(id));
    tryDelete(new Directory(Paths.cache, "limitpack-share", id));
  }
}
