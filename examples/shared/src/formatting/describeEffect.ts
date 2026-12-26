import type { JobView } from "@priemskiyyy/shift";
import { EFFECT_WORDS } from "../constants/EFFECT_WORDS";

/** Answers "was it confirmed?" in a sentence. */
export const describeEffect = (outcome: JobView["effect"]["outcome"]) =>
  EFFECT_WORDS[outcome].answer;
