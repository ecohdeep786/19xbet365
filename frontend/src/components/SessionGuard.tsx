import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clock3, ShieldCheck, Timer } from "lucide-react";
import { api } from "../lib/api";
import type { SessionStatus } from "../types";
import { useAuth } from "../state/AuthContext";
import { Button } from "./UI";

/**
 * Client-side gate for server-enforced responsible-play sessions.
 * The backend blocks wagers when a reality check is due or the session limit
 * is reached; this dialog explains why and lets the player confirm or leave.
 */
export function SessionGuard() {
  const { user, isStaff, logout } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    if (!user || isStaff) {
      setStatus(null);
      return;
    }
    try {
      const data = await api.sessionStatus();
      setStatus(data.session);
    } catch {
      // Unauthorized responses are handled globally by AuthContext.
    }
  }, [user, isStaff]);

  useEffect(() => {
    setStatus(null);
    if (!user || isStaff) return;
    void check();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [user, isStaff, check]);

  useEffect(() => {
    const onRealityCheck = () => { void check(); };
    window.addEventListener("19x:reality-check", onRealityCheck);
    return () => window.removeEventListener("19x:reality-check", onRealityCheck);
  }, [check]);

  if (!user || isStaff || !status) return null;
  const limitReached = status.sessionLimitReached;
  const realityDue = status.realityCheckDue && !limitReached;
  if (!limitReached && !realityDue) return null;

  const continuePlaying = async () => {
    setBusy(true);
    try {
      const data = await api.confirmRealityCheck();
      setStatus(data.session);
    } catch {
      await check();
    } finally {
      setBusy(false);
    }
  };

  const endSession = async () => {
    setBusy(true);
    try {
      await logout();
    } finally {
      setBusy(false);
      navigate("/");
    }
  };

  return (
    <div className="session-gate-backdrop">
      <div className="session-gate panel" role="dialog" aria-modal="true" aria-labelledby="session-gate-title">
        <span className="eyebrow"><ShieldCheck size={13} /> Responsible play</span>
        <h2 id="session-gate-title">{limitReached ? "Session limit reached" : "Time for a reality check"}</h2>
        <p>
          {limitReached
            ? `You set a ${status.sessionLimitMinutes}-minute session limit and it has been reached. Play is paused by the server. Sign in again when you are ready, or take a longer break.`
            : `You have been playing for ${status.elapsedMinutes} minute${status.elapsedMinutes === 1 ? "" : "s"}. Take a moment to review your time before continuing.`}
        </p>
        <div className="session-gate-stats">
          <div><span><Clock3 size={13} /> Session time</span><strong>{status.elapsedMinutes} min</strong></div>
          <div><span><Timer size={13} /> Reality check</span><strong>{status.realityCheckMinutes ? `Every ${status.realityCheckMinutes} min` : "Off"}</strong></div>
          <div><span>Session limit</span><strong>{status.sessionLimitMinutes ? `${status.sessionLimitMinutes} min` : "None"}</strong></div>
        </div>
        <div className="session-gate-actions">
          {!limitReached && <Button variant="primary" loading={busy} onClick={continuePlaying}>Continue playing</Button>}
          <Button variant={limitReached ? "primary" : "secondary"} loading={busy} onClick={endSession}>
            {limitReached ? "Sign in again" : "End session"}
          </Button>
        </div>
        <p className="session-gate-note">You can change session limits, reality checks, cool-offs and self-exclusion anytime in Responsible Gaming.</p>
      </div>
    </div>
  );
}
