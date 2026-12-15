import { useCallback, useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import { AlertCircle, CheckCircle2, FileText, Loader2, Upload } from "lucide-react";
import { MAX_UPLOAD_MB } from "../../services/api";
import { uploadContract } from "../../services/contractService";
import type { ContractInfo } from "../../types/contract";
import { formatFileSize } from "../../utils/format";
import { StatusText } from "../common/StatusText";

interface PdfDropzoneProps {
  onSuccess: (contract: ContractInfo) => void;
}

export function PdfDropzone({ onSuccess }: PdfDropzoneProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<"idle" | "uploading" | "processing" | "done" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedInfo, setUploadedInfo] = useState<ContractInfo | null>(null);

  const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;

  const handleUpload = useCallback(
    async (file: File) => {
      setSelectedFile(file);
      setErrorMessage(null);
      setUploadedInfo(null);
      setProgress(0);
      setStage("uploading");

      try {
        const info = await uploadContract(file, (pct) => {
          setProgress(pct);
          if (pct >= 100) {
            setStage("processing");
          }
        });
        setStage("done");
        setUploadedInfo(info);
        onSuccess(info);
      } catch (err) {
        setStage("error");
        setErrorMessage(err instanceof Error ? err.message : "Upload failed.");
      }
    },
    [onSuccess]
  );

  const onDrop = useCallback(
    (acceptedFiles: File[], rejections: FileRejection[]) => {
      if (rejections.length > 0) {
        const firstError = rejections[0].errors[0];
        if (firstError?.code === "file-too-large") {
          setErrorMessage(`File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`);
        } else if (firstError?.code === "file-invalid-type") {
          setErrorMessage("Only PDF files (.pdf) are accepted.");
        } else {
          setErrorMessage(firstError?.message || "Invalid file selected.");
        }
        setStage("error");
        return;
      }

      if (acceptedFiles.length > 0) {
        handleUpload(acceptedFiles[0]);
      }
    },
    [handleUpload, maxBytes]
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    accept: { "application/pdf": [".pdf"] },
    maxSize: maxBytes,
    multiple: false,
    noClick: true,
    disabled: stage === "uploading" || stage === "processing",
  });

  return (
    <div className="space-y-4">
      <div
        {...getRootProps()}
        className={`rounded-[6px] border border-dashed p-8 text-center transition-colors ${
          isDragActive
            ? "border-ink bg-surface"
            : "border-hairline bg-white hover:border-[#C5C7C4]"
        }`}
      >
        <input {...getInputProps()} />
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[4px] border border-hairline bg-surface">
          <Upload className="h-4 w-4 text-ink" />
        </div>

        <p className="mt-4 text-sm font-medium text-ink">
          {isDragActive ? "Drop your PDF contract here" : "Drag and drop a PDF contract"}
        </p>
        <p className="mt-1 text-xs text-muted">
          PDF files only, up to {MAX_UPLOAD_MB} MB. Scanned image PDFs without selectable text are not supported.
        </p>

        <div className="mt-5">
          <button
            type="button"
            onClick={open}
            disabled={stage === "uploading" || stage === "processing"}
            className="btn-secondary"
          >
            Browse PDF file
          </button>
        </div>
      </div>

      {selectedFile && (stage === "uploading" || stage === "processing") && (
        <div className="rounded-[6px] border border-hairline bg-white p-4">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2.5 truncate">
              <FileText className="h-4 w-4 shrink-0 text-muted" />
              <span className="truncate font-medium text-ink">{selectedFile.name}</span>
              <span className="text-xs text-muted">({formatFileSize(selectedFile.size)})</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {stage === "uploading" ? `Uploading ${progress}%` : "Extracting and indexing"}
            </span>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-[2px] bg-surface">
            <div
              className="h-full bg-obsidian transition-all duration-200"
              style={{ width: `${stage === "processing" ? 100 : progress}%` }}
            />
          </div>
        </div>
      )}

      {stage === "error" && errorMessage && (
        <div className="flex items-start gap-2.5 p-1 text-sm text-muted" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Upload could not be completed</p>
            <p className="mt-0.5 text-xs">{errorMessage}</p>
          </div>
        </div>
      )}

      {stage === "done" && uploadedInfo && (
        <div className="flex items-start gap-2.5 text-sm text-muted transition-colors duration-150 hover:bg-surface/50" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>
              <StatusText
                reason={`${uploadedInfo.num_pages} pages, ${uploadedInfo.num_chunks} indexed chunks, and ${uploadedInfo.num_characters.toLocaleString()} characters were extracted.`}
              >
                {uploadedInfo.filename} processed
              </StatusText>
            </p>
            <p className="mt-0.5 text-xs">
              {uploadedInfo.num_pages} pages, {uploadedInfo.num_chunks} indexed chunks,{" "}
              {uploadedInfo.num_characters.toLocaleString()} characters extracted.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
