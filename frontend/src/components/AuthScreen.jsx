import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from "lucide-react";
import {
  fetchSecurityQuestion,
  registerUser,
  resetPasswordWithSecurity,
} from "../api";

const SECURITY_QUESTIONS = [
  "What is your favorite movie or book?",
  "What was your first pet's name?",
  "What city were you born in?",
  "What was your childhood nickname?",
  "What is the name of your elementary school?",
];

export function AuthScreen({ onAuthenticate, initialError = "" }) {
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [securityQuestion, setSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [loadedQuestion, setLoadedQuestion] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(initialError);
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    setErrorMessage(initialError);
  }, [initialError]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMessage("");
    setSuccessMessage("");
    if (nextMode !== "forgot") {
      setLoadedQuestion("");
      setNewPassword("");
    }
    if (nextMode === "login" || nextMode === "register") {
      setSecurityAnswer("");
    }
  };

  const clearFeedbackOnEdit = () => {
    if (errorMessage) setErrorMessage("");
    if (successMessage) setSuccessMessage("");
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setErrorMessage("Please enter both a username and password.");
      return;
    }

    if (mode === "register") {
      if (!securityQuestion.trim() || !securityAnswer.trim()) {
        setErrorMessage("Please choose a security question and provide an answer.");
        return;
      }
    }

    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      if (mode === "register") {
        await registerUser({
          username: cleanUsername,
          password,
          securityQuestion: securityQuestion.trim(),
          securityAnswer: securityAnswer.trim(),
        });
        await onAuthenticate({
          mode: "login",
          username: cleanUsername,
          password,
        });
      } else {
        await onAuthenticate({
          mode: "login",
          username: cleanUsername,
          password,
        });
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLookupQuestion = async (e) => {
    e.preventDefault();
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setErrorMessage("Please enter your username.");
      return;
    }

    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      const res = await fetchSecurityQuestion(cleanUsername);
      setLoadedQuestion(res.security_question);
      setSecurityAnswer("");
      setNewPassword("");
    } catch (err) {
      setLoadedQuestion("");
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to look up security question."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    const cleanUsername = username.trim();
    const cleanAnswer = securityAnswer.trim();
    if (!cleanUsername || !cleanAnswer || !newPassword) {
      setErrorMessage("Please enter your security answer and a new password.");
      return;
    }

    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);
    try {
      const res = await resetPasswordWithSecurity(
        cleanUsername,
        cleanAnswer,
        newPassword
      );
      setPassword("");
      setSecurityAnswer("");
      setNewPassword("");
      setLoadedQuestion("");
      setMode("login");
      setSuccessMessage(
        res?.message || "Password updated. Sign in with your new password."
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to reset password."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isAuthTab = mode === "login" || mode === "register";

  const headingTitle =
    mode === "login"
      ? "Sign in to Studio"
      : mode === "register"
        ? "Create Studio Account"
        : "Reset Password";

  const headingSubtitle =
    mode === "login"
      ? "Access your personal storyboards and rendered MP4 library."
      : mode === "register"
        ? "Register a private workspace with a recovery security question."
        : loadedQuestion
          ? "Answer your security question to choose a new password."
          : "Enter your username to load your configured security question.";

  return (
    <div className="mx-auto mt-10 max-w-md">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:shadow-xl dark:shadow-black/20">
        <div className="mb-5 text-center">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {headingTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            {headingSubtitle}
          </p>
        </div>

        {isAuthTab ? (
          <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => switchMode("login")}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-zinc-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => switchMode("register")}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-sm dark:bg-zinc-800 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              Register
            </button>
          </div>
        ) : (
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => switchMode("login")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 transition hover:text-indigo-500 disabled:opacity-50 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Login
            </button>
            {loadedQuestion && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setLoadedQuestion("");
                  setSecurityAnswer("");
                  setNewPassword("");
                  setErrorMessage("");
                }}
                className="text-xs font-medium text-slate-500 transition hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                Change username
              </button>
            )}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isAuthTab && (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-username"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                <User className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                disabled={isSubmitting}
                onChange={(e) => {
                  setUsername(e.target.value);
                  clearFeedbackOnEdit();
                }}
                placeholder="Enter username"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
                >
                  <Lock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Password
                </label>
                {mode === "login" && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => switchMode("forgot")}
                    className="text-[11px] font-medium text-indigo-600 transition hover:text-indigo-500 disabled:opacity-50 dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                disabled={isSubmitting}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFeedbackOnEdit();
                }}
                placeholder="Enter password"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            {mode === "register" && (
              <>
                <div>
                  <label
                    htmlFor="register-security-question"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Security Question
                  </label>
                  <select
                    id="register-security-question"
                    value={securityQuestion}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setSecurityQuestion(e.target.value);
                      clearFeedbackOnEdit();
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {SECURITY_QUESTIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="register-security-answer"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    Security Answer
                  </label>
                  <input
                    id="register-security-answer"
                    type="text"
                    value={securityAnswer}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setSecurityAnswer(e.target.value);
                      clearFeedbackOnEdit();
                    }}
                    placeholder="Used if you forget your password"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === "login" ? (
                <LogIn className="h-4 w-4" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {isSubmitting
                ? mode === "login"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>
        )}

        {mode === "forgot" && !loadedQuestion && (
          <form onSubmit={handleLookupQuestion} className="space-y-4">
            <div>
              <label
                htmlFor="forgot-username"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                <User className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Username
              </label>
              <input
                id="forgot-username"
                type="text"
                autoComplete="username"
                value={username}
                disabled={isSubmitting}
                onChange={(e) => {
                  setUsername(e.target.value);
                  clearFeedbackOnEdit();
                }}
                placeholder="Enter your username"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <HelpCircle className="h-4 w-4" />
              )}
              {isSubmitting ? "Looking up account..." : "Continue"}
            </button>
          </form>
        )}

        {mode === "forgot" && loadedQuestion && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-50/70 p-3.5 dark:bg-indigo-500/10">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                Security Question for {username.trim()}
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900 dark:text-zinc-100">
                {loadedQuestion}
              </p>
            </div>

            <div>
              <label
                htmlFor="reset-security-answer"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Security Answer
              </label>
              <input
                id="reset-security-answer"
                type="text"
                value={securityAnswer}
                disabled={isSubmitting}
                autoFocus
                onChange={(e) => {
                  setSecurityAnswer(e.target.value);
                  clearFeedbackOnEdit();
                }}
                placeholder="Enter your answer"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            <div>
              <label
                htmlFor="reset-new-password"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
              >
                <Lock className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                New Password
              </label>
              <input
                id="reset-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                disabled={isSubmitting}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  clearFeedbackOnEdit();
                }}
                placeholder="Enter new password"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              {isSubmitting ? "Updating Password..." : "Reset Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
