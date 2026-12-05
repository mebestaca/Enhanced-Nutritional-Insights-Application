
"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import Dashboard from "@/components/Dashboard";
import AuthForm from "@/components/AuthForm";

import {
  getSessionToken,
  getProfile,
  clearSession,
  type User,
} from "@/lib/auth";

export default function Page() {
  const [user, setUser] = useState<User | null>(
    null,
  );

  const [checkingSession, setCheckingSession] =
    useState(true);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      try {
        const token = getSessionToken();

        if (!token) return;

        const profile = await getProfile(token);

        if (!cancelled) {
          setUser(profile);
        }
      } catch {
        if (!cancelled) {
          clearSession();
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setCheckingSession(false);
        }
      }
    }

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthenticated = useCallback(
    (authenticatedUser: User) => {
      setUser(authenticatedUser);
    },
    [],
  );

  const handleLogout = useCallback(() => {
    clearSession();
    setUser(null);
  }, []);

  useEffect(() => {
    window.addEventListener(
      "nutrition:unauthorized",
      handleLogout,
    );

    return () => {
      window.removeEventListener(
        "nutrition:unauthorized",
        handleLogout,
      );
    };
  }, [handleLogout]);

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-100">
        <p className="text-lg font-medium text-gray-600">
          Checking your session...
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <AuthForm
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <Dashboard
      user={user}
      onLogout={handleLogout}
    />
  );
}
