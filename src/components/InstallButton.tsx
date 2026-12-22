import { MonitorDownIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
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
 */
export function InstallButton() {
  const { t } = useI18n();
  const prompt = useInstallPrompt();
  const [manual] = useState(needsManualInstall);
  const [open, setOpen] = useState(false);
  if (!prompt && !manual) return null;
  return (
    <>
      <Button variant="ghost" onClick={() => (prompt ? void prompt() : setOpen(true))}>
        <MonitorDownIcon /> {t("installApp")}
      </Button>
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
          {!window.isSecureContext && <p className="text-prime-yellow">{t("installHttps")}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
