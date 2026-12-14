import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../services/api";
import { deleteContract, getReview, listContracts } from "../services/contractService";
import type { DashboardContractItem } from "../types/contract";

export function useContracts() {
  const [contracts, setContracts] = useState<DashboardContractItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authError, setAuthError] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAuthError(false);

    try {
      const stored = await listContracts();
      const items = await Promise.all(
        stored.map(async (contract): Promise<DashboardContractItem> => {
          let reviewStatus: DashboardContractItem["review_status"] = "pending";
          let riskCount = 0;

          try {
            const report = await getReview(contract.contract_id);
            if (report) {
              reviewStatus = "reviewed";
              riskCount = report.risk_flags.length;
            }
          } catch {
            reviewStatus = "unavailable";
          }

          return {
            ...contract,
            review_status: reviewStatus,
            risk_count: riskCount,
          };
        })
      );
      setContracts(items);
    } catch (err) {
      setContracts([]);
      if (err instanceof ApiError && err.status === 401) {
        setAuthError(true);
        setError("Your session has expired. Sign in again to access your contracts.");
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to load contracts from the DocLens backend.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const remove = useCallback(async (contractId: string) => {
    await deleteContract(contractId);
    setContracts((prev) => prev.filter((item) => item.contract_id !== contractId));
  }, []);

  return { contracts, loading, error, authError, refresh, remove };
}
