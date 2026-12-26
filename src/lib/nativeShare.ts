/** The system's share sheet (Web Share API), where the browser has one. */

export const canShareLinks = (): boolean => typeof navigator.share === "function";

export function canShareImages(): boolean {
  return (
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([], "chart.png", { type: "image/png" })] })
  );
}

/**
 * Opens the share sheet. "blocked": the browser wants a fresh tap, because too much time
 * has passed since the last one. Closing the sheet is not an error.
 */
export async function nativeShare(data: ShareData): Promise<"done" | "blocked"> {
  try {
    await navigator.share(data);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name === "NotAllowedError") return "blocked";
    if (name !== "AbortError") throw error;
  }
  return "done";
}
