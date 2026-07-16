// Autenticazione basata su Supabase Auth (email + password).
import { useState, useEffect, useCallback } from "react";
import { supabase } from "./supabase";
import type { Session } from "@supabase/supabase-js";

export interface AuthUser {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  profileImageUrl: string | null;
}

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** Login con email + password. Rilancia l'errore in caso di credenziali errate. */
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

function toAuthUser(session: Session | null): AuthUser | null {
  const u = session?.user;
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, string | undefined>;
  return {
    id: u.id,
    email: u.email ?? null,
    firstName: meta.first_name ?? meta.firstName ?? null,
    lastName: meta.last_name ?? meta.lastName ?? null,
    profileImageUrl: meta.avatar_url ?? meta.profileImageUrl ?? null,
  };
}

export function useAuth(): AuthState {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      setIsLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const logout = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  return {
    user: toAuthUser(session),
    isLoading,
    isAuthenticated: !!session,
    login,
    logout,
  };
}
