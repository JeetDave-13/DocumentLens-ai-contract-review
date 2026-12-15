import { apiRequest } from "./api";

export interface EvaluationReportRecord {
  file: string;
  report: Record<string, unknown>;
}

export async function listEvaluationReports(): Promise<EvaluationReportRecord[]> {
  const response = await apiRequest<{ reports: EvaluationReportRecord[] }>("/evals", {
    skipAuth: true,
  });
  return response.reports;
}
