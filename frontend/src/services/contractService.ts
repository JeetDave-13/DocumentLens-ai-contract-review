import type {
  AskResponse,
  ContractDetail,
  ContractInfo,
  DeleteResponse,
  QAHistoryResponse,
  ReviewReport,
} from "../types/contract";
import { ApiError, apiRequest, uploadWithProgress } from "./api";

export async function checkHealth(): Promise<{ status: string }> {
  return apiRequest<{ status: string }>("/health", { skipAuth: true, timeoutMs: 8000 });
}

export async function listContracts(): Promise<ContractInfo[]> {
  return apiRequest<ContractInfo[]>("/contracts");
}

export async function uploadContract(
  file: File,
  onProgress?: (percent: number) => void
): Promise<ContractInfo> {
  return uploadWithProgress<ContractInfo>("/contracts/upload", file, onProgress);
}

export async function getContractDetail(
  contractId: string,
  includeText = true
): Promise<ContractDetail> {
  return apiRequest<ContractDetail>(
    `/contracts/${encodeURIComponent(contractId)}?include_text=${includeText ? "true" : "false"}`
  );
}

export async function deleteContract(contractId: string): Promise<DeleteResponse> {
  return apiRequest<DeleteResponse>(`/contracts/${encodeURIComponent(contractId)}`, {
    method: "DELETE",
  });
}

export async function askQuestion(contractId: string, question: string): Promise<AskResponse> {
  return apiRequest<AskResponse>(`/contracts/${encodeURIComponent(contractId)}/ask`, {
    method: "POST",
    body: { question },
    timeoutMs: 90000,
  });
}

export async function getQuestionHistory(contractId: string): Promise<QAHistoryResponse> {
  return apiRequest<QAHistoryResponse>(`/contracts/${encodeURIComponent(contractId)}/questions`);
}

export async function runReview(contractId: string): Promise<ReviewReport> {
  return apiRequest<ReviewReport>(`/contracts/${encodeURIComponent(contractId)}/review`, {
    method: "POST",
    timeoutMs: 120000,
  });
}

export async function getReview(contractId: string): Promise<ReviewReport | null> {
  try {
    return await apiRequest<ReviewReport>(`/contracts/${encodeURIComponent(contractId)}/review`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

