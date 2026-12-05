
"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { API_BASE_URL } from "@/lib/api";

import {
  login,
  register,
  getProfile,
  saveSession,
  type User,
  type AuthResponse,
} from "@/lib/auth";

type Props = {
  onAuthenticated: (user: User) => void;
};

export default function AuthForm({
  onAuthenticated,
}: Props) {
  const [mode, setMode] = useState<
    "login" | "register"
  >("login");

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] =
    useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const popupRef = useRef<Window | null>(null);

  const isRegister = mode === "register";

  useEffect(() => {
    async function handleOAuth(event: MessageEvent) {
      const expectedOrigin = new URL(
        API_BASE_URL,
        window.location.origin,
      ).origin;

      if (event.origin !== expectedOrigin) {
        return;
      }

      if (
        !popupRef.current ||
        event.source !== popupRef.current
      ) {
        return;
      }

      if (event.data?.type !== "github-oauth") {
        return;
      }

      popupRef.current = null;

      const result = event.data.payload as
        AuthResponse & { error?: string };

      try {
        if (!result?.success || !result.accessToken) {
          throw new Error(
            result?.error || "GitHub login failed.",
          );
        }

        const user = await getProfile(
          result.accessToken,
        );

        saveSession(result.accessToken);

        onAuthenticated(user);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "GitHub authentication failed.",
        );
      } finally {
        setOauthLoading(false);
      }
    }

    window.addEventListener(
      "message",
      handleOAuth,
    );

    return () => {
      window.removeEventListener(
        "message",
        handleOAuth,
      );
    };
  }, [onAuthenticated]);

  useEffect(() => {
    if (!oauthLoading) return;

    const timer = window.setInterval(() => {
      if (popupRef.current?.closed) {
        popupRef.current = null;
        setOauthLoading(false);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [oauthLoading]);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setError("");
    setMessage("");
    setLoading(true);

    try {
      if (isRegister) {
        if (password !== confirmPassword) {
          throw new Error(
            "Passwords do not match.",
          );
        }

        await register(
          username,
          email,
          password,
        );

        setMode("login");
        setPassword("");
        setConfirmPassword("");

        setMessage(
          "Account created successfully. Please sign in.",
        );

        return;
      }

      const result = await login(
        email,
        password,
      );

      saveSession(result.accessToken);

      onAuthenticated(result.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Authentication failed.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleGitHubLogin() {
    setError("");
    setMessage("");

    const popup = window.open(
      `${API_BASE_URL}/auth/github`,
      "github-login",
      "width=600,height=750",
    );

    if (!popup) {
      setError(
        "Popup blocked. Please allow popups and try again.",
      );

      return;
    }

    popupRef.current = popup;
    setOauthLoading(true);
  }

  function switchMode() {
    setMode(isRegister ? "login" : "register");

    setError("");
    setMessage("");
    setPassword("");
    setConfirmPassword("");
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 " +
    "bg-white px-3 py-3 text-gray-900 " +
    "outline-none focus:border-blue-500 " +
    "focus:ring-2 focus:ring-blue-100";

  const busy = loading || oauthLoading;

  return (
    <div className="flex min-h-screen flex-col bg-gray-100 text-gray-900">
      <header className="bg-blue-600 p-4 text-white">
        <h1 className="text-3xl font-semibold">
          Nutritional Insights
        </h1>
      </header>

      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
          <h2 className="text-center text-2xl font-bold">
            {isRegister
              ? "Create your account"
              : "Welcome back"}
          </h2>

          <p className="mb-6 mt-2 text-center text-sm text-gray-600">
            {isRegister
              ? "Register to explore nutritional insights."
              : "Sign in to access your dashboard."}
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {message && (
            <div
              role="status"
              className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-700"
            >
              {message}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            {isRegister && (
              <div>
                <label
                  htmlFor="username"
                  className="mb-1 block text-sm font-medium"
                >
                  Username
                </label>

                <input
                  id="username"
                  type="text"
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value)
                  }
                  className={inputClass}
                  placeholder="Your username"
                  minLength={2}
                  maxLength={50}
                  autoComplete="username"
                  required
                />
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1 block text-sm font-medium"
              >
                Email address
              </label>

              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) =>
                  setEmail(e.target.value)
                }
                className={inputClass}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1 block text-sm font-medium"
              >
                Password
              </label>

              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
                className={inputClass}
                placeholder="Enter your password"
                minLength={isRegister ? 8 : undefined}
                autoComplete={
                  isRegister
                    ? "new-password"
                    : "current-password"
                }
                required
              />
            </div>

            {isRegister && (
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="mb-1 block text-sm font-medium"
                >
                  Confirm password
                </label>

                <input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) =>
                    setConfirmPassword(
                      e.target.value,
                    )
                  }
                  className={inputClass}
                  autoComplete="new-password"
                  required
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-blue-600 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : isRegister
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-300" />

            <span className="text-sm text-gray-500">
              or continue with
            </span>

            <div className="h-px flex-1 bg-gray-300" />
          </div>

          <button
            type="button"
            onClick={handleGitHubLogin}
            disabled={busy}
            className="w-full rounded-lg bg-gray-900 py-3 font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {oauthLoading
              ? "Waiting for GitHub..."
              : "Continue with GitHub"}
          </button>

          <p className="mt-6 text-center text-sm text-gray-600">
            {isRegister
              ? "Already have an account?"
              : "Don't have an account?"}{" "}

            <button
              type="button"
              onClick={switchMode}
              disabled={busy}
              className="font-semibold text-blue-600 hover:underline"
            >
              {isRegister ? "Sign in" : "Register"}
            </button>
          </p>
        </div>
      </main>

      <footer className="bg-blue-600 p-4 text-center text-sm text-white">
        © 2026 Nutritional Insights
      </footer>
    </div>
  );
}
