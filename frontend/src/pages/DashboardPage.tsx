import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight, FileText, Loader2, Play, RefreshCw, Trash2, Upload } from "lucide-react";
import { DisclaimerBanner } from "../components/common/DisclaimerBanner";
import { StatusToast } from "../components/common/StatusToast";
import { AppLayout } from "../components/layout/AppLayout";
import { useContracts } from "../hooks/useContracts";
import { formatCount, formatDate, formatPageChunkCounts } from "../utils/format";
import { StatusText } from "../components/common/StatusText";
import { createSampleContract } from "../services/contractService";

export function DashboardPage() {
  const { contracts, loading, error, authError, refresh, remove } = useContracts();
  const navigate = useNavigate();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [creatingSample, setCreatingSample] = useState(false);
  const [sampleError, setSampleError] = useState<Error | null>(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name-asc" | "name-desc">("newest");

  const visibleContracts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return contracts
      .filter((contract) => !query || contract.filename.toLowerCase().includes(query))
      .sort((left, right) => {
        if (sortBy === "name-asc") return left.filename.localeCompare(right.filename);
        if (sortBy === "name-desc") return right.filename.localeCompare(left.filename);
        const dateOrder = left.created_at.localeCompare(right.created_at);
        return sortBy === "newest" ? -dateOrder : dateOrder;
      });
  }, [contracts, search, sortBy]);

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

  const handleTrySample = async () => {
    setCreatingSample(true);
    setSampleError(null);
    try {
      const contract = await createSampleContract();
      navigate(`/contracts/${contract.contract_id}`);
    } catch (cause) {
      setSampleError(cause instanceof Error ? cause : new Error("Could not load the bundled sample contract."));
    } finally {
      setCreatingSample(false);
    }
  };

  return (
    <AppLayout
      title="Contracts"
      actions={
        <div className="flex items-center gap-2">
          <button type="button" onClick={refresh} className="btn-secondary btn-lime-hover px-3 py-2 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleTrySample}
            disabled={creatingSample}
            className="btn-secondary btn-lime-hover px-3 py-2 text-xs"
          >
            {creatingSample ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Try sample contract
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
          <StatusToast
            error={error}
            title="Could not load contracts"
            onRetry={refresh}
            action={authError ? (
              <Link to="/signin" className="btn-secondary px-3 py-1.5 text-xs">Sign in</Link>
            ) : undefined}
          />
        )}
        {sampleError && (
          <StatusToast
            error={sampleError}
            title="Could not load sample contract"
            onRetry={handleTrySample}
            retryLabel="Retry"
          />
        )}

        {loading ? (
          <div className="space-y-3" role="status" aria-label="Loading contracts" aria-busy="true">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="animate-pulse rounded-[6px] border border-hairline bg-white p-5">
                <div className="h-3 w-1/3 rounded bg-surface" />
                <div className="mt-3 h-2 w-1/4 rounded bg-surface" />
              </div>
            ))}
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
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/upload" className="btn-primary">
                  <Upload className="h-4 w-4" />
                  Upload PDF contract
                </Link>
                <button type="button" onClick={handleTrySample} disabled={creatingSample} className="btn-secondary btn-lime-hover">
                  {creatingSample ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  Try sample contract
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <label className="w-full text-xs text-muted sm:max-w-sm">
                Search contracts
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by filename"
                  className="input-field mt-1"
                />
              </label>
              <label className="text-xs text-muted">
                Sort by
                <select
                  value={sortBy}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    if (value === "newest" || value === "oldest" || value === "name-asc" || value === "name-desc") {
                      setSortBy(value);
                    }
                  }}
                  className="input-field mt-1 sm:w-48"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="name-asc">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                </select>
              </label>
            </div>
            {visibleContracts.length === 0 ? (
              <div className="rounded-[6px] border border-hairline bg-white p-8 text-center" role="status">
                <h3 className="text-sm font-medium text-ink">No matching contracts</h3>
                <p className="mt-1 text-sm text-muted">Try another filename or clear the search.</p>
                <button type="button" className="btn-secondary mt-4" onClick={() => setSearch("")}>
                  Clear search
                </button>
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
                      {visibleContracts.map((contract) => (
                        <tr
                          key={contract.contract_id}
                          className="transition-colors duration-150 hover:bg-surface/50"
                        >
                          <td className="px-4 py-3.5">
                            <Link
                              to={`/contracts/${contract.contract_id}`}
                              className="font-medium text-ink hover:underline"
                            >
                              {contract.filename}
                            </Link>
                            <div className="mt-0.5 text-xs text-muted">
                              {formatPageChunkCounts(contract.num_pages, contract.num_chunks)}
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
                                  reason={contract.risk_count === 0
                                    ? contract.review_any_clause_found
                                      ? "The review found at least one clause and no configured risk rules matched."
                                      : "No clauses were found, so the document could not be assessed."
                                    : `Severity counts: ${formatCount(contract.review_severity_counts.high, "high")} · ${formatCount(contract.review_severity_counts.medium, "medium")} · ${formatCount(contract.review_severity_counts.low, "low")} · ${formatCount(contract.review_severity_counts.info, "info")}. Open the report to inspect the findings.`}
                                >
                                  {contract.risk_count === 0
                                    ? contract.review_any_clause_found
                                      ? "No issues found"
                                      : "Could not assess this document"
                                    : `Reviewed (${formatCount(contract.risk_count, "flag")})`}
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
        )}
      </div>
    </AppLayout>
  );
}
