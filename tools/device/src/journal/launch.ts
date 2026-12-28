import * as Crypto from "expo-crypto";

/** Names this process, so events of two launches cannot be mixed up. */
export const launch = Crypto.randomUUID().slice(0, 8);
