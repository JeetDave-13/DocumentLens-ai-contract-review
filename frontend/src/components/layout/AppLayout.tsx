import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { BarChart3, FileText, KeyRound, LayoutGrid, Menu, Upload, X } from "lucide-react";
import { checkHealth } from "../../services/contractService";
import { Logo } from "../common/Logo";
import { StatusToast } from "../common/StatusToast";

interface AppLayoutProps {
  children: ReactNode;
  title?: string;
  actions?: ReactNode;
  fullWidth?: boolean;
}

export function AppLayout({ children, title, actions, fullWidth = false }: AppLayoutProps) {
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"checking" | "online" | "offline">("checking");
  const [healthError, setHealthError] = useState<Error | null>(null);

  const checkBackend = useCallback(async () => {
    try {
      await checkHealth();
      setBackendStatus("online");
      setHealthError(null);
    } catch (error) {
      setBackendStatus("offline");
      setHealthError(error instanceof Error ? error : new Error("Unable to reach the backend."));
    }
  }, []);

  useEffect(() => {
    void checkBackend();
    const timer = window.setInterval(() => void checkBackend(), 30000);
    return () => window.clearInterval(timer);
  }, [checkBackend]);

  const primaryNavItems = [
    { to: "/dashboard", label: "Contracts", icon: LayoutGrid },
    { to: "/upload", label: "Upload PDF", icon: Upload },
    { to: "/evaluations", label: "Evaluations", icon: BarChart3 },
  ];
  const accountItem = { to: "/signin", label: "Account", icon: KeyRound };
  const navItems = [...primaryNavItems, accountItem];

  return (
    <div className="flex min-h-screen bg-surface text-ink">
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-hairline bg-white lg:flex">
        <div>
          <div className="flex h-14 items-center border-b border-hairline px-5">
            <Link to="/">
              <Logo />
            </Link>
          </div>
          <nav className="space-y-1 p-3">
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-[4px] px-3 py-2 text-sm transition-colors duration-150 ${
                    active
                      ? "bg-surface font-medium text-ink"
                      : "text-muted"
                  } hover:bg-[#D4ED31] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            {location.pathname.startsWith("/contracts/") && (
              <div className="mt-4 border-t border-hairline pt-4">
                <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted">
                  Active Workspace
                </div>
                <div className="flex items-center gap-2 rounded-[4px] bg-surface px-3 py-2 text-xs font-medium text-ink">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Document View</span>
                </div>
              </div>
            )}
          </nav>
        </div>
        <div className="border-t border-hairline p-3">
          <Link
            to={accountItem.to}
            aria-current={location.pathname === accountItem.to ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-[4px] px-3 py-2 text-sm transition-colors duration-150 ${
              location.pathname === accountItem.to
                ? "bg-surface font-medium text-ink"
                : "text-muted"
            } hover:bg-[#D4ED31] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`}
          >
            <KeyRound className="h-4 w-4" />
            {accountItem.label}
          </Link>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-hairline bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="rounded-[4px] border border-hairline p-1.5 text-ink lg:hidden"
              aria-label="Toggle workspace navigation"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link to="/" className="lg:hidden">
              <Logo />
            </Link>
            {title && (
              <h1 className="hidden text-sm font-medium text-ink sm:block">{title}</h1>
            )}
          </div>
          <div className="flex items-center gap-2">{actions}</div>
        </header>

        {mobileNavOpen && (
          <div className="border-b border-hairline bg-white px-4 py-3 lg:hidden">
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={location.pathname === item.to ? "page" : undefined}
                    onClick={() => setMobileNavOpen(false)}
                    className="flex items-center gap-2.5 rounded-[4px] px-3 py-2 text-sm text-ink transition-colors duration-150 hover:bg-[#D4ED31] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}

        <main className={fullWidth ? "flex-1" : "mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6"}>
          {backendStatus === "offline" && healthError && (
            <div className="mb-4">
              <StatusToast
                error={healthError}
                title="Backend unavailable"
                onRetry={checkBackend}
                retryLabel="Check again"
              />
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
