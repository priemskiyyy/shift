import type { JobView } from "@priemskiyyy/shift";
import type { Tone } from "./Tone";

type EffectOutcome = JobView["effect"]["outcome"];

const EFFECT_TONES: Record<EffectOutcome, Tone> = {
  "not-started": "neutral",
  unknown: "warning",
  "reported-complete": "positive",
};

export const getEffectTone = (outcome: EffectOutcome): Tone =>
  EFFECT_TONES[outcome];
