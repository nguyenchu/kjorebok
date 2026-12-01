-- CreateEnum
CREATE TYPE "ElectricityPlan" AS ENUM ('SPOT', 'NORGESPRIS');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "electricityPlan" "ElectricityPlan" NOT NULL DEFAULT 'SPOT';
