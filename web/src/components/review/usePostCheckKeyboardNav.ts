import { useEffect, useRef } from "react";

/**
 * Manages post-check keyboard navigation between the Rewrite and Next buttons.
 * ArrowLeft / ArrowRight toggle focus between the two buttons, and Enter
 * activates whichever button is focused (defaulting to Next).
 */
export function usePostCheckKeyboardNav({
  active,
  onRewrite,
  onNext,
}: {
  active: boolean;
  onRewrite: () => void;
  onNext: () => void;
}) {
  const rewriteBtnRef = useRef<HTMLButtonElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!active) return;

    let ctrlArmed = false;
    const isOwnRound = (e: KeyboardEvent) => {
      const root = rewriteBtnRef.current?.closest("section");
      return Boolean(root && e.target instanceof Node && root.contains(e.target));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Control") {
        if (!e.repeat) ctrlArmed = isOwnRound(e) && !e.altKey && !e.shiftKey && !e.metaKey;
        return;
      }
      ctrlArmed = false;
      if (!isOwnRound(e) || e.defaultPrevented || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        if (document.activeElement === rewriteBtnRef.current) {
          nextBtnRef.current?.focus();
        } else {
          rewriteBtnRef.current?.focus();
        }
        return;
      }

      if (e.key === "Enter" && !e.repeat) {
        if (document.activeElement === rewriteBtnRef.current) {
          e.preventDefault();
          onRewrite();
        } else if (
          document.activeElement === nextBtnRef.current ||
          !(document.activeElement instanceof HTMLButtonElement)
        ) {
          e.preventDefault();
          onNext();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== "Control") return;
      const armed = ctrlArmed;
      ctrlArmed = false;
      if (armed && isOwnRound(e) && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
        e.preventDefault();
        onRewrite();
      }
    };
    const reset = () => { ctrlArmed = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", reset);
    };
  });

  return { rewriteBtnRef, nextBtnRef };
}
