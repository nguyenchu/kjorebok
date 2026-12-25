"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type {
  CreateVehicleDto,
  ElectricityPlan,
  EnergyPrices,
  EnergyType,
  PriceArea,
  UpdateVehicleDto,
  UpdateUserSettingsDto,
  UserSettings,
  Vehicle,
  VehicleType,
} from "@kjorebok/shared";
import { PriceFetchNote } from "@/lib/PriceFetchNote";

const TYPE_LABELS: Record<VehicleType, string> = {
  PRIVATE: "Privatbil",
  COMPANY: "Firmabil",
  WORK: "Yrkesbil",
};

const TYPE_ORDER: VehicleType[] = ["PRIVATE", "COMPANY", "WORK"];

const ENERGY_LABELS: Record<EnergyType, string> = {
  PETROL: "Bensin",
  DIESEL: "Diesel",
  HYBRID: "Hybrid",
  ELECTRIC: "Elbil",
};

const PRICE_AREA_LABELS: Record<PriceArea, string> = {
  NO1: "Østlandet (NO1)",
  NO2: "Sørlandet (NO2)",
  NO3: "Midt-Norge (NO3)",
  NO4: "Nord-Norge (NO4)",
  NO5: "Vestlandet (NO5)",
};

const PRICE_AREAS: PriceArea[] = ["NO1", "NO2", "NO3", "NO4", "NO5"];

const FAST_CHARGE_STEPS = [0, 20, 40, 60, 80, 100];

const ELECTRICITY_PLAN_LABELS: Record<ElectricityPlan, string> = {
  SPOT: "Spotpris med strømstøtte",
  NORGESPRIS: "Norgespris",
  FIXED: "Fast pris (felles lader)",
  SPOT_MARKUP: "Spot + påslag (felles lader)",
};

const ELECTRICITY_PLANS: ElectricityPlan[] = ["SPOT", "NORGESPRIS", "FIXED", "SPOT_MARKUP"];

/** Plans billed by a shared charger such as PlugPay, which need the user's own price. */
function needsHomePrice(plan: ElectricityPlan): boolean {
  return plan === "FIXED" || plan === "SPOT_MARKUP";
}

/** Accepts "3,5" and "3.5"; a påslag may be 0. */
function parsePrice(input: string): number | null {
  const value = Number(input.trim().replace(",", "."));
  return input.trim() !== "" && Number.isFinite(value) && value >= 0 ? value : null;
}

const ENERGY_ORDER: EnergyType[] = ["ELECTRIC", "PETROL", "DIESEL", "HYBRID"];

function consumptionUnit(energyType: EnergyType): string {
  return energyType === "ELECTRIC" ? "kWh/100 km" : "l/100 km";
}

function formatNumber(value: number): string {
  return value.toLocaleString("nb-NO", { maximumFractionDigits: 1 });
}

/** "Elbil · 18 kWh/100 km (standard)", or null when no energy type is set. */
function describeEnergy(vehicle: Vehicle): string | null {
  if (!vehicle.energyType) return null;
  const value = vehicle.consumption ?? vehicle.defaultConsumption;
  const suffix = vehicle.consumption === null ? " (standard)" : "";
  const consumption = value === null ? "" : ` · ${formatNumber(value)} ${consumptionUnit(vehicle.energyType)}${suffix}`;
  return `${ENERGY_LABELS[vehicle.energyType]}${consumption}`;
}

/** Accepts both "6,5" and "6.5". Empty means "use the default". */
function parseConsumption(input: string): number | null | "invalid" {
  const trimmed = input.trim().replace(",", ".");
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : "invalid";
}

const REGISTRATION_PATTERN = /^[A-ZÆØÅ]{2}\s?\d{5}$/;

function normalizeRegistration(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, " ");
}

interface VehicleFormState {
  id: string | null;
  label: string;
  registration: string;
  type: VehicleType;
  isDefault: boolean;
  energyType: EnergyType | null;
  /** Kept as text so "6," can be typed on the way to "6,5". */
  consumption: string;
}

const EMPTY_FORM: VehicleFormState = {
  id: null,
  label: "",
  registration: "",
  type: "PRIVATE",
  isDefault: false,
  energyType: null,
  consumption: "",
};

