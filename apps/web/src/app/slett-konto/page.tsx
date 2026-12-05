import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Slett konto | Kjørebok",
  description: "Slik sletter du Kjørebok-kontoen din og alle turene dine.",
};

const supportEmail = "nguyen.chu@hotmail.com";

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "20px",
  padding: "1.4rem",
  display: "grid",
  gap: "0.65rem",
};

export default function DeleteAccountPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "clamp(1.25rem, 2vw, 2rem)",
        display: "grid",
        placeItems: "start center",
      }}
    >
      <div style={{ width: "100%", maxWidth: 920, display: "grid", gap: "1rem" }}>
        <Link href="/login" style={{ color: "var(--primary)", fontWeight: 700, width: "fit-content" }}>
          Tilbake til Kjørebok
        </Link>

        <section style={{ ...cardStyle, padding: "clamp(1.4rem, 2vw, 2rem)" }}>
          <h1 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", lineHeight: 1.05 }}>Slett konto</h1>
          <p style={{ color: "var(--text-muted)", maxWidth: 720 }}>
            Du kan slette Kjørebok-kontoen din og alle turene dine når som helst.
          </p>
        </section>

        <section style={cardStyle}>
          <h2>Slik sletter du kontoen i appen</h2>
          <ol style={{ paddingLeft: "1.2rem", display: "grid", gap: "0.4rem" }}>
            <li>Åpne Kjørebok-appen og logg inn.</li>
            <li>
              Gå til <strong>Profil</strong>-fanen.
            </li>
            <li>
              Trykk <strong>Slett konto</strong> nederst og bekreft.
            </li>
          </ol>
          <p>Slettingen skjer med en gang, og du blir logget ut.</p>
        </section>

        <section style={cardStyle}>
          <h2>Hva som slettes</h2>
          <ul style={{ paddingLeft: "1.2rem", display: "grid", gap: "0.3rem" }}>
            <li>Kontoopplysninger: navn, e-postadresse og passord</li>
            <li>Alle turer, med rute, GPS-punkter, adresser, formål og kilometerstand</li>
            <li>Kjøretøyene dine og innstillingene for kostnadsberegning</li>
            <li>Lagrede steder</li>
          </ul>
          <p>
            Dette kan ikke angres. Last gjerne ned kjøreboken som PDF eller CSV først hvis du trenger den, for
            eksempel til regnskap.
          </p>
        </section>

        <section style={cardStyle}>
          <h2>Får du ikke slettet kontoen?</h2>
          <p>
            Send en e-post til{" "}
            <a href={`mailto:${supportEmail}`} style={{ color: "var(--primary)", fontWeight: 700 }}>
              {supportEmail}
            </a>{" "}
            fra e-postadressen du er registrert med, så sletter vi kontoen for deg.
          </p>
          <p>
            Les mer om hvordan vi behandler opplysningene i{" "}
            <Link href="/privacy" style={{ color: "var(--primary)", fontWeight: 700 }}>
              personvernerklæringen
            </Link>
            .
          </p>
        </section>
      </div>
    </main>
  );
}
