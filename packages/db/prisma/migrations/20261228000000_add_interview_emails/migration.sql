-- AlterTable
ALTER TABLE "RoomInvite" ADD COLUMN     "emailed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Interview" ADD COLUMN     "invitedAt" TIMESTAMP(3),
ADD COLUMN     "oldReminders" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reminderBatch" TEXT,
ADD COLUMN     "timeZone" TEXT;

-- CreateTable
CREATE TABLE "EmailUse" (
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "EmailUse_pkey" PRIMARY KEY ("userId","day")
);

-- AddForeignKey
ALTER TABLE "EmailUse" ADD CONSTRAINT "EmailUse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

