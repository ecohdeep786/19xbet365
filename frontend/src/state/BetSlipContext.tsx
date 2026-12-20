import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Match, MatchSelectionCode } from "../types";
import { api } from "../lib/api";
import { isMatchSelectionCode, selectionDisplayName, SELECTION_MARKET } from "../lib/markets";
import { round2 } from "./betUtils";
import { useAuth } from "./AuthContext";
import { useToast } from "./ToastContext";
import { vc } from "../lib/format";

export type BetMode = "single" | "acca" | "singles" | "system";

export interface SlipSelection {
  matchId: string;
  selection: MatchSelectionCode;
  odds: number;
  matchLabel: string;
  league: string;
  sport: string;
  startTime: string;
  selectionName?: string;
  marketLabel?: string;
}

export interface ToggleMeta {
  label?: string;
  marketLabel?: string;
  selectionName?: string;
}

interface SavedSlip {
  selections: SlipSelection[];
  stake: number;
  betMode?: BetMode;
  systemSize?: number;
}

const SLIP_STORAGE_KEY = "19x:bet-slip";

function readSavedSlip(): SavedSlip | null {
  try {
    const raw = window.localStorage.getItem(SLIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const { selections, stake, betMode, systemSize } = parsed as { selections?: unknown; stake?: unknown; betMode?: unknown; systemSize?: unknown };
    if (!Array.isArray(selections) || !selections.length) return null;
    const valid = selections.filter((item): item is SlipSelection =>
      Boolean(item) && typeof item === "object" &&
      typeof (item as SlipSelection).matchId === "string" &&
      isMatchSelectionCode((item as SlipSelection).selection) &&
      typeof (item as SlipSelection).odds === "number" && Number.isFinite((item as SlipSelection).odds)
    ).map((item) => ({
      ...item,
      selectionName: item.selectionName || selectionDisplayName(item.selection, item.matchLabel),
      marketLabel: item.marketLabel || SELECTION_MARKET[item.selection]
    }));
    if (!valid.length) return null;
    const savedStake = typeof stake === "number" && Number.isFinite(stake) ? stake : 100;
    const mode = ["acca", "singles", "system"].includes(String(betMode)) ? betMode as BetMode : undefined;
    return {
      selections: valid,
      stake: Math.max(0, Math.min(5000, savedStake)),
      betMode: mode,
      systemSize: typeof systemSize === "number" && Number.isInteger(systemSize) ? systemSize : undefined
    };
  } catch {
    return null;
  }
}

function saveSlip(slip: SavedSlip) {
  try {
    window.localStorage.setItem(SLIP_STORAGE_KEY, JSON.stringify(slip));
  } catch {
    // localStorage unavailable — skip persistence silently
  }
}

function combinations<T>(items: T[], size: number): T[][] {
  const output: T[][] = [];
  const walk = (start: number, chosen: T[]) => {
    if (chosen.length === size) {
      output.push([...chosen]);
      return;
    }
    for (let index = start; index <= items.length - (size - chosen.length); index += 1) {
      chosen.push(items[index]);
      walk(index + 1, chosen);
      chosen.pop();
    }
  };
  walk(0, []);
  return output;
}

function chooseCount(n: number, k: number) {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let index = 1; index <= Math.min(k, n - k); index += 1) {
    result = (result * (n - index + 1)) / index;
  }
  return Math.round(result);
}

interface BetSlipValue {
  selections: SlipSelection[];
  stake: number;
  setStake: (value: number) => void;
  mode: BetMode;
  betMode: BetMode;
  setMode: (mode: BetMode) => void;
  setBetMode: (mode: BetMode) => void;
  systemSize: number;
  setSystemSize: (value: number) => void;
  betCount: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  toggleSelection: (match: Match, selection: MatchSelectionCode, odds: number, meta?: ToggleMeta) => void;
  removeSelection: (matchId: string) => void;
  clear: () => void;
  totalOdds: number;
  totalStake: number;
  potentialReturn: number;
  placeBet: () => Promise<boolean>;
  busy: boolean;
}

const BetSlipContext = createContext<BetSlipValue | null>(null);

