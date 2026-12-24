"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";

/** Says what just happened and offers to take it back. Only the last change can be undone. */
export function useUndo(): (body: string, onUndo: () => void) => void {
  const toast = useToast();
  const close = useRef<(() => void) | null>(null);
  // The offer ends with the page it belongs to.
  useEffect(() => () => close.current?.(), []);
  return useCallback((body, onUndo) => {
    close.current = toast({
      body,
      uniqueID: "undo",
      autoHideDuration: 8000,
      endContent: <Button label="Undo" size="sm" variant="secondary" onClick={() => { close.current?.(); onUndo(); }} />,
    });
  }, [toast]);
}

/** The value as it is now, for callbacks that run later (an undo, a drop). */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return ref;
}
