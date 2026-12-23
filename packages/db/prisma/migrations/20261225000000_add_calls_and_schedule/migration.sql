-- AlterTable
ALTER TABLE "Interview" ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "candidateAddedAt" TIMESTAMP(3),
ADD COLUMN     "candidateEmail" TEXT,
ADD COLUMN     "candidateNotes" TEXT,
ADD COLUMN     "startsAt" TIMESTAMP(3),
ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "RoomCall" (
    "id" TEXT NOT NULL,
    "roomId" INTEGER NOT NULL,
    "openRoomId" INTEGER,
    "recordingsStarted" INTEGER NOT NULL DEFAULT 0,
    "recordedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallRecording" (
    "id" SERIAL NOT NULL,
    "callId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CallRecording_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Interview_candidateEmail_idx" ON "Interview"("candidateEmail");

-- CreateIndex
CREATE UNIQUE INDEX "RoomCall_openRoomId_key" ON "RoomCall"("openRoomId");

-- CreateIndex
CREATE INDEX "RoomCall_roomId_idx" ON "RoomCall"("roomId");

-- CreateIndex
CREATE UNIQUE INDEX "CallRecording_callId_filename_key" ON "CallRecording"("callId", "filename");

-- AddForeignKey
ALTER TABLE "RoomCall" ADD CONSTRAINT "RoomCall_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallRecording" ADD CONSTRAINT "CallRecording_callId_fkey" FOREIGN KEY ("callId") REFERENCES "RoomCall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

