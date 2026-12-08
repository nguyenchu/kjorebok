import AsyncStorage from "@react-native-async-storage/async-storage";

const DEFAULT_API_URL = "https://kjorebok.nguyenchu.com/api";
const LOCAL_API_URL = "http://localhost:3020";

function resolveBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  return process.env.NODE_ENV === "production" ? DEFAULT_API_URL : LOCAL_API_URL;
}

const BASE_URL = resolveBaseUrl();

export function getApiBaseUrl(): string {
  return BASE_URL;
}

/** An error response from the API, with the status and code the message came with. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The API says the action needs Pro (HTTP 402, code PRO_REQUIRED). */
export function isProRequiredError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 402;
}

let unauthorizedHandler: (() => void | Promise<void>) | null = null;

function formatApiError(error: unknown, fallback: string): string {
  if (typeof error === "string") return error;
  if (!error || typeof error !== "object") return fallback;

  if ("message" in error && typeof error.message === "string") {
    return error.message;
  }

  if ("fieldErrors" in error && error.fieldErrors && typeof error.fieldErrors === "object") {
    const messages = Object.values(error.fieldErrors)
      .flat()
      .filter((message): message is string => typeof message === "string");

    if (messages.length > 0) return messages.join(" ");
  }

  if ("formErrors" in error && Array.isArray(error.formErrors)) {
    const messages = error.formErrors.filter((message): message is string => typeof message === "string");
    if (messages.length > 0) return messages.join(" ");
  }

  return fallback;
}

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem("token");
}

export async function setToken(token: string): Promise<void> {
  await AsyncStorage.setItem("token", token);
}

export async function clearToken(): Promise<void> {
  await AsyncStorage.removeItem("token");
}

export function setUnauthorizedHandler(
  handler: (() => void | Promise<void>) | null
): void {
  unauthorizedHandler = handler;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const url = `${BASE_URL}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        // Only declare JSON when a body is actually sent: Fastify rejects a
        // bodyless request that claims application/json with a 400
        // (FST_ERR_CTP_EMPTY_JSON_BODY), which broke every DELETE.
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown network error";
    throw new Error(`Network request failed for ${url}: ${message}`);
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 401 && token && unauthorizedHandler) {
      await unauthorizedHandler();
    }
    throw new ApiError(formatApiError(err.error, `HTTP ${res.status}`), res.status, err.code);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
