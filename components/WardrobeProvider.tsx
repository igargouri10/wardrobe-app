"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sampleWardrobe } from "@/lib/sample";
import { deleteAll as wipe, loadState, saveState, type WardrobeState } from "@/lib/store";
import type { ExportFile, Item, Profile } from "@/lib/model";

interface Ctx {
  status: "loading" | "ready" | "error";
  state: WardrobeState | null;
  saveItem: (item: Item) => void;
  deleteItem: (id: string) => void;
  setProfile: (p: Profile) => void;
  clearSample: () => void;
  importData: (d: ExportFile) => void;
  deleteAll: () => Promise<void>;
}

const WardrobeContext = createContext<Ctx | null>(null);

export function WardrobeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WardrobeState | null>(null);
  const [status, setStatus] = useState<Ctx["status"]>("loading");
  const loaded = useRef(false);

  useEffect(() => {
    loadState(sampleWardrobe)
      .then((s) => { loaded.current = true; setState(s); setStatus("ready"); })
      .catch(() => setStatus("error"));
  }, []);

  // Persist every change after the first load.
  useEffect(() => {
    if (loaded.current && state) void saveState(state);
  }, [state]);

  const update = useCallback((fn: (s: WardrobeState) => WardrobeState) => setState((s) => (s ? fn(s) : s)), []);

  const value = useMemo<Ctx>(() => ({
    status,
    state,
    saveItem: (item) => update((s) => {
      // Editing an existing piece keeps the current mode; the first NEW item replaces the example wardrobe.
      if (s.items.some((i) => i.id === item.id)) return { ...s, items: s.items.map((i) => (i.id === item.id ? item : i)) };
      return { ...s, isSample: false, items: [...(s.isSample ? [] : s.items), item] };
    }),
    deleteItem: (id) => update((s) => ({ ...s, items: s.items.filter((i) => i.id !== id) })),
    setProfile: (profile) => update((s) => ({ ...s, profile })),
    clearSample: () => update((s) => ({ ...s, items: [], isSample: false })),
    importData: (d) => update(() => ({ profile: d.profile, items: d.items, isSample: false })),
    deleteAll: async () => {
      await wipe();
      loaded.current = false;
      const fresh = await loadState(sampleWardrobe);
      loaded.current = true;
      setState(fresh);
    },
  }), [state, status, update]);

  return <WardrobeContext.Provider value={value}>{children}</WardrobeContext.Provider>;
}

export function useWardrobe(): Ctx {
  const ctx = useContext(WardrobeContext);
  if (!ctx) throw new Error("useWardrobe must be used inside WardrobeProvider");
  return ctx;
}
