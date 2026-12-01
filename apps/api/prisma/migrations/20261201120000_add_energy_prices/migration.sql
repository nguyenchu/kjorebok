-- CreateEnum
CREATE TYPE "PriceArea" AS ENUM ('NO1', 'NO2', 'NO3', 'NO4', 'NO5');

-- CreateEnum
CREATE TYPE "EnergyPriceKind" AS ENUM ('PETROL', 'DIESEL', 'ELECTRICITY_SPOT');

-- CreateEnum
CREATE TYPE "EnergyPriceSource" AS ENUM ('SSB', 'SPOT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "fastChargeShare" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "priceArea" "PriceArea";

-- CreateTable
CREATE TABLE "EnergyPrice" (
    "id" TEXT NOT NULL,
    "kind" "EnergyPriceKind" NOT NULL,
    "area" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "pricePerUnit" DOUBLE PRECISION NOT NULL,
    "source" "EnergyPriceSource" NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnergyPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnergyPrice_kind_area_periodStart_idx" ON "EnergyPrice"("kind", "area", "periodStart");

-- CreateIndex
CREATE UNIQUE INDEX "EnergyPrice_kind_area_periodStart_key" ON "EnergyPrice"("kind", "area", "periodStart");
