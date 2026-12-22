import { useEffect, useState } from "react";
import projectLicense from "../../LICENSE?raw";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useI18n } from "@/i18n/i18n";
import { LOCALES } from "@/i18n/messages";
import type { LicenseReport, PackageLicense } from "./licenseReport";
import { LEGAL } from "./texts";

type ReportState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; report: LicenseReport };

/** Loads licenses.json (written by the build) once the dialog first opens. */
function useLicenseReport(enabled: boolean): ReportState {
  const [state, setState] = useState<ReportState>({ status: "loading" });
  const load = enabled && state.status !== "ready";
  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    fetch("./licenses.json")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<LicenseReport>;
      })
      .then(
        (report) => !cancelled && setState({ status: "ready", report }),
        () => !cancelled && setState({ status: "failed" }),
      );
    return () => {
      cancelled = true;
    };
  }, [load]);
  return state;
}

const textBlock =
  "max-h-72 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap";

function PackageEntry({ pkg }: { pkg: PackageLicense }) {
  return (
    <details className="group rounded-lg border px-3 py-2 open:bg-muted/10">
      <summary className="flex cursor-pointer items-baseline justify-between gap-3 text-sm">
        <span>
          <span className="font-medium">{pkg.name}</span>{" "}
          <span className="text-xs text-muted-foreground">{pkg.version}</span>
        </span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">{pkg.license}</span>
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {pkg.homepage && (
          <a
            href={pkg.homepage}
            target="_blank"
            rel="noreferrer noopener"
            className="text-xs break-all text-prime-cyan underline-offset-2 hover:underline"
          >
            {pkg.homepage}
          </a>
        )}
        {pkg.text ? (
          <pre className={textBlock}>{pkg.text}</pre>
        ) : (
          <p className="text-xs text-muted-foreground">{LEGAL.licenseNoText}</p>
        )}
      </div>
    </details>
  );
}

function PackageGroup({ title, packages }: { title: string; packages: PackageLicense[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">
        {title} <span className="font-normal text-muted-foreground">({packages.length})</span>
      </h3>
      {packages.map((pkg) => (
        <PackageEntry key={`${pkg.name}@${pkg.version}`} pkg={pkg} />
      ))}
    </section>
  );
}

function ThirdParty({ state }: { state: ReportState }) {
  if (state.status === "loading") {
    return <p className="text-sm text-muted-foreground">{LEGAL.licensesLoading}</p>;
  }
  if (state.status === "failed") {
    return <p className="text-sm text-destructive">{LEGAL.licensesFailed}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">{LEGAL.thirdPartyIntro}</p>
      <PackageGroup title={LEGAL.thirdPartyBundled} packages={state.report.bundled} />
      <PackageGroup title={LEGAL.thirdPartyTools} packages={state.report.tools} />
      <p className="text-xs text-muted-foreground">{LEGAL.thirdPartyHosting}</p>
    </div>
  );
}

const PRIVACY_KEYS = ["privacyLocal", "privacyShare", "privacyServer"] as const;

/** The privacy statement in the UI language; translations show the English original too. */
function Privacy() {
  const { t, language } = useI18n();
  const english = LOCALES.en.messages;
  return (
    <div className="flex flex-col gap-3 text-sm" lang={language}>
      {language !== "en" && (
        <p className="text-xs text-prime-yellow">{t("privacyMachineTranslated")}</p>
      )}
      {PRIVACY_KEYS.map((key) => (
        <p key={key}>{t(key)}</p>
      ))}
      {language !== "en" && (
        <details lang="en" className="rounded-lg border px-3 py-2 text-muted-foreground">
          <summary className="cursor-pointer text-foreground">English (authoritative)</summary>
          <div className="mt-2 flex flex-col gap-2">
            {PRIVACY_KEYS.map((key) => (
              <p key={key}>{english[key]}</p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export function LegalDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const report = useLicenseReport(open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent lang="en" className="flex flex-col overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{LEGAL.legalTitle}</DialogTitle>
          <DialogDescription>{LEGAL.legalDescription}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="license" className="min-h-0 flex-1">
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="license" className="flex-none px-3 py-1.5">
              {LEGAL.legalTabLicense}
            </TabsTrigger>
            <TabsTrigger value="privacy" className="flex-none px-3 py-1.5">
              {LEGAL.legalTabPrivacy}
            </TabsTrigger>
            <TabsTrigger value="thirdParty" className="flex-none px-3 py-1.5">
              {LEGAL.legalTabThirdParty}
            </TabsTrigger>
          </TabsList>
          <div className="min-h-0 overflow-y-auto pt-3 pr-1">
            <TabsContent value="license" className="flex flex-col gap-3">
              <p className="text-sm">{LEGAL.legalLicenseIntro}</p>
              <pre className={textBlock}>{projectLicense.trim()}</pre>
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground/80">{LEGAL.disclaimerTitle}</span>{" "}
                {LEGAL.disclaimer}
              </p>
            </TabsContent>
            <TabsContent value="privacy">
              <Privacy />
            </TabsContent>
            <TabsContent value="thirdParty">
              <ThirdParty state={report} />
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
