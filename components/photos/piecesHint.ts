/** Shown when the cut-out found more than one piece. Shoes come in pairs, so they never trigger it. */
export function piecesHint(pieces: number, category: string): string | null {
  if (pieces > 1 && category !== "shoes") {
    return "This looks like more than one piece. Tap the background to remove the extra one.";
  }
  return null;
}
