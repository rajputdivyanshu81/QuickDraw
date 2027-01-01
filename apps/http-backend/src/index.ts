import express, { Request, Response } from 'express';
import { middleware } from './middleware.js';
import { createInterviewsRouter } from './interviews.js';
import { CreateRoomSchema } from '@repo/common/types';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess } from '@repo/db/access';
import { AccountDeletedError, holdAccount } from "@repo/db/user-sync";
import { newShareKey } from '@repo/db/share-key';
import { loadCandidatePhase } from '@repo/db/interview-access';
import cors from "cors";
import PptxGenJS from "pptxgenjs";
import dotenv from "dotenv";
import { AccessToken } from 'livekit-server-sdk';
import { AI_OFF_MESSAGE, aiRoomName, prepareAiInterviewer, stopAiInterviewer } from './ai-interviewer.js';
import { createAccountRouter, finishDeletions } from './account.js';
import { createCallsRouter } from './calls.js';
import { databaseHealth } from './database-health.js';
import { createDsaRouter } from './dsa.js';
import { createEmailEventsRouter } from './email-events.js';
import { sweepEmails } from './email-tasks.js';
import { createPicturesRouter, deleteStrayPictures, hasPictureStore } from './pictures.js';
import { createRemindersRouter } from './reminders.js';
import { createRoomsRouter } from './rooms.js';
import { createTeamsRouter, forgetOldTeamInvites } from './teams.js';
import { createQuestionsRouter } from './questions.js';
import { createAiRouter } from './ai-routes.js';
import { createReviewRouter } from './review-routes.js';
import { createRunCodeRouter } from './run-code.js';
import { userIdOf } from './http.js';
import { limitOf, redisUp } from './shared.js';
import { startMonitoring } from '@repo/monitoring';
import { answerBroken, watchRequests } from './monitoring.js';
import { stopOnSignal } from './stop.js';

dotenv.config();
startMonitoring({ service: 'quickdraw-api', redisUp });

export const app: express.Express = express();
watchRequests(app);
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(cors());

// Open to everyone: the site and the daytime bot call it to wake the server. No database, no details.
app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
});
app.get("/health/database", databaseHealth);

console.log("HTTP Backend starting...");
console.log("CLERK_SECRET_KEY present:", !!process.env.CLERK_SECRET_KEY);
console.log("DATABASE_URL present:", !!process.env.DATABASE_URL);

const ROOM_CLOSED = "This interview is finished, so its room is closed";
const CHAT_PAGE_SIZE = 1000;
const MAX_ROW_ID = 2_147_483_647; // ids are 32-bit integers

/** Looks up the caller's access to a room. `middleware` must have run first. */
function roomAccess(req: Request, key: string) {
    // @ts-ignore: set by middleware
    return getRoomAccess(prismaClient, req.userId as string, key);
}

// Far more than anyone needs, so that one login cannot keep the database busy for all others
const boardLimiter = limitOf('boards', {
    windowMs: 60 * 1000,
    limit: 300,
    keyGenerator: userIdOf,
    message: { message: 'Too many requests. Wait a minute and try again.' }
});
const newRoomLimiter = limitOf('new-rooms', {
    windowMs: 60 * 1000,
    limit: 30,
    keyGenerator: userIdOf,
    message: { message: 'You have made many boards. Wait a minute and try again.' }
});

app.post("/room", middleware, newRoomLimiter, async (req: Request, res: Response) => {
    const parsedData = CreateRoomSchema.safeParse(req.body);
    if (!parsedData.success) {
        res.json({
            message: "Incorrect inputs"
        })
        return;
    }
    // @ts-ignore: TODO: Fix this
    const userId = req.userId;

    try {
        const room = await prismaClient.$transaction(async tx => {
            await holdAccount(tx, userId);
            return tx.room.create({
                data: {
                    slug: parsedData.data.name,
                    adminId: userId,
                    shareKey: newShareKey()
                }
            });
        })

        res.json({
            roomId: room.id
        })
    } catch (e) {
        if (e instanceof AccountDeletedError) {
            res.status(410).json({ message: "This account was deleted" });
            return;
        }
        res.status(411).json({
            message: "Room already exists with this name"
        })
    }
})

