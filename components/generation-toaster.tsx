"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, MessageCircle, Sparkles, X } from "lucide-react";
import {
  dismissGenerationNotice,
  useGenerationState,
  type GenerationNotice,
} from "@/lib/generation-store";

function NoticeIcon({ kind }: { kind: GenerationNotice["kind"] }) {
  if (kind === "error") return <AlertTriangle size={16} aria-hidden="true" />;
  if (kind === "clarification") return <MessageCircle size={16} aria-hidden="true" />;
  return <Sparkles size={16} aria-hidden="true" />;
}

function actionLabel(kind: GenerationNotice["kind"]): string {
  if (kind === "error") return "Open the homepage";
  if (kind === "clarification") return "Add the detail";
  return "See the lines";
}

export function GenerationToaster() {
  const { notice } = useGenerationState();
  const router = useRouter();

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      dismissGenerationNotice(notice.id);
    }, 12_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;

  function open() {
    if (!notice) return;
    dismissGenerationNotice(notice.id);
    if (window.location.pathname === "/") {
      const results = document.getElementById("results");
      if (results) {
        results.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      router.push("/");
      return;
    }
    router.push("/");
  }

  return (
    <aside className={`gen-toast gen-toast-${notice.kind}`} role="status" aria-live="polite">
      <span className="gen-toast-icon" aria-hidden="true">
        <NoticeIcon kind={notice.kind} />
      </span>
      <div className="gen-toast-body">
        <p className="gen-toast-title">{notice.title}</p>
        <p className="gen-toast-message">{notice.message}</p>
        <button type="button" className="gen-toast-action" onClick={open}>
          {actionLabel(notice.kind)} <span aria-hidden="true">→</span>
        </button>
      </div>
      <button
        type="button"
        className="gen-toast-close"
        aria-label="Dismiss notification"
        onClick={() => dismissGenerationNotice(notice.id)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </aside>
  );
}
