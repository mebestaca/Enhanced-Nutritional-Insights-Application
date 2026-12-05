
import { API_BASE_URL } from "./api";

export type User = {
  id: string;
  username: string;
  email: string;
  provider: "local" | "github";
  createdAt: string;
  avatarUrl?: string | null;
};

export type AuthResponse = {
  success: boolean;
  message: string;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: User;
};

export type RegisterResponse = {
  success: boolean;
  message: string;
  user: User;
};

const TOKEN_KEY = "nutrition_access_token";

export function saveSession(token: string) {
  sessionStorage.setItem(TOKEN_KEY, token);
}

export function getSessionToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  return sessionStorage.getItem(TOKEN_KEY);
}

export function clearSession() {
  sessionStorage.removeItem(TOKEN_KEY);
}

async function authRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error("API URL is not configured.");
  }

  const response = await fetch(
    `${API_BASE_URL}/${path}`,
    {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    },
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || `Request failed: ${response.status}`,
    );
  }

  return data as T;
}

export function register(
  username: string,
  email: string,
  password: string,
) {
  return authRequest<RegisterResponse>(
    "auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        username,
        email,
        password,
      }),
    },
  );
}

export function login(
  email: string,
  password: string,
) {
  return authRequest<AuthResponse>(
    "auth/login",
    {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
      }),
    },
  );
}

export async function getProfile(token: string) {
  const result = await authRequest<{
    success: boolean;
    user: User;
  }>("auth/me", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  return result.user;
}