export function BetSlipProvider({ children }: { children: ReactNode }) {
  const { user, updateUser } = useAuth();
  const { push } = useToast();
  const [selections, setSelections] = useState<SlipSelection[]>([]);
  const [stake, setStakeState] = useState(100);
  const [betModeState, setBetModeState] = useState<Exclude<BetMode, "single">>("acca");
  const [systemSizeState, setSystemSizeState] = useState(2);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const setStake = useCallback((value: number) => {
    setStakeState(Math.max(0, Math.min(5000, Number.isFinite(value) ? value : 0)));
  }, []);

  const [restored, setRestored] = useState(false);

  useEffect(() => {
    const saved = readSavedSlip();
    if (saved) {
      setSelections(saved.selections);
      setStakeState(saved.stake);
      if (saved.betMode && saved.betMode !== "single") setBetModeState(saved.betMode);
      if (saved.systemSize) setSystemSizeState(saved.systemSize);
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!restored) return;
    saveSlip({ selections, stake, betMode: betModeState, systemSize: systemSizeState });
  }, [restored, selections, stake, betModeState, systemSizeState]);

  const toggleSelection = useCallback((match: Match, selection: MatchSelectionCode, odds: number, meta?: ToggleMeta) => {
    setSelections((current) => {
      const existing = current.find((item) => item.matchId === match.id);
      if (existing && existing.selection === selection) {
        return current.filter((item) => item.matchId !== match.id);
      }
      const matchLabel = `${match.homeTeam} vs ${match.awayTeam}`;
      const next: SlipSelection = {
        matchId: match.id,
        selection,
        odds,
        matchLabel,
        league: match.league,
        sport: match.sport,
        startTime: match.startTime,
        selectionName: meta?.selectionName || selectionDisplayName(selection, matchLabel),
        marketLabel: meta?.marketLabel || SELECTION_MARKET[selection]
      };
      return [...current.filter((item) => item.matchId !== match.id), next];
    });
    setOpen(true);
  }, []);

  const removeSelection = useCallback((matchId: string) => {
    setSelections((current) => current.filter((item) => item.matchId !== matchId));
  }, []);

  const clear = useCallback(() => setSelections([]), []);

  const effectiveMode: BetMode = selections.length <= 1
    ? "single"
    : betModeState === "system" && selections.length < 3
      ? "acca"
      : betModeState;

  const maxSystemSize = Math.max(2, selections.length - 1);
  const effectiveSystemSize = Math.min(Math.max(2, systemSizeState), maxSystemSize);

  const setBetMode = useCallback((mode: BetMode) => {
    if (mode === "single") return;
    setBetModeState(mode);
    if (mode === "system") {
      setSystemSizeState((current) => Math.min(Math.max(2, current), Math.max(2, selections.length - 1)));
    }
  }, [selections.length]);

  const setSystemSize = useCallback((value: number) => {
    setSystemSizeState(Math.max(2, Math.floor(Number.isFinite(value) ? value : 2)));
  }, []);

  const totalOdds = useMemo(() => round2(selections.reduce((product, item) => product * item.odds, 1)), [selections]);

  const betCount = useMemo(() => {
    if (effectiveMode === "singles") return selections.length;
    if (effectiveMode === "system" && selections.length >= 3) return chooseCount(selections.length, effectiveSystemSize);
    return selections.length ? 1 : 0;
  }, [effectiveMode, effectiveSystemSize, selections.length]);

  const totalStake = useMemo(() => round2(stake * Math.max(1, betCount || 1)), [stake, betCount]);

  const potentialReturn = useMemo(() => {
    if (!selections.length) return 0;
    if (effectiveMode === "singles") {
      return round2(selections.reduce((sum, item) => sum + stake * item.odds, 0));
    }
    if (effectiveMode === "system" && selections.length >= 3) {
      const combos = combinations(selections, effectiveSystemSize);
      return round2(combos.reduce((sum, combo) => sum + stake * combo.reduce((product, item) => product * item.odds, 1), 0));
    }
    return round2(stake * totalOdds);
  }, [selections, stake, effectiveMode, effectiveSystemSize, totalOdds]);

  const placeBet = useCallback(async () => {
    if (!user) {
      push("Sign in or create an account to place your bet.", "info");
      return false;
    }
    if (!selections.length) {
      push("Add at least one selection to your bet slip.", "info");
      return false;
    }
    if (stake < 10) {
      push("Minimum stake is ₹10.", "error");
      return false;
    }
    if (totalStake > user.balance) {
      push(`Your wallet balance is ${vc(user.balance)}, below the total stake of ${vc(totalStake)}. Add money via UPI QR to top up.`, "error");
      return false;
    }
    setBusy(true);
    try {
      const data = await api.placeBet({
        selections: selections.map((item) => ({ matchId: item.matchId, selection: item.selection })),
        stake,
        mode: effectiveMode,
        ...(effectiveMode === "system" ? { systemSize: effectiveSystemSize } : {})
      });
      updateUser({ balance: data.balance });
      const count = data.bets?.length || 1;
      if (count > 1) {
        push(`${data.message} Total stake ${vc(data.totalStake ?? totalStake)} · potential return up to ${vc(data.totalPotentialReturn ?? potentialReturn)}.`, "success", `${count} bets placed`);
      } else {
        const potential = Number(data.bet.potentialReturn ?? (data.bet as { potential_return?: number }).potential_return ?? 0);
        push(`${data.message} Potential return ${vc(potential)}.`, "success", "Bet placed");
      }
      setSelections([]);
      setOpen(false);
      return true;
    } catch (error) {
      push(error instanceof Error ? error.message : "Could not place the bet.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  }, [user, selections, stake, totalStake, potentialReturn, effectiveMode, effectiveSystemSize, updateUser, push]);

  const value = useMemo<BetSlipValue>(() => ({
    selections, stake, setStake, mode: effectiveMode, betMode: effectiveMode, setMode: setBetMode, setBetMode,
    systemSize: effectiveSystemSize, setSystemSize, betCount, open, setOpen,
    toggleSelection, removeSelection, clear, totalOdds, totalStake, potentialReturn, placeBet, busy
  }), [selections, stake, setStake, effectiveMode, setBetMode, effectiveSystemSize, setSystemSize, betCount, open, toggleSelection, removeSelection, clear, totalOdds, totalStake, potentialReturn, placeBet, busy]);

  return <BetSlipContext.Provider value={value}>{children}</BetSlipContext.Provider>;
}

export function useBetSlip() {
  const ctx = useContext(BetSlipContext);
  if (!ctx) throw new Error("useBetSlip must be used inside BetSlipProvider");
  return ctx;
}
