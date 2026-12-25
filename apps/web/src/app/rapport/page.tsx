"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PriceFetchNote } from "@/lib/PriceFetchNote";
import type { EnergyPrices, KjorebokReportResponse, PlanStatus, TripPurpose, UserSettings, Vehicle } from "@kjorebok/shared";
import { formatTripCost, SOURCE_STATE_RATE, SOURCE_TAX_FREE_RATE } from "@kjorebok/shared";
import { format, parseISO } from "date-fns";
import { nb } from "date-fns/locale";

const MONTHS = [
  "Januar", "Februar", "Mars", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Desember",
];

/** Says which plan the user is on, and what Pro adds when downloads are locked. */
function PlanNote({ plan }: { plan: PlanStatus }) {
  const style = { fontSize: "0.78rem", color: "var(--text-soft)" } as const;
  if (plan.plan === "PRO") {
    return (
      <span style={style}>
        Pro{plan.proUntil && new Date(plan.proUntil).getFullYear() < 3000
          ? ` til ${format(parseISO(plan.proUntil), "d. MMM yyyy", { locale: nb })}`
          : ""}
      </span>
    );
  }
  if (!plan.enforced) return null;
  return (
    <span style={style}>
      Gratis: {plan.tripsThisMonth}/{plan.tripLimit} turer denne måneden. Nedlasting krever Pro, som kjøpes i mobilappen.
    </span>
  );
}

type PurposeFilter = TripPurpose | "ALL";

interface Filters {
  year: number;
  month: number | null;
  vehicleId: string | null;
  purpose: PurposeFilter;
}

function buildQuery(filters: Filters): string {
  const params = new URLSearchParams();
  params.set("year", String(filters.year));
  if (filters.month !== null) params.set("month", String(filters.month));
  if (filters.vehicleId) params.set("vehicleId", filters.vehicleId);
  if (filters.purpose !== "ALL") params.set("purpose", filters.purpose);
  return params.toString();
}

function formatKr(value: number): string {
  return new Intl.NumberFormat("nb-NO", { style: "currency", currency: "NOK" }).format(value);
}

/** Whole kroner for estimates; the godtgjørelse keeps its øre. */
function formatEstimate(value: number): string {
  return new Intl.NumberFormat("nb-NO", {
    style: "currency",
    currency: "NOK",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatRate(value: number): string {
  return value.toLocaleString("nb-NO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Accepts "3,5" and "3.5". */
function parseRate(input: string): number | null {
  const value = Number(input.trim().replace(",", "."));
  return input.trim() !== "" && Number.isFinite(value) && value >= 0 && value <= 20 ? value : null;
}

function formatKm(meters: number): string {
  return `${(meters / 1000).toFixed(1)} km`;
}

const selectStyle = {
  padding: "0.55rem 0.75rem",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  fontSize: "0.9rem",
  background: "#fff",
  color: "var(--text)",
} as const;

const cardStyle = {
  background: "rgba(255,255,255,0.96)",
  border: "1px solid var(--border)",
  borderRadius: "16px",
  padding: "1rem 1.1rem",
  marginBottom: "1.25rem",
} as const;

const tileGridStyle = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
  gap: "0.75rem",
  marginTop: "0.85rem",
} as const;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: "1.15rem", fontWeight: 800, marginTop: "0.2rem" }}>{value}</div>
    </div>
  );
}

function formatAmount(value: number, unit: string): string {
  return `${value.toLocaleString("nb-NO", { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`;
}

const cellStyle = {
  padding: "0.6rem 0.7rem",
  borderBottom: "1px solid var(--border)",
  fontSize: "0.85rem",
  whiteSpace: "nowrap",
} as const;

