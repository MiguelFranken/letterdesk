import { Button } from "./glass";
import {
  ActivityIndicator,
  DynamicColorIOS,
  StyleSheet,
  Text,
  View,
} from "react-native";

const color = (light: string, dark: string) => DynamicColorIOS({ light, dark });
export const ink = color("#191a1d", "#fafafa");
export const muted = color("#5f6770", "#a4abb6");
export const paper = color("#fbfbfa", "#111214");
export const panel = color("#eeefef", "#212327");
export const accent = color("#006954", "#79e4c5");
export const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: paper },
  pad: { padding: 20, gap: 12 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  title: { fontSize: 32, fontWeight: "700", letterSpacing: -1, color: ink },
  subject: { fontSize: 18, fontWeight: "600", color: ink },
  body: { fontSize: 17, lineHeight: 26, color: ink },
  meta: { fontSize: 14, lineHeight: 20, color: muted },
  tag: { color: accent, fontWeight: "600", fontSize: 14 },
  field: {
    backgroundColor: panel,
    borderRadius: 12,
    padding: 14,
    color: ink,
    fontSize: 16,
    minHeight: 48,
  },
});

export { Button };
export function Avatar({ sender }: { sender: string }) {
  const initials = sender
    .split("@")[0]
    .split(/[._ +-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  return (
    <View
      style={{
        width: 34,
        height: 34,
        borderRadius: 12,
        backgroundColor: panel,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={s.tag}>{initials || "?"}</Text>
    </View>
  );
}
export function Feedback({
  pending,
  error,
  retry,
}: {
  pending: boolean;
  error: unknown;
  retry: () => void;
}) {
  if (pending) return <ActivityIndicator style={s.pad} />;
  if (!error) return null;
  return (
    <View style={s.pad}>
      <Text style={s.body}>{problem(error)}</Text>
      <Button label="Try again" onPress={retry} />
    </View>
  );
}
export function problem(error: unknown) {
  switch ((error as { code?: string })?.code) {
    case "CONFLICT":
      return "Mail changed or a team draft already exists. Refresh and check Letterdesk before retrying.";
    case "TOO_MANY_REQUESTS":
      return "Too many requests. Wait a minute and try again.";
    case "SERVICE_UNAVAILABLE":
      return "Check the sending channel and delivery status in Letterdesk.";
    default:
      return "Could not confirm the result. Check your connection and refresh before retrying.";
  }
}
