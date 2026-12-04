import React, { useEffect, useMemo, useState } from "react";
import {
  BackHandler, KeyboardAvoidingView, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import { assignExportNames, getReadiness, MAX_DOCUMENTS, pageCapacity, withPages } from "@seorilabs/product-core";
import { DocumentEditor, Thumbnail } from "./DocumentEditor";
import { PageEditor } from "./PageEditor";
import { createTranslator, detectDeviceLocale } from "./i18n";
import { HomeBanner } from "./platform/runtime";
import { Button, Header, Notice, bytesLabel, color, styles } from "./ui";
import { usePacket } from "./usePacket";

function Workspace() {
  const locale = useMemo(() => detectDeviceLocale(), []);
  const t = useMemo(() => createTranslator(locale), [locale]);
  const workspace = usePacket();
  const [editId, setEditId] = useState<string>();
  const [pageId, setPageId] = useState<string>();
  const [settings, setSettings] = useState(false);
  const [confirmation, setConfirmation] = useState<"one" | "all">();
  const [linkFailed, setLinkFailed] = useState(false);
  const selected = workspace.packet.documents.find((doc) => doc.id === editId);
  const pageIndex = selected?.pages.findIndex((page) => page.id === pageId) ?? -1;
  const selectedPage = selected?.pages[pageIndex];
  const count = workspace.packet.documents.length;
  const ready = workspace.packet.documents.filter((doc) => getReadiness(doc) === "ready").length;
  const names = assignExportNames(workspace.packet.documents);
  const capacity = pageCapacity(workspace.packet);
  const locked = workspace.busy !== null;
  const failed = workspace.exportFiles?.filter((file) => file.name === null).length ?? 0;

  function back() {
    if (locked) return true;
    if (confirmation) { setConfirmation(undefined); return true; }
    if (settings) { setSettings(false); return true; }
    if (pageId) { setPageId(undefined); return true; }
    if (editId) { setEditId(undefined); return true; }
    return false;
  }

  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", back);
    return () => listener.remove();
  }, [confirmation, editId, locked, pageId, settings]);

  async function add() {
    const id = await workspace.addPhotos(t("home.defaultName", { count: count + 1 }), selected?.id);
    if (id) setEditId(id);
  }

  const notices = (
    <>
      {workspace.storageError ? (
        <View style={styles.card}>
          <Notice text={t("error.draft")} />
          <Button label={t("action.retry")} onPress={() => void workspace.retryDraft()} disabled={locked} />
        </View>
      ) : null}
      {workspace.notice ? <Notice text={t(workspace.notice.key, { count: workspace.notice.count ?? 0 })} /> : null}
    </>
  );

  if (!workspace.runtime.ready) return <View style={local.splash} />;

  return (
    <SafeAreaView style={local.safe} edges={["top", "left", "right", "bottom"]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Header
          title={selectedPage ? t("edit.page", { count: pageIndex + 1 }) : selected ? t("edit.title") : t("app.title")}
          leading={selected ? t("action.back") : undefined}
          onLeading={back}
          trailing={selected ? undefined : t("settings.title")}
          onTrailing={() => setSettings(true)}
        />

        {selectedPage && selected ? (
          <PageEditor
            key={selectedPage.id} t={t} page={selectedPage} index={pageIndex} outputId={selected.output?.id}
            onChange={(photo) => workspace.changeDocument(withPages(selected,
              selected.pages.map((old) => old.id === photo.id ? photo : old)))}
          />
        ) : selected ? (
          <DocumentEditor
            key={selected.id} doc={selected} t={t} locale={locale} capacity={capacity} busy={locked}
            progress={workspace.busy === "prepare" ? workspace.progress : null}
            onChange={workspace.changeDocument} onAdd={() => void add()} onOpenPage={setPageId}
            onPrepare={() => void workspace.prepare(selected.id)} onCancel={workspace.cancelPreparation}
            onDone={back} onDelete={() => setConfirmation("one")} notices={notices}
          />
        ) : (
          <>
            <ScrollView style={styles.fill} contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
              <Text accessibilityRole="header" style={styles.hero}>{t("home.title")}</Text>
              {count === 0 ? <Text style={styles.body}>{t("home.empty")}</Text> : (
                <Text accessibilityLiveRegion="polite" style={styles.body}>{t("home.ready", { ready, count })}</Text>
              )}
              {notices}
              {workspace.packet.documents.map((doc, index) => {
                const state = getReadiness(doc);
                const file = workspace.exportFiles?.find(({ id }) => id === doc.id);
                const limit = bytesLabel(doc.limitBytes, locale);
                return (
                  <View key={doc.id} style={styles.card}>
                    <View style={styles.row}>
                      {doc.pages[0] ? <Thumbnail page={doc.pages[0]} outputId={doc.output?.id} index={0} /> : null}
                      <View style={styles.fill}>
                        <Text style={styles.label}>{names[index]}</Text>
                        <Text style={styles.fine}>{t("edit.pages", { count: doc.pages.length })}</Text>
                      </View>
                    </View>
                    <View style={local.metric}>
                      <Text style={styles.amount}>
                        {doc.output ? bytesLabel(doc.output.bytes, locale) + " / " + limit : t("home.maximum", { limit })}
                      </Text>
                      <Text style={[styles.fine, state === "ready" && local.ready, state === "over-limit" && local.warning]}>
                        {t("state." + state)}
                      </Text>
                    </View>
                    {file ? <Text style={file.name === null ? local.warning : local.ready}>
                      {file.name === null ? t("home.saveFailed") : t("home.savedAs", { name: file.name })}
                    </Text> : null}
                    <View style={styles.wrap}>
                      <Button label={t("home.open")} accessibilityLabel={t("home.openFile", { name: names[index]! })}
                        onPress={() => setEditId(doc.id)} disabled={locked} />
                      {state === "ready" ? <Button label={t("home.share")} accessibilityLabel={t("home.shareFile", { name: names[index]! })}
                        onPress={() => void workspace.share(doc)} disabled={locked} /> : null}
                    </View>
                  </View>
                );
              })}
              {workspace.exportFiles && failed === 0 ? <Notice
                text={workspace.exportFolderName ? t("home.savedIn", { name: workspace.exportFolderName }) : t("home.saved")}
                tone="success"
              /> : null}
              {failed > 0 ? <Button label={t("home.retry")} onPress={() => void workspace.saveAll(true)} disabled={locked} /> : null}
              {count > 0 && count < MAX_DOCUMENTS && capacity > 0 ? (
                <Button label={t("home.add")} onPress={() => void add()} disabled={locked} />
              ) : null}
            </ScrollView>
            <View style={styles.footer}>
              <View style={styles.footerBody}>
                {count === 0 ? (
                  <Button kind="primary" label={t("home.choose")} onPress={() => void add()} style={styles.fill}
                    disabled={locked || workspace.restoreRequired} />
                ) : (
                  <Button kind="primary" label={workspace.busy === "save" ? t("home.saving") : t("home.save")}
                    onPress={() => void workspace.saveAll()} style={styles.fill} disabled={locked || ready !== count} />
                )}
              </View>
            </View>
            {workspace.packet.hasExported && !locked && !settings && !confirmation ? (
              <HomeBanner allowed={workspace.runtime.consent.canRequestAds} />
            ) : null}
          </>
        )}
      </KeyboardAvoidingView>

      <Modal visible={settings || Boolean(confirmation)} animationType="fade" transparent onRequestClose={() => { back(); }}>
        <View style={local.overlay}>
          <ScrollView style={local.dialog} contentContainerStyle={local.dialogContent}
            keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
            {confirmation ? (
              <>
                <Text accessibilityRole="header" style={styles.title}>
                  {t(confirmation === "one" ? "edit.removePdf" : "settings.clear")}
                </Text>
                <Text style={styles.body}>{t("settings.confirmBody")}</Text>
                <Button kind="danger" label={t("action.remove")} onPress={() => {
                  void workspace.remove(confirmation === "one" ? selected?.id : undefined);
                  setConfirmation(undefined);
                  setSettings(false);
                  setEditId(undefined);
                }} />
                <Button label={t("action.cancel")} onPress={() => setConfirmation(undefined)} />
              </>
            ) : (
              <>
                <Text accessibilityRole="header" style={styles.title}>{t("settings.title")}</Text>
                {workspace.runtime.consent.isPrivacyOptionsRequired ? (
                  <Button label={t("settings.ads")} onPress={() => void workspace.runtime.openPrivacyOptions().catch(() => setLinkFailed(true))} />
                ) : null}
                <Button label={t("settings.privacy")} onPress={() => {
                  const url = Constants.expoConfig?.extra?.privacyPolicyUrl ?? "https://www.seorilabs.com/en/apps/limitpack/privacy/";
                  void Linking.openURL(url).catch(() => setLinkFailed(true));
                }} />
                {linkFailed ? <Notice text={t("error.open")} /> : null}
                {count > 0 || workspace.restoreRequired
                  ? <Button kind="danger" label={t("settings.clear")} onPress={() => setConfirmation("all")} />
                  : null}
                <Button label={t("action.done")} onPress={() => setSettings(false)} />
              </>
            )}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Workspace /></SafeAreaProvider>;
}

const local = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy },
  splash: { flex: 1, backgroundColor: color.navy },
  metric: { backgroundColor: color.paper, borderRadius: 10, padding: 10, gap: 3 },
  ready: { color: color.teal, fontWeight: "700" },
  warning: { color: color.orange, fontWeight: "700" },
  overlay: { flex: 1, backgroundColor: "#152b40a8", justifyContent: "center", alignItems: "center", padding: 18 },
  dialog: { flexGrow: 0, maxHeight: "88%", width: "100%", maxWidth: 440, borderRadius: 18, backgroundColor: color.white },
  dialogContent: { padding: 18, gap: 12 },
});
