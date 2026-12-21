import { DownloadIcon, RotateCcwIcon, UploadIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BreakdownSection } from "@/components/sections/BreakdownSection";
import { ExpensesSection } from "@/components/sections/ExpensesSection";
import { EarningsSection } from "@/components/sections/EarningsSection";
import { SettingsSection } from "@/components/sections/SettingsSection";
import { TimeSection } from "@/components/sections/TimeSection";
import { DATA_VERSION, createDefaultState, parseAppState, type AppState } from "@/domain/model";
import { I18nProvider, useI18n } from "@/i18n/i18n";
import { ImportError, downloadExport, parseEnvelope, pickJsonFile } from "@/lib/storage";
import { StoreProvider, useStore } from "@/state/store";

export function App({ initial, corrupt = false }: { initial: AppState; corrupt?: boolean }) {
  return (
    <StoreProvider initial={initial}>
      <LocalizedApp corrupt={corrupt} />
    </StoreProvider>
  );
}

function LocalizedApp({ corrupt }: { corrupt: boolean }) {
  const { state } = useStore();
  return (
    <I18nProvider language={state.settings.language}>
      <TooltipProvider>
        <Shell corrupt={corrupt} />
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </I18nProvider>
  );
}

function Shell({ corrupt }: { corrupt: boolean }) {
  const { state, replace } = useStore();
  const { t, language } = useI18n();
  const [resetOpen, setResetOpen] = useState(false);

  const corruptReported = useRef(false);
  useEffect(() => {
    if (corrupt && !corruptReported.current) {
      corruptReported.current = true;
      toast.error(t("storageCorrupt"));
    }
  }, [corrupt, t]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  async function handleImport() {
    try {
      const text = await pickJsonFile();
      if (text === undefined) return;
      replace(
        parseEnvelope(text, DATA_VERSION, (data) => {
          try {
            return parseAppState(data);
          } catch {
            throw new ImportError(t("invalidData"));
          }
        }),
      );
      toast.success(t("imported"));
    } catch (error) {
      toast.error(error instanceof ImportError ? error.message : t("importFailed"));
    }
  }

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-8 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-4xl font-semibold tracking-tight">
            Work<span className="text-prime-cyan">Time</span>
          </h1>
          <p className="text-muted-foreground">{t("appTagline")}</p>
          <p className="text-xs text-muted-foreground/70">
            {t("editHintShort")} · {t("localOnly")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setResetOpen(true)}>
            <RotateCcwIcon /> {t("reset")}
          </Button>
          <Button variant="outline" onClick={() => void handleImport()}>
            <UploadIcon /> {t("import")}
          </Button>
          <Button onClick={() => downloadExport(state, DATA_VERSION)}>
            <DownloadIcon /> {t("export")}
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,1fr)_440px]">
        <main className="flex min-w-0 flex-col gap-10">
          <SettingsSection />
          <TimeSection />
          <EarningsSection />
          <ExpensesSection />
        </main>
        <aside className="xl:sticky xl:top-6">
          <BreakdownSection />
        </aside>
      </div>

      <footer className="mt-16 border-t pt-6 pb-2 text-xs leading-relaxed text-muted-foreground">
        <p className="max-w-3xl">
          <span className="font-semibold text-foreground/80">{t("disclaimerTitle")}</span>{" "}
          {t("disclaimer")}
        </p>
      </footer>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("resetTitle")}</DialogTitle>
            <DialogDescription>{t("resetConfirm")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                // Keep the chosen UI language, so the sample entries match it.
                replace(createDefaultState(undefined, undefined, language));
                setResetOpen(false);
              }}
            >
              {t("reset")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
