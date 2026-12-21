/**
 * Typical annual gross salary of a full-time employee per currency, used only
 * to give the money sliders a sensible default range (≈ 3 × typical). Rounded;
 * medians where available, otherwise averages. Researched December 2026:
 *
 * EUR Destatis 2025 (DE median, full-time) · USD BLS CPS 2024 · GBP ONS ASHE 2025 ·
 * JPY NTA 2023 (avg) · CHF BFS LSE 2024 · CNY NBS 2024 (avg) · INR PLFS 2023-24 (avg) ·
 * KRW NTS 2023 · CAD StatCan 2024 · AUD ABS AWE 2025 (avg) · NZD Stats NZ 2025 ·
 * SEK SCB 2025 · NOK SSB 2025 · DKK DST 2025 · PLN GUS 2024 · CZK CZSO 2025 ·
 * HUF KSH 2025 · TRY SGK 2025/26 (avg, high inflation: projected 2026 level) ·
 * BRL IBGE 2025 (avg, 13 salaries) · MXN IMSS 2025 (avg) · ZAR Stats SA 2025 (avg) ·
 * SGD MOM 2025 · HKD C&SD 2025 (13 salaries) · ILS CBS 2025 (avg) ·
 * AED FCSC/LFS 2024 (secondary source) · THB NSO LFS 2025 (avg)
 */
export const TYPICAL_YEARLY_SALARY: Readonly<Record<string, number>> = {
  EUR: 54_000,
  USD: 60_000,
  GBP: 39_000,
  JPY: 5_300_000,
  CHF: 84_000,
  CNY: 100_000,
  INR: 250_000,
  KRW: 43_000_000,
  CAD: 70_000,
  AUD: 100_000,
  NZD: 72_000,
  SEK: 460_000,
  NOK: 700_000,
  DKK: 580_000,
  PLN: 82_000,
  CZK: 530_000,
  HUF: 6_800_000,
  TRY: 800_000,
  BRL: 46_000,
  MXN: 230_000,
  ZAR: 360_000,
  SGD: 69_000,
  HKD: 280_000,
  ILS: 170_000,
  AED: 120_000,
  THB: 190_000,
};

/** Typical yearly salary for a currency; unknown codes/symbols fall back to EUR. */
export function typicalYearlySalary(currency: string): number {
  return TYPICAL_YEARLY_SALARY[currency.trim().toUpperCase()] ?? TYPICAL_YEARLY_SALARY.EUR;
}
