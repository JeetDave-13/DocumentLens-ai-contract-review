import { apiRequest } from "./api";

export interface AuthUser {
  id: string;
  username: string;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AuthUser;
}

export interface Credentials {
  username: string;
  password: string;
}

export function signIn(credentials: Credentials): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: credentials,
    skipAuth: true,
  });
}

export function signUp(credentials: Credentials): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/signup", {
    method: "POST",
    body: credentials,
    skipAuth: true,
  });
}
