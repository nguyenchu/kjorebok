import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Stack } from "expo-router";
import { api } from "@/lib/api";
import {
  getCarDevices,
  isCarBluetoothSupported,
  isCarShortcutSupported,
  listPairedDevicesForCar,
  setCarDevice,
  setSelectedVehicleId,
  syncCarShortcutVehicles,
  type CarDevice,
  type PairedDevice,
} from "@/lib/tripTracker";
import type {
  ElectricityPlan,
  EnergyPrices,
  EnergyType,
  PriceArea,
  UpdateUserSettingsDto,
  UserSettings,
  Vehicle,
  VehicleType,
} from "@kjorebok/shared";
import { describePriceFetch, SOURCE_ELECTRICITY, SOURCE_STATE_RATE, SOURCE_TAX_FREE_RATE } from "@kjorebok/shared";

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

/** kr/km. Same limits as the API and the web report. */
function parseEmployerRate(input: string): number | null {
  const rate = parsePrice(input);
  return rate !== null && rate <= 20 ? rate : null;
}

function formatRate(value: number): string {
  return value.toFixed(2).replace(".", ",");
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
  const consumption =
    value === null ? "" : ` · ${formatNumber(value)} ${consumptionUnit(vehicle.energyType)}${suffix}`;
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

export default function VehiclesScreen() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [label, setLabel] = useState("");
  const [registration, setRegistration] = useState("");
  const [type, setType] = useState<VehicleType>("PRIVATE");
  const [energyType, setEnergyType] = useState<EnergyType | null>(null);
  const [consumption, setConsumption] = useState("");
  /** Vehicle whose energy picker is open on its card. */
  const [energyFor, setEnergyFor] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [prices, setPrices] = useState<EnergyPrices | null>(null);
  /** A plan picked that needs a price, shown until the price is saved with it. */
  const [pendingPlan, setPendingPlan] = useState<ElectricityPlan | null>(null);
  const [priceDraft, setPriceDraft] = useState("");
  /** The employer rate being typed; null when the field is closed. */
  const [rateDraft, setRateDraft] = useState<string | null>(null);
  const [savingRate, setSavingRate] = useState(false);
  const [carDevices, setCarDevices] = useState<CarDevice[]>([]);
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const [pairedDevices, setPairedDevices] = useState<PairedDevice[]>([]);
  const bluetoothSupported = isCarBluetoothSupported();
  const shortcutSupported = isCarShortcutSupported();

  const load = useCallback(async () => {
    try {
      const result = await api.get<Vehicle[]>("/vehicles");
      setVehicles(result);
      syncCarShortcutVehicles(
        result.map(({ id, label, registration }) => ({ id, label, registration }))
      );
      setCarDevices(await getCarDevices());
      // Settings only refine estimates and reports; the screen works without them.
      setSettings(await api.get<UserSettings>("/settings").catch(() => null));
      setPrices(await api.get<EnergyPrices>("/prices").catch(() => null));
      const fallback = result.find((vehicle) => vehicle.isDefault) ?? result[0] ?? null;
      await setSelectedVehicleId(fallback?.id ?? null);
    } catch (error) {
      Alert.alert("Kunne ikke hente kjøretøy", error instanceof Error ? error.message : "Prøv igjen senere.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setLabel("");
    setRegistration("");
    setType("PRIVATE");
    setEnergyType(null);
    setConsumption("");
    setShowForm(false);
  };

  const handleCreate = async () => {
    const trimmedLabel = label.trim();
    const normalized = normalizeRegistration(registration);

    if (!trimmedLabel) {
      Alert.alert("Mangler navn", "Gi kjøretøyet et navn, for eksempel «Familiebilen».");
      return;
    }
    if (!REGISTRATION_PATTERN.test(normalized)) {
      Alert.alert("Ugyldig registreringsnummer", "Skriv to bokstaver og fem siffer, for eksempel AB 12345.");
      return;
    }
    const parsedConsumption = energyType ? parseConsumption(consumption) : null;
    if (parsedConsumption === "invalid") {
      Alert.alert("Ugyldig forbruk", "Skriv forbruket som et tall, for eksempel 6,5.");
      return;
    }

    setSaving(true);
    try {
      await api.post<Vehicle>("/vehicles", {
        label: trimmedLabel,
        registration: normalized,
        type,
        energyType,
        consumption: parsedConsumption,
      });
      resetForm();
      await load();
    } catch (error) {
      Alert.alert("Kunne ikke lagre", error instanceof Error ? error.message : "Prøv igjen senere.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (vehicle: Vehicle) => {
    if (vehicle.isDefault) return;

    try {
      await api.patch<Vehicle>(`/vehicles/${vehicle.id}`, { isDefault: true });
      await load();
    } catch (error) {
      Alert.alert("Kunne ikke oppdatere", error instanceof Error ? error.message : "Prøv igjen senere.");
    }
  };

  /** Resolves to false when nothing was saved. */
  const updateSettings = async (change: UpdateUserSettingsDto): Promise<boolean> => {
    if (!settings) return false;
    const previous = settings;
    setSettings({ ...settings, ...change });
    try {
      setSettings(await api.patch<UserSettings>("/settings", change));
      return true;
    } catch (error) {
      setSettings(previous);
      Alert.alert("Kunne ikke lagre", error instanceof Error ? error.message : "Prøv igjen senere.");
      return false;
    }
  };

  /** null goes back to statens sats. The field stays open if saving fails. */
  const saveEmployerRate = async (employerRate: number | null) => {
    setSavingRate(true);
    try {
      if (await updateSettings({ employerRate })) setRateDraft(null);
    } finally {
      setSavingRate(false);
    }
  };

  const submitEmployerRate = () => {
    const rate = parseEmployerRate(rateDraft ?? "");
    if (rate === null) {
      Alert.alert("Ugyldig sats", "Skriv satsen som et tall mellom 0 og 20, for eksempel 3,50.");
      return;
    }
    void saveEmployerRate(rate);
  };

  const shownPlan = pendingPlan ?? settings?.electricityPlan ?? "SPOT";

  const choosePlan = (plan: ElectricityPlan) => {
    if (!settings) return;
    if (needsHomePrice(plan)) {
      // Saved together with its price, since the API refuses one without the other.
      setPendingPlan(plan);
      setPriceDraft(settings.homeChargePrice === null ? "" : String(settings.homeChargePrice).replace(".", ","));
      return;
    }
    setPendingPlan(null);
    void updateSettings({ electricityPlan: plan });
  };

  const saveHomePrice = () => {
    const price = parsePrice(priceDraft);
    if (price === null) {
      Alert.alert("Ugyldig pris", "Skriv prisen som et tall, for eksempel 3,50.");
      return;
    }
    setPendingPlan(null);
    void updateSettings({ electricityPlan: shownPlan, homeChargePrice: price });
  };

  const hasElectric = vehicles.some((vehicle) => vehicle.energyType === "ELECTRIC");
  const priceFetch =
    prices &&
    describePriceFetch(prices, {
      fuel: vehicles.some((vehicle) => vehicle.energyType !== null && vehicle.energyType !== "ELECTRIC"),
      electricity: hasElectric,
      area: settings?.priceArea,
    });

  /** Sets only the energy type; the consumption falls back to the default for it. */
  const handleSetEnergy = async (vehicle: Vehicle, next: EnergyType) => {
    setEnergyFor(null);
    if (vehicle.energyType === next) return;
    try {
      await api.patch<Vehicle>(`/vehicles/${vehicle.id}`, { energyType: next });
      await load();
    } catch (error) {
      Alert.alert("Kunne ikke oppdatere", error instanceof Error ? error.message : "Prøv igjen senere.");
    }
  };

  const handleLinkBluetooth = async (vehicle: Vehicle) => {
    const devices = await listPairedDevicesForCar();
    if (!devices) {
      Alert.alert(
        "Mangler tilgang",
        "Gi Kjørebok tilgang til enheter i nærheten, så kan appen se når telefonen kobler seg til bilen.",
        [
          { text: "Avbryt", style: "cancel" },
          { text: "Åpne innstillinger", onPress: () => void Linking.openSettings() },
        ]
      );
      return;
    }
    setPairedDevices(devices);
    setPickingFor(vehicle.id);
  };

  const handlePickDevice = async (vehicle: Vehicle, device: PairedDevice) => {
    setPickingFor(null);
    await setCarDevice(vehicle.id, device);
    setCarDevices(await getCarDevices());
  };

  const handleUnlinkBluetooth = async (vehicle: Vehicle) => {
    await setCarDevice(vehicle.id, null);
    setCarDevices(await getCarDevices());
  };

  const handleDelete = (vehicle: Vehicle) => {
    Alert.alert(
      "Slett kjøretøy",
      `${vehicle.label} blir fjernet. Turer som allerede er registrert på kjøretøyet beholdes, men mister koblingen.`,
      [
        { text: "Avbryt", style: "cancel" },
        {
          text: "Slett",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await api.delete(`/vehicles/${vehicle.id}`);
                await setCarDevice(vehicle.id, null);
                await load();
              } catch (error) {
                Alert.alert("Kunne ikke slette", error instanceof Error ? error.message : "Prøv igjen senere.");
              }
            })();
          },
        },
      ]
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Mine kjøretøy",
          headerBackTitle: "Profil",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: "#eef6ff" },
          headerTintColor: "#0f172a",
          headerTitleStyle: { fontWeight: "700" },
        }}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
          <Text style={styles.intro}>
            Nye turer registreres automatisk på standardkjøretøyet. Du kan endre kjøretøy på en enkelt tur
            i etterkant.
            {bluetoothSupported &&
              " Kobler du et kjøretøy til bilens Bluetooth, starter sporingen når telefonen kobler seg til, og turen registreres på det kjøretøyet."}
          </Text>

          {shortcutSupported && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Start når iPhone kobler seg til bilen</Text>
              <Text style={styles.emptyText}>
                Sett opp en automatisering én gang. Deretter får Kjørebok beskjed fra Snarveier ved hver tilkobling.
              </Text>
              <Text style={styles.stepText}>
                1. Åpne Snarveier, velg Automatisering og trykk +.{"\n"}
                2. Velg CarPlay og «Er tilkoblet». Velg «Kjør umiddelbart».{"\n"}
                3. Legg til handlingen «Sitter i bilen» fra Kjørebok, og velg kjøretøyet.{"\n"}
                4. Lag en ny CarPlay-automatisering med «Er frakoblet», «Kjør umiddelbart» og handlingen
                «Gått ut av bilen», så kan Kjørebok avslutte turen raskere.
              </Text>
              <Text style={styles.emptyText}>
                Bruker du Bluetooth i bilen, kan du velge Bluetooth som utløser og velge bilen der.
              </Text>
              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.cardAction}
                  onPress={() => void Linking.openURL("shortcuts://")}
                  activeOpacity={0.7}
                >
                  <Text style={styles.cardActionText}>Åpne Snarveier</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {loading ? (
            <ActivityIndicator color="#2563eb" style={styles.loader} />
          ) : vehicles.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Ingen kjøretøy ennå</Text>
              <Text style={styles.emptyText}>
                Legg inn bilen du kjører, så kommer registreringsnummeret med i kjøreboken og rapportene.
              </Text>
            </View>
          ) : (
            vehicles.map((vehicle) => {
              const carDevice = carDevices.find((device) => device.vehicleId === vehicle.id);
              return (
                <View key={vehicle.id} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardTitleGroup}>
                      <Text style={styles.cardTitle}>{vehicle.label}</Text>
                      <Text style={styles.cardMeta}>
                        {vehicle.registration} · {TYPE_LABELS[vehicle.type]}
                      </Text>
                      <Text style={styles.cardMeta}>{describeEnergy(vehicle) ?? "Drivstoff ikke valgt"}</Text>
                      {carDevice && <Text style={styles.cardMeta}>Bluetooth: {carDevice.name}</Text>}
                    </View>
                    {vehicle.isDefault && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>Standard</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.cardActions}>
                    {!vehicle.isDefault && (
                      <TouchableOpacity
                        style={styles.cardAction}
                        onPress={() => void handleSetDefault(vehicle)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.cardActionText}>Sett som standard</Text>
                      </TouchableOpacity>
                    )}
                    {bluetoothSupported && (
                      <TouchableOpacity
                        style={styles.cardAction}
                        onPress={() =>
                          void (carDevice ? handleUnlinkBluetooth(vehicle) : handleLinkBluetooth(vehicle))
                        }
                        activeOpacity={0.7}
                      >
                        <Text style={styles.cardActionText}>
                          {carDevice ? "Fjern Bluetooth" : "Koble til Bluetooth"}
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={styles.cardAction}
                      onPress={() => setEnergyFor(energyFor === vehicle.id ? null : vehicle.id)}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.cardActionText}>Drivstoff</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.cardAction}
                      onPress={() => handleDelete(vehicle)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.cardActionText, styles.cardActionDanger]}>Slett</Text>
                    </TouchableOpacity>
                  </View>

                  {energyFor === vehicle.id && (
                    <View style={styles.devicePicker}>
                      <Text style={styles.fieldLabel}>Hva går bilen på?</Text>
                      <View style={styles.typeRow}>
                        {ENERGY_ORDER.map((option) => (
                          <TouchableOpacity
                            key={option}
                            style={[styles.typeChip, vehicle.energyType === option && styles.typeChipActive]}
                            onPress={() => void handleSetEnergy(vehicle, option)}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.typeChipText,
                                vehicle.energyType === option && styles.typeChipTextActive,
                              ]}
                            >
                              {ENERGY_LABELS[option]}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.emptyText}>
                        Appen bruker et typisk forbruk. Eget forbruk kan du legge inn på nettsiden.
                      </Text>
                    </View>
                  )}

                  {pickingFor === vehicle.id && (
                    <View style={styles.devicePicker}>
                      <Text style={styles.fieldLabel}>Velg bilens Bluetooth-enhet</Text>
                      {pairedDevices.length === 0 ? (
                        <Text style={styles.emptyText}>
                          Fant ingen sammenkoblede enheter. Koble telefonen til bilen i Bluetooth-innstillingene
                          først.
                        </Text>
                      ) : (
                        pairedDevices.map((device) => (
                          <TouchableOpacity
                            key={device.address}
                            style={styles.deviceRow}
                            onPress={() => void handlePickDevice(vehicle, device)}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.deviceName}>{device.name}</Text>
                          </TouchableOpacity>
                        ))
                      )}
                      <TouchableOpacity
                        style={styles.linkButton}
                        onPress={() => setPickingFor(null)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.linkButtonText}>Avbryt</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
                );
            })
          )}

          {priceFetch && (
            <View style={styles.priceFetch}>
              <Text style={styles.cardMeta}>{priceFetch.text}</Text>
              {priceFetch.warning && <Text style={styles.priceWarning}>{priceFetch.warning}</Text>}
            </View>
          )}

          {settings && hasElectric && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Strømpris for elbil</Text>
              <Text style={[styles.emptyText, { marginBottom: 12 }]}>
                Brukes til å anslå hva turene koster. Spotpriser fra hvakosterstrommen.no.
              </Text>
              <TouchableOpacity onPress={() => void Linking.openURL(SOURCE_ELECTRICITY.url)} activeOpacity={0.7}>
                <Text style={[styles.emptyText, { marginBottom: 12, color: "#2563eb" }]}>
                  Kilde for Norgespris og strømstøtte: {SOURCE_ELECTRICITY.publisher} ›
                </Text>
              </TouchableOpacity>

              <Text style={styles.fieldLabel}>Strømavtale hjemme</Text>
              <View style={styles.typeRow}>
                {ELECTRICITY_PLANS.map((plan) => {
                  const active = shownPlan === plan;
                  return (
                    <TouchableOpacity
                      key={plan}
                      style={[styles.typeChip, active && styles.typeChipActive]}
                      onPress={() => choosePlan(plan)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>
                        {ELECTRICITY_PLAN_LABELS[plan]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {needsHomePrice(shownPlan) &&
                (pendingPlan ? (
                  <>
                    <Text style={styles.fieldLabel}>
                      {shownPlan === "FIXED"
                        ? "Pris per kWh, inkl. mva"
                        : "Påslag per kWh på toppen av spot, inkl. mva"}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={priceDraft}
                      onChangeText={setPriceDraft}
                      placeholder={shownPlan === "FIXED" ? "f.eks. 3,50" : "f.eks. 0,50"}
                      placeholderTextColor="#94a3b8"
                      keyboardType="decimal-pad"
                      maxLength={6}
                    />
                    <TouchableOpacity style={[styles.primaryButton, { marginBottom: 16 }]} onPress={saveHomePrice} activeOpacity={0.85}>
                      <Text style={styles.primaryButtonText}>Lagre pris</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity onPress={() => choosePlan(shownPlan)} activeOpacity={0.7}>
                    <Text style={[styles.emptyText, { marginBottom: 12 }]}>
                      {String(settings.homeChargePrice ?? "").replace(".", ",")} kr/kWh
                      {shownPlan === "SPOT_MARKUP" ? " på toppen av spot" : ""} · Endre
                    </Text>
                  </TouchableOpacity>
                ))}

              <Text style={styles.fieldLabel}>Prisområde der du lader hjemme</Text>
              <View style={styles.typeRow}>
                {PRICE_AREAS.map((area) => {
                  const active = settings.priceArea === area;
                  return (
                    <TouchableOpacity
                      key={area}
                      style={[styles.typeChip, active && styles.typeChipActive]}
                      onPress={() => void updateSettings({ priceArea: active ? null : area })}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>
                        {PRICE_AREA_LABELS[area]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Omtrent hvor mye lader du på hurtiglader?</Text>
              <View style={styles.typeRow}>
                {FAST_CHARGE_STEPS.map((share) => {
                  const active = settings.fastChargeShare === share;
                  return (
                    <TouchableOpacity
                      key={share}
                      style={[styles.typeChip, active && styles.typeChipActive]}
                      onPress={() => void updateSettings({ fastChargeShare: share })}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{share} %</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {settings && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Sats arbeidsgiver betaler</Text>
              <Text style={[styles.emptyText, { marginBottom: 12 }]}>
                Brukes til å regne ut kjøregodtgjørelsen for yrkesturer i rapporten. Bare delen opp til den
                skattefrie satsen er skattefri.
              </Text>

              {rateDraft === null ? (
                <TouchableOpacity
                  onPress={() =>
                    setRateDraft(settings.employerRate === null ? "" : formatRate(settings.employerRate))
                  }
                  activeOpacity={0.7}
                  accessibilityRole="button"
                >
                  <Text style={[styles.emptyText, { marginBottom: 12 }]}>
                    {settings.employerRate === null
                      ? "Statens sats"
                      : `${formatRate(settings.employerRate)} kr/km (egen sats)`}{" "}
                    · <Text style={styles.cardActionText}>Endre</Text>
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <Text style={styles.fieldLabel}>Egen sats, kr/km</Text>
                  <TextInput
                    style={styles.input}
                    value={rateDraft}
                    onChangeText={setRateDraft}
                    onSubmitEditing={submitEmployerRate}
                    placeholder="f.eks. 3,50"
                    placeholderTextColor="#94a3b8"
                    keyboardType="decimal-pad"
                    maxLength={6}
                    autoFocus
                    editable={!savingRate}
                    accessibilityLabel="Egen sats i kroner per kilometer"
                  />
                  <TouchableOpacity
                    style={[styles.primaryButton, savingRate && styles.buttonDisabled]}
                    onPress={submitEmployerRate}
                    disabled={savingRate}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.primaryButtonText}>Lagre sats</Text>
                  </TouchableOpacity>
                  {settings.employerRate !== null && (
                    <TouchableOpacity
                      style={styles.linkButton}
                      onPress={() => void saveEmployerRate(null)}
                      disabled={savingRate}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.linkButtonText, { color: "#2563eb" }]}>Bruk statens sats</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.linkButton}
                    onPress={() => setRateDraft(null)}
                    disabled={savingRate}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.linkButtonText}>Avbryt</Text>
                  </TouchableOpacity>
                </>
              )}

              {[SOURCE_STATE_RATE, SOURCE_TAX_FREE_RATE].map((source) => (
                <TouchableOpacity
                  key={source.url}
                  onPress={() => void Linking.openURL(source.url)}
                  activeOpacity={0.7}
                  accessibilityRole="link"
                >
                  <Text style={[styles.emptyText, { color: "#2563eb" }]}>
                    {source.label}: {source.publisher} ›
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {showForm ? (
            <View style={styles.formCard}>
              <Text style={styles.formTitle}>Nytt kjøretøy</Text>

              <Text style={styles.fieldLabel}>Navn</Text>
              <TextInput
                style={styles.input}
                value={label}
                onChangeText={setLabel}
                placeholder="Familiebilen"
                placeholderTextColor="#94a3b8"
                maxLength={80}
              />

              <Text style={styles.fieldLabel}>Registreringsnummer</Text>
              <TextInput
                style={styles.input}
                value={registration}
                onChangeText={setRegistration}
                placeholder="AB 12345"
                placeholderTextColor="#94a3b8"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={9}
              />

              <Text style={styles.fieldLabel}>Type</Text>
              <View style={styles.typeRow}>
                {TYPE_ORDER.map((option) => (
                  <TouchableOpacity
                    key={option}
                    style={[styles.typeChip, type === option && styles.typeChipActive]}
                    onPress={() => setType(option)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.typeChipText, type === option && styles.typeChipTextActive]}>
                      {TYPE_LABELS[option]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Drivstoff</Text>
              <View style={styles.typeRow}>
                {ENERGY_ORDER.map((option) => (
                  <TouchableOpacity
                    key={option}
                    style={[styles.typeChip, energyType === option && styles.typeChipActive]}
                    onPress={() => {
                      // Litres and kWh are different units, so a new type starts empty.
                      setEnergyType(energyType === option ? null : option);
                      setConsumption("");
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.typeChipText, energyType === option && styles.typeChipTextActive]}>
                      {ENERGY_LABELS[option]}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {energyType && (
                <>
                  <Text style={styles.fieldLabel}>Forbruk ({consumptionUnit(energyType)}), valgfritt</Text>
                  <TextInput
                    style={styles.input}
                    value={consumption}
                    onChangeText={setConsumption}
                    placeholder="Tomt = typisk forbruk"
                    placeholderTextColor="#94a3b8"
                    keyboardType="decimal-pad"
                    maxLength={6}
                  />
                </>
              )}

              <TouchableOpacity
                style={[styles.primaryButton, saving && styles.buttonDisabled]}
                onPress={() => void handleCreate()}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryButtonText}>Lagre kjøretøy</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.linkButton} onPress={resetForm} activeOpacity={0.7}>
                <Text style={styles.linkButtonText}>Avbryt</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => setShowForm(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryButtonText}>Legg til kjøretøy</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  content: { padding: 20, paddingBottom: 40 },
  intro: { fontSize: 14, color: "#475569", lineHeight: 20, marginBottom: 20 },
  loader: { marginVertical: 32 },
  emptyCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 20,
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 6 },
  emptyText: { fontSize: 14, color: "#64748b", lineHeight: 20 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  cardTitleGroup: { flex: 1, paddingRight: 12 },
  cardTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 4 },
  cardMeta: { fontSize: 13, color: "#64748b" },
  priceFetch: { marginBottom: 12, paddingHorizontal: 4 },
  priceWarning: { fontSize: 13, color: "#b45309", marginTop: 2 },
  badge: {
    backgroundColor: "#dbeafe",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 11, fontWeight: "700", color: "#1d4ed8" },
  cardActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e2e8f0",
    paddingTop: 12,
  },
  cardAction: { marginRight: 20, marginBottom: 4 },
  devicePicker: {
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e2e8f0",
    paddingTop: 12,
  },
  deviceRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
  },
  deviceName: { fontSize: 15, color: "#0f172a" },
  stepText: { fontSize: 14, color: "#334155", lineHeight: 22, marginTop: 8 },
  cardActionText: { fontSize: 14, fontWeight: "600", color: "#2563eb" },
  cardActionDanger: { color: "#dc2626" },
  formCard: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 16,
    marginTop: 4,
  },
  formTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 16 },
  fieldLabel: { fontSize: 13, fontWeight: "600", color: "#475569", marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0f172a",
    marginBottom: 16,
    backgroundColor: "#fff",
  },
  typeRow: { flexDirection: "row", flexWrap: "wrap", marginBottom: 20 },
  typeChip: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  typeChipActive: { backgroundColor: "#2563eb", borderColor: "#2563eb" },
  typeChipText: { fontSize: 13, fontWeight: "600", color: "#475569" },
  typeChipTextActive: { color: "#fff" },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
  },
  primaryButtonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  buttonDisabled: { opacity: 0.7 },
  linkButton: { alignItems: "center", paddingVertical: 12 },
  linkButtonText: { color: "#64748b", fontSize: 15, fontWeight: "600" },
});
