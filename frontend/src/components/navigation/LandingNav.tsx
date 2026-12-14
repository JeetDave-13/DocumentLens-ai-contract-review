import { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { Logo } from "../common/Logo";

export function LandingNav() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link to="/" className="shrink-0">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-8 text-sm text-muted md:flex">
          <a href="#overview" className="transition-colors hover:text-ink">
            Overview
          </a>
          <a href="#how-it-works" className="transition-colors hover:text-ink">
            How it works
          </a>
          <a href="#capabilities" className="transition-colors hover:text-ink">
            Capabilities
          </a>
          <a href="#documentation" className="transition-colors hover:text-ink">
            Documentation
          </a>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link to="/signin" className="px-3 py-2 text-sm font-medium text-ink hover:text-muted">
            Sign in
          </Link>
          <Link to="/dashboard" className="btn-primary">
            Get started
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-[4px] border border-hairline p-2 text-ink md:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-hairline bg-white px-6 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm">
            <a href="#overview" onClick={() => setOpen(false)} className="py-1 text-muted hover:text-ink">
              Overview
            </a>
            <a href="#how-it-works" onClick={() => setOpen(false)} className="py-1 text-muted hover:text-ink">
              How it works
            </a>
            <a href="#capabilities" onClick={() => setOpen(false)} className="py-1 text-muted hover:text-ink">
              Capabilities
            </a>
            <a href="#documentation" onClick={() => setOpen(false)} className="py-1 text-muted hover:text-ink">
              Documentation
            </a>
            <div className="mt-2 flex items-center gap-3 border-t border-hairline pt-3">
              <Link to="/signin" className="btn-secondary flex-1">
                Sign in
              </Link>
              <Link to="/dashboard" className="btn-primary flex-1">
                Get started
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
