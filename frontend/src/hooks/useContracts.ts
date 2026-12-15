import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../services/api";
import { deleteContract, getReview, listContracts } from "../services/contractService";
import type { DashboardContractItem } from "../types/contract";

export function useContracts() {
  const [contracts, setContracts] = useState<DashboardContractItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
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
          const severityCounts = { high: 0, medium: 0, low: 0, info: 0 };
          let anyClauseFound: boolean | null = null;

          try {
            const report = await getReview(contract.contract_id);
            if (report) {
              reviewStatus = "reviewed";
              riskCount = report.risk_flags.length;
              for (const flag of report.risk_flags) {
                if (flag.severity in severityCounts) {
                  severityCounts[flag.severity as keyof typeof severityCounts] += 1;
                }
              }
              anyClauseFound = report.any_clause_found ?? report.clauses.some((clause) => clause.found);
            }
          } catch (reviewError) {
            reviewStatus = "unavailable";
            if (reviewError instanceof ApiError && reviewError.status === 429) {
              setError(reviewError);
            }
          }

          return {
            ...contract,
            review_status: reviewStatus,
            risk_count: riskCount,
            review_severity_counts: severityCounts,
            review_any_clause_found: anyClauseFound,
          };
        })
      );
      setContracts(items);
    } catch (err) {
      setContracts([]);
      if (err instanceof ApiError && err.status === 401) {
        setAuthError(true);
        setError(new ApiError(401, "Your session has expired. Sign in again to access your contracts."));
      } else if (err instanceof ApiError) {
        setError(err);
      } else {
        setError(new Error("Unable to load contracts from the DocLens backend."));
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
