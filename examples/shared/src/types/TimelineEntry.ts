import type { Tone } from "../utils/Tone";

export type TimelineEntry = {
  id: string;
  at: number;
  tone: Tone;
  label: string;
};
