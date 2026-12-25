-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "lastOpenedAt" TIMESTAMP(3),
ADD COLUMN     "title" TEXT;

-- CreateIndex
CREATE INDEX "Room_adminId_idx" ON "Room"("adminId");
