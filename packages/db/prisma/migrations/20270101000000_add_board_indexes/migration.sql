-- AlterTable
ALTER TABLE "Chat" ADD COLUMN     "shapeId" TEXT;

-- Fills the new column for the drawings that are there. A row that cannot be read stays empty, and is still found by its text.
CREATE FUNCTION pg_temp.shape_id(message TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN
    RETURN substring(message::jsonb -> 'shape' ->> 'id' from '^[A-Za-z0-9-]{1,64}$');
EXCEPTION WHEN others THEN
    RETURN NULL;
END $$;
UPDATE "Chat" SET "shapeId" = pg_temp.shape_id("message");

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
