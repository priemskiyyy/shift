import type { JobView } from "@priemskiyyy/shift";
import { EFFECT_WORDS } from "../constants/EFFECT_WORDS";

export const formatEffect = (outcome: JobView["effect"]["outcome"]) =>
  EFFECT_WORDS[outcome].badge;
