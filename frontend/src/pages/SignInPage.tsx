import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff, Loader2, LockKeyhole, UserRound } from "lucide-react";
import { Logo } from "../components/common/Logo";
import { setStoredAccessToken } from "../services/api";
import { signIn, signUp } from "../services/authService";

type AuthMode = "signin" | "signup";

export function SignInPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const credentials = { username: username.trim(), password };
      const response = mode === "signup" ? await signUp(credentials) : await signIn(credentials);
      setStoredAccessToken(response.access_token);
      navigate("/dashboard", { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const isSignup = mode === "signup";

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      <div className="flex flex-col justify-between p-6 sm:p-12">
        <div>
          <Link to="/">
            <Logo />
          </Link>
        </div>

        <div className="mx-auto w-full max-w-sm py-12">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-lime" />
            Private contract workspace
          </div>
          <h1 className="font-serif text-4xl text-ink">
            {isSignup ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            {isSignup
              ? "Create an account to securely store and review your contracts."
              : "Sign in to continue to your contracts and reviews."}
          </p>

          <div className="mt-8 grid grid-cols-2 rounded-[4px] border border-hairline bg-surface p-1" role="tablist" aria-label="Account access">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={`rounded-[3px] px-3 py-2 text-sm font-medium transition-colors ${
                !isSignup ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`rounded-[3px] px-3 py-2 text-sm font-medium transition-colors ${
                isSignup ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              Sign up
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-ink">
                Username
              </label>
              <div className="relative mt-1.5">
                <UserRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                <input
                  id="username"
                  name="username"
                  type="text"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setError(null);
                  }}
                  minLength={isSignup ? 3 : 1}
                  maxLength={64}
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Your username"
                  className="input-field pl-9"
                />
              </div>
              {isSignup && (
                <p className="mt-1.5 text-xs text-muted">At least 3 characters.</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-ink">
                Password
              </label>
              <div className="relative mt-1.5">
                <LockKeyhole className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  minLength={isSignup ? 6 : 1}
                  maxLength={128}
                  required
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  placeholder={isSignup ? "At least 6 characters" : "Your password"}
                  className="input-field pl-9 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted hover:text-ink focus:outline-none focus:ring-2 focus:ring-ink"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[4px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm text-[#991B1B]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? (isSignup ? "Creating account..." : "Signing in...") : isSignup ? "Create account" : "Sign in"}
            </button>
          </form>
        </div>

        <div className="text-xs text-muted">
          <Link to="/" className="hover:text-ink">
            Return to overview
          </Link>
        </div>
      </div>

      <div className="hidden flex-col justify-between bg-obsidian p-12 text-white lg:flex">
        <div className="text-xs font-medium uppercase tracking-wider text-lime">
          DocLens workspace
        </div>
        <div className="space-y-6">
          <h2 className="font-serif text-4xl leading-tight text-white">
            Keep every contract and review in its own secure account.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-white/70">
            Your account protects your uploaded documents, evidence, and analysis history from other users.
          </p>
          <div className="rounded-[6px] border border-white/15 bg-[#121B1D] p-5 text-xs text-white/80">
            <div className="font-mono text-[11px] text-lime">ACCOUNT SECURITY</div>
            <div className="mt-2 font-mono text-white/70">Hashed passwords · expiring access tokens</div>
          </div>
        </div>
        <div className="text-xs text-white/50">
          Decision-support tool only. Not legal advice.
        </div>
      </div>
    </div>
  );
}
