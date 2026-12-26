"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "cn";
import { useI18n } from "@/i18n/i18n";

import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      // Also over another dialog, which Base UI would leave as it is.
      forceRender
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeIcon,
  closeLabel,
  sheet = false,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  /** Replaces the ✕ (e.g. a checkmark where every change applies immediately), as a round button in the `--accent` colour. */
  closeIcon?: React.ReactNode;
  closeLabel?: string;
  /** Fills the whole screen on phones. */
  sheet?: boolean;
}) {
  const { t } = useI18n();
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid max-h-[92dvh] w-[calc(100%-2rem)] grid-cols-[minmax(0,1fr)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          sheet &&
            "max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:translate-none max-sm:content-start max-sm:overscroll-contain max-sm:rounded-none max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
          className,
          // The title row stays in view over the scrolled content, together with the button.
          closeIcon &&
            "**:data-[slot=dialog-header]:contents **:data-[slot=dialog-description]:-mt-2 **:data-[slot=dialog-title]:sticky **:data-[slot=dialog-title]:-top-4 **:data-[slot=dialog-title]:z-10 **:data-[slot=dialog-title]:col-start-1 **:data-[slot=dialog-title]:row-start-1 **:data-[slot=dialog-title]:-mx-4 **:data-[slot=dialog-title]:-mt-4 **:data-[slot=dialog-title]:flex **:data-[slot=dialog-title]:min-h-14 **:data-[slot=dialog-title]:items-center **:data-[slot=dialog-title]:bg-popover **:data-[slot=dialog-title]:pr-16 **:data-[slot=dialog-title]:pl-4",
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              closeIcon ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className={cn(
                    "sticky -top-2 z-20 col-start-1 row-start-1 -mt-2 -mr-1 size-10 self-start justify-self-end rounded-full bg-[color-mix(in_oklch,var(--accent)_20%,transparent)] text-(--accent) hover:bg-[color-mix(in_oklch,var(--accent)_35%,transparent)] hover:text-(--accent) dark:hover:bg-[color-mix(in_oklch,var(--accent)_35%,transparent)]",
                  )}
                />
              ) : (
                <Button variant="ghost" className="absolute top-2 right-2" size="icon-sm" />
              )
            }
          >
            {closeIcon ?? <XIcon />}
            <span className="sr-only">{closeLabel ?? t("close")}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-2", className)} {...props} />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>Close</DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("pr-8 font-heading text-base leading-tight font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
