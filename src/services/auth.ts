import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiError, apiRequest } from "@/src/lib/api";
import { publishSessionEvent } from "@/src/lib/session-events";
import { sessionStorage } from "@/src/lib/session-storage";
import { getResponseExpiry, getSessionTiming } from "@/src/lib/session-expiry";

const SESSION_KEY = "ymeal.session";
const LEGACY_SESSION_KEY = "@ymeal/session";
const COOKIE_SESSION_TOKEN = "__cookie_session__";
let legacyCleanup: Promise<void> | null = null;

function removeLegacySession() {
  if (!legacyCleanup) {
    legacyCleanup = AsyncStorage.removeItem(LEGACY_SESSION_KEY).catch((error) => {
      legacyCleanup = null;
      throw error;
    });
  }
  return legacyCleanup;
}

export type AuthCredentials = {
  email: string;
  password: string;
};

export type RegisterPayload = AuthCredentials & {
  firstname: string;
  lastname: string;
  pseudo?: string;
};

export type UserProfile = {
  id?: number | string;
  email?: string;
  [key: string]: unknown;
};

export type AuthSession = {
  token: string;
  user?: UserProfile | null;
  csrfToken?: string;
  issuedAt?: number;
  expiresAt?: number;
};

export type UpdateUserPayload = {
  firstname: string;
  lastname: string;
  email: string;
  pseudo?: string;
};

function getTokenFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;

  const data = payload as Record<string, unknown>;
  const nestedData =
    data.data && typeof data.data === "object"
      ? (data.data as Record<string, unknown>)
      : null;

  const candidates = [
    data.token,
    data.access_token,
    data.accessToken,
    data.jwt,
    nestedData?.token,
    nestedData?.access_token,
    nestedData?.accessToken,
    nestedData?.jwt,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  return null;
}

function getUserFromPayload(payload: unknown): UserProfile | null {
  if (!payload || typeof payload !== "object") return null;

  const data = payload as Record<string, unknown>;
  const nestedData =
    data.data && typeof data.data === "object"
      ? (data.data as Record<string, unknown>)
      : null;

  const candidates = [data.user, nestedData?.user, nestedData, data];

  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object") {
      const maybeUser = candidate as Record<string, unknown>;
      if ("email" in maybeUser || "id" in maybeUser) {
        return maybeUser as UserProfile;
      }
    }
  }

  return null;
}

export function resolveUserId(
  user: UserProfile | null | undefined,
): string | number | null {
  if (!user || typeof user !== "object") return null;

  const candidates = [
    user.id,
    user.userId,
    user.user_id,
    user.idUser,
    user.id_user,
    user.userid,
    user.uid,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" || typeof candidate === "number") {
      const normalized = String(candidate).trim();
      if (normalized.length > 0) return candidate;
    }
  }

  return null;
}

function extractSession(payload: unknown): AuthSession | null {
  const token = getTokenFromPayload(payload);
  if (!token) return null;
  const receivedAt = Date.now();

  return {
    token,
    user: getUserFromPayload(payload),
    ...getSessionTiming(token, receivedAt, getResponseExpiry(payload, receivedAt)),
  };
}

function extractCsrfToken(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;

  const data = payload as Record<string, unknown>;
  const nestedData =
    data.data && typeof data.data === "object"
      ? (data.data as Record<string, unknown>)
      : null;

  const candidates = [
    data.csrfToken,
    data.csrf_token,
    data.token,
    nestedData?.csrfToken,
    nestedData?.csrf_token,
    nestedData?.token,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  return null;
}

export async function getCsrfToken(): Promise<string> {
  const payload = await apiRequest<unknown>("/admin/security/csrf-token", {
    method: "GET",
    credentials: "include",
  });

  const token = extractCsrfToken(payload);
  if (!token) {
    console.error("[CSRF] Token extraction failed from payload:", payload);
    throw new Error("Jeton CSRF introuvable. Reessaye dans quelques instants.");
  }

  return token;
}

export async function loginRequest(
  credentials: AuthCredentials,
): Promise<AuthSession> {
  const payload = await apiRequest<unknown>("/admin/auth/login", {
    method: "POST",
    credentials: "include",
    body: credentials,
  });

  const session = extractSession(payload);
  if (session) return session;

  return {
    token: COOKIE_SESSION_TOKEN,
    user: getUserFromPayload(payload),
    ...getSessionTiming(COOKIE_SESSION_TOKEN, Date.now(), getResponseExpiry(payload, Date.now())),
  };
}

export async function registerRequest(
  credentials: RegisterPayload,
): Promise<AuthSession | null> {
  const registerBody = {
    firstname: credentials.firstname,
    lastname: credentials.lastname,
    email: credentials.email,
    password: credentials.password,
  };

  const payload = await apiRequest<unknown>("/admin/auth/register", {
    method: "POST",
    credentials: "include",
    body: registerBody,
  });

  const session = extractSession(payload);
  if (!session) return null;

  return session;
}

export async function saveSession(session: AuthSession): Promise<void> {
  const stored = { ...session, ...getSessionTiming(session.token, session.issuedAt ?? Date.now(), session.expiresAt) };
  if (!Number.isFinite(stored.expiresAt) || stored.expiresAt <= Date.now()) {
    throw new Error('Cette session a expiré. Reconnecte-toi.');
  }
  await removeLegacySession();
  await sessionStorage.setItem(SESSION_KEY, JSON.stringify(stored));
  publishSessionEvent({ type: 'updated', session: stored });
}

export async function getSession(): Promise<AuthSession | null> {
  await removeLegacySession();
  const raw = await sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as AuthSession;
    if (
      !parsed ||
      typeof parsed.token !== "string" ||
      parsed.token.trim().length === 0 ||
      typeof parsed.issuedAt !== 'number' || !Number.isFinite(parsed.issuedAt) ||
      typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)
    ) {
      await clearSession();
      return null;
    }
    const timing = getSessionTiming(parsed.token, parsed.issuedAt, parsed.expiresAt);
    if (timing.expiresAt <= Date.now()) {
      await clearSession();
      return null;
    }
    return { ...parsed, ...timing };
  } catch {
    await clearSession();
    return null;
  }
}

