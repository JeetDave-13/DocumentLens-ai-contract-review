import type { ReviewReport } from "../types/contract";
import { formatClauseTitle } from "./format";

export function buildReviewMarkdown(report: ReviewReport, filename: string): string {
  const sections = [
    `# Contract review: ${filename}`,
    "",
    `Generated: ${report.generated_at}`,
    "",
    `> ${report.disclaimer}`,
    "",
    "## Clause extraction",
    "",
    ...report.clauses.flatMap((clause) => [
      `### ${formatClauseTitle(clause.clause_type)}`,
      "",
      clause.found ? "Status: Found" : "Status: Not found",
      ...(clause.note ? [`Note: ${clause.note}`] : []),
      ...(clause.found
        ? [
            "",
            `> ${clause.clause_text.replace(/\n/g, "\n> ")}`,
            "",
            `Citation: Page ${clause.page_number}, chunk ${clause.evidence_chunk_id}`,
          ]
        : []),
      "",
    ]),
    "## Missing-clause notices and risk findings",
    "",
    ...report.risk_flags.flatMap((flag) => [
      `### ${flag.risk_name} (${flag.severity})`,
      "",
      `Category: ${formatClauseTitle(flag.clause_type)}`,
      ...(flag.rule ? [`Rule: ${flag.rule}`] : []),
      `Rationale: ${flag.explanation}`,
      ...(flag.evidence_quote
        ? [
            "",
            `> ${flag.evidence_quote.replace(/\n/g, "\n> ")}`,
            `Citation: Page ${flag.page_number}, chunk ${flag.evidence_chunk_id}`,
          ]
        : []),
      "",
    ]),
  ];
  return `${sections.join("\n").trimEnd()}\n`;
}

export function downloadReviewMarkdown(report: ReviewReport, filename: string): void {
  const markdown = buildReviewMarkdown(report, filename);
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${filename.replace(/[^A-Za-z0-9._-]/g, "_") || "contract"}-review.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}
