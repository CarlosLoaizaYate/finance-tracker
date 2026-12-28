"use client";

import { useRef, useState } from "react";
import { useRestoreBackup } from "@/hooks/use-finance-data";
import { useTranslation } from "@/hooks/use-translation";

export default function RestoreBackupButton() {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreMut = useRestoreBackup();
  const [unreadable, setUnreadable] = useState(false);

  async function handleFile(file: File) {
    setUnreadable(false);
    restoreMut.reset();
    let backup: unknown;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      setUnreadable(true);
      return;
    }
    if (!confirm(t("settings.confirmRestore", { file: file.name }))) return;
    restoreMut.mutate(backup);
  }

  const failed = unreadable || restoreMut.isError;
  return (
    <span>
      <input
        ref={inputRef} type="file" accept=".json,application/json" style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so picking the same file again still fires onChange
          if (file) handleFile(file);
        }}
      />
      <button
        onClick={() => inputRef.current?.click()} disabled={restoreMut.isPending}
        style={{
          padding: "8px 16px", borderRadius: 8, border: "1px solid #059669", cursor: "pointer",
          background: "#fff", color: "#059669", fontWeight: 600, fontSize: 13,
        }}
      >
        {restoreMut.isPending ? t("settings.restoring") : t("settings.restoreBackup")}
      </button>
      {failed && (
        <div role="alert" style={{ color: "#dc2626", fontSize: 12, marginTop: 8 }}>{t("settings.restoreFailed")}</div>
      )}
      {restoreMut.data && (
        <div role="status" style={{ color: "#065f46", fontSize: 12, marginTop: 8 }}>
          {t("settings.restoreDone", { restored: restoreMut.data.restored, skipped: restoreMut.data.skipped })}
        </div>
      )}
    </span>
  );
}
