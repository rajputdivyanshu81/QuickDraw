-- CreateTable
CREATE TABLE "DsaProgress" (
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "triedAt" TIMESTAMP(3),
    "solvedAt" TIMESTAMP(3),
    "language" TEXT,
    "roomId" INTEGER,

    CONSTRAINT "DsaProgress_pkey" PRIMARY KEY ("userId","problemId")
);

-- CreateIndex
CREATE INDEX "DsaProgress_roomId_idx" ON "DsaProgress"("roomId");

-- AddForeignKey
ALTER TABLE "DsaProgress" ADD CONSTRAINT "DsaProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DsaProgress" ADD CONSTRAINT "DsaProgress_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;
