import React, { useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import {
  getReadiness, LIMIT_PRESETS_KB, movePage, parseLimitKb, withPages, type PacketDocument, type PhotoPage,
} from "@seorilabs/product-core";
import { usePageUri } from "./PageEditor";
import { Button, Notice, bytesLabel, color, styles, type Translate } from "./ui";

export function Thumbnail({ page, outputId, index }: { page: PhotoPage; outputId?: string; index: number }) {
  const { uri } = usePageUri(page, outputId, index);
  return uri
    ? <Image source={{ uri }} style={editor.thumbnail} resizeMode="cover" />
    : <View style={editor.thumbnail}><Text style={editor.paperIcon}>▤</Text></View>;
}

export function DocumentEditor({
  doc, t, locale, busy, progress, capacity, onChange, onAdd, onOpenPage, onPrepare, onCancel, onDone, onDelete, notices,
}: {
  doc: PacketDocument;
  t: Translate;
  locale: string;
  busy: boolean;
  progress: number | null;
  capacity: number;
  onChange: (doc: PacketDocument) => void;
  onAdd: () => void;
  onOpenPage: (pageId: string) => void;
  onPrepare: () => void;
  onCancel: () => void;
  onDone: () => void;
  onDelete: () => void;
  notices: React.ReactNode;
}) {
  const [limitInput, setLimitInput] = useState(String(doc.limitBytes / 1_000));
  const limit = parseLimitKb(limitInput);
  const readiness = getReadiness(doc);

  function setLimit(value: string) {
    setLimitInput(value);
    const bytes = parseLimitKb(value);
    if (bytes !== null && bytes !== doc.limitBytes) onChange({ ...doc, limitBytes: bytes, output: undefined });
  }

  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
        {notices}
        <View style={styles.card}>
          <Text style={styles.label}>{t("edit.name")}</Text>
          <TextInput
            accessibilityLabel={t("edit.name")}
            style={styles.input}
            value={doc.name}
            maxLength={80}
            onChangeText={(name) => onChange({ ...doc, name })}
            editable={!busy}
          />
          <Text style={styles.label}>{t("edit.limit")}</Text>
          <View style={styles.wrap}>
            {LIMIT_PRESETS_KB.map((preset) => (
              <Button key={preset} label={bytesLabel(preset * 1_000, locale)}
                selected={preset * 1_000 === limit} disabled={busy} onPress={() => setLimit(String(preset))} />
            ))}
          </View>
          <TextInput
            accessibilityLabel={t("edit.custom")}
            value={limitInput}
            inputMode="numeric"
            maxLength={5}
            onChangeText={setLimit}
            editable={!busy}
            style={styles.input}
          />
          <Text style={styles.fine}>{t("edit.custom")}</Text>
          {limit === null ? <Notice text={t("error.limit")} /> : null}
        </View>
        {doc.output ? (
          <View style={styles.card} accessibilityLiveRegion="polite">
            <Text style={styles.label}>{t("state." + readiness)}</Text>
            <Text style={styles.amount}>{bytesLabel(doc.output.bytes, locale)} / {bytesLabel(doc.limitBytes, locale)}</Text>
            {readiness === "over-limit" ? <Notice text={t("edit.overLimit")} /> : null}
          </View>
        ) : null}
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.title, styles.fill]}>{t("edit.pages", { count: doc.pages.length })}</Text>
          <Button label={t("edit.add")} onPress={onAdd} disabled={busy || capacity === 0} />
        </View>
        {doc.pages.map((photo, index) => {
          const label = t("edit.page", { count: index + 1 });
          return (
            <View key={photo.id} style={styles.card}>
              <View style={styles.row}>
                <Thumbnail page={photo} outputId={doc.output?.id} index={index} />
                <Text style={[styles.label, styles.fill]}>{label}</Text>
                <Button label={t(doc.output ? "edit.preview" : "edit.editPhoto")} onPress={() => onOpenPage(photo.id)} disabled={busy} />
              </View>
              <View style={styles.wrap}>
                <Button label="↑" accessibilityLabel={t("edit.up", { count: index + 1 })} disabled={busy || index === 0}
                  onPress={() => onChange(withPages(doc, movePage(doc.pages, index, -1)))} />
                <Button label="↓" accessibilityLabel={t("edit.down", { count: index + 1 })} disabled={busy || index === doc.pages.length - 1}
                  onPress={() => onChange(withPages(doc, movePage(doc.pages, index, 1)))} />
                <Button label={t("edit.removePage")} accessibilityLabel={t("edit.removePageAt", { count: index + 1 })} disabled={busy}
                  onPress={() => onChange(withPages(doc, doc.pages.filter(({ id }) => id !== photo.id)))} />
              </View>
            </View>
          );
        })}
        <Button kind="ghost" label={t("edit.removePdf")} disabled={busy} onPress={onDelete} />
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerBody}>
          {progress !== null ? <>
            <Text accessibilityLiveRegion="polite" style={[styles.body, styles.fill]}>{t("edit.preparing", { count: progress })}</Text>
            <Button label={t("action.cancel")} onPress={onCancel} />
          </> : readiness === "ready" ? (
            <Button kind="primary" label={t("action.done")} onPress={onDone} style={styles.fill} disabled={busy || limit === null} />
          ) : (
            <Button kind="primary" label={t("edit.prepare")} onPress={onPrepare} style={styles.fill}
              disabled={busy || !doc.pages.length || limit === null} />
          )}
        </View>
      </View>
    </>
  );
}

const editor = StyleSheet.create({
  thumbnail: { width: 40, height: 48, borderRadius: 6, backgroundColor: color.paleTeal, alignItems: "center", justifyContent: "center" },
  paperIcon: { color: color.teal, fontSize: 25 },
});