export default function ReportPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const currentYear = new Date().getFullYear();
  const [filters, setFilters] = useState<Filters>({
    year: currentYear,
    month: null,
    vehicleId: null,
    purpose: "ALL",
  });
  // Functional update, so two quick changes in a row do not drop the first.
  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [report, setReport] = useState<KjorebokReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [plan, setPlan] = useState<PlanStatus | null>(null);
  const [prices, setPrices] = useState<EnergyPrices | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  /** Kept as text so "3," can be typed on the way to "3,50"; null when not editing. */
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);

  const startEditing = (row: { id: string; purposeNote: string | null }) => {
    setEditingId(row.id);
    setDraft(row.purposeNote ?? "");
  };

  const commitEdit = async (rowId: string, original: string | null) => {
    const next = draft.trim() || null;
    setEditingId(null);
    if (next === original) return;

    setSavingId(rowId);
    try {
      await api.patch(`/trips/${rowId}`, { purposeNote: next });
      // Patch the row locally: refetching would rebuild the whole table and
      // lose your place halfway through filling a month in.
      setReport((current) =>
        current
          ? {
              ...current,
              rows: current.rows.map((r) => (r.id === rowId ? { ...r, purposeNote: next } : r)),
              totals: {
                ...current.totals,
                missingPurpose: current.rows.filter(
                  (r) => r.purpose === "WORK" && !(r.id === rowId ? next : r.purposeNote)
                ).length,
              },
            }
          : current
      );
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke lagre formålet.");
    } finally {
      setSavingId(null);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    api.get<Vehicle[]>("/vehicles").then(setVehicles).catch(() => setVehicles([]));
  }, [user, authLoading, router]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<KjorebokReportResponse>(`/trips/report?${buildQuery(filters)}`);
      setReport(result);
    } catch (e: any) {
      setError(e.message ?? "Kunne ikke hente rapporten.");
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    if (authLoading || !user) return;
    api.get<PlanStatus>("/plan").then(setPlan).catch(() => setPlan(null));
    api.get<EnergyPrices>("/prices").then(setPrices).catch(() => setPrices(null));
  }, [authLoading, user]);

  useEffect(() => {
    if (authLoading || !user) return;
    void loadReport();
  }, [authLoading, user, loadReport]);

  const saveEmployerRate = async (employerRate: number | null) => {
    setSavingRate(true);
    try {
      await api.patch<UserSettings>("/settings", { employerRate });
      setRateDraft(null);
      await loadReport();
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke lagre satsen.");
    } finally {
      setSavingRate(false);
    }
  };

  const handleDownload = async (kind: "csv" | "pdf") => {
    setExporting(kind);
    try {
      const path = kind === "pdf" ? "/trips/report.pdf" : "/trips/export.csv";
      const blob = await api.getBlob(`${path}?${buildQuery(filters)}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kjorebok-${filters.year}${filters.month ? `-${String(filters.month).padStart(2, "0")}` : ""}.${kind}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke laste ned rapporten.");
    } finally {
      setExporting(null);
    }
  };

  const yearOptions = useMemo(
    () => Array.from({ length: 5 }, (_, index) => currentYear - index),
    [currentYear]
  );

  if (authLoading || !user) return null;

  const totals = report?.totals;
  // Godtgjørelse only means something when the period has work trips.
  const hasWork = (totals?.workTripCount ?? 0) > 0;
  const hasCost = totals ? totals.cost.tripsWithoutCost < totals.tripCount : false;
  let kwh = 0;
  let litres = 0;
  let costedMeters = 0;
  for (const row of report?.rows ?? []) {
    if (!row.cost) continue;
    if (row.cost.unit === "kWh") kwh += row.cost.energyUsed;
    else litres += row.cost.energyUsed;
    costedMeters += row.distanceMeters;
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1rem 3.5rem" }}>
      <div style={{ marginBottom: "1.5rem" }}>
        <button
          onClick={() => router.push("/")}
          style={{
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            cursor: "pointer",
            fontSize: "0.85rem",
            padding: 0,
            marginBottom: "0.4rem",
          }}
        >
          ← Tilbake til turlogg
        </button>
        <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.03em" }}>Rapport</h1>
        <p style={{ color: "var(--text-muted)", fontSize: "0.95rem", marginTop: "0.3rem" }}>
          Hva kjøringen har kostet i strøm og drivstoff. Kjører du i jobben, ser du også
          kilometergodtgjørelsen. Last ned kjøreboken som PDF eller CSV.
        </p>
      </div>

      <div
        style={{
          display: "flex",
          gap: "0.6rem",
          flexWrap: "wrap",
          alignItems: "flex-end",
          marginBottom: "1.5rem",
        }}
      >
        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-soft)" }}>År</span>
          <select
            value={filters.year}
            onChange={(e) => setFilter("year", Number(e.target.value))}
            style={selectStyle}
          >
            {yearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-soft)" }}>Måned</span>
          <select
            value={filters.month ?? ""}
            onChange={(e) => setFilter("month", e.target.value === "" ? null : Number(e.target.value))}
            style={selectStyle}
          >
            <option value="">Hele året</option>
            {MONTHS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-soft)" }}>Kjøretøy</span>
          <select
            value={filters.vehicleId ?? ""}
            onChange={(e) => setFilter("vehicleId", e.target.value === "" ? null : e.target.value)}
            style={selectStyle}
          >
            <option value="">Alle kjøretøy</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.label} ({vehicle.registration})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <span style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-soft)" }}>Formål</span>
          <select
            value={filters.purpose}
            onChange={(e) => setFilter("purpose", e.target.value as PurposeFilter)}
            style={selectStyle}
          >
            <option value="ALL">Alle turer</option>
            <option value="WORK">Yrkeskjøring</option>
            <option value="PRIVATE">Privat</option>
          </select>
        </label>

        <div style={{ display: "flex", gap: "0.4rem", marginLeft: "auto", alignItems: "center", flexWrap: "wrap" }}>
          {plan && <PlanNote plan={plan} />}
          <button
            onClick={() => handleDownload("csv")}
            disabled={exporting !== null || !report}
            style={{
              padding: "0.6rem 1rem",
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--border)",
              borderRadius: "999px",
              fontWeight: 600,
              fontSize: "0.85rem",
              cursor: exporting ? "default" : "pointer",
              color: "var(--text)",
            }}
          >
            {exporting === "csv" ? "Laster…" : "Last ned CSV"}
          </button>
          <button
            onClick={() => handleDownload("pdf")}
            disabled={exporting !== null || !report}
            style={{
              padding: "0.6rem 1rem",
              background: "var(--text)",
              color: "#fff",
              border: "none",
              borderRadius: "999px",
              fontWeight: 700,
              fontSize: "0.85rem",
              cursor: exporting ? "default" : "pointer",
            }}
          >
            {exporting === "pdf" ? "Laster…" : "Last ned PDF"}
          </button>
        </div>
      </div>

      {loading && <p style={{ color: "var(--text-muted)" }}>Henter rapport…</p>}
      {error && <p style={{ color: "var(--danger)" }}>{error}</p>}

      {report && totals && !loading && (
        <>
          <div style={cardStyle}>
            <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", fontWeight: 600 }}>
              Estimert strøm- og drivstoffkostnad
            </div>
            {hasCost ? (
              <div style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.02em", marginTop: "0.2rem" }}>
                ≈ {formatEstimate(totals.cost.total)}
              </div>
            ) : (
              <div style={{ fontSize: "0.95rem", marginTop: "0.4rem" }}>
                {totals.tripCount === 0 ? (
                  "Ingen turer i denne perioden."
                ) : (
                  <>
                    Ingen anslag ennå.{" "}
                    <a href="/vehicles" style={{ color: "inherit", fontWeight: 600 }}>
                      Velg drivstoff på kjøretøyet
                    </a>{" "}
                    for å se hva turene koster.
                  </>
                )}
              </div>
            )}
            <div style={tileGridStyle}>
              <Tile label="Turer" value={String(totals.tripCount)} />
              <Tile label="Kjørt" value={`${(totals.workKm + totals.privateKm).toFixed(1)} km`} />
              {kwh > 0 && <Tile label="Strøm" value={formatAmount(kwh, "kWh")} />}
              {litres > 0 && <Tile label="Drivstoff" value={formatAmount(litres, "l")} />}
              {hasCost && costedMeters > 0 && (
                <Tile
                  label="Per km"
                  value={`${(totals.cost.total / (costedMeters / 1000)).toLocaleString("nb-NO", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })} kr`}
                />
              )}
              {hasCost && hasWork && <Tile label="Jobb" value={formatEstimate(totals.cost.work)} />}
              {hasCost && hasWork && <Tile label="Privat" value={formatEstimate(totals.cost.private)} />}
            </div>
            {hasCost && (
              <div style={{ color: "var(--text-muted)", fontSize: "0.78rem", marginTop: "0.85rem", lineHeight: 1.6 }}>
                <div>
                  Anslag ut fra distanse, forbruk og snittpriser, ikke kvitteringer. Kommer ikke med i CSV eller PDF.
                </div>
                {totals.cost.tripsWithoutCost > 0 && (
                  <div>
                    {totals.cost.tripsWithoutCost === 1
                      ? "1 tur har ikke anslag"
                      : `${totals.cost.tripsWithoutCost} turer har ikke anslag`}{" "}
                    (ikke bil, eller kjøretøyet mangler drivstoff).{" "}
                    <a href="/vehicles" style={{ color: "inherit" }}>
                      Velg drivstoff på kjøretøyet
                    </a>
                    .
                  </div>
                )}
                {!totals.cost.final && (
                  <div>Noen priser er ikke publisert ennå, så nyeste kjente pris er brukt.</div>
                )}
                {!totals.cost.verified && (
                  <div>Nettleie, hurtiglading og strømstøtte bygger på anslag som ikke er kontrollert.</div>
                )}
                <div>
                  Drivstoffpriser fra SSB. Strømpriser fra hvakosterstrommen.no. Strømavtale og prisområde
                  velger du på <a href="/vehicles" style={{ color: "inherit" }}>kjøretøysiden</a>.
                </div>
                <PriceFetchNote prices={prices} fuel={litres > 0} electricity={kwh > 0} />
              </div>
            )}
          </div>

          {hasWork && (
            <div style={cardStyle}>
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Kilometergodtgjørelse</div>
              <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginTop: "0.15rem" }}>
                For yrkeskjøring med egen bil. Det arbeidsgiveren betaler deg per kilometer.
              </div>
              <div style={tileGridStyle}>
                <Tile label="Yrkeskjøring" value={`${totals.workKm.toFixed(1)} km`} />
                <Tile label="Å utbetale" value={formatKr(totals.gross)} />
                <Tile label="Skattefritt" value={formatKr(totals.taxFree)} />
                <Tile label="Skattepliktig" value={formatKr(totals.taxable)} />
                {hasCost && (
                  <Tile
                    label={totals.gross >= totals.cost.work ? "Godtgjørelse over kostnad" : "Kostnad over godtgjørelse"}
                    value={formatEstimate(Math.abs(totals.gross - totals.cost.work))}
                  />
                )}
              </div>
            </div>
          )}

          {hasWork && (() => {
            const latest = totals.ratesUsed[totals.ratesUsed.length - 1];
            const taxFreeRate = latest?.taxFreeRate ?? 3.5;
            const chipStyle = {
              padding: "0.4rem 0.8rem",
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--border)",
              borderRadius: "999px",
              fontSize: "0.8rem",
              fontWeight: 600,
              color: "var(--text)",
              cursor: savingRate ? "default" : "pointer",
            } as const;
            return (
              <div
                style={{
                  background: "rgba(255,255,255,0.96)",
                  border: "1px solid var(--border)",
                  borderRadius: "14px",
                  padding: "0.8rem 1rem",
                  marginBottom: "1.25rem",
                  display: "flex",
                  gap: "0.6rem",
                  alignItems: "center",
                  flexWrap: "wrap",
                  fontSize: "0.87rem",
                }}
              >
                <span style={{ fontWeight: 600 }}>Sats arbeidsgiver betaler:</span>
                {rateDraft === null ? (
                  <>
                    <span>
                      {totals.employerRate !== null
                        ? `${formatRate(totals.employerRate)} kr/km (egen sats)`
                        : latest
                          ? `${formatRate(latest.stateRate)} kr/km (statens sats)`
                          : "statens sats"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRateDraft(totals.employerRate === null ? "" : formatRate(totals.employerRate))
                      }
                      style={chipStyle}
                    >
                      Endre
                    </button>
                  </>
                ) : (
                  <>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={rateDraft}
                      onChange={(e) => setRateDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setRateDraft(null);
                        if (e.key === "Enter") {
                          const rate = parseRate(rateDraft);
                          if (rate === null) alert("Skriv satsen som et tall, for eksempel 3,50.");
                          else void saveEmployerRate(rate);
                        }
                      }}
                      placeholder={`f.eks. ${formatRate(taxFreeRate)}`}
                      maxLength={6}
                      style={{ ...selectStyle, width: "6.5rem" }}
                    />
                    <span style={{ color: "var(--text-muted)" }}>kr/km</span>
                    <button
                      type="button"
                      disabled={savingRate}
                      onClick={() => {
                        const rate = parseRate(rateDraft);
                        if (rate === null) alert("Skriv satsen som et tall, for eksempel 3,50.");
                        else void saveEmployerRate(rate);
                      }}
                      style={{ ...chipStyle, background: "var(--text)", color: "#fff", border: "none" }}
                    >
                      Lagre
                    </button>
                    <button
                      type="button"
                      disabled={savingRate}
                      onClick={() => void saveEmployerRate(taxFreeRate)}
                      style={chipStyle}
                    >
                      Skattefri sats ({formatRate(taxFreeRate)})
                    </button>
                    <button
                      type="button"
                      disabled={savingRate}
                      onClick={() => void saveEmployerRate(null)}
                      style={chipStyle}
                    >
                      Statens sats
                    </button>
                    <button
                      type="button"
                      onClick={() => setRateDraft(null)}
                      style={{ ...chipStyle, border: "none", background: "none", color: "var(--text-muted)" }}
                    >
                      Avbryt
                    </button>
                  </>
                )}
                <span style={{ flexBasis: "100%", color: "var(--text-muted)", fontSize: "0.8rem" }}>
                  Bare delen opp til {formatRate(taxFreeRate)} kr/km er skattefri. Mange private arbeidsgivere
                  betaler nettopp den, og da blir ingenting skattepliktig.
                </span>
                <span style={{ flexBasis: "100%", color: "var(--text-muted)", fontSize: "0.8rem" }}>
                  Kilder:{" "}
                  <a href={SOURCE_STATE_RATE.url} target="_blank" rel="noopener noreferrer">
                    statens sats ({SOURCE_STATE_RATE.publisher})
                  </a>
                  {" · "}
                  <a href={SOURCE_TAX_FREE_RATE.url} target="_blank" rel="noopener noreferrer">
                    skattefri sats ({SOURCE_TAX_FREE_RATE.publisher})
                  </a>
                  . Kjørebok representerer ikke Skatteetaten eller staten.
                </span>
              </div>
            );
          })()}

          {((hasWork && totals.unverifiedRate) || totals.missingPurpose > 0 || totals.odometerMismatches > 0) && (
            <div
              style={{
                background: "rgba(251, 191, 36, 0.12)",
                border: "1px solid rgba(217, 119, 6, 0.3)",
                borderRadius: "14px",
                padding: "0.9rem 1.1rem",
                marginBottom: "1.25rem",
                fontSize: "0.87rem",
                color: "#92400e",
                lineHeight: 1.6,
              }}
            >
              {hasWork && totals.unverifiedRate && (
                <div>
                  Satsen for minst ett av årene er ikke kontrollert mot Skatteetaten ennå — sjekk beløpene før
                  du leverer.
                </div>
              )}
              {totals.missingPurpose > 0 && (
                <div>
                  {totals.missingPurpose === 1
                    ? "1 yrkestur mangler oppgitt formål"
                    : `${totals.missingPurpose} yrkesturer mangler oppgitt formål`}
                  . Klikk på formålsfeltet i tabellen for å fylle det inn — Skatteetaten krever formål for
                  at turen skal telle som dokumentasjon.
                </div>
              )}
              {totals.odometerMismatches > 0 && (
                <div>
                  {totals.odometerMismatches === 1
                    ? "1 tur har kilometerstand"
                    : `${totals.odometerMismatches} turer har kilometerstand`}{" "}
                  som ikke stemmer med den sporede distansen.
                </div>
              )}
            </div>
          )}

          <div
            style={{
              background: "rgba(255,255,255,0.96)",
              border: "1px solid var(--border)",
              borderRadius: "16px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                padding: "0.9rem 1.1rem",
                borderBottom: "1px solid var(--border)",
                fontWeight: 700,
                fontSize: "0.95rem",
              }}
            >
              {report.periodLabel}
              {report.vehicle && (
                <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>
                  {" · "}
                  {report.vehicle.label} ({report.vehicle.registration})
                </span>
              )}
            </div>

            {report.rows.length === 0 ? (
              <p style={{ padding: "2rem", textAlign: "center", color: "var(--text-muted)" }}>
                Ingen turer i denne perioden.
              </p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "rgba(148,163,184,0.08)" }}>
                      {[
                        "Dato",
                        "Fra",
                        "Til",
                        "Formål",
                        "Kjøretøy",
                        "Distanse",
                        "Est. kostnad",
                        ...(hasWork ? ["Godtgjørelse"] : []),
                      ].map(
                        (heading) => (
                          <th
                            key={heading}
                            style={{
                              ...cellStyle,
                              textAlign: "left",
                              fontWeight: 700,
                              color: "var(--text-soft)",
                              fontSize: "0.78rem",
                              textTransform: "uppercase",
                              letterSpacing: "0.03em",
                            }}
                          >
                            {heading}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row, index) => (
                      <tr key={`${row.startedAt}-${index}`}>
                        <td style={cellStyle}>
                          {format(parseISO(row.startedAt), "d. MMM", { locale: nb })}
                        </td>
                        <td style={{ ...cellStyle, whiteSpace: "normal", maxWidth: 200 }}>{row.from}</td>
                        <td style={{ ...cellStyle, whiteSpace: "normal", maxWidth: 200 }}>{row.to}</td>
                        <td style={{ ...cellStyle, whiteSpace: "normal", maxWidth: 260 }}>
                          {row.purpose !== "WORK" ? (
                            "Privat"
                          ) : editingId === row.id ? (
                            <input
                              autoFocus
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => void commitEdit(row.id, row.purposeNote)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") e.currentTarget.blur();
                                if (e.key === "Escape") setEditingId(null);
                              }}
                              placeholder="f.eks. Kundemøte"
                              maxLength={200}
                              style={{
                                width: "100%",
                                padding: "0.3rem 0.5rem",
                                border: "1px solid var(--text)",
                                borderRadius: "6px",
                                fontSize: "0.85rem",
                              }}
                            />
                          ) : (
                            <button
                              onClick={() => startEditing(row)}
                              title="Klikk for å skrive inn formål"
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                font: "inherit",
                                textAlign: "left",
                                cursor: "text",
                                color: row.purposeNote ? "var(--text)" : "#b45309",
                                opacity: savingId === row.id ? 0.4 : 1,
                              }}
                            >
                              {row.purposeNote ?? "Mangler formål"}
                            </button>
                          )}
                          {row.client && (
                            <span style={{ color: "var(--text-muted)" }}> · {row.client}</span>
                          )}
                        </td>
                        <td style={cellStyle}>{row.registration ?? "—"}</td>
                        <td style={cellStyle}>{formatKm(row.distanceMeters)}</td>
                        <td style={cellStyle}>{row.cost ? formatTripCost(row.cost.amount) : "—"}</td>
                        {/* Kjøregodtgjørelse gjelder bare yrkeskjøring — et beløp
                            på en privattur motsier totalen, som holder dem utenfor. */}
                        {hasWork && (
                          <td style={{ ...cellStyle, color: "var(--text-muted)" }}>
                            {row.purpose === "WORK" ? formatKr(row.allowance.gross) : "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