app.get("/chats/:roomId", middleware, boardLimiter, async (req: Request, res: Response) => {
    try {
        const access = await roomAccess(req, req.params.roomId as string);
        if (access.status === "denied") {
            res.status(403).json({ message: "You do not have access to this room" });
            return;
        }
        // A room opened by name may not exist until its WebSocket join creates it.
        if (access.status === "missing") {
            res.json({ messages: [] });
            return;
        }
        if (await loadCandidatePhase(prismaClient, access.role, access.roomId) === "closed") {
            res.status(403).json({ message: ROOM_CLOSED });
            return;
        }

        // Oldest first, one page at a time. The caller asks again with `after` set
        // to `nextCursor` until there is none.
        const after = Number(req.query.after ?? 0);
        if (!Number.isInteger(after) || after < 0 || after > MAX_ROW_ID) {
            res.status(400).json({ message: "after must be a row id" });
            return;
        }

        const messages = await prismaClient.chat.findMany({
            where: {
                roomId: access.roomId,
                id: { gt: after }
            },
            orderBy: {
                id: "asc"
            },
            take: CHAT_PAGE_SIZE
        });

        const last = messages[messages.length - 1];
        res.json({
            messages,
            nextCursor: messages.length === CHAT_PAGE_SIZE && last ? last.id : null,
            // So that nobody who adds a picture later waits for a sleeping server only to hear this
            hasPictureStore: hasPictureStore()
        })
    } catch (e) {
        // Not an empty list: that would look like the end of the board
        console.error(e);
        res.status(500).json({ message: "Error fetching drawings" });
    }
})

// Public, so it returns only what is needed to open a room, and only one that opens without a secret link.
app.get("/room/:slug", async (req: Request, res: Response) => {
    try {
        const room = await prismaClient.room.findFirst({
            where: { slug: req.params.slug as string, visibility: "LINK", shareKey: null },
            select: { id: true, slug: true }
        });
        res.json({ room });
    } catch (e) {
        // Express 4 does not catch async errors. Uncaught, this would stop the server.
        console.error(e);
        res.status(500).json({ message: "Error finding room" });
    }
})

app.get("/document/:roomId", middleware, boardLimiter, async (req: Request, res: Response) => {
    try {
        const access = await roomAccess(req, req.params.roomId as string);
        if (access.status === "missing") {
            res.status(404).json({ message: "Room not found" });
            return;
        }
        if (access.status === "denied") {
            res.status(403).json({ message: "You do not have access to this room" });
            return;
        }

        // System design notes start with the problem, which is secret until the interview starts
        const phase = await loadCandidatePhase(prismaClient, access.role, access.roomId);
        if (phase === "waiting") {
            res.json({ document: "" });
            return;
        }
        if (phase === "closed") {
            res.status(403).json({ message: ROOM_CLOSED });
            return;
        }

        const room = await prismaClient.room.findUnique({
            where: { id: access.roomId },
            select: { document: true }
        });

        res.json({ document: room?.document || "" });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: "Error fetching document" });
    }
});

app.put("/document/:roomId", middleware, boardLimiter, async (req: Request, res: Response) => {
    try {
        const { document } = req.body;
        if (typeof document !== "string") {
            res.status(400).json({ message: "document must be a string" });
            return;
        }

        const access = await roomAccess(req, req.params.roomId as string);
        if (access.status === "missing") {
            res.status(404).json({ message: "Room not found" });
            return;
        }
        if (access.status === "denied") {
            res.status(403).json({ message: "You do not have access to this room" });
            return;
        }

        if (!access.canEdit) {
            res.status(403).json({ message: "You can only look at this board" });
            return;
        }

        const phase = await loadCandidatePhase(prismaClient, access.role, access.roomId);
        if (phase !== "open") {
            res.status(409).json({ message: phase === "waiting" ? "The interview has not started" : "The interview is finished" });
            return;
        }

        await prismaClient.room.update({
            where: { id: access.roomId },
            data: { document },
            select: { id: true }
        });

        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ message: "Error updating document" });
    }
});




app.use("/questions", createQuestionsRouter());
app.use("/interviews", createInterviewsRouter({ onAiDisabled: stopAiInterviewer }));

app.use("/account", createAccountRouter());
app.use("/rooms", createRoomsRouter());
app.use("/pictures", createPicturesRouter());
app.use("/reminders", createRemindersRouter(async () => {
    const [accounts, pictures, emails] = await Promise.all([finishDeletions(), deleteStrayPictures(), sweepEmails(), forgetOldTeamInvites()]);
    return accounts + pictures + emails;
}));
app.use("/email-events", createEmailEventsRouter());
app.use("/teams", createTeamsRouter());
app.use("/dsa", createDsaRouter());
app.use(createCallsRouter());
app.use(createAiRouter());
app.use(createRunCodeRouter());

const slidesLimiter = limitOf('slides', {
    windowMs: 60 * 1000,
    limit: 10,
    keyGenerator: userIdOf,
    message: { message: 'You have made many slide files. Wait a minute and try again.' }
});

