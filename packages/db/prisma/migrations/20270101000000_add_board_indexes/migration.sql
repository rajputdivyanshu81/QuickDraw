-- AlterTable
ALTER TABLE "Chat" ADD COLUMN     "shapeId" TEXT;

-- Drawings from before stay without it, and are found by their text. To fill it in here would stop everyone from drawing meanwhile.

-- CreateIndex
CREATE INDEX "Chat_roomId_id_idx" ON "Chat"("roomId", "id");

-- CreateIndex
CREATE INDEX "Chat_roomId_shapeId_idx" ON "Chat"("roomId", "shapeId");

-- CreateIndex
CREATE INDEX "Chat_userId_idx" ON "Chat"("userId");

-- CreateIndex
CREATE INDEX "RoomMessage_roomId_id_idx" ON "RoomMessage"("roomId", "id");

-- CreateIndex
CREATE INDEX "RoomMessage_userId_idx" ON "RoomMessage"("userId");
