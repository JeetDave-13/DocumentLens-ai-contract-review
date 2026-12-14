const ACCESS_TOKEN_STORAGE = "doclens_access_token";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
export const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB || 10);

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredAccessToken(): string {
  return sessionStorage.getItem(ACCESS_TOKEN_STORAGE) || "";
}

export function setStoredAccessToken(token: string): void {
  sessionStorage.setItem(ACCESS_TOKEN_STORAGE, token);
}

export function clearStoredAccessToken(): void {
  sessionStorage.removeItem(ACCESS_TOKEN_STORAGE);
}

function buildHeaders(includeJson: boolean): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  const accessToken = getStoredAccessToken();
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

function handleUnauthorized(): void {
  clearStoredAccessToken();
  if (window.location.pathname !== "/signin") {
    window.location.assign("/signin");
  }
}

function getErrorMessage(payload: Record<string, unknown> | null, status: number): string {
  const detail = payload?.detail;
  if (typeof detail === "string" && detail) {
    return detail;
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const error = item as Record<string, unknown>;
        if (typeof error.msg !== "string") return "";
        const location = Array.isArray(error.loc) ? error.loc[error.loc.length - 1] : "";
        return typeof location === "string" ? `${location}: ${error.msg}` : error.msg;
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join("; ");
  }
  return `Request failed with status ${status}`;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    timeoutMs?: number;
    skipAuth?: boolean;
  } = {}
): Promise<T> {
  const { method = "GET", body, timeoutMs = 60000, skipAuth = false } = options;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = buildHeaders(body !== undefined);
    if (skipAuth) {
      delete headers.Authorization;
    }
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: Record<string, unknown> | null = null;
    if (text) {
      try {
        payload = JSON.parse(text) as Record<string, unknown>;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      if (response.status === 401) {
        handleUnauthorized();
      }
      throw new ApiError(response.status, getErrorMessage(payload, response.status));
    }

    return (payload as T) ?? ({} as T);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(408, "The request timed out. The backend may still be processing.");
    }
    throw new ApiError(0, "Unable to reach the DocLens backend. Verify the server is running.");
  } finally {
    window.clearTimeout(timer);
  }
}

export function uploadWithProgress<T>(
  path: string,
  file: File,
  onProgress?: (percent: number) => void,
  timeoutMs = 120000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE_URL}${path}`);
    xhr.timeout = timeoutMs;

    const accessToken = getStoredAccessToken();
    if (accessToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      let payload: Record<string, unknown> | null = null;
      try {
        payload = xhr.responseText ? (JSON.parse(xhr.responseText) as Record<string, unknown>) : null;
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((payload as T) ?? ({} as T));
      } else {
        if (xhr.status === 401) {
          handleUnauthorized();
        }
        reject(new ApiError(xhr.status, getErrorMessage(payload, xhr.status)));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, "Network error while uploading the contract."));
    };

    xhr.ontimeout = () => {
      reject(new ApiError(408, "Upload timed out while waiting for the backend."));
    };

    const formData = new FormData();
    formData.append("file", file);
    xhr.send(formData);
  });
}
