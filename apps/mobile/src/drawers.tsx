import { useEffect, type ReactNode } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  ReduceMotion,
  clamp,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useIsMutating } from "@tanstack/react-query";
import { paper, s } from "./ui";
export type Side = -1 | 0 | 1;
function snap(value: number, velocity = 0) {
  "worklet";
  return withSpring(value, {
    duration: 300,
    dampingRatio: 0.8,
    velocity,
    overshootClamping: true,
    reduceMotion: ReduceMotion.System,
  });
}
export function Drawers({
  side,
  show,
  menu,
  agent,
  children,
}: {
  side: Side;
  show: (side: Side) => void;
  menu: ReactNode;
  agent: ReactNode;
  children: ReactNode;
}) {
  const width = Math.min(useWindowDimensions().width - 40, 390);
  const x = useSharedValue(side * width);
  const start = useSharedValue(0);
  const hasAgent = !!agent;
  useEffect(() => {
    Keyboard.dismiss();
    x.set(snap(side * width));
  }, [side, width, x]);
  const busy = useIsMutating() > 0;
  const pan = Gesture.Pan()
    .enabled(!busy)
    .activeOffsetX([-16, 16])
    .failOffsetY([-12, 12])
    .onStart(() => {
      start.value = x.value;
    })
    .onUpdate((e) => {
      x.set(
        clamp(
          start.value + e.translationX,
          side === 1 || !hasAgent ? 0 : -width,
          side === -1 ? 0 : width,
        ),
      );
    })
    .onEnd((e) => {
      const target = x.value + e.velocityX * 0.16;
      const next =
        target > width * 0.4 && side !== -1
          ? 1
          : target < -width * 0.4 && hasAgent && side !== 1
            ? -1
            : 0;
      x.set(snap(next * width, e.velocityX));
      scheduleOnRN(show, next);
    })
    .onFinalize((_, success) => {
      if (!success) x.set(snap(side * width));
    });
  const left = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(x.value, 0) - width }],
  }));
  const right = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.min(x.value, 0) + width }],
  }));
  const shade = useAnimatedStyle(() => ({
    opacity: (Math.abs(x.value) / width) * 0.24,
  }));
  const sheet = {
    position: "absolute",
    top: 0,
    bottom: 0,
    width,
    backgroundColor: paper,
  } as const;
  return (
    <GestureDetector gesture={pan}>
      <View
        style={[s.page, { overflow: "hidden" }]}
        onAccessibilityEscape={() => show(0)}
      >
        <View style={s.page} accessibilityElementsHidden={side !== 0}>
          {children}
        </View>
        <Animated.View
          pointerEvents={side ? "auto" : "none"}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, shade]}
        >
          <Pressable
            accessibilityLabel="Close sidebar"
            accessibilityRole="button"
            style={{ flex: 1 }}
            onPress={() => show(0)}
          />
        </Animated.View>
        <Animated.View
          accessibilityElementsHidden={side !== 1}
          style={[
            sheet,
            { left: 0, borderTopRightRadius: 26, borderBottomRightRadius: 26 },
            left,
          ]}
        >
          {menu}
        </Animated.View>
        {agent && (
          <Animated.View
            accessibilityElementsHidden={side !== -1}
            style={[
              sheet,
              { right: 0, borderTopLeftRadius: 26, borderBottomLeftRadius: 26 },
              right,
            ]}
          >
            {agent}
          </Animated.View>
        )}
      </View>
    </GestureDetector>
  );
}
