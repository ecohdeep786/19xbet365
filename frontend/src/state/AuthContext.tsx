import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { UserCredential } from "firebase/auth";
import type { Account } from "../types";
import { ApiError, api } from "../lib/api";
import {
  FIREBASE_SESSION_MARKER, firebaseActionSettings, firebaseErrorMessage, firebaseReady,
  getFirebaseAuth
} from "../lib/firebase";

export type LoginResult =
  | { user: Account; requiresTwoFactor?: false }
  | { requiresTwoFactor: true; challengeToken: string; message?: string };

interface AuthValue {
  user: Account | null;
  loading: boolean;
  isStaff: boolean;
  isMaster: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  pendingTwoFactor: boolean;
  verifyTwoFactor: (code: string) => Promise<Account>;
  cancelTwoFactor: () => Promise<void>;
  register: (payload: { email: string; password: string; displayName: string; referralCode?: string; marketingOptIn?: boolean }) => Promise<Account>;
  requestPasswordReset: (email: string) => Promise<{ mode: "firebase" | "legacy"; message: string }>;
  sendVerificationEmail: () => Promise<void>;
  refreshEmailVerification: () => Promise<Account>;
  logout: () => Promise<void>;
  updateUser: (patch: Partial<Account>) => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

// QA domains always use the local identity store. The production server
// disables legacy registration, so this path cannot create accounts on a live
// deployment; it only keeps automated QA accounts working during verification.
const QA_EMAIL = /@(19xbet365\.test|example\.com)$/i;
const AUTH_CHANNEL = "19x-auth";
const AUTH_EVENT_KEY = "19x-auth-event";

type AuthEventType = "login" | "logout" | "changed";

function emitAuthEvent(type: AuthEventType) {
  const payload = { type, at: Date.now() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(AUTH_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch { /* BroadcastChannel unavailable */ }
  try {
    window.localStorage.setItem(AUTH_EVENT_KEY, JSON.stringify(payload));
  } catch { /* storage unavailable */ }
}

function clearFirebaseMarker() {
  try { window.localStorage.removeItem(FIREBASE_SESSION_MARKER); } catch { /* ignore */ }
}

function firebaseCredentialMiss(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
  return ["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password"].includes(code);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<{ challengeToken: string; firebase: boolean } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api.me();
      setUser(data.user);
    } catch (error) {
      // A revoked or replaced session must clear the stale tab state instead
      // of keeping an account that the server no longer recognizes.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setUser(null);
        clearFirebaseMarker();
      }
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.me();
        if (data.user) {
          setUser(data.user);
        } else if (window.localStorage.getItem(FIREBASE_SESSION_MARKER) === "1") {
          const auth = await getFirebaseAuth();
          if (auth) await auth.authStateReady();
          if (auth?.currentUser) {
            try {
              const token = await auth.currentUser.getIdToken();
              const secured = await api.firebaseLogin(token);
              if (secured.requiresTwoFactor) window.localStorage.removeItem(FIREBASE_SESSION_MARKER);
              else if (secured.user) setUser(secured.user);
            } catch (error) {
              if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
                window.localStorage.removeItem(FIREBASE_SESSION_MARKER);
              }
            }
          } else {
            window.localStorage.removeItem(FIREBASE_SESSION_MARKER);
          }
        }
      } catch {
        // The app renders its connection error state; no local account is invented.
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      clearFirebaseMarker();
    };
    window.addEventListener("19x:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("19x:unauthorized", handleUnauthorized);
  }, []);

  // Keep every open tab in sync when the shared session cookie is replaced by
  // a sign-in or sign-out in another tab, and reconcile on focus/visibility.
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    const applyEvent = (type: string) => {
      if (type === "logout") {
        setUser(null);
        clearFirebaseMarker();
      } else if (type === "login" || type === "changed") {
        void refresh();
      }
    };
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(AUTH_CHANNEL);
      channel.onmessage = (event) => applyEvent(String((event.data as { type?: string } | null)?.type || ""));
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== AUTH_EVENT_KEY || !event.newValue) return;
      try { applyEvent(String((JSON.parse(event.newValue) as { type?: string })?.type || "")); } catch { /* ignore malformed event */ }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onFocus = () => { void refresh(); };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      channel?.close();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    const normalized = email.trim().toLowerCase();
    const useFirebase = firebaseReady && normalized.includes("@") && !QA_EMAIL.test(normalized);

    if (useFirebase) {
      // 1. Local password accounts (staff) sign in directly and continue to
      //    work even if the external identity service is unreachable.
      try {
        const data = await api.login(email, password);
        if (data.requiresTwoFactor && data.challengeToken) {
          setPending({ challengeToken: data.challengeToken, firebase: false });
          return { requiresTwoFactor: true, challengeToken: data.challengeToken, message: data.message };
        }
        if (data.user) {
          setUser(data.user);
          emitAuthEvent("login");
          return { user: data.user };
        }
        // `requiresFirebase: true` is the normal hand-off for a player identity.
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "invalid_credentials") {
          throw error;
        }
        // No local password matched; an existing Firebase identity can still sign in below.
      }

      // 2. Firebase identities (all normal player accounts) use secure sign-in.
      try {
        const auth = await getFirebaseAuth();
        if (auth) {
          const { signInWithEmailAndPassword } = await import("firebase/auth");
          const credential = await signInWithEmailAndPassword(auth, normalized, password);
          const data = await api.firebaseLogin(await credential.user.getIdToken());
          if (data.requiresTwoFactor && data.challengeToken) {
            setPending({ challengeToken: data.challengeToken, firebase: true });
            return { requiresTwoFactor: true, challengeToken: data.challengeToken, message: data.message };
          }
          if (!data.user) throw new Error("Secure sign-in did not return an account.");
          window.localStorage.setItem(FIREBASE_SESSION_MARKER, "1");
          setUser(data.user);
          emitAuthEvent("login");
          return { user: data.user };
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (firebaseCredentialMiss(error)) throw new Error("Email or password is incorrect.");
        throw new Error(firebaseErrorMessage(error));
      }
      throw new Error("Email or password is incorrect.");
    }

    // QA/test domains use the local identity store.
    const data = await api.login(email, password);
    if (data.requiresTwoFactor && data.challengeToken) {
      setPending({ challengeToken: data.challengeToken, firebase: false });
      return { requiresTwoFactor: true, challengeToken: data.challengeToken, message: data.message };
    }
    if (!data.user) throw new Error("This account uses secure email sign-in.");
    setUser(data.user);
    emitAuthEvent("login");
    return { user: data.user };
  }, []);

  const verifyTwoFactor = useCallback(async (code: string) => {
    if (!pending) throw new Error("Sign in again to request a new verification code.");
    const data = await api.verifyTwoFactor(pending.challengeToken, code);
    if (pending.firebase) window.localStorage.setItem(FIREBASE_SESSION_MARKER, "1");
    setPending(null);
    setUser(data.user);
    emitAuthEvent("login");
    return data.user;
  }, [pending]);

  const cancelTwoFactor = useCallback(async () => {
    if (pending?.firebase) {
      const auth = await getFirebaseAuth();
      if (auth?.currentUser) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth).catch(() => {});
      }
    }
    clearFirebaseMarker();
    setPending(null);
  }, [pending]);

  const register = useCallback(async (payload: {
    email: string; password: string; displayName: string; referralCode?: string; marketingOptIn?: boolean;
  }) => {
    const normalized = payload.email.trim().toLowerCase();
    if (firebaseReady && normalized.includes("@") && !QA_EMAIL.test(normalized)) {
      let credential: UserCredential | undefined;
      const auth = await getFirebaseAuth();
      try {
        if (auth) {
          const { createUserWithEmailAndPassword } = await import("firebase/auth");
          credential = await createUserWithEmailAndPassword(auth, normalized, payload.password);
        }
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : "";
        if (code === "auth/email-already-in-use" && auth) {
          throw new Error("An account with this email already exists. Sign in instead.");
        }
        throw new Error(firebaseErrorMessage(error));
      }
      if (credential) {
        const { sendEmailVerification, updateProfile } = await import("firebase/auth");
        await updateProfile(credential.user, { displayName: payload.displayName }).catch(() => {});
        await sendEmailVerification(credential.user, firebaseActionSettings()).catch(() => {});
        const data = await api.firebaseLogin(await credential.user.getIdToken(), {
          displayName: payload.displayName,
          referralCode: payload.referralCode,
          marketingOptIn: payload.marketingOptIn
        });
        if (!data.user) throw new Error("Secure registration did not return an account. Sign in to continue.");
        window.localStorage.setItem(FIREBASE_SESSION_MARKER, "1");
        setUser(data.user);
        emitAuthEvent("login");
        return data.user;
      }
    }

    const data = await api.register(payload);
    setUser(data.user);
    emitAuthEvent("login");
    return data.user;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const normalized = email.trim().toLowerCase();
    if (firebaseReady && normalized.includes("@") && !QA_EMAIL.test(normalized)) {
      try {
        const auth = await getFirebaseAuth();
        if (auth) {
          const { sendPasswordResetEmail } = await import("firebase/auth");
          await sendPasswordResetEmail(auth, normalized, { url: firebaseActionSettings().url });
          return { mode: "firebase" as const, message: "If that email is registered, a secure reset link is on its way." };
        }
      } catch (error) {
        if (!firebaseCredentialMiss(error)) throw new Error(firebaseErrorMessage(error));
      }
    }
    await api.forgotPassword(normalized);
    return { mode: "legacy" as const, message: "If that email is registered, support will assist with the reset." };
  }, []);

  const sendVerificationEmail = useCallback(async () => {
    const auth = await getFirebaseAuth();
    if (!auth?.currentUser) throw new Error("Sign in with a verified secure identity to resend the email.");
    const { sendEmailVerification } = await import("firebase/auth");
    try {
      await sendEmailVerification(auth.currentUser, firebaseActionSettings());
    } catch (error) {
      throw new Error(firebaseErrorMessage(error));
    }
  }, []);

  const refreshEmailVerification = useCallback(async () => {
    const auth = await getFirebaseAuth();
    if (!auth?.currentUser) throw new Error("Sign in with a verified secure identity first.");
    await auth.currentUser.reload();
    if (!auth.currentUser.emailVerified) {
      throw new Error("Your email is not verified yet. Open the link we sent, then try again.");
    }
    const data = await api.firebaseLogin(await auth.currentUser.getIdToken(true));
    if (data.requiresTwoFactor && data.challengeToken) {
      setPending({ challengeToken: data.challengeToken, firebase: true });
      throw new Error("Two-factor verification is required. Sign in again with your authenticator code.");
    }
    if (!data.user) throw new Error("Secure sign-in did not return an account.");
    window.localStorage.setItem(FIREBASE_SESSION_MARKER, "1");
    setUser(data.user);
    emitAuthEvent("login");
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    if (window.localStorage.getItem(FIREBASE_SESSION_MARKER) === "1") {
      const auth = await getFirebaseAuth();
      if (auth?.currentUser) {
        const { signOut } = await import("firebase/auth");
        await signOut(auth).catch(() => {});
      }
      window.localStorage.removeItem(FIREBASE_SESSION_MARKER);
    }
    try { await api.logout(); } catch { /* the local session is cleared either way */ }
    setUser(null);
    emitAuthEvent("logout");
  }, []);

  const updateUser = useCallback((patch: Partial<Account>) => {
    setUser((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const value = useMemo<AuthValue>(() => ({
    user, loading,
    isStaff: !!user && ["master_admin", "admin", "sub_admin", "agent"].includes(user.role),
    isMaster: user?.role === "master_admin",
    login, pendingTwoFactor: pending !== null, verifyTwoFactor, cancelTwoFactor,
    register, requestPasswordReset, sendVerificationEmail, refreshEmailVerification,
    logout, updateUser, refresh
  }), [
    user, loading, login, pending, verifyTwoFactor, cancelTwoFactor, register, requestPasswordReset,
    sendVerificationEmail, refreshEmailVerification, logout, updateUser, refresh
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
