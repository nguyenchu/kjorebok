import Fastify from "fastify";
import cors from "@fastify/cors";
import { authPlugin } from "./plugins/auth.js";
import { authRoutes } from "./routes/auth.js";
import { tripRoutes } from "./routes/trips.js";
import { placeRoutes } from "./routes/places.js";
import { vehicleRoutes } from "./routes/vehicles.js";
import { rateRoutes } from "./routes/rates.js";
import { priceRoutes } from "./routes/prices.js";
import { settingsRoutes } from "./routes/settings.js";
import { billingRoutes } from "./routes/billing.js";
import { startPriceRefresh } from "./lib/prices/refresh.js";

const app = Fastify({
  logger: {
    // Second line of defence: should a request body or headers ever be logged,
    // passwords and tokens must not end up in the server's logs.
    redact: {
      paths: [
        "password",
        "*.password",
        "*.*.password",
        "token",
        "*.token",
        "*.*.token",
        "req.headers.authorization",
        "*.headers.authorization",
      ],
      censor: "[redacted]",
    },
  },
});
const apiPrefix = normalizeApiPrefix(process.env.API_PREFIX);

await app.register(cors, { origin: true });
await app.register(authPlugin);
await app.register(authRoutes, { prefix: apiPrefix });
await app.register(tripRoutes, { prefix: apiPrefix });
await app.register(placeRoutes, { prefix: apiPrefix });
await app.register(vehicleRoutes, { prefix: apiPrefix });
await app.register(rateRoutes, { prefix: apiPrefix });
await app.register(priceRoutes, { prefix: apiPrefix });
await app.register(settingsRoutes, { prefix: apiPrefix });
await app.register(billingRoutes, { prefix: apiPrefix });

app.get(`${apiPrefix}/health`, async () => ({ ok: true }));

const port = Number(process.env.PORT ?? 3020);
await app.listen({ port, host: "0.0.0.0" });
console.log(`API running on http://localhost:${port}`);

startPriceRefresh((message) => app.log.info(message));

function normalizeApiPrefix(prefix: string | undefined): string {
  if (!prefix) return "";
  const trimmed = prefix.trim();
  if (!trimmed || trimmed === "/") return "";

  return `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
}
