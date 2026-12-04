import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { adjustCrop, createPage, cropRectangle, rotatePage, type CropEdge, type PhotoPage } from "@seorilabs/product-core";
import { outputPreview, photoPreview } from "./platform/files";
import { Button, Notice, color, styles, type Translate } from "./ui";

const EDGES: CropEdge[] = ["top", "right", "bottom", "left"];

export function usePageUri(page: PhotoPage, outputId?: string, index = 0) {
  const [uri, setUri] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let objectUrl: string | undefined;
    setFailed(false);
    setUri(undefined);
    const source = outputId ? outputPreview(outputId, page, index) : photoPreview(page);
    void source.then((resolved) => {
      if (disposed) {
        if (resolved.startsWith("blob:")) URL.revokeObjectURL(resolved);
        return;
      }
      objectUrl = resolved;
      setUri(resolved);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => {
      disposed = true;
      if (objectUrl?.startsWith("blob:")) URL.revokeObjectURL(objectUrl);
    };
  }, [page.id, page.format, outputId, index]);
  return { uri, failed };
}

export function PageEditor({
  t, page, index, outputId, onChange,
}: {
  t: Translate;
  page: PhotoPage;
  index: number;
  outputId?: string;
  onChange: (page: PhotoPage) => void;
}) {
  const [showOutput, setShowOutput] = useState(Boolean(outputId));
  const [zoom, setZoom] = useState(1);
  const result = Boolean(showOutput && outputId);
  const { uri, failed } = usePageUri(page, result ? outputId : undefined, index);
  const { width } = useWindowDimensions();
  const limit = Math.min(width - 34, 520);
  const rect = cropRectangle(page);
  const sideways = page.turns % 2 === 1;
  const fittedWidth = result ? rect.width : sideways ? page.height : page.width;
  const fittedHeight = result ? rect.height : sideways ? page.width : page.height;
  const scale = Math.min(limit / fittedWidth, 440 / fittedHeight) * zoom;
  const displayWidth = fittedWidth * scale;
  const displayHeight = fittedHeight * scale;
  const imageWidth = result ? displayWidth : page.width * scale;
  const imageHeight = result ? displayHeight : page.height * scale;

  return (
    <ScrollView contentContainerStyle={styles.main}>
      <View style={styles.wrap}>
        {outputId ? <>
          <Button label={t("page.prepared")} selected={result} onPress={() => setShowOutput(true)} />
          <Button label={t("page.original")} selected={!result} onPress={() => setShowOutput(false)} />
        </> : null}
        <View style={styles.fill} />
        <Button label="−" accessibilityLabel={t("page.zoomOut")} disabled={zoom <= 1} onPress={() => setZoom(zoom - 0.5)} />
        <Button label="+" accessibilityLabel={t("page.zoomIn")} disabled={zoom >= 3} onPress={() => setZoom(zoom + 0.5)} />
      </View>
      <View style={pageStyle.viewport}>
        {failed ? <Notice text={t("error.photoMissing")} /> : null}
        {!uri && !failed ? <ActivityIndicator color={color.teal} /> : null}
        {uri ? (
          <ScrollView horizontal contentContainerStyle={pageStyle.imageScroll} nestedScrollEnabled>
            <View style={{ width: displayWidth, height: displayHeight, overflow: "hidden", backgroundColor: color.white }}>
              <Image
                accessibilityLabel={t("edit.page", { count: index + 1 })}
                accessible
                source={{ uri }}
                resizeMode="contain"
                style={{
                  width: imageWidth,
                  height: imageHeight,
                  position: "absolute",
                  left: (displayWidth - imageWidth) / 2,
                  top: (displayHeight - imageHeight) / 2,
                  transform: [{ rotate: String(result ? 0 : page.turns * 90) + "deg" }],
                }}
              />
              {!result ? (
                <View pointerEvents="none" style={[pageStyle.crop, {
                  top: rect.originY * scale,
                  left: rect.originX * scale,
                  width: rect.width * scale,
                  height: rect.height * scale,
                }]} />
              ) : null}
            </View>
          </ScrollView>
        ) : null}
      </View>
      {!result ? (
        <View style={styles.card}>
          <View style={styles.wrap}>
            <Button label={t("page.rotate")} onPress={() => onChange(rotatePage(page))} />
            <Button label={t("page.resetCrop")} onPress={() => onChange({ ...page, crop: createPage(page).crop })} />
          </View>
          <Text style={styles.label}>{t("page.crop")}</Text>
          {EDGES.map((edge) => (
            <View key={edge} style={styles.row}>
              <Text style={[styles.body, styles.fill]}>{t("page." + edge)}</Text>
              <Button
                label="−"
                accessibilityLabel={t("page.less", { edge: t("page." + edge) })}
                disabled={page.crop[edge] <= 0}
                onPress={() => onChange(adjustCrop(page, edge, -0.05))}
              />
              <Text style={pageStyle.cropAmount}>{Math.round(page.crop[edge] * 100)}%</Text>
              <Button
                label="+"
                accessibilityLabel={t("page.more", { edge: t("page." + edge) })}
                disabled={page.crop[edge] >= 0.35}
                onPress={() => onChange(adjustCrop(page, edge, 0.05))}
              />
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const pageStyle = StyleSheet.create({
  viewport: { backgroundColor: "#e7eae6", paddingVertical: 8, borderRadius: 12, minHeight: 90, justifyContent: "center" },
  imageScroll: { flexGrow: 1, justifyContent: "center" },
  crop: { position: "absolute", borderWidth: 2, borderColor: color.teal },
  cropAmount: { minWidth: 42, color: color.ink, textAlign: "center" },
});
