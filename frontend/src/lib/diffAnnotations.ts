import type { DiffHunk } from "./parseDiff";

export interface DiffLineAnnotation {
  id: string;
  filePath: string;
  side: "old" | "new";
  startLine: number;
  endLine: number;
  snippet: string;
  comment: string;
}

export function orderLineRange(
  anchor: number,
  focus: number,
): { startLine: number; endLine: number } {
  return anchor <= focus
    ? { startLine: anchor, endLine: focus }
    : { startLine: focus, endLine: anchor };
}

export function clampRangeToHunk(
  hunk: DiffHunk,
  side: "old" | "new",
  anchor: number,
  focus: number,
): { startLine: number; endLine: number; snippet: string } {
  const validLines = hunk.lines
    .map((line) => ({
      lineNo: side === "old" ? line.oldLineNo : line.newLineNo,
      content: line.content,
    }))
    .filter(
      (entry): entry is { lineNo: number; content: string } =>
        typeof entry.lineNo === "number",
    );

  if (validLines.length === 0) {
    const ordered = orderLineRange(anchor, focus);
    return { ...ordered, snippet: "" };
  }

  const minLine = validLines[0].lineNo;
  const maxLine = validLines[validLines.length - 1].lineNo;
  const ordered = orderLineRange(
    Math.max(minLine, Math.min(maxLine, anchor)),
    Math.max(minLine, Math.min(maxLine, focus)),
  );

  const snippet = validLines
    .filter(
      (entry) =>
        entry.lineNo >= ordered.startLine && entry.lineNo <= ordered.endLine,
    )
    .map((entry) => entry.content)
    .join("\n");

  return {
    startLine: ordered.startLine,
    endLine: ordered.endLine,
    snippet,
  };
}

export function formatAnnotationLineLocation(
  annotation: Pick<DiffLineAnnotation, "filePath" | "side" | "startLine" | "endLine">,
): string {
  const lineRange =
    annotation.startLine === annotation.endLine
      ? `L${annotation.startLine}`
      : `L${annotation.startLine}-L${annotation.endLine}`;
  const sideLabel = annotation.side === "old" ? "old" : "new";
  return `${annotation.filePath}:${lineRange} (${sideLabel})`;
}

export function formatAnnotationsPrompt(
  annotations: DiffLineAnnotation[],
  mentionHandle?: string,
): string {
  if (annotations.length === 0) return "";
  const prefix = mentionHandle?.trim()
    ? `${mentionHandle.trim().startsWith("@") ? mentionHandle.trim() : `@${mentionHandle.trim()}`} `
    : "";

  const header = `${prefix}Please update the diff based on these line review notes:`;
  const blocks = annotations.map((item, index) => {
    const location = formatAnnotationLineLocation(item);
    const snippetBlock = item.snippet.trim()
      ? `\n\`\`\`\n${item.snippet.trimEnd()}\n\`\`\``
      : "";
    return `${index + 1}. \`${location}\`${snippetBlock}\nComment: ${item.comment.trim()}`;
  });

  return `${header}\n\n${blocks.join("\n\n")}`;
}
