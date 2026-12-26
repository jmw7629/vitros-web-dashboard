import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../convex/_generated/api";
import { isPageIdle, isSignInDue, recordSignIn } from "../lib/dailySignIn";

type Role = "superuser" | "engineer" | "viewer" | null;
type AuthenticatedRole = Exclude<Role, null>;

function normalizeServerRole(role: unknown): AuthenticatedRole {
  if (role === "superuser" || role === "engineer" || role === "viewer") {
    return role;
  }
  // Unknown, stale, or corrupt stored roles must never unlock UI affordances.
  // Server capabilities remain the security authority; the browser fails closed
  // to the least-privileged authenticated presentation role.
  return "viewer";
}

interface RoleContextType {
  role: Role;
  setRole: (role: Role) => void;
  activeTab: "inventory" | "rem";
  setActiveTab: (tab: "inventory" | "rem") => void;
}

const RoleContext = createContext<RoleContextType>({
  role: null,
  setRole: () => {},
  activeTab: "inventory",
  setActiveTab: () => {},
});

export function RoleProvider({ children }: { children: ReactNode }) {
  const user = useQuery(api.auth.currentUser);
  const { signOut } = useAuthActions();
  const [activeTab, setActiveTab] = useState<"inventory" | "rem">(() => {
    const saved = localStorage.getItem("vitros-tab");
    return saved === "rem" ? "rem" : "inventory";
  });

  // Until today's sign-in completes, the sign-in screen is shown even if yesterday's session is still valid.
  const [signInDue, setSignInDue] = useState(() => isSignInDue());
  const staleSessionChecked = useRef(!signInDue);
  const signedIn = Boolean(user);

  useEffect(() => {
    // Ends the session left from an earlier day, once. A session that appears later is today's sign-in.
    if (user === undefined || staleSessionChecked.current) return;
    staleSessionChecked.current = true;
    if (user) void signOut().catch(() => undefined);
  }, [user, signOut]);

  useEffect(() => {
    if (!signedIn || signInDue) return;
    const startNewDay = () => {
      // Work in progress is never interrupted; the next check tries again.
      if (document.hidden || !isSignInDue() || !isPageIdle()) return;
      setSignInDue(true);
      void signOut().catch(() => undefined);
    };
    const timer = window.setInterval(startNewDay, 60_000);
    document.addEventListener("visibilitychange", startNewDay);
    window.addEventListener("focus", startNewDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", startNewDay);
      window.removeEventListener("focus", startNewDay);
    };
  }, [signedIn, signInDue, signOut]);

  // The server-authenticated Convex user is the only role authority. A browser
  // localStorage value can no longer elevate the UI or grant a server capability.
  const effectiveRole: Role = user === undefined || signInDue
    ? null
    : user === null
      ? null
      : normalizeServerRole(user.role);

  const handleSetRole = (r: Role) => {
    if (r === null) {
      localStorage.removeItem("vitros-role");
      localStorage.removeItem("vitros-tab");
      void signOut().catch(() => undefined);
      return;
    }
    recordSignIn();
    setSignInDue(false);
    // Presentation hint only; effectiveRole above never reads this value.
    localStorage.setItem("vitros-role", r);
  };

  const handleSetTab = (t: "inventory" | "rem") => {
    setActiveTab(t);
    localStorage.setItem("vitros-tab", t);
  };

  return (
    <RoleContext.Provider value={{ role: effectiveRole, setRole: handleSetRole, activeTab, setActiveTab: handleSetTab }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  return useContext(RoleContext);
}
