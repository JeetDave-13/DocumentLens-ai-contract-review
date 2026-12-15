import { Link } from "react-router-dom";
import {
  ArrowRight,
  Check,
  FileSearch,
  FileText,
  Layers,
  Scale,
  Search,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Footer } from "../components/navigation/Footer";
import { LandingNav } from "../components/navigation/LandingNav";
import { StatusText } from "../components/common/StatusText";

const WORKFLOW_STAGES = [
  {
    number: "01",
    title: "Upload",
    description: "Upload a PDF contract.",
    input: "PDF file (validated by header and size)",
    output: "Verified contract record",
    icon: Upload,
  },
  {
    number: "02",
    title: "Extract",
    description: "Extract document text and preserve page information.",
    input: "Raw PDF pages",
    output: "Cleaned chunks with page and offset metadata",
    icon: FileText,
  },
  {
    number: "03",
    title: "Analyze",
    description: "Retrieve relevant clauses and perform evidence-based analysis.",
    input: "BM25 + vector search + cross-encoder reranking",
    output: "Threshold-checked evidence passages",
    icon: Search,
  },
  {
    number: "04",
    title: "Review",
    description: "View answers, supporting quotations, citations, and potential risks.",
    input: "Grounded LLM + deterministic rubric",
    output: "Cited answers, structured clauses, or abstention",
    icon: Scale,
  },
];