export async function clearSession(): Promise<void> {
  try {
    await removeLegacySession();
    await sessionStorage.removeItem(SESSION_KEY);
  } finally {
    publishSessionEvent({ type: 'updated', session: null });
  }
}

/** A stored token (including a cookie-session marker) is not proof of a live session. */
export async function verifyStoredSession(): Promise<AuthSession | null> {
  const session = await getSession();
  if (!session) return null;
  try {
    // This existing authenticated GET is also used to load profile preferences.
    await apiRequest('/admin/user/preferences/person-count', {
      token: session.token === COOKIE_SESSION_TOKEN ? undefined : session.token,
      credentials: 'include',
    });
    const current = await getSession();
    return current?.token === session.token ? current : null;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    // An old request must not erase a new login that completed in the meantime.
    const current = await getSession();
    if (current?.token === session.token) await clearSession();
    return null;
  }
}

export async function updateUserRequest(
  userId: string | number,
  payload: UpdateUserPayload,
  options?: {
    onDebug?: (message: string) => void;
  },
): Promise<void> {
  const session = await getSession();
  if (!session?.token) {
    console.error("[UPDATE_USER] No session token found");
    throw new Error(
      "Session utilisateur introuvable. Reconnecte-toi puis reessaie.",
    );
  }

  const normalizedUserId = String(userId).trim();
  if (!normalizedUserId) {
    console.error("[UPDATE_USER] Invalid user ID");
    throw new Error("Identifiant utilisateur manquant.");
  }

  let csrfToken: string;
  try {
    csrfToken = await getCsrfToken();
  } catch (csrfError) {
    const csrfErrorMsg =
      csrfError instanceof Error ? csrfError.message : String(csrfError);
    console.error("[UPDATE_USER] CSRF fetch error:", csrfErrorMsg);
    throw csrfError;
  }

  try {
    await apiRequest(`/admin/user/${normalizedUserId}/edit`, {
      method: "PATCH",
      token: session.token === COOKIE_SESSION_TOKEN ? undefined : session.token,
      credentials: "include",
      headers: {
        "X-CSRF-TOKEN": csrfToken,
      },
      body: {
        firstname: payload.firstname,
        lastname: payload.lastname,
        email: payload.email,
        pseudo: (payload as any).pseudo,
      },
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[UPDATE_USER] PATCH error:", errorMessage);
    if (error instanceof ApiError) {
      console.error("[UPDATE_USER] ApiError details:", {
        status: error.status,
        details: error.details,
      });
      throw error;
    }

    throw new Error(errorMessage);
  }
}

/* ===================== MOT DE PASSE OUBLIÉ ===================== */

/**
 * Demande d'e-mail de réinitialisation.
 * Le backend fourni n'expose pas de route connue : on essaie les routes
 * habituelles (dont celle de SymfonyCasts ResetPasswordBundle). Si aucune
 * n'existe, une erreur explicite est levée pour l'afficher à l'utilisateur.
 */
const RESET_ROUTES = [
  "/admin/auth/forgot-password",
  "/admin/auth/reset-password/request",
  "/admin/reset-password",
  "/reset-password",
];

export class PasswordResetUnavailableError extends Error {
  constructor() {
    super("La réinitialisation par e-mail n'est pas encore disponible.");
    this.name = "PasswordResetUnavailableError";
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  let csrf: string | undefined;
  try {
    csrf = await getCsrfToken();
  } catch {
    csrf = undefined;
  }
  for (const path of RESET_ROUTES) {
    try {
      await apiRequest(path, {
        method: "POST",
        credentials: "include",
        headers: csrf ? { "X-CSRF-TOKEN": csrf } : {},
        body: { email: email.trim() },
      });
      return;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 405)) continue;
      throw error;
    }
  }
  throw new PasswordResetUnavailableError();
}
