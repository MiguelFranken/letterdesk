import type { ReactNode, ComponentProps } from "react";
import { BlurView } from "expo-blur";
import {
  GlassView,
  isLiquidGlassAvailable,
  isGlassEffectAPIAvailable,
} from "expo-glass-effect";
import { Host, Button as NativeButton, Menu } from "@expo/ui/swift-ui";
import {
  buttonStyle,
  buttonBorderShape,
  controlSize,
  labelStyle,
  disabled,
  menuIndicator,
} from "@expo/ui/swift-ui/modifiers";

const liquid = isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
const shell = {
  borderRadius: 28,
  flexDirection: "row",
  alignItems: "flex-end",
  padding: 5,
  gap: 4,
} as const;
export function Glass({ children }: { children: ReactNode }) {
  return liquid ? (
    <GlassView isInteractive glassEffectStyle="regular" style={shell}>
      {children}
    </GlassView>
  ) : (
    <BlurView
      intensity={85}
      tint="systemMaterial"
      style={[shell, { overflow: "hidden" }]}
    >
      {children}
    </BlurView>
  );
}

type Action = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
};
type SymbolName = NonNullable<
  ComponentProps<typeof NativeButton>["systemImage"]
>;
function style(primary = false) {
  return buttonStyle(
    liquid
      ? primary
        ? "glassProminent"
        : "glass"
      : primary
        ? "borderedProminent"
        : "bordered",
  );
}
export function Button({
  label,
  onPress,
  primary,
  disabled: inactive = false,
}: Action) {
  return (
    <Host matchContents alignment="center" style={{ alignSelf: "center" }}>
      <NativeButton
        label={label}
        onPress={onPress}
        modifiers={[style(primary), controlSize("large"), disabled(inactive)]}
      />
    </Host>
  );
}
const circle = [
  labelStyle("iconOnly"),
  buttonBorderShape("circle"),
  controlSize("large"),
];
const size = { width: 48, height: 48 };
export function Icon({
  name,
  label,
  onPress,
  primary,
  disabled: inactive = false,
}: Action & { name: SymbolName }) {
  return (
    <Host style={size} alignment="center">
      <NativeButton
        label={label}
        systemImage={name}
        onPress={onPress}
        modifiers={[...circle, style(primary), disabled(inactive)]}
      />
    </Host>
  );
}
export function Actions({
  items,
  label,
  name,
}: {
  label: string;
  name: SymbolName;
  items: (Action & { name: SymbolName })[];
}) {
  return (
    <Host style={size} alignment="center">
      <Menu
        label={label}
        systemImage={name}
        modifiers={[...circle, style(), menuIndicator("hidden")]}
      >
        {items.map((item) => (
          <NativeButton
            key={item.label}
            label={item.label}
            systemImage={item.name}
            modifiers={[labelStyle("titleAndIcon"), disabled(!!item.disabled)]}
            onPress={item.onPress}
          />
        ))}
      </Menu>
    </Host>
  );
}