const CAPABILITIES = [
  {
    title: "PDF document processing",
    detail: "Validates file headers, extracts text per page with PyMuPDF, cleans PDF artifacts, and splits text into page-bound chunks.",
    span: "md:col-span-2",
  },
  {
    title: "Hybrid retrieval",
    detail: "Combines semantic vector search in ChromaDB with BM25 keyword search using Reciprocal Rank Fusion.",
    span: "md:col-span-1",
  },
  {
    title: "Semantic search",
    detail: "Uses local Sentence Transformer embeddings so queries match clauses even when wording differs.",
    span: "md:col-span-1",
  },
  {
    title: "BM25 keyword search",
    detail: "Captures exact legal terms, jurisdiction names, and statutory phrases without relying solely on embeddings.",
    span: "md:col-span-1",
  },
  {
    title: "Evidence-grounded question answering",
    detail: "Generates answers strictly from retrieved passages and runs a second verification pass against the source text.",
    span: "md:col-span-1",
  },
  {
    title: "Exact quotation extraction",
    detail: "Every citation must match verbatim text inside a retrieved chunk before it is returned to the reviewer.",
    span: "md:col-span-1",
  },
  {
    title: "Page-level citations",
    detail: "Page numbers are derived directly from stored chunk metadata, never guessed by a language model.",
    span: "md:col-span-1",
  },
  {
    title: "Clause extraction",
    detail: "Extracts eight core categories including termination, liability cap, indemnification, governing law, and confidentiality.",
    span: "md:col-span-1",
  },
  {
    title: "Risk identification",
    detail: "Applies a deterministic review rubric alongside targeted wording checks to surface potential contractual concerns.",
    span: "md:col-span-1",
  },
  {
    title: "Structured review reports",
    detail: "Organizes extracted clauses, risk flags, unassessed items, and supporting quotations into a single reviewable report.",
    span: "md:col-span-1",
  },
  {
    title: "Evidence-based abstention",
    detail: "Returns an explicit Not found in the document response whenever retrieved evidence falls below threshold or fails grounding.",
    span: "md:col-span-2",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <LandingNav />

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 md:pt-24">
        <div className="grid items-start gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-[4px] border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-muted">
              <span className="h-1.5 w-1.5 rounded-[1px] bg-lime" />
              Evidence-grounded contract review
            </div>

            <h1 className="mt-6 font-serif text-5xl leading-[1.03] tracking-[-0.02em] text-ink sm:text-6xl lg:text-[4.25rem]">
              Understand every clause. Review with evidence.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted">
              DocLens processes PDF contracts into page-indexed chunks, retrieves relevant clauses with hybrid search, and answers questions with verbatim quotations or abstains when the document does not say.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/dashboard" className="btn-primary btn-lime-hover px-5 py-3">
                Start reviewing
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#capabilities" className="btn-secondary px-5 py-3">
                Explore capabilities
              </a>
            </div>

            <p className="mt-5 text-xs text-muted">
              Decision-support assistant for first-pass contract review. Not a replacement for a qualified lawyer.
            </p>
          </div>

          {/* Custom product-interface visualization built with components */}
          <div className="lg:col-span-6">
            <div className="rounded-[6px] border border-hairline bg-surface p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-hairline pb-3 text-xs text-muted">
                <span className="font-medium text-ink">Illustrative workspace preview</span>
                <span>Example content</span>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-12">
                {/* Contract document excerpt */}
                <div className="rounded-[4px] border border-hairline bg-white p-4 sm:col-span-7">
                  <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted">
                    Contract Text
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    5. Termination. Either party may terminate this Agreement at any time by giving thirty (30) days written notice to the other party.
                  </p>
                  <p className="mt-3 text-xs leading-relaxed text-ink">
                    7. Limitation of Liability.{" "}
                    <mark className="rounded-[2px] bg-lime/45 px-1 py-0.5 text-ink">
                      The total liability of each party under this Agreement shall not exceed fifty thousand US dollars (USD 50,000).
                    </mark>
                  </p>
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    8. Governing Law. This Agreement is governed by the laws of the State of California, USA.
                  </p>
                </div>

                {/* Grounded evidence panel */}
                <div className="flex flex-col justify-between gap-3 sm:col-span-5">
                  <div className="rounded-[4px] border border-hairline bg-white p-3.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-ink">Liability Cap</span>
                      <StatusText
                        className="text-[10px]"
                        reason="The sample excerpt includes liability-cap evidence."
                      >
                        Found
                      </StatusText>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      Capped at USD 50,000 per party.
                    </p>
                    <div className="mt-2 border-t border-hairline pt-2 font-mono text-[10px] text-muted">
                      Example evidence excerpt
                    </div>
                  </div>

                  <div className="rounded-[4px] border border-hairline bg-white p-3.5">
                    <div className="text-[11px] font-medium text-ink">
                      Grounding Verification
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                      <Check className="h-3.5 w-3.5" />
                      <StatusText
                        className="text-xs"
                        reason="The displayed quote is presented as matching the sample document excerpt."
                      >
                        Verbatim quote matched
                      </StatusText>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Introduction */}
      <section id="overview" className="border-t border-hairline bg-surface py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-12 md:grid-cols-12">
            <div className="md:col-span-5">
              <div className="text-xs font-medium uppercase tracking-wider text-muted">
                Overview
              </div>
              <h2 className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-4xl">
                Traceable contract review instead of unverified summaries.
              </h2>
            </div>

            <div className="space-y-4 text-sm leading-relaxed text-muted md:col-span-7">
              <p className="text-base text-ink">
                Generic PDF chatbots answer fluently even when a clause does not exist or a citation is fabricated. In contract review, an unsupported answer creates real operational risk.
              </p>
              <p>
                DocLens focuses on five concrete tasks: finding important contract clauses, clarifying contractual obligations, identifying potential risks against a transparent rubric, answering questions about uploaded agreements, and returning verbatim evidence with page references or abstaining when evidence is missing.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-t border-hairline bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-medium uppercase tracking-wider text-muted">
              How it works
            </div>
            <h2 className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-4xl">
              Four verifiable stages from PDF to structured review.
            </h2>
          </div>

          <div className="landing-hover-group mt-12 grid gap-px border border-hairline bg-hairline md:grid-cols-4">
            {WORKFLOW_STAGES.map((stage) => {
              const Icon = stage.icon;
              return (
                <div key={stage.number} className="landing-hover-card flex flex-col justify-between p-6">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs text-muted">{stage.number}</span>
                      <Icon className="h-4 w-4 text-ink" />
                    </div>
                    <h3 className="mt-5 text-base font-medium text-ink">{stage.title}</h3>
                    <p className="mt-2 text-sm text-muted">{stage.description}</p>
                  </div>

                  <div className="mt-6 space-y-2 border-t border-hairline pt-4 text-xs">
                    <div>
                      <span className="font-medium text-ink">Input: </span>
                      <span className="text-muted">{stage.input}</span>
                    </div>
                    <div>
                      <span className="font-medium text-ink">Output: </span>
                      <span className="text-muted">{stage.output}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="border-t border-hairline bg-surface py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <div className="text-xs font-medium uppercase tracking-wider text-muted">
              Capabilities
            </div>
            <h2 className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-4xl">
              Built around retrieval precision and explicit abstention.
            </h2>
          </div>

          <div className="landing-hover-group mt-12 grid gap-4 md:grid-cols-3">
            {CAPABILITIES.map((cap) => (
              <div
                key={cap.title}
                className={`landing-hover-card rounded-[4px] border border-hairline bg-white p-6 ${cap.span}`}
              >
                <h3 className="text-sm font-medium text-ink">{cap.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{cap.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Dark Product Preview Section (inspired by Sana dark showcase) */}
      <section id="documentation" className="border-t border-hairline bg-obsidian py-24 text-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-xl">
              <div className="text-xs font-medium uppercase tracking-wider text-lime">
                Workspace Preview
              </div>
              <h2 className="mt-3 font-serif text-3xl leading-tight text-white sm:text-4xl">
                A document-first interface where every claim points back to the page.
              </h2>
            </div>
            <Link to="/dashboard" className="btn-accent shrink-0">
              Open workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-12 overflow-hidden rounded-[6px] border border-white/15 bg-[#121B1D]">
            {/* Top window bar */}
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs text-white/60">
              <div className="flex items-center gap-2">
                <FileSearch className="h-3.5 w-3.5 text-lime" />
                <span className="text-white">vendor_service_agreement.pdf</span>
              </div>
              <span>3-Panel Contract Workspace</span>
            </div>

            {/* 3-panel preview */}
            <div className="grid divide-y divide-white/10 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Left nav preview */}
              <div className="space-y-4 p-5 lg:col-span-3">
                <div className="text-[11px] font-medium uppercase tracking-wider text-white/50">
                  Clause Navigation
                </div>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between rounded-[4px] bg-white/10 px-2.5 py-2 text-white">
                    <span>Termination</span>
                    <span className="text-lime">p. 3</span>
                  </div>
                  <div className="flex items-center justify-between rounded-[4px] px-2.5 py-2 text-white/70">
                    <span>Indemnification</span>
                    <span>p. 5</span>
                  </div>
                  <div className="flex items-center justify-between rounded-[4px] px-2.5 py-2 text-white/70">
                    <span>Governing Law</span>
                    <span>p. 7</span>
                  </div>
                  <div className="flex items-center justify-between rounded-[4px] px-2.5 py-2 text-white/45">
                    <span>Non-Compete</span>
                    <span>Not found</span>
                  </div>
                </div>
              </div>

              {/* Center document preview */}
              <div className="bg-white p-6 text-ink lg:col-span-5">
                <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2 text-[11px] text-muted">
                  <span>Page 3</span>
                  <span>Extracted text</span>
                </div>
                <p className="text-xs leading-relaxed text-ink">
                  9.2 Termination for Convenience.{" "}
                  <mark className="rounded-[2px] bg-lime/45 px-1 py-0.5 text-ink">
                    Customer may terminate this Agreement for convenience upon thirty (30) days prior written notice to Provider.
                  </mark>
                </p>
                <p className="mt-4 text-xs leading-relaxed text-muted">
                  9.3 Effect of Termination. Upon expiration or termination, all unpaid fees accrued prior to the effective date remain payable.
                </p>
              </div>

              {/* Right Q&A + Risk preview */}
              <div className="space-y-4 p-5 lg:col-span-4">
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-white/50">
                    <Layers className="h-3 w-3" />
                    Grounded Q&amp;A
                  </div>
                  <p className="mt-2 text-xs font-medium text-white">
                    Can the customer terminate without cause?
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-white/80">
                    Yes. Customer may terminate for convenience with 30 days prior written notice.
                  </p>
                  <div className="mt-2 rounded-[4px] border border-white/10 bg-white/5 p-2.5 text-[11px] text-white/70">
                    Citation: Page 3 · "Customer may terminate this Agreement for convenience upon thirty (30) days prior written notice"
                  </div>
                </div>

                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#FCD34D]">
                    <ShieldAlert className="h-3 w-3" />
                    Rubric Finding (Medium)
                  </div>
                  <p className="mt-1.5 text-xs text-white/80">
                    Termination without cause detected. Verify whether this right applies to both parties.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-white py-24">
        <div className="mx-auto max-w-3xl px-6 text-center">
          <h2 className="font-serif text-4xl leading-tight text-ink sm:text-5xl">
            Review your next contract with traceable evidence.
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-sm text-muted">
            Upload a PDF contract to extract text, inspect clauses, flag rubric risks, and ask evidence-grounded questions.
          </p>
          <div className="mt-8">
            <Link to="/dashboard" className="btn-primary btn-lime-hover px-6 py-3">
              Start reviewing
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
