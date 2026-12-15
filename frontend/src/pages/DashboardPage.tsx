import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowUpRight, FileText, Loader2, RefreshCw, Trash2, Upload } from "lucide-react";
import { DisclaimerBanner } from "../components/common/DisclaimerBanner";
import { AppLayout } from "../components/layout/AppLayout";
import { useContracts } from "../hooks/useContracts";
import { formatDate } from "../utils/format";
import { StatusText } from "../components/common/StatusText";

export function DashboardPage() {
  const { contracts, loading, error, authError, refresh, remove } = useContracts();
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (contractId: string, filename: string) => {
    const confirmed = window.confirm(`Delete "${filename}" and all associated chunks and reviews?`);
    if (!confirmed) return;
    setDeletingId(contractId);
    try {
      await remove(contractId);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppLayout
      title="Contracts"
      actions={
        <div className="flex items-center gap-2">
          <button type="button" onClick={refresh} className="btn-secondary px-3 py-2 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link to="/upload" className="btn-primary px-3.5 py-2 text-xs">
            <Upload className="h-3.5 w-3.5" />
            Upload contract
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-serif text-3xl text-ink">Contract Workspace</h2>
            <p className="mt-1 text-sm text-muted">
              Your uploaded contracts and review history in one workspace.
            </p>
          </div>
        </div>

        <DisclaimerBanner compact />

        {error && (
          <div className="flex items-start justify-between gap-4 p-1 text-sm text-muted" role="alert">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">Connection issue</p>
                <p className="mt-0.5 text-xs">{error}</p>
              </div>
            </div>
            {authError && (
              <Link to="/signin" className="btn-secondary shrink-0 px-3 py-1.5 text-xs">
                Sign in
              </Link>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2.5 rounded-[6px] border border-hairline bg-white p-8 text-sm text-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading stored contracts...
          </div>
        ) : contracts.length === 0 ? (
          <div className="rounded-[6px] border border-hairline bg-white p-12 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[4px] border border-hairline bg-surface">
              <FileText className="h-4 w-4 text-ink" />
            </div>
            <h3 className="mt-4 text-base font-medium text-ink">No contracts uploaded yet</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              Upload a PDF contract or NDA to extract text, index clauses for hybrid retrieval, run a rubric review, and ask evidence-grounded questions.
            </p>
            <div className="mt-6">
              <Link to="/upload" className="btn-primary">
                <Upload className="h-4 w-4" />
                Upload PDF contract
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-[6px] border border-hairline bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-surface text-xs font-medium text-muted">
                    <th className="px-4 py-3">Contract Name</th>
                    <th className="px-4 py-3">Upload Date</th>
                    <th className="px-4 py-3">Processing Status</th>
                    <th className="px-4 py-3">Review Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {contracts.map((contract) => (
                    <tr key={contract.contract_id} className="transition-colors duration-150 hover:bg-surface/50">
                      <td className="px-4 py-3.5">
                        <Link
                          to={`/contracts/${contract.contract_id}`}
                          className="font-medium text-ink hover:underline"
                        >
                          {contract.filename}
                        </Link>
                        <div className="mt-0.5 text-xs text-muted">
                          {contract.num_pages} pages · {contract.num_chunks} chunks
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-muted">
                        {formatDate(contract.created_at)}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusText reason="The PDF was processed and indexed for retrieval.">
                          Indexed
                        </StatusText>
                      </td>
                      <td className="px-4 py-3.5">
                        {contract.review_status === "reviewed" ? (
                          <div className="flex items-center gap-2">
                            <StatusText
                              className="text-sm"
                              reason={`The saved review contains ${contract.risk_count} flags. Open the report to inspect the findings.`}
                            >
                              Reviewed ({contract.risk_count} flags)
                            </StatusText>
                            <Link
                              to={`/contracts/${contract.contract_id}/review`}
                              className="text-xs text-ink underline decoration-dotted underline-offset-2 hover:decoration-solid"
                            >
                              Open review
                            </Link>
                          </div>
                        ) : contract.review_status === "unavailable" ? (
                          <StatusText reason="The latest review could not be loaded.">
                            Unavailable
                          </StatusText>
                        ) : (
                          <StatusText reason="No saved review report exists for this contract yet.">
                            Not reviewed
                          </StatusText>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/contracts/${contract.contract_id}`}
                            className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-white px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                          >
                            Open
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDelete(contract.contract_id, contract.filename)}
                            disabled={deletingId === contract.contract_id}
                            className="rounded-[4px] border border-hairline p-1.5 text-muted hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#991B1B] disabled:opacity-40"
                            aria-label={`Delete ${contract.filename}`}
                          >
                            {deletingId === contract.contract_id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