const inputStyle = {
  padding: "0.65rem 0.85rem",
  border: "1px solid var(--border)",
  borderRadius: "10px",
  fontSize: "0.95rem",
} as const;

export default function VehiclesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<VehicleFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [prices, setPrices] = useState<EnergyPrices | null>(null);
  /** A plan picked that needs a price, shown until the price is saved with it. */
  const [pendingPlan, setPendingPlan] = useState<ElectricityPlan | null>(null);
  const [priceDraft, setPriceDraft] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    api
      .get<Vehicle[]>("/vehicles")
      .then(setVehicles)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    api
      .get<UserSettings>("/settings")
      .then(setSettings)
      // Settings only refine cost estimates; the page works without them.
      .catch(() => setSettings(null));
    api.get<EnergyPrices>("/prices").then(setPrices).catch(() => setPrices(null));
  }, [user, authLoading, router]);

  const reload = async () => {
    const result = await api.get<Vehicle[]>("/vehicles");
    setVehicles(result);
  };

  const openNew = () => setForm({ ...EMPTY_FORM });
  const openEdit = (vehicle: Vehicle) =>
    setForm({
      id: vehicle.id,
      label: vehicle.label,
      registration: vehicle.registration,
      type: vehicle.type,
      isDefault: vehicle.isDefault,
      energyType: vehicle.energyType,
      consumption: vehicle.consumption === null ? "" : formatNumber(vehicle.consumption),
    });
  const closeForm = () => setForm(null);

  const handleSave = async () => {
    if (!form) return;

    const label = form.label.trim();
    const registration = normalizeRegistration(form.registration);

    if (!label) {
      alert("Kjøretøyet må ha et navn.");
      return;
    }
    if (!REGISTRATION_PATTERN.test(registration)) {
      alert("Registreringsnummeret må være to bokstaver og fem siffer, for eksempel AB 12345.");
      return;
    }
    const consumption = form.energyType ? parseConsumption(form.consumption) : null;
    if (consumption === "invalid") {
      alert("Forbruket må være et tall, for eksempel 6,5.");
      return;
    }

    setSaving(true);
    try {
      if (form.id) {
        const body: UpdateVehicleDto = {
          label,
          registration,
          type: form.type,
          isDefault: form.isDefault,
          energyType: form.energyType,
          consumption,
        };
        await api.patch<Vehicle>(`/vehicles/${form.id}`, body);
      } else {
        const body: CreateVehicleDto = {
          label,
          registration,
          type: form.type,
          isDefault: form.isDefault,
          energyType: form.energyType,
          consumption,
        };
        await api.post<Vehicle>("/vehicles", body);
      }
      await reload();
      closeForm();
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke lagre kjøretøyet.");
    } finally {
      setSaving(false);
    }
  };

  const updateSettings = async (change: UpdateUserSettingsDto) => {
    if (!settings) return;
    const previous = settings;
    setSettings({ ...settings, ...change });
    try {
      setSettings(await api.patch<UserSettings>("/settings", change));
    } catch (e: any) {
      setSettings(previous);
      alert(e.message ?? "Kunne ikke lagre innstillingen.");
    }
  };

  const shownPlan = pendingPlan ?? settings?.electricityPlan ?? "SPOT";

  const choosePlan = (plan: ElectricityPlan) => {
    if (!settings) return;
    if (needsHomePrice(plan)) {
      // Saved together with its price, since the API refuses one without the other.
      setPendingPlan(plan === settings.electricityPlan ? null : plan);
      setPriceDraft(settings.homeChargePrice === null ? "" : String(settings.homeChargePrice).replace(".", ","));
      return;
    }
    setPendingPlan(null);
    void updateSettings({ electricityPlan: plan });
  };

  const saveHomePrice = () => {
    const price = parsePrice(priceDraft);
    if (price === null) {
      alert("Skriv prisen som et tall, for eksempel 3,50.");
      return;
    }
    setPendingPlan(null);
    void updateSettings({ electricityPlan: shownPlan, homeChargePrice: price });
  };

  const hasElectric = vehicles.some((vehicle) => vehicle.energyType === "ELECTRIC");

  const handleSetDefault = async (vehicle: Vehicle) => {
    if (vehicle.isDefault) return;
    setBusyId(vehicle.id);
    try {
      await api.patch<Vehicle>(`/vehicles/${vehicle.id}`, { isDefault: true });
      await reload();
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke oppdatere kjøretøyet.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (vehicle: Vehicle) => {
    if (
      !confirm(
        `Slett ${vehicle.label}? Turer som er registrert på kjøretøyet beholdes, men mister koblingen.`
      )
    ) {
      return;
    }
    setBusyId(vehicle.id);
    try {
      await api.delete(`/vehicles/${vehicle.id}`);
      await reload();
    } catch (e: any) {
      alert(e.message ?? "Kunne ikke slette kjøretøyet.");
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || !user) return null;

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "2rem 1rem 3.5rem" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "1.5rem",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div>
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
          <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.03em" }}>Kjøretøy</h1>
          <p style={{ color: "var(--text-muted)", fontSize: "0.95rem", marginTop: "0.3rem" }}>
            Nye turer registreres på standardkjøretøyet. Registreringsnummeret følger med i kjøreboken og
            rapportene, som Skatteetaten krever.
          </p>
        </div>
        <button
          onClick={openNew}
          style={{
            padding: "0.7rem 1.1rem",
            background: "var(--text)",
            color: "#fff",
            border: "none",
            borderRadius: "999px",
            fontWeight: 700,
            cursor: "pointer",
            fontSize: "0.9rem",
          }}
        >
          + Nytt kjøretøy
        </button>
      </div>

      {loading && <p style={{ color: "var(--text-muted)" }}>Laster kjøretøy…</p>}
      {error && <p style={{ color: "var(--danger)" }}>{error}</p>}

      {!loading && vehicles.length === 0 && !error && (
        <div
          style={{
            background: "var(--surface)",
            border: "1px dashed var(--border)",
            borderRadius: "16px",
            padding: "2rem",
            textAlign: "center",
            color: "var(--text-muted)",
          }}
        >
          <p style={{ fontSize: "1rem", marginBottom: "0.35rem" }}>Ingen kjøretøy registrert ennå.</p>
          <p>Legg inn bilen du kjører, så knyttes nye turer automatisk til den.</p>
        </div>
      )}

      {vehicles.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {vehicles.map((vehicle) => (
            <div
              key={vehicle.id}
              style={{
                background: "rgba(255,255,255,0.96)",
                border: "1px solid var(--border)",
                borderRadius: "16px",
                padding: "1rem 1.2rem",
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: "0.8rem",
                alignItems: "center",
                opacity: busyId === vehicle.id ? 0.5 : 1,
              }}
            >
              <div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "1.05rem",
                    marginBottom: "0.2rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                  }}
                >
                  {vehicle.label}
                  {vehicle.isDefault && (
                    <span
                      style={{
                        background: "rgba(37,99,235,0.12)",
                        color: "#1d4ed8",
                        borderRadius: "999px",
                        padding: "0.15rem 0.6rem",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        letterSpacing: "0.02em",
                      }}
                    >
                      STANDARD
                    </span>
                  )}
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
                  {vehicle.registration} · {TYPE_LABELS[vehicle.type]}
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginTop: "0.15rem" }}>
                  {describeEnergy(vehicle) ?? "Drivstoff ikke valgt – kostnad per tur vises ikke"}
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                {!vehicle.isDefault && (
                  <button
                    onClick={() => handleSetDefault(vehicle)}
                    disabled={busyId === vehicle.id}
                    style={{
                      padding: "0.4rem 0.8rem",
                      background: "rgba(255,255,255,0.92)",
                      border: "1px solid var(--border)",
                      borderRadius: "999px",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      color: "var(--text)",
                      cursor: "pointer",
                    }}
                  >
                    Sett som standard
                  </button>
                )}
                <button
                  onClick={() => openEdit(vehicle)}
                  style={{
                    padding: "0.4rem 0.8rem",
                    background: "rgba(255,255,255,0.92)",
                    border: "1px solid var(--border)",
                    borderRadius: "999px",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    color: "var(--text)",
                    cursor: "pointer",
                  }}
                >
                  Rediger
                </button>
                <button
                  onClick={() => handleDelete(vehicle)}
                  disabled={busyId === vehicle.id}
                  style={{
                    padding: "0.4rem 0.8rem",
                    background: "none",
                    border: "1px solid var(--border)",
                    borderRadius: "999px",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    cursor: "pointer",
                  }}
                >
                  Slett
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <PriceFetchNote
        prices={prices}
        fuel={vehicles.some((vehicle) => vehicle.energyType !== null && vehicle.energyType !== "ELECTRIC")}
        electricity={hasElectric}
        area={settings?.priceArea}
        style={{ marginTop: "0.9rem" }}
      />

      {settings && hasElectric && (
        <div
          style={{
            marginTop: "1.5rem",
            background: "rgba(255,255,255,0.96)",
            border: "1px solid var(--border)",
            borderRadius: "16px",
            padding: "1.1rem 1.2rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <div>
            <h2 style={{ fontWeight: 800, fontSize: "1.1rem" }}>Strømpris for elbil</h2>
            <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginTop: "0.2rem" }}>
              Brukes til å anslå hva turene koster. Spotpriser fra hvakosterstrommen.no.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
              Strømavtale hjemme
            </span>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {ELECTRICITY_PLANS.map((plan) => {
                const active = shownPlan === plan;
                return (
                  <button
                    key={plan}
                    type="button"
                    onClick={() => choosePlan(plan)}
                    style={{
                      padding: "0.5rem 0.9rem",
                      borderRadius: "999px",
                      border: "1px solid var(--border)",
                      background: active ? "var(--text)" : "rgba(255,255,255,0.92)",
                      color: active ? "#fff" : "var(--text)",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {ELECTRICITY_PLAN_LABELS[plan]}
                  </button>
                );
              })}
            </div>
          </div>

          {needsHomePrice(shownPlan) && (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
              <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
                {shownPlan === "FIXED" ? "Pris per kWh, inkl. mva" : "Påslag per kWh på toppen av spot, inkl. mva"}
              </span>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <input
                  type="text"
                  inputMode="decimal"
                  value={pendingPlan ? priceDraft : String(settings.homeChargePrice ?? "").replace(".", ",")}
                  onFocus={() => {
                    if (!pendingPlan) {
                      setPendingPlan(shownPlan);
                      setPriceDraft(String(settings.homeChargePrice ?? "").replace(".", ","));
                    }
                  }}
                  onChange={(e) => setPriceDraft(e.target.value)}
                  placeholder={shownPlan === "FIXED" ? "f.eks. 3,50" : "f.eks. 0,50"}
                  maxLength={6}
                  style={{ ...inputStyle, width: "8rem" }}
                />
                <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>kr/kWh</span>
                {pendingPlan && (
                  <button
                    type="button"
                    onClick={saveHomePrice}
                    style={{
                      padding: "0.5rem 0.9rem",
                      background: "var(--text)",
                      color: "#fff",
                      border: "none",
                      borderRadius: "999px",
                      fontWeight: 700,
                      cursor: "pointer",
                      fontSize: "0.85rem",
                    }}
                  >
                    Lagre
                  </button>
                )}
              </div>
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Prisen du betaler for lading, for eksempel i PlugPay-appen eller på fakturaen.
              </span>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
              Prisområde der du lader hjemme
            </span>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {PRICE_AREAS.map((area) => {
                const active = settings.priceArea === area;
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => void updateSettings({ priceArea: active ? null : area })}
                    style={{
                      padding: "0.5rem 0.9rem",
                      borderRadius: "999px",
                      border: "1px solid var(--border)",
                      background: active ? "var(--text)" : "rgba(255,255,255,0.92)",
                      color: active ? "#fff" : "var(--text)",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {PRICE_AREA_LABELS[area]}
                  </button>
                );
              })}
            </div>
            {!settings.priceArea && (
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                Uten valgt område brukes snittet for hele landet.
              </span>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
              Omtrent hvor mye lader du på hurtiglader?
            </span>
            <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
              {FAST_CHARGE_STEPS.map((share) => {
                const active = settings.fastChargeShare === share;
                return (
                  <button
                    key={share}
                    type="button"
                    onClick={() => void updateSettings({ fastChargeShare: share })}
                    style={{
                      padding: "0.5rem 0.9rem",
                      borderRadius: "999px",
                      border: "1px solid var(--border)",
                      background: active ? "var(--text)" : "rgba(255,255,255,0.92)",
                      color: active ? "#fff" : "var(--text)",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {share} %
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {form && (
        <div
          onClick={closeForm}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(15,23,42,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: "20px",
              width: "100%",
              maxWidth: "520px",
              maxHeight: "90vh",
              overflow: "auto",
              boxShadow: "0 40px 80px rgba(15,23,42,0.24)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                padding: "1.25rem 1.5rem",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <h2 style={{ fontWeight: 800, fontSize: "1.2rem" }}>
                {form.id ? "Rediger kjøretøy" : "Nytt kjøretøy"}
              </h2>
              <button
                onClick={closeForm}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "1.4rem",
                  color: "var(--text-muted)",
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>

            <div
              style={{ padding: "1.25rem 1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}
            >
              <label style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>Navn</span>
                <input
                  type="text"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  placeholder="f.eks. Familiebilen"
                  maxLength={80}
                  style={inputStyle}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
                  Registreringsnummer
                </span>
                <input
                  type="text"
                  value={form.registration}
                  onChange={(e) => setForm({ ...form, registration: e.target.value })}
                  placeholder="AB 12345"
                  maxLength={9}
                  style={{ ...inputStyle, textTransform: "uppercase" }}
                />
              </label>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>Type</span>
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  {TYPE_ORDER.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setForm({ ...form, type: option })}
                      style={{
                        padding: "0.5rem 0.9rem",
                        borderRadius: "999px",
                        border: "1px solid var(--border)",
                        background: form.type === option ? "var(--text)" : "rgba(255,255,255,0.92)",
                        color: form.type === option ? "#fff" : "var(--text)",
                        fontSize: "0.85rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {TYPE_LABELS[option]}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
                  Drivstoff
                </span>
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  {ENERGY_ORDER.map((option) => {
                    const active = form.energyType === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        // Litres and kWh are different units, so a new type starts empty.
                        onClick={() =>
                          setForm({
                            ...form,
                            energyType: active ? null : option,
                            consumption: active || form.energyType !== option ? "" : form.consumption,
                          })
                        }
                        style={{
                          padding: "0.5rem 0.9rem",
                          borderRadius: "999px",
                          border: "1px solid var(--border)",
                          background: active ? "var(--text)" : "rgba(255,255,255,0.92)",
                          color: active ? "#fff" : "var(--text)",
                          fontSize: "0.85rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {ENERGY_LABELS[option]}
                      </button>
                    );
                  })}
                </div>
                <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                  Brukes til å anslå hva turene koster. Du registrerer aldri tanking eller lading.
                </span>
              </div>

              {form.energyType && (
                <label style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-soft)" }}>
                    Forbruk ({consumptionUnit(form.energyType)})
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.consumption}
                    onChange={(e) => setForm({ ...form, consumption: e.target.value })}
                    placeholder="Tomt = standard"
                    maxLength={6}
                    style={inputStyle}
                  />
                  <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    Valgfritt. La feltet stå tomt for å bruke et typisk forbruk.
                  </span>
                </label>
              )}

              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                />
                <span style={{ fontSize: "0.9rem", color: "var(--text)" }}>
                  Bruk som standard for nye turer
                </span>
              </label>
            </div>

            <div
              style={{
                padding: "1rem 1.5rem",
                borderTop: "1px solid var(--border)",
                display: "flex",
                justifyContent: "flex-end",
                gap: "0.6rem",
              }}
            >
              <button
                onClick={closeForm}
                disabled={saving}
                style={{
                  padding: "0.6rem 1.1rem",
                  background: "rgba(255,255,255,0.92)",
                  border: "1px solid var(--border)",
                  borderRadius: "999px",
                  fontWeight: 600,
                  cursor: saving ? "default" : "pointer",
                  color: "var(--text)",
                  fontSize: "0.9rem",
                }}
              >
                Avbryt
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                style={{
                  padding: "0.6rem 1.1rem",
                  background: "var(--text)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "999px",
                  fontWeight: 700,
                  cursor: saving ? "default" : "pointer",
                  fontSize: "0.9rem",
                  opacity: saving ? 0.6 : 1,
                }}
              >
                {saving ? "Lagrer…" : "Lagre"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
