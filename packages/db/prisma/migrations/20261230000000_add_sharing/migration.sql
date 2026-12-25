-- CreateEnum
CREATE TYPE "LinkAccess" AS ENUM ('EDIT', 'VIEW', 'NONE');

-- AlterEnum
ALTER TYPE "RoomRole" ADD VALUE 'EDITOR';
ALTER TYPE "RoomRole" ADD VALUE 'VIEWER';

-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "linkAccess" "LinkAccess" NOT NULL DEFAULT 'EDIT',
ADD COLUMN     "shareKey" TEXT;
