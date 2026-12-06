/**
 * Browser-only Google sign-in with Google Identity Services' token model.
 * The access token lives in memory only and expires after about an hour;
 * there is no server and no client secret.
 */
import { SCOPES } from "./scopes";

const GIS_SRC = "https://accounts.google.com/gsi/client";

export interface AccessToken {
  token: string;
  expiresAt: number;
  scopes: string[];
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type: string; message?: string }) => void;
  }): { requestAccessToken(opts?: { prompt?: string }): void };
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } };
  }
}

let loading: Promise<void> | undefined;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("could not load Google sign-in"));
    document.head.appendChild(s);
  });
  return loading;
}

export function googleClientId(): string | null {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || null;
}

/** Opens Google's consent popup and resolves with a token that has every scope we asked for. */
export async function signIn(): Promise<AccessToken> {
  const clientId = googleClientId();
  if (!clientId) throw new Error("NEXT_PUBLIC_GOOGLE_CLIENT_ID is not set in .env.local");
  await loadGis();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(" "),
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error_description || r.error || "sign-in failed"));
          return;
        }
        const granted = (r.scope ?? "").split(" ");
        const missing = SCOPES.filter((s) => !granted.includes(s));
        if (missing.length > 0) {
          reject(new Error(`permission not granted: ${missing.map((m) => m.split("/").pop()).join(", ")}. Tick every box on Google's screen.`));
          return;
        }
        resolve({ token: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000, scopes: granted });
      },
      error_callback: (e) => reject(new Error(e.message || e.type)),
    });
    client.requestAccessToken();
  });
}

export function signOut(token: AccessToken): void {
  window.google?.accounts.oauth2.revoke(token.token);
}
