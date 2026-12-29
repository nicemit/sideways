/**
 * EDIT THIS FILE to change the six static entries shown above the prompt.
 *
 * Each entry has:
 * - id: stable key (keep it unique; the number shown is the list position)
 * - thought: the ordinary situation being described
 * - line: the finished sideways line
 *
 * Replace these placeholder entries with your own writing. Keep the list to six
 * entries so the homepage keeps its fixed, edited shape.
 */
export interface CuratedEntry {
  id: string;
  thought: string;
  line: string;
}

export const CURATED_ENTRIES: readonly CuratedEntry[] = [
  {
    id: "hatchback-spoiler",
    thought: "A hatchback with a spoiler and a 1.0-litre engine.",
    line: "Rapid in the brochure, stationary in the outside lane. Verdict: optimistic.",
  },
  {
    id: "office-laptop",
    thought: "The office laptop on a video call.",
    line: "Claimed battery life: eight hours. Actual battery life: four minutes. Fan noise: diplomatic.",
  },
  {
    id: "quick-question",
    thought: "The colleague who says, “Quick question.”",
    line: "A brief enquiry, in the way a motorway service station is a brief stop.",
  },
  {
    id: "monday-plan",
    thought: "A plan that falls apart on contact with Monday.",
    line: "A clutch cable made of string: it works right up until it has to.",
  },
  {
    id: "friday-meeting",
    thought: "A meeting booked for 4:30 on a Friday.",
    line: "Attended in person, understood by nobody, remembered for the traffic.",
  },
  {
    id: "opinion-no-toolbox",
    thought: "The friend who arrives with an opinion and no toolbox.",
    line: "Diagnoses the engine from the pavement, never lifts the bonnet.",
  },
];
