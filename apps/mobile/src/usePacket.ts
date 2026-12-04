import { useCallback, useRef, useState } from "react";
import {
  assignExportNames, createDocument, createPacket, getReadiness, MAX_DOCUMENTS, pageCapacity,
  prepareIndependentFiles, withPages, type KeyValueStoragePort, type Packet, type PacketDocument,
  type SavedFile,
} from "@seorilabs/product-core";
import {
  chooseExportFolder, discardFiles, encodePage, outputSize, pruneFiles, selectPhotos, shareOutput, storeOutput,
} from "./platform/files";
import { localId, type ExportFolder } from "./platform/file-types";
import { buildDocumentPdf } from "./platform/pdf";
import { useRuntime } from "./platform/runtime";

const DRAFT_KEY = "draft";
type Job = "pick" | "prepare" | "save" | "share" | "delete";
interface ExportSummary {
  folder: ExportFolder;
  names: Map<string, string>;
  files: SavedFile[];
}

function referencedFiles(packet: Packet) {
  return {
    pages: packet.documents.flatMap((doc) => doc.pages),
    outputs: packet.documents.flatMap((doc) => doc.output ? [doc.output.id] : []),
  };
}

export function usePacket() {
  const [packet, setPacket] = useState(createPacket);
  const current = useRef(packet);
  const stored = useRef(packet);
  const queue = useRef(Promise.resolve(true));
  const job = useRef<Job | null>(null);
  const preparation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState<Job | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [restoreRequired, setRestoreRequired] = useState(false);
  const [notice, setNotice] = useState<{ key: string; count?: number }>();
  const [progress, setProgress] = useState(0);
  const [exportSummary, setExportSummary] = useState<ExportSummary>();

  const hydrate = useCallback(async (storage: KeyValueStoragePort) => {
    try {
      const raw = await storage.getString(DRAFT_KEY);
      const saved: Packet = raw === null ? createPacket() : JSON.parse(raw);
      if (saved.schemaVersion !== 1 || !Array.isArray(saved.documents)) throw new Error("draft-format");
      const documents = await Promise.all(saved.documents.map(async (doc) => {
        if (doc.output && await outputSize(doc.output.id).catch(() => 0) !== doc.output.bytes) {
          return { ...doc, output: undefined };
        }
        return doc;
      }));
      const restored = { ...saved, documents };
      const files = referencedFiles(restored);
      current.current = restored;
      stored.current = saved;
      setPacket(restored);
      await pruneFiles(files.pages.map(({ id }) => id), files.outputs).catch(() => undefined);
      setRestoreRequired(false);
      setStorageError(false);
    } catch {
      setRestoreRequired(true);
      setStorageError(true);
    }
  }, []);

  const runtime = useRuntime(hydrate);

  function persist(next: Packet): Promise<boolean> {
    current.current = next;
    setPacket(next);
    const completed = queue.current.then(async () => {
      try {
        await runtime.storage.setString(DRAFT_KEY, JSON.stringify(next));
        const old = referencedFiles(stored.current);
        const saved = referencedFiles(next);
        stored.current = next;
        const keepPages = new Set(saved.pages.map(({ id }) => id));
        const keepOutputs = new Set(saved.outputs);
        await discardFiles(
          old.pages.filter(({ id }) => !keepPages.has(id)),
          old.outputs.filter((id) => !keepOutputs.has(id)),
        ).catch(() => undefined);
        setStorageError(false);
        return true;
      } catch {
        setStorageError(true);
        return false;
      }
    });
    queue.current = completed;
    return completed;
  }

  function begin(type: Job): boolean {
    if (job.current !== null || (restoreRequired && type !== "delete")) return false;
    job.current = type;
    setBusy(type);
    setNotice(undefined);
    return true;
  }

  function end() {
    job.current = null;
    setBusy(null);
  }

  function applyDocument(document: PacketDocument) {
    const value = current.current;
    return persist({ ...value, documents: value.documents.map((doc) => doc.id === document.id ? document : doc) });
  }

  function changeDocument(document: PacketDocument) {
    if (job.current) return;
    setExportSummary(undefined);
    setNotice(undefined);
    void applyDocument(document);
  }

  async function addPhotos(defaultName: string, documentId?: string): Promise<string | undefined> {
    const value = current.current;
    const capacity = pageCapacity(value);
    const existing = value.documents.find((doc) => doc.id === documentId);
    if (capacity < 1 || (!existing && value.documents.length >= MAX_DOCUMENTS)) {
      setNotice({ key: capacity < 1 ? "error.pages" : "error.documents" });
      return;
    }
    if (!begin("pick")) return;
    try {
      const selected = await selectPhotos(capacity);
      if (selected.skipped) setNotice({ key: "error.skipped", count: selected.skipped });
      if (!selected.pages.length) return;
      setExportSummary(undefined);
      if (existing) {
        await applyDocument(withPages(existing, [...existing.pages, ...selected.pages]));
        return existing.id;
      }
      const created = createDocument(localId(), defaultName, selected.pages);
      await persist({ ...value, documents: [...value.documents, created] });
      return created.id;
    } catch {
      setNotice({ key: "error.import" });
    } finally {
      end();
    }
  }

  async function prepare(documentId: string) {
    const document = current.current.documents.find((doc) => doc.id === documentId);
    if (!document?.pages.length || !begin("prepare")) return;
    const controller = new AbortController();
    preparation.current = controller;
    setProgress(0);
    setExportSummary(undefined);
    const id = localId();
    try {
      const candidate = await buildDocumentPdf(document, encodePage, controller.signal, (completed, total) => {
        setProgress(Math.min(99, Math.round(completed / total * 100)));
      });
      const bytes = await storeOutput(id, candidate);
      if (controller.signal.aborted) {
        await discardFiles([], [id]);
        return;
      }
      if (bytes !== candidate.bytes.length) throw new Error("pdf-write-incomplete");
      await applyDocument({ ...document, output: { id, bytes } });
    } catch {
      await discardFiles([], [id]).catch(() => undefined);
      if (!controller.signal.aborted) setNotice({ key: "error.prepare" });
    } finally {
      preparation.current = null;
      end();
    }
  }

  async function share(document: PacketDocument) {
    const output = document.output;
    const documents = current.current.documents;
    const index = documents.findIndex((doc) => doc.id === document.id);
    if (!output || index === -1 || getReadiness(document) !== "ready" || !begin("share")) return;
    try {
      await shareOutput(output.id, assignExportNames(documents)[index]!, output.bytes);
    } catch {
      setNotice({ key: "error.share" });
    } finally {
      end();
    }
  }

  async function saveAll(retry = false) {
    const value = current.current;
    if (!value.documents.length || value.documents.some((doc) => getReadiness(doc) !== "ready") || !begin("save")) return;
    try {
      const previous = retry ? exportSummary : undefined;
      const folder = previous?.folder ?? await chooseExportFolder();
      if (!folder) return;
      const docs = previous
        ? value.documents.filter((doc) => previous.files.some((file) => file.id === doc.id && file.name === null))
        : value.documents;
      const names = previous?.names ?? new Map(assignExportNames(docs).map((name, index) => [docs[index]!.id, name]));
      const response = await prepareIndependentFiles(docs.map(({ id }) => id), async (id, index) => {
        const doc = docs[index]!;
        return folder.write(names.get(id)!, doc.output!.id, doc.output!.bytes);
      });
      const files = previous
        ? previous.files.map((file) => response.find((result) => result.id === file.id) ?? file)
        : response;
      setExportSummary({ folder, names, files });
      if (!value.hasExported && files.some((file) => file.name !== null)) {
        await persist({ ...value, hasExported: true });
      }
    } catch {
      setNotice({ key: "error.save" });
    } finally {
      end();
    }
  }

  async function remove(documentId?: string) {
    if (!begin("delete")) return;
    const value = current.current;
    setExportSummary(undefined);
    try {
      const cleared = await persist(documentId
        ? { ...value, documents: value.documents.filter((doc) => doc.id !== documentId) }
        : { ...value, documents: [] });
      if (cleared && !documentId) {
        setRestoreRequired(false);
        await pruneFiles([], []).catch(() => undefined);
      }
    } finally {
      end();
    }
  }

  return {
    packet, runtime, busy, progress, storageError, restoreRequired, notice,
    exportFiles: exportSummary?.files, exportFolderName: exportSummary?.folder.name,
    addPhotos, changeDocument, prepare, cancelPreparation: () => preparation.current?.abort(),
    share, saveAll, remove, retryDraft: () => restoreRequired ? hydrate(runtime.storage) : persist(current.current),
  };
}
