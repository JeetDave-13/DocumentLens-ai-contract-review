import { Link } from "react-router-dom";
import { Logo } from "../common/Logo";

export function Footer() {
  return (
    <footer className="border-t border-hairline bg-white">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-8 px-6 py-12 md:flex-row md:items-center">
        <div>
          <Logo />
          <p className="mt-2 text-xs text-muted">
            Evidence-grounded contract review. Decision support only, not legal advice.
          </p>
        </div>

        <nav className="flex flex-wrap items-center gap-6 text-sm text-muted">
          <a href="#overview" className="transition-colors hover:text-ink">
            Overview
          </a>
          <a href="#capabilities" className="transition-colors hover:text-ink">
            Capabilities
          </a>
          <a href="#documentation" className="transition-colors hover:text-ink">
            Documentation
          </a>
          <Link to="/signin" className="transition-colors hover:text-ink">
            Privacy
          </Link>
          <Link to="/signin" className="transition-colors hover:text-ink">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
