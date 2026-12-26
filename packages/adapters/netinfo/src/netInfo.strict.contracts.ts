import type { Platform } from "react-native";
import { expectTypeOf } from "vitest";

import type { NetInfoOptions } from "src/types/NetInfoOptions";

// Compiled under react-native-strict-api: the generated types 0.86 offers on opt-in and 0.87 makes the default.
expectTypeOf<typeof Platform.OS>().toExtend<NetInfoOptions["platform"]>();
