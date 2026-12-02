-- AlterTable
ALTER TABLE "OnaizahPlayer" ADD COLUMN     "returnCode" TEXT,
ADD COLUMN     "resumeFails" INTEGER NOT NULL DEFAULT 0;
