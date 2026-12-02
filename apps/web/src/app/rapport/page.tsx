"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { KjorebokReportResponse, TripPurpose, UserSettings, Vehicle } from "@kjorebok/shared";
import { format, parseISO } from "date-fns";
import { nb } from "date-fns/locale";

const MONTHS = [
  "Januar", "Februar", "Mars", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Desember",
];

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
    purpose: "WORK",
  });
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [report, setReport] = useState<KjorebokReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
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
        <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.03em" }}>Kjøregodtgjørelse</h1>
        <p style={{ color: "var(--text-muted)", fontSize: "0.95rem", marginTop: "0.3rem" }}>
          Oppsummering av registrerte turer med satsene for kilometergodtgjørelse. Last ned som PDF eller CSV
          når tallene ser riktige ut.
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
            onChange={(e) => setFilters({ ...filters, year: Number(e.target.value) })}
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
            onChange={(e) =>
              setFilters({ ...filters, month: e.target.value === "" ? null : Number(e.target.value) })
            }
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
            onChange={(e) =>
              setFilters({ ...filters, vehicleId: e.target.value === "" ? null : e.target.value })
            }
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
            onChange={(e) => setFilters({ ...filters, purpose: e.target.value as PurposeFilter })}
            style={selectStyle}
          >
            <option value="WORK">Yrkeskjøring</option>
            <option value="PRIVATE">Privat</option>
            <option value="ALL">Alle turer</option>
          </select>
        </label>

        <div style={{ display: "flex", gap: "0.4rem", marginLeft: "auto" }}>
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
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "0.75rem",
              marginBottom: "1.25rem",
            }}
          >
            {[
              { label: "Turer", value: String(totals.tripCount) },
              { label: "Yrkeskjøring", value: `${totals.workKm.toFixed(1)} km` },
              { label: "Privat", value: `${totals.privateKm.toFixed(1)} km` },
              { label: "Å utbetale", value: formatKr(totals.gross) },
              { label: "Skattefritt", value: formatKr(totals.taxFree) },
              { label: "Skattepliktig", value: formatKr(totals.taxable) },
            ].map((tile) => (
              <div
                key={tile.label}
                style={{
                  background: "rgba(255,255,255,0.96)",
                  border: "1px solid var(--border)",
                  borderRadius: "14px",
                  padding: "0.9rem 1rem",
                }}
              >
                <div style={{ color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 600 }}>
                  {tile.label}
                </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, marginTop: "0.25rem" }}>
                  {tile.value}
                </div>
              </div>
            ))}
          </div>

          {(() => {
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
              </div>
            );
          })()}

          {(totals.unverifiedRate || totals.missingPurpose > 0 || totals.odometerMismatches > 0) && (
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
              {totals.unverifiedRate && (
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

          {totals.cost.tripsWithoutCost < totals.tripCount && (
            <div
              style={{
                background: "rgba(255,255,255,0.96)",
                border: "1px solid var(--border)",
                borderRadius: "16px",
                padding: "1rem 1.1rem",
                marginBottom: "1.25rem",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>Estimert drivstoff- og strømkostnad</div>
              <div style={{ color: "var(--text-muted)", fontSize: "0.8rem", marginTop: "0.15rem" }}>
                Anslag ut fra distanse, forbruk og snittpriser. Ikke en del av kjøreboken, og kommer ikke med i
                CSV eller PDF.
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "0.75rem",
                  marginTop: "0.85rem",
                }}
              >
                {[
                  { label: "Kostnad jobb", value: formatEstimate(totals.cost.work) },
                  { label: "Godtgjørelse jobb", value: formatKr(totals.gross) },
                  {
                    label: totals.gross >= totals.cost.work ? "Godtgjørelse over kostnad" : "Kostnad over godtgjørelse",
                    value: formatEstimate(Math.abs(totals.gross - totals.cost.work)),
                  },
                  { label: "Kostnad privat", value: formatEstimate(totals.cost.private) },
                ].map((tile) => (
                  <div key={tile.label}>
                    <div style={{ color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 600 }}>
                      {tile.label}
                    </div>
                    <div style={{ fontSize: "1.15rem", fontWeight: 800, marginTop: "0.2rem" }}>{tile.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ color: "var(--text-muted)", fontSize: "0.78rem", marginTop: "0.85rem", lineHeight: 1.6 }}>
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
                <div>Drivstoffpriser fra SSB. Strømpriser fra hvakosterstrommen.no.</div>
              </div>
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
                      {["Dato", "Fra", "Til", "Formål", "Kjøretøy", "Distanse", "Godtgjørelse", "Est. kostnad"].map(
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
                        {/* Kjøregodtgjørelse gjelder bare yrkeskjøring — et beløp
                            på en privattur motsier totalen, som holder dem utenfor. */}
                        <td style={cellStyle}>
                          {row.purpose === "WORK" ? formatKr(row.allowance.gross) : "—"}
                        </td>
                        <td style={{ ...cellStyle, color: "var(--text-muted)" }}>
                          {row.cost ? formatEstimate(row.cost.amount) : "—"}
                        </td>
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
