import { Popover } from "@base-ui/react/popover";
import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Info icon with an explanation: opens on hover, and on tap where there is no hover. */
export function InfoPopover({
  label,
  side = "top",
  children,
}: {
  label: string;
  side?: "top" | "bottom";
  children: ReactNode;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={100}
        aria-label={label}
        className="relative -my-1 inline-flex size-6 touch-target items-center justify-center rounded-md align-middle text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:text-foreground"
      >
        <InfoIcon className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side={side} sideOffset={4} collisionPadding={8} className="z-50">
          <Popover.Popup
            aria-label={label}
            className="max-h-(--available-height) w-72 max-w-(--available-width) overflow-y-auto rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-xl outline-none data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
