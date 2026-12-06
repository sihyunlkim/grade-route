"use client";
/**
 * One Google sign-in shared by the whole app (header chip, Drive upload).
 * The token stays in memory only: a reload signs out.
 */
import { useSyncExternalStore } from "react";
import { AccessToken, signIn, signOut } from "./auth";

let current: AccessToken | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The token, or null when signed out or expired (with a minute of slack). */
export function currentToken(): AccessToken | null {
  if (current && Date.now() > current.expiresAt - 60_000) current = null;
  return current;
}

export async function connectGoogle(): Promise<AccessToken> {
  current = await signIn();
  emit();
  return current;
}

export function disconnectGoogle(): void {
  if (current) signOut(current);
  current = null;
  emit();
}

export function useGoogleToken(): AccessToken | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
