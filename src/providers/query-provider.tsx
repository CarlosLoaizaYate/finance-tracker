"use client";

import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { saveErrorKey } from "@/lib/http-error";
import { useTranslation } from "@/hooks/use-translation";

export default function QueryProvider({ children }: { children: React.ReactNode }) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const [client] = useState(
    () =>
      new QueryClient({
        // Every save goes through a mutation, so this one handler covers all of them. A mutation
        // whose own UI reports the failure opts out with `meta: { ownError: true }`.
        mutationCache: new MutationCache({
          onError: (error, _variables, _onMutateResult, mutation) => {
            if (!mutation.meta?.ownError) setSaveError(saveErrorKey(error));
          },
        }),
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1 },
          // By default a save made offline waits silently for a connection; fail visibly instead.
          mutations: { networkMode: "always" },
        },
      })
  );

  return (
    <QueryClientProvider client={client}>
      {children}
      {saveError && <SaveErrorNotice messageKey={saveError} onClose={() => setSaveError(null)} />}
    </QueryClientProvider>
  );
}

/** Stays until dismissed: it means something the user entered may not have been saved. */
function SaveErrorNotice({ messageKey, onClose }: { messageKey: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      style={{
        position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 1000,
        width: "min(480px, calc(100vw - 32px))", boxSizing: "border-box",
        display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 16px", borderRadius: 10,
        background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5",
        boxShadow: "0 4px 20px #0003", fontSize: 13, fontFamily: "'Segoe UI',sans-serif",
      }}
    >
      <span style={{ flex: 1 }}>{t(messageKey)}</span>
      <button
        onClick={onClose} aria-label={t("common.close")}
        style={{ background: "none", border: "none", cursor: "pointer", color: "#991b1b", fontSize: 14 }}
      >✕</button>
    </div>
  );
}
