/** Kept in this browser. "unanswered" is while the question is open, so that a reload asks it again. */
const KEY = "proxycut-cutting-question";

export type CuttingAnswer = "answered" | "unanswered";

/** Null when this browser never asked. */
export function savedCuttingAnswer(): CuttingAnswer | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "answered" || saved === "unanswered" ? saved : null;
  } catch {
    // Blocked storage only means that the question can come up again next time.
    return null;
  }
}

export function saveCuttingAnswer(answer: CuttingAnswer): void {
  try {
    localStorage.setItem(KEY, answer);
  } catch (problem) {
    console.error(problem);
  }
}
