-- AlterEnum
ALTER TYPE "ElectricityPlan" ADD VALUE 'FIXED';
ALTER TYPE "ElectricityPlan" ADD VALUE 'SPOT_MARKUP';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "homeChargePrice" DOUBLE PRECISION;
