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

    const onKeyDown = (e: KeyboardEvent) => {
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

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return { rewriteBtnRef, nextBtnRef };
}
