import type React from "react";
import { Text, View } from "react-native";
import { Power } from "phosphor-react-native/src/icons/Power";

/** Stands in for the app while it is dead: the jobs are in storage, and nothing runs until it starts again. */
export const RestartOverlay: React.FunctionComponent = () => (
  <View
    role="alert"
    className="absolute inset-0 z-10 items-center justify-center gap-2 bg-zinc-950/85 p-6"
  >
    <Power size={32} weight="bold" color="#ffffff" />
    <Text className="text-xl font-bold text-white">App killed</Text>
    <Text className="text-sm text-zinc-300">Restarting from storage...</Text>
  </View>
);
