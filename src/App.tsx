import { DownloadIcon, UploadIcon } from "lucide-react";
import { useState } from "react";
import { Label, Pie, PieChart } from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Slider } from "@/components/ui/slider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ImportError, downloadExport, parseEnvelope, pickJsonFile } from "@/lib/storage";

/*
 * Temporary theme preview: exercises the theme, slider, chart, toasts and
 * export/import plumbing. Replace with the real WorkTime UI.
 */

const DATA_VERSION = 1;

const chartConfig = {
  hours: { label: "Hours" },
  focus: { label: "Focus", color: "var(--chart-1)" },
  meetings: { label: "Meetings", color: "var(--chart-2)" },
  admin: { label: "Admin", color: "var(--chart-3)" },
  learning: { label: "Learning", color: "var(--chart-4)" },
  breaks: { label: "Breaks", color: "var(--chart-5)" },
} satisfies ChartConfig;

// Full class names so Tailwind can detect them (no string interpolation).
const primeSwatches = [
  ["blue", "bg-prime-blue"],
  ["red", "bg-prime-red"],
  ["yellow", "bg-prime-yellow"],
  ["green", "bg-prime-green"],
  ["cyan", "bg-prime-cyan"],
  ["magenta", "bg-prime-magenta"],
] as const;

type Category = Exclude<keyof typeof chartConfig, "hours">;

const initialHours: Record<Category, number> = {
  focus: 4.5,
  meetings: 2,
  admin: 1,
  learning: 0.5,
  breaks: 0.75,
};

function parseHours(input: unknown): Record<Category, number> {
  const valid =
    typeof input === "object" &&
    input !== null &&
    Object.keys(initialHours).every(
      (k) => typeof (input as Record<string, unknown>)[k] === "number",
    );
  if (!valid) throw new ImportError("The file does not contain preview data.");
  return input as Record<Category, number>;
}

export function App() {
  const [hours, setHours] = useState(initialHours);
  const categories = Object.keys(hours) as Category[];
  const total = categories.reduce((sum, c) => sum + hours[c], 0);
  const chartData = categories.map((c) => ({
    category: c,
    hours: hours[c],
    fill: `var(--color-${c})`,
  }));

  async function handleImport() {
    try {
      const text = await pickJsonFile();
      if (text === undefined) return;
      setHours(parseEnvelope(text, DATA_VERSION, parseHours));
      toast.success("Data imported");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    }
  }

  return (
    <TooltipProvider>
      <main className="mx-auto flex max-w-5xl flex-col gap-6 p-6 md:p-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              Work<span className="text-prime-blue">Time</span>
            </h1>
            <p className="text-muted-foreground">Theme preview</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void handleImport()}>
              <UploadIcon /> Import
            </Button>
            <Button onClick={() => downloadExport(hours, DATA_VERSION)}>
              <DownloadIcon /> Export
            </Button>
          </div>
        </header>

        <div className="flex flex-wrap gap-2">
          {primeSwatches.map(([name, className]) => (
            <Badge key={name} className={`${className} text-background`}>
              {name}
            </Badge>
          ))}
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Today</CardTitle>
              <CardDescription>Drag the sliders</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              {categories.map((c) => (
                <div key={c} className="flex flex-col gap-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm text-muted-foreground">{chartConfig[c].label}</span>
                    <span
                      className="font-mono text-lg tabular-nums"
                      style={{ color: chartConfig[c].color }}
                    >
                      {hours[c].toFixed(2)} h
                    </span>
                  </div>
                  <Slider
                    value={[hours[c]]}
                    min={0}
                    max={8}
                    step={0.25}
                    onValueChange={(v) =>
                      setHours((h) => ({ ...h, [c]: Array.isArray(v) ? v[0] : v }))
                    }
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Distribution</CardTitle>
              <CardDescription>Donut chart in the prime palette</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfig} className="mx-auto aspect-square max-h-80">
                <PieChart>
                  <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={chartData}
                    dataKey="hours"
                    nameKey="category"
                    innerRadius="60%"
                    strokeWidth={4}
                    stroke="var(--card)"
                  >
                    <Label
                      content={({ viewBox }) =>
                        viewBox && "cx" in viewBox ? (
                          <text
                            x={viewBox.cx}
                            y={viewBox.cy}
                            textAnchor="middle"
                            dominantBaseline="middle"
                          >
                            <tspan
                              x={viewBox.cx}
                              y={viewBox.cy}
                              className="fill-foreground font-mono text-3xl font-semibold"
                            >
                              {total.toFixed(2)}
                            </tspan>
                            <tspan
                              x={viewBox.cx}
                              y={(viewBox.cy ?? 0) + 26}
                              className="fill-muted-foreground"
                            >
                              hours
                            </tspan>
                          </text>
                        ) : null
                      }
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>
            </CardContent>
          </Card>
        </div>
      </main>
      <Toaster />
    </TooltipProvider>
  );
}
