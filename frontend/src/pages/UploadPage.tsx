import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { DisclaimerBanner } from "../components/common/DisclaimerBanner";
import { AppLayout } from "../components/layout/AppLayout";
import { PdfDropzone } from "../components/upload/PdfDropzone";
import type { ContractInfo } from "../types/contract";

export function UploadPage() {
  const navigate = useNavigate();
  const [uploaded, setUploaded] = useState<ContractInfo | null>(null);

  return (
    <AppLayout
      title="Upload PDF"
      actions={
        <Link to="/dashboard" className="btn-secondary btn-lime-hover px-3 py-1.5 text-xs">
          Back to contracts
        </Link>
      }
    >
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="border-b border-hairline pb-5">
          <h2 className="font-serif text-3xl text-ink">Upload Contract</h2>
          <p className="mt-1 text-sm text-muted">
            Upload a text-based PDF contract or NDA. DocLens will extract pages, split chunks, and build vector and BM25 search indexes.
          </p>
        </div>

        <PdfDropzone onSuccess={setUploaded} />

        {uploaded && (
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => navigate(`/contracts/${uploaded.contract_id}`)}
              className="btn-primary"
            >
              Open contract workspace
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <DisclaimerBanner compact />
      </div>
    </AppLayout>
  );
}