app.post("/generate-ppt", middleware, slidesLimiter, async (req: Request, res: Response) => {
    try {
        const { slides } = req.body;
        if (!slides || !Array.isArray(slides)) {
            res.status(400).json({ message: "Invalid slides data" });
            return;
        }

        const pres = new PptxGenJS();
        pres.layout = "LAYOUT_16x9"; // 10 x 5.625 inches

        slides.forEach((slideData: any) => {
            const slide = pres.addSlide();

            if (slideData.elements && Array.isArray(slideData.elements) && slideData.elements.length > 0) {
                const captureW = slideData.width || 800;
                const captureH = slideData.height || 600;
                const scaleX = 10 / captureW;      // inches per pixel
                const scaleY = 5.625 / captureH;   // inches per pixel
                const shapeFill = slideData.bgColor 
                    ? { color: slideData.bgColor.replace("#", "") } 
                    : { color: "ffffff" };

                if (slideData.bgColor) {
                    slide.background = { color: slideData.bgColor.replace("#", "") };
                }

                if (slideData.pencilImage) {
                    slide.addImage({
                        data: slideData.pencilImage,
                        x: 0, y: 0, w: 10, h: 5.625,
                    });
                }

                for (const el of slideData.elements) {
                    const colorVal = (el.color || "ffffff").replace("#", "");
                    const color = colorVal === "black" ? "000000" : colorVal;
                    // How the board draws them, in points
                    const line = {
                        color,
                        width: el.stroke === "thin" ? 0.75 : el.stroke === "thick" ? 3 : 1.5,
                        dashType: el.dash === true ? "dash" as const : "solid" as const
                    };
                    const tint = el.fill === true ? { color, transparency: 84 } : shapeFill;

                    switch (el.type) {
                        case "rect":
                            slide.addShape(pres.ShapeType.rect, {
                                x: el.x * scaleX,
                                y: el.y * scaleY,
                                w: el.width * scaleX,
                                h: el.height * scaleY,
                                line,
                                fill: tint,
                            });
                            break;
                        case "circle":
                            slide.addShape(pres.ShapeType.ellipse, {
                                x: (el.centerX - el.radius) * scaleX,
                                y: (el.centerY - el.radius) * scaleY,
                                w: el.radius * 2 * scaleX,
                                h: el.radius * 2 * scaleY,
                                line,
                                fill: tint,
                            });
                            break;
                        case "line":
                            const lx = Math.min(el.startX, el.endX);
                            const ly = Math.min(el.startY, el.endY);
                            const lw = Math.abs(el.endX - el.startX);
                            const lh = Math.abs(el.endY - el.startY);
                            slide.addShape(pres.ShapeType.line, {
                                x: lx * scaleX,
                                y: ly * scaleY,
                                w: lw * scaleX,
                                h: lh * scaleY,
                                line,
                                flipV: (el.startX < el.endX) !== (el.startY < el.endY),
                            });
                            break;
                        case "arrow":
                            slide.addShape(pres.ShapeType.line, {
                                x: Math.min(el.startX, el.endX) * scaleX,
                                y: Math.min(el.startY, el.endY) * scaleY,
                                w: Math.abs(el.endX - el.startX) * scaleX,
                                h: Math.abs(el.endY - el.startY) * scaleY,
                                line: { ...line, endArrowType: "triangle" },
                                flipH: el.startX > el.endX,
                                flipV: el.startY > el.endY,
                            });
                            break;
                        // Lines and arrowheads of UML connectors, and the dividers in class boxes
                        case "path": {
                            const xs = el.points.map((p: any) => p.x);
                            const ys = el.points.map((p: any) => p.y);
                            const left = Math.min(...xs);
                            const top = Math.min(...ys);
                            slide.addShape("custGeom" as any, { // the library's types leave this name out
                                x: left * scaleX,
                                y: top * scaleY,
                                // PowerPoint does not draw custom shapes with no width or height
                                w: Math.max((Math.max(...xs) - left) * scaleX, 0.001),
                                h: Math.max((Math.max(...ys) - top) * scaleY, 0.001),
                                points: [
                                    ...el.points.map((p: any) => ({ x: (p.x - left) * scaleX, y: (p.y - top) * scaleY })),
                                    ...(el.closed ? [{ close: true as const }] : []),
                                ],
                                line: { color, width: 1.25, dashType: el.dashed ? "dash" : "solid" },
                                fill: el.fill === "color" ? { color } : el.fill === "background" ? shapeFill : undefined,
                            });
                            break;
                        }
                        case "label":
                            slide.addText(el.text, {
                                x: el.x * scaleX,
                                y: el.y * scaleY,
                                w: el.width * scaleX,
                                h: el.height * scaleY,
                                fontSize: Math.max(1, el.fontSize * Math.min(scaleX, scaleY) * 72),
                                fontFace: el.font === "Arial" ? "Arial" : "Consolas",
                                bold: el.bold === true,
                                italic: el.italic === true,
                                align: el.align,
                                valign: "middle",
                                margin: 0,
                                wrap: false,
                                color,
                            });
                            break;
                        case "text": {
                            const size = el.textSize === "small" ? 14 : el.textSize === "large" ? 28 : 20;
                            slide.addText(el.text, {
                                x: el.x * scaleX,
                                y: (el.y - size) * scaleY,
                                w: Math.max((el.text.length * size * 0.6) * scaleX, 1),
                                h: 0.02 * size,
                                fontSize: size * 0.75,
                                fontFace: "Arial",
                                color: color,
                                autoFit: true,
                            });
                            break;
                        }
                        case "image":
                            slide.addImage({
                                data: el.data,
                                x: el.x * scaleX,
                                y: el.y * scaleY,
                                w: el.width * scaleX,
                                h: el.height * scaleY,
                            });
                            break;
                        case "pencil":
                            if (el.points && el.points.length >= 2) {
                                for (let i = 0; i < el.points.length - 1; i++) {
                                    const p1 = el.points[i];
                                    const p2 = el.points[i + 1];
                                    const lx = Math.min(p1.x, p2.x);
                                    const ly = Math.min(p1.y, p2.y);
                                    const lw = Math.abs(p2.x - p1.x);
                                    const lh = Math.abs(p2.y - p1.y);
                                    slide.addShape(pres.ShapeType.line, {
                                        x: lx * scaleX,
                                        y: ly * scaleY,
                                        w: Math.max(lw, 0.1) * scaleX,
                                        h: Math.max(lh, 0.1) * scaleY,
                                        line,
                                        flipV: (p1.x < p2.x) !== (p1.y < p2.y),
                                    });
                                }
                            }
                            break;
                    }
                }
            } else if (slideData.image) {
                // Fallback to old behavior
                slide.addImage({
                    data: slideData.image,
                    x: "10%",
                    y: "10%",
                    w: "80%",
                    h: "80%",
                    sizing: { type: "contain", w: "80%", h: "80%" }
                });
            }
        });

        const buffer = await pres.write({ outputType: "nodebuffer" });

        res.setHeader("Content-Disposition", "attachment; filename=presentation.pptx");
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
        res.send(buffer);

    } catch (e: any) {
        console.error("PPT Generation Error:", e);
        res.status(500).json({ message: "Failed to generate PPT" });
    }
});

