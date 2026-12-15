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

export async function postEventStream(
  path: string,
  body: unknown,
  onEvent: (event: string, data: Record<string, unknown>) => void,
  timeoutMs = 120000
): Promise<void> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  const dispatch = (block: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    try {
      const data: unknown = JSON.parse(dataLines.join("\n"));
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("The streaming response data was not an object");
      }
      onEvent(eventName, data as Record<string, unknown>);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "The backend returned an invalid streaming response.");
    }
  };

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: buildHeaders(true),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text();
      let payload: Record<string, unknown> | null = null;
      try {
        payload = text ? JSON.parse(text) as Record<string, unknown> : null;
      } catch {
        payload = null;
      }
      if (response.status === 401) handleUnauthorized();
      throw new ApiError(response.status, getErrorMessage(payload, response.status));
    }
    if (!response.body) {
      throw new ApiError(502, "The backend did not provide a streaming response.");
    }

    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        dispatch(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
    if (buffer.trim()) dispatch(buffer);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError(408, "The question stream timed out while waiting for the backend.");
    }
    throw new ApiError(0, "Unable to reach the DocLens backend. Verify the server is running.");
  } finally {
    if (reader) reader.releaseLock();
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
      const payload = (() => {
        try {
          return xhr.responseText
            ? JSON.parse(xhr.responseText) as Record<string, unknown>
            : null;
        } catch {
          return null;
        }
      })();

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
