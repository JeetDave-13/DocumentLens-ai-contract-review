import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ContractWorkspacePage } from "./pages/ContractWorkspacePage";
import { DashboardPage } from "./pages/DashboardPage";
import { LandingPage } from "./pages/LandingPage";
import { ReviewPage } from "./pages/ReviewPage";
import { SignInPage } from "./pages/SignInPage";
import { UploadPage } from "./pages/UploadPage";

const EvaluationsPage = lazy(() => import("./pages/EvaluationsPage").then((module) => ({
  default: module.EvaluationsPage,
})));

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/upload" element={<UploadPage />} />
        <Route path="/contracts/:contractId" element={<ContractWorkspacePage />} />
        <Route path="/contracts/:contractId/review" element={<ReviewPage />} />
        <Route
          path="/evaluations"
          element={
            <Suspense fallback={<div className="p-8 text-sm text-muted">Loading evaluations...</div>}>
              <EvaluationsPage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
