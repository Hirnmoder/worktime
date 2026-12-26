import {
  CheckIcon,
  Columns2Icon,
  CompassIcon,
  CopyIcon,
  DownloadIcon,
  LayoutTemplateIcon,
  MenuIcon,
  MonitorDownIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Toaster } from "@/components/ui/sonner";
import { EditTools } from "@/components/EditTools";
import { EndComparisonDialog } from "@/components/EndComparisonDialog";
import { GuideDialog } from "@/components/GuideDialog";
import { PresetDialog } from "@/components/PresetDialog";
import { SummaryBar } from "@/components/SummaryBar";
import { useChartJump } from "@/components/useChartJump";
import { useInstall } from "@/components/useInstall";
import { BreakdownSection } from "@/components/sections/BreakdownSection";
import { CompareSection } from "@/components/sections/CompareSection";
import { ExpensesSection } from "@/components/sections/ExpensesSection";
import { EarningsSections } from "@/components/sections/EarningsSection";
import { SettingsSection } from "@/components/sections/SettingsSection";
import { TimeSection } from "@/components/sections/TimeSection";
import { DATA_VERSION, migrateAppState, parseAppState, type AppState } from "@/domain/model";
import { decodeSharedState, encodeSharedState } from "@/domain/sharing";
import { I18nProvider, useI18n } from "@/i18n/i18n";
import { LOCALES, type MessageKey } from "@/i18n/messages";
import { formatNumber } from "@/lib/format";
import { canShareLinks, nativeShare } from "@/lib/nativeShare";
import { clearShareHash, shareTokenOf, shareUrl } from "@/lib/share";
import {
  ImportError,
  downloadExport,
  parseEnvelope,
  pickJsonFile,
  type ImportProblem,
} from "@/lib/storage";
import { THEMES, setTheme, useTheme, type Theme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { LegalDialog } from "@/legal/LegalDialog";
import { sameFigures } from "@/state/history";
import { StoreProvider, useStore } from "@/state/store";

const IMPORT_PROBLEM: Record<ImportProblem, MessageKey> = {
  notJson: "importNotJson",
  notExport: "importNotExport",
  newerVersion: "importNewer",
  invalidData: "invalidData",
};

const THEME_LABEL: Record<Theme, MessageKey> = {
  system: "themeSystem",
  light: "themeLight",
  dark: "themeDark",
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
  const { language } = state.settings;
  return (
    <I18nProvider language={language}>
      <SharedLinkListener />
      <Shell corrupt={corrupt} />
      {/* On phones above the summary bar and the buttons at the bottom of dialogs. */}
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: "4.75rem" }}
        containerAriaLabel={LOCALES[language].messages.notifications}
      />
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
  const end = (keep: boolean) => {
    // The buttons are gone afterwards, and the keyboard focus with them.
    document.querySelector("main")?.focus({ preventScroll: true });
    endPreview(keep);
  };
  return (
    <output className="lg:sticky lg:top-14 z-30 max-sm:py-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-prime-cyan/50 bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
      <p className="text-sm">{t("sharedBanner")}</p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button variant="ghost" onClick={() => end(false)}>
          {t("sharedDiscard")}
        </Button>
        <Button
          className="h-auto min-h-8 max-w-full whitespace-normal"
          onClick={() => {
            end(true);
            toast.success(t("sharedKept"));
          }}
        >
          <CheckIcon /> {t("sharedKeep")}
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

  function shareVia() {
    const failed = () => toast.error(t("shareFailed"));
    nativeShare({ title: "WorkTime", url: link }).then(
      (result) => result === "blocked" && failed(),
      failed,
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("shareTitle")}</DialogTitle>
          <DialogDescription>{t("shareDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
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
        {canShareLinks() && (
          <Button variant="outline" onClick={shareVia} disabled={!link}>
            <Share2Icon /> {t("shareVia")}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Shell({ corrupt }: { corrupt: boolean }) {
  const {
    state,
    replace,
    baseline,
    startComparison,
    endComparison,
    previewing,
    saveFailed,
    sample,
    dismissSample,
  } = useStore();
  const { theme } = useTheme();
  const { t, language } = useI18n();
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const { install, dialog: installDialog } = useInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const chart = useRef<HTMLElement>(null);
  const main = useRef<HTMLElement>(null);
  const { reached, jump, back } = useChartJump(chart, main);

  function openPresets() {
    toast.dismiss();
    setPresetsOpen(true);
  }

  function toggleComparison() {
    if (baseline) {
      // Two equal sides leave nothing to choose.
      if (sameFigures(baseline, state)) {
        endComparison("now");
        chart.current?.focus({ preventScroll: true });
      } else {
        toast.dismiss(); // the hint about comparing would cover the buttons
        setEndOpen(true);
      }
      return;
    }
    startComparison();
    // The comparison itself may be further down.
    if (!reached) toast(t("compareHint"), { id: "compareHint" });
  }
  useEffect(() => {
    // It is written there, too, and would cover the figures.
    if (reached) toast.dismiss("compareHint");
  }, [reached]);

  const corruptReported = useRef(false);
  useEffect(() => {
    if (corrupt && !corruptReported.current) {
      corruptReported.current = true;
      toast.error(t("storageCorrupt"));
    }
  }, [corrupt, t]);

  useEffect(() => {
    if (saveFailed) toast.error(t("saveFailed"), { id: "saveFailed", duration: 15_000 });
    else toast.dismiss("saveFailed");
  }, [saveFailed, t]);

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
    <div className="mx-auto flex max-w-[1600px] flex-col gap-8 px-4 py-6 max-xl:pb-20 max-sm:gap-5 max-sm:py-4 md:px-8 md:py-10">
      <header className="contents">
        {/* Phones: one row with the title and the menu, which stays in view while editing. */}
        <div className="flex items-center justify-between gap-3 max-sm:-mx-4 max-sm:-my-2 max-sm:h-12 max-sm:px-4 sm:-mb-6 sm:flex-wrap max-sm:sticky max-sm:top-0 max-sm:z-40 max-sm:bg-background/95 max-sm:shadow-[0_1px_0_var(--border)] max-sm:backdrop-blur">
          <h1 className="text-4xl font-semibold tracking-tight max-sm:text-2xl">
            Work<span className="text-prime-cyan">Time</span>
          </h1>
          <EditTools onCompare={toggleComparison} undoKeys={!endOpen} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={openPresets} className="max-lg:hidden">
              <LayoutTemplateIcon /> {t("presets")}
            </Button>
            <Button variant="outline" onClick={() => setShareOpen(true)} className="max-lg:hidden">
              <Share2Icon /> {t("shareLink")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon" />}
                aria-label={t("menu")}
              >
                <MenuIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto min-w-52">
                <DropdownMenuItem onClick={openPresets} className="lg:hidden">
                  <LayoutTemplateIcon /> {t("presets")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShareOpen(true)} className="lg:hidden">
                  <Share2Icon /> {t("shareLink")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={toggleComparison}>
                  <Columns2Icon /> {t(baseline ? "compareEnd" : "compare")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setGuideOpen(true)}>
                  <CompassIcon /> {t("guide")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void handleImport()}>
                  <UploadIcon /> {t("import")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => downloadExport(state, DATA_VERSION)}>
                  <DownloadIcon /> {t("export")}
                </DropdownMenuItem>
                {install && (
                  <DropdownMenuItem onClick={install}>
                    <MonitorDownIcon /> {t("installApp")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={theme}
                  onValueChange={(v: Theme) => setTheme(v)}
                  aria-label={t("appearance")}
                >
                  <DropdownMenuLabel>{t("appearance")}</DropdownMenuLabel>
                  {THEMES.map((x) => (
                    <DropdownMenuRadioItem key={x} value={x}>
                      {t(THEME_LABEL[x])}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground max-sm:text-sm">{t("appTagline")}</p>
          <p className="text-xs text-muted-foreground max-sm:hidden">
            <span className="pointer-coarse:hidden">{t("editHintShort")}</span>
            <span className="hidden pointer-coarse:inline">{t("editHintTouch")}</span> ·{" "}
            {t("localOnly")}
          </p>
        </div>
      </header>

      <SharedBanner />

      <div className="grid items-start gap-10 max-sm:gap-7 xl:grid-cols-[minmax(0,1fr)_440px]">
        <main
          ref={main}
          tabIndex={-1}
          className="outline-none flex min-w-0 flex-col gap-10 max-sm:gap-7"
        >
          <SettingsSection />
          <TimeSection />
          <EarningsSections />
          <ExpensesSection />
        </main>
        <aside
          ref={chart}
          tabIndex={-1}
          className={cn(
            // Clear of the title row (phones) or the toolbar.
            "min-w-0 scroll-mt-14 outline-none xl:sticky",
            // Clear of the banner above it.
            previewing ? "lg:scroll-mt-32 xl:top-32" : "xl:top-6",
          )}
        >
          {baseline ? (
            <CompareSection baseline={baseline} onBack={back} onEnd={toggleComparison} />
          ) : (
            <BreakdownSection onBack={back} />
          )}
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
            className="relative inline-block py-1 underline underline-offset-2 hover:text-foreground pointer-coarse:py-3"
          >
            {t("legalNotices")}
          </button>
          {" · "}
          {/* Provided by whoever hosts the app, at the server root (not part of this build). */}
          <a
            href="/legal.html"
            className="relative inline-block py-1 underline underline-offset-2 hover:text-foreground pointer-coarse:py-3"
          >
            {t("imprint")}
          </a>
          {" · "}
          <a
            href="https://github.com/Hirnmoder/worktime"
            target="_blank"
            rel="noopener noreferrer"
            className="relative inline-block py-1 underline underline-offset-2 hover:text-foreground pointer-coarse:py-3"
          >
            GitHub
          </a>
          {" · ©\u00a02026 Hirnmoder · MIT"}
          {" · "}
          {t("version", { version: APP_VERSION })}
        </p>
      </footer>

      <SummaryBar reached={reached} jump={jump} />

      {installDialog}

      <LegalDialog open={legalOpen} onOpenChange={setLegalOpen} />

      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} />

      {/* Opens by itself on the first visit, until it is finished or skipped. */}
      <GuideDialog
        open={sample || guideOpen}
        onOpenChange={(open) => {
          setGuideOpen(open);
          if (!open) dismissSample();
        }}
      />

      <EndComparisonDialog chart={chart} open={endOpen} onOpenChange={setEndOpen} />

      <PresetDialog open={presetsOpen} onOpenChange={setPresetsOpen} />
    </div>
  );
}