const tokenRateLimiter = limitOf('voice', {
    windowMs: 60 * 1000,
    limit: 20,
    // Not by address: behind the proxy of our host, many people share one
    keyGenerator: userIdOf,
    message: { message: 'You have started the voice many times. Wait a minute and try again.' }
});

app.post("/api/livekit/token", middleware, tokenRateLimiter, async (req: Request, res: Response) => {
    // @ts-ignore
    const userId = req.userId;
    const requested = req.body.roomName;
    const participantName = `User-${userId}`;

    if (!process.env.LIVEKIT_API_KEY || !process.env.LIVEKIT_API_SECRET) {
        res.status(500).json({ message: "LiveKit credentials missing in environment" });
        return;
    }

    try {
        // The server picks the voice room. Whoever holds this token can listen in.
        let roomName = `interview-${userId}`;
        let metadata: string | undefined;
        if (requested !== undefined) {
            const access = await roomAccess(req, String(requested).replace(/^interview-/, ""));
            if (access.status === "missing") {
                res.status(404).json({ message: "Room not found" });
                return;
            }
            if (access.status === "denied") {
                res.status(403).json({ message: "You do not have access to this room" });
                return;
            }
            const ai = await prepareAiInterviewer(access.roomId, access.role);
            if (!ai.allowed) {
                res.status(403).json({ message: AI_OFF_MESSAGE });
                return;
            }
            roomName = aiRoomName(access.roomId);
            metadata = ai.metadata;
        }

        const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
            identity: participantName,
            name: participantName,
            metadata,
        });

        at.addGrant({ 
            roomJoin: true, 
            room: roomName, 
            canPublish: true, 
            canSubscribe: true 
        });

        const token = await at.toJwt();

        res.json({ 
            token, 
            roomName, 
            url: process.env.LIVEKIT_URL 
        });
    } catch (e) {
        console.error("LiveKit token generation error:", e);
        res.status(500).json({ message: "Failed to generate LiveKit token" });
    }
});

app.use(createReviewRouter());
app.use(answerBroken);

const PORT = process.env.PORT || 3001;
if (process.env.NODE_ENV !== "test") {
    stopOnSignal(app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    }));
}
