import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  LayoutTemplateIcon,
  Share2Icon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InstallButton } from "@/components/InstallButton";
import { PresetDialog } from "@/components/PresetDialog";
import { BreakdownSection } from "@/components/sections/BreakdownSection";
import { ExpensesSection } from "@/components/sections/ExpensesSection";
import { EarningsSections } from "@/components/sections/EarningsSection";
import { SettingsSection } from "@/components/sections/SettingsSection";
import { TimeSection } from "@/components/sections/TimeSection";
import { DATA_VERSION, migrateAppState, parseAppState, type AppState } from "@/domain/model";
import { decodeSharedState, encodeSharedState } from "@/domain/sharing";
import { I18nProvider, useI18n } from "@/i18n/i18n";
import type { MessageKey } from "@/i18n/messages";
import { formatNumber } from "@/lib/format";
import { clearShareHash, shareTokenOf, shareUrl } from "@/lib/share";
import {
  ImportError,
  downloadExport,
  parseEnvelope,
  pickJsonFile,
  type ImportProblem,
} from "@/lib/storage";
import { LegalDialog } from "@/legal/LegalDialog";
import { StoreProvider, useStore } from "@/state/store";

const IMPORT_PROBLEM: Record<ImportProblem, MessageKey> = {
  notJson: "importNotJson",
  notExport: "importNotExport",
  newerVersion: "importNewer",
  invalidData: "invalidData",
};

export function App({
  initial,
  corrupt = false,
  sample = false,
}: {
  initial: AppState;
  corrupt?: boolean;
  /** `initial` is example data the user has not chosen. */
  sample?: boolean;
}) {
  return (
    <StoreProvider initial={initial} initialSample={sample}>
      <LocalizedApp corrupt={corrupt} />
    </StoreProvider>
  );
}

function LocalizedApp({ corrupt }: { corrupt: boolean }) {
  const { state } = useStore();
  return (
    <I18nProvider language={state.settings.language}>
      <TooltipProvider>
        <SharedLinkListener />
        <Shell corrupt={corrupt} />
        <Toaster position="bottom-center" />
      </TooltipProvider>
    </I18nProvider>
  );
}

/** Opens `#s=…` links (on load and when the hash changes) as a preview. */
function SharedLinkListener() {
  const { state, startPreview } = useStore();
  const { t } = useI18n();

  const openFromHash = useEffectEvent(() => {
    const token = shareTokenOf(window.location.hash);
    if (token === undefined) return;
    clearShareHash();
    // The receiver keeps their own language and collapsed sections.
    const receiver = { language: state.settings.language, collapsed: state.view.collapsed };
    decodeSharedState(token, receiver).then(startPreview, () => {
      toast.error(t("sharedInvalid"));
    });
  });

  useEffect(() => {
    const onHashChange = () => openFromHash();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return null;
}

function SharedBanner() {
  const { previewing, endPreview } = useStore();
  const { t } = useI18n();
  if (!previewing) return null;
  return (
    <output className="sticky top-2 z-40 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-prime-cyan/50 bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
      <p className="text-sm">{t("sharedBanner")}</p>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => endPreview(false)}>
          {t("sharedDiscard")}
        </Button>
        <Button
          onClick={() => {
            endPreview(true);
            toast.success(t("sharedKept"));
          }}
        >
          <CheckIcon /> {t("sharedKeep")}
        </Button>
      </div>
    </output>
  );
}

/** Tells first-time visitors that the figures are only an example. */
function SampleBanner({ onChoose }: { onChoose: () => void }) {
  const { sample, dismissSample } = useStore();
  const { t } = useI18n();
  if (!sample) return null;
  return (
    <output className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-prime-cyan/50 bg-card px-4 py-3">
      <p className="text-sm">{t("sampleHint")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={dismissSample}>
          {t("sampleOk")}
        </Button>
        <Button onClick={onChoose}>
          <LayoutTemplateIcon /> {t("presetsTitle")}
        </Button>
      </div>
    </output>
  );
}

function ShareDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { state } = useStore();
  const { t, locale } = useI18n();
  const [link, setLink] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    encodeSharedState(state).then(
      (token) => {
        if (!cancelled) setLink(shareUrl(token));
      },
      () => {
        if (!cancelled) toast.error(t("shareFailed"));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, state, t]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("shareCopied"));
    } catch {
      toast.error(t("shareCopyFailed"));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("shareTitle")}</DialogTitle>
          <DialogDescription>{t("shareDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2">
            <Input
              readOnly
              value={link}
              aria-label={t("shareTitle")}
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button onClick={() => void copy()} disabled={!link}>
              <CopyIcon /> {t("shareCopy")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {t("shareLength", { count: formatNumber(link.length, locale) })}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Shell({ corrupt }: { corrupt: boolean }) {
  const { state, replace } = useStore();
  const { t, language } = useI18n();
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);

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
      replace(parseEnvelope(text, DATA_VERSION, parseAppState, migrateAppState));
      toast.success(t("imported"));
    } catch (error) {
      toast.error(t(error instanceof ImportError ? IMPORT_PROBLEM[error.problem] : "importFailed"));
    }
  }

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-8 px-4 py-6 md:px-8 md:py-10">
      <SharedBanner />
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
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap max-sm:[&>:last-child:nth-child(odd)]:col-span-2">
          <InstallButton />
          <Button variant="outline" onClick={() => setPresetsOpen(true)}>
            <LayoutTemplateIcon /> {t("presets")}
          </Button>
          <Button variant="outline" onClick={() => setShareOpen(true)}>
            <Share2Icon /> {t("shareLink")}
          </Button>
          <Button variant="outline" onClick={() => void handleImport()}>
            <UploadIcon /> {t("import")}
          </Button>
          <Button onClick={() => downloadExport(state, DATA_VERSION)}>
            <DownloadIcon /> {t("export")}
          </Button>
        </div>
      </header>

      <SampleBanner onChoose={() => setPresetsOpen(true)} />

      <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,1fr)_440px]">
        <main className="flex min-w-0 flex-col gap-10">
          <SettingsSection />
          <TimeSection />
          <EarningsSections />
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
        <p className="mt-3">
          <button
            type="button"
            onClick={() => setLegalOpen(true)}
            className="underline underline-offset-2 hover:text-foreground"
          >
            {t("legalNotices")}
          </button>
          {" · "}
          {/* Provided by whoever hosts the app, at the server root (not part of this build). */}
          <a href="/legal.html" className="underline underline-offset-2 hover:text-foreground">
            {t("imprint")}
          </a>
          {" · "}
          <a
            href="https://github.com/Hirnmoder/worktime"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            GitHub
          </a>
          {" · ©\u00a02026 Hirnmoder · MIT"}
          {" · "}
          {t("version", { version: APP_VERSION })}
        </p>
      </footer>

      <LegalDialog open={legalOpen} onOpenChange={setLegalOpen} />

      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} />

      <PresetDialog open={presetsOpen} onOpenChange={setPresetsOpen} />
    </div>
  );
}
