import React from "react";
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

export const color = {
  paper: "#f4f3ed",
  white: "#ffffff",
  ink: "#172632",
  navy: "#152b40",
  slate: "#526371",
  line: "#d6ddd9",
  teal: "#14655a",
  paleTeal: "#dceee7",
  orange: "#88431f",
  paleOrange: "#fbebdf",
};

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export function Button({
  label, onPress, kind = "secondary", disabled = false, style, accessibilityLabel, selected,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button, styles[kind], selected && styles.selected,
        disabled && styles.disabled, pressed && styles.pressed, style,
      ]}
    >
      <Text style={[styles.buttonText, kind === "primary" && styles.light, kind === "danger" && styles.dangerText]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Header({
  title, leading, onLeading, trailing, onTrailing,
}: {
  title: string;
  leading?: string;
  onLeading?: () => void;
  trailing?: string;
  onTrailing?: () => void;
}) {
  return (
    <View style={styles.header}>
      {leading && onLeading ? (
        <Pressable accessibilityRole="button" accessibilityLabel={leading} onPress={onLeading} style={styles.headerAction}>
          <Text style={styles.arrow}>‹</Text>
        </Pressable>
      ) : (
        <Image source={require("../assets/splash-icon.png")} accessibilityIgnoresInvertColors style={styles.logo} />
      )}
      <Text accessibilityRole="header" style={styles.headerTitle}>{title}</Text>
      {trailing && onTrailing ? (
        <Pressable accessibilityRole="button" accessibilityLabel={trailing} onPress={onTrailing} style={styles.headerAction}>
          <Text style={styles.headerActionText}>⋯</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Notice({ text, tone = "warning" }: { text: string; tone?: "warning" | "success" }) {
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, tone === "success" && styles.success]}>
      <Text style={[styles.noticeText, tone === "success" && styles.successText]}>{text}</Text>
    </View>
  );
}

export function bytesLabel(bytes: number, locale: string): string {
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  if (bytes >= 1_000_000) return number.format(bytes / 1_000_000) + " MB";
  if (bytes >= 1_000) return number.format(bytes / 1_000) + " KB";
  return number.format(bytes) + " B";
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.paper },
  header: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: color.navy },
  headerTitle: { color: color.white, fontSize: 21, fontWeight: "700", flex: 1 },
  headerAction: { minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#284054" },
  headerActionText: { fontSize: 26, fontWeight: "700", color: color.white, lineHeight: 30 },
  arrow: { fontSize: 35, lineHeight: 38, color: color.white },
  logo: { width: 42, height: 42, resizeMode: "contain" },
  main: { width: "100%", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24, gap: 14, maxWidth: 660, alignSelf: "center" },
  footer: { paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.paper },
  footerBody: { flexDirection: "row", flexWrap: "wrap", gap: 8, width: "100%", maxWidth: 628, alignSelf: "center" },
  fill: { flex: 1 },
  card: { borderWidth: 1, borderColor: color.line, borderRadius: 16, padding: 14, gap: 10, backgroundColor: color.white },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  hero: { fontSize: 33, lineHeight: 39, fontWeight: "800", letterSpacing: -0.8, color: color.ink },
  title: { fontSize: 21, fontWeight: "700", color: color.ink },
  label: { fontSize: 15, fontWeight: "700", color: color.ink },
  body: { fontSize: 15, lineHeight: 21, color: color.slate },
  fine: { fontSize: 13, lineHeight: 18, color: color.slate },
  amount: { fontSize: 21, fontWeight: "700", color: color.ink, fontVariant: ["tabular-nums"] },
  input: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: color.line, borderRadius: 11, fontSize: 17, color: color.ink, backgroundColor: color.white },
  button: { minHeight: 48, minWidth: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1, borderColor: "transparent" },
  buttonText: { flexShrink: 1, color: color.ink, fontSize: 15, fontWeight: "700", textAlign: "center" },
  primary: { backgroundColor: color.teal, borderColor: color.teal },
  secondary: { backgroundColor: color.white, borderColor: color.line },
  ghost: { backgroundColor: color.paper, borderColor: "transparent" },
  danger: { backgroundColor: color.paleOrange },
  dangerText: { color: color.orange },
  selected: { backgroundColor: color.paleTeal, borderColor: color.teal },
  light: { color: color.white },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.76 },
  notice: { borderRadius: 10, padding: 12, backgroundColor: color.paleOrange },
  noticeText: { fontSize: 14, fontWeight: "600", color: color.orange },
  success: { backgroundColor: color.paleTeal },
  successText: { color: color.teal },
});
