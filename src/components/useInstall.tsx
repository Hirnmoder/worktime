import { useState, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/i18n/i18n";
import { needsManualInstall, useInstallPrompt } from "@/lib/pwa";

const STEPS = ["installIos", "installAndroid", "installMac", "installFirefox"] as const;

/**
 * Installs the app through the browser's prompt or, where pages cannot open one
 * (Firefox, Safari and every browser on iOS), explains where the browser hides it.
 * `install` is null where the app is installed already or cannot be.
 */
export function useInstall(): { install: (() => void) | null; dialog: ReactNode } {
  const { t } = useI18n();
  const prompt = useInstallPrompt();
  const [manual] = useState(needsManualInstall);
  const [open, setOpen] = useState(false);
  const install = prompt ? () => void prompt() : manual ? () => setOpen(true) : null;
  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("installApp")}</DialogTitle>
          <DialogDescription>{t("installIntro")}</DialogDescription>
        </DialogHeader>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          {STEPS.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        {!window.isSecureContext && <p className="text-warning">{t("installHttps")}</p>}
      </DialogContent>
    </Dialog>
  );
  return { install, dialog };
}
