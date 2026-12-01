-- CreateEnum
CREATE TYPE "EnergyType" AS ENUM ('PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC');

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "consumption" DOUBLE PRECISION,
ADD COLUMN     "energyType" "EnergyType";
