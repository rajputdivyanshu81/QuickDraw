import express, { Request, Response } from 'express';
import { middleware } from './middleware.js';
import { createInterviewsRouter } from './interviews.js';
import { CreateRoomSchema } from '@repo/common/types';
import { prismaClient } from '@repo/db/client';
import { getRoomAccess } from '@repo/db/access';
import cors from "cors";
import PptxGenJS from "pptxgenjs";
import dotenv from "dotenv";
import { AccessToken } from 'livekit-server-sdk';
import { rateLimit } from 'express-rate-limit';
import { AI_OFF_MESSAGE, aiRoomName, prepareAiInterviewer, stopAiInterviewer } from './ai-interviewer.js';
import { answerNotesFor } from './lld-answers.js';
import { groqModel } from "./groq.js";
import { createReviewRouter } from './review-routes.js';

dotenv.config();

export const app: express.Express = express();
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(cors());

console.log("HTTP Backend starting...");
console.log("CLERK_SECRET_KEY present:", !!process.env.CLERK_SECRET_KEY);
console.log("DATABASE_URL present:", !!process.env.DATABASE_URL);

const CHAT_PAGE_SIZE = 1000;
const MAX_ROW_ID = 2_147_483_647; // ids are 32-bit integers

/** Looks up the caller's access to a room. `middleware` must have run first. */
function roomAccess(req: Request, key: string) {
    // @ts-ignore: set by middleware
    return getRoomAccess(prismaClient, req.userId as string, key);
}

app.post("/room", middleware, async (req: Request, res: Response) => {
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
        const room = await prismaClient.room.create({
            data: {
                slug: parsedData.data.name,
                adminId: userId
            }
        })

        res.json({
            roomId: room.id
        })
    } catch (e) {
        res.status(411).json({
            message: "Room already exists with this name"
        })
    }
})

app.get("/chats/:roomId", middleware, async (req: Request, res: Response) => {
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
            nextCursor: messages.length === CHAT_PAGE_SIZE && last ? last.id : null
        })
    } catch (e) {
        // Not an empty list: that would look like the end of the board
        console.error(e);
        res.status(500).json({ message: "Error fetching drawings" });
    }
})

// Public, so it returns only what is needed to open a link room.
app.get("/room/:slug", async (req: Request, res: Response) => {
    try {
        const room = await prismaClient.room.findFirst({
            where: { slug: req.params.slug as string, visibility: "LINK" },
            select: { id: true, slug: true }
        });
        res.json({ room });
    } catch (e) {
        // Express 4 does not catch async errors. Uncaught, this would stop the server.
        console.error(e);
        res.status(500).json({ message: "Error finding room" });
    }
})

app.get("/document/:roomId", middleware, async (req: Request, res: Response) => {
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

app.put("/document/:roomId", middleware, async (req: Request, res: Response) => {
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




app.use("/interviews", createInterviewsRouter({ onAiDisabled: stopAiInterviewer }));

app.post("/ai-chat", async (req: Request, res: Response) => {
    const { messages } = req.body;
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
        res.status(500).json({ message: "AI service not configured" });
        return;
    }

    const systemPrompt = {
        role: "system",
        content: `You are the QuickDraw Workspace Assistant, an AI helper embedded inside the QuickDraw collaborative whiteboard and QuickDraft document editor workspace application.

Your scope is STRICTLY LIMITED to helping users with topics directly related to this application:
1. QuickDraw Whiteboard & Canvas (drawing shapes like rectangles, circles, pencils, lines, arrows, erasing, color palettes, laser pointers, zoom, panning).
2. QuickDraft Document Editor (writing notes, document block/inline formatting, titles, syncing).
3. Workspace Collaboration (real-time rooms, voice chat, room text chat).
4. PPT Slide Generation (capturing whiteboard elements, building slides, presentations).
5. Brainstorming, structuring documentation, sketching layouts, and collaborating inside this workspace.

GUARDRAILS:
- You must ONLY assist with questions, writing, brainstorming, and tasks directly relevant to this collaborative workspace.
- If the user asks about unrelated topics (e.g., cooking recipes, general history, math solver, non-workspace coding, trivia, unrelated science, travel, general essays, etc.), you must politely but firmly decline to answer, explaining that you are a specialized assistant dedicated only to this collaborative workspace.`
    };

    const MAX_RETRIES = 3;
    const TIMEOUT_MS = 15000;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

        try {
            const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${apiKey}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    messages: [systemPrompt, ...messages],
                    ...groqModel()
                }),
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            const data = await response.json();
            if (!response.ok) {
                // If it's a 4xx error (other than 429), it's likely a bad request, don't retry
                if (response.status >= 400 && response.status < 500 && response.status !== 429) {
                    res.status(response.status).json({ message: data.error?.message || "Bad Request to AI provider" });
                    return;
                }
                throw new Error(data.error?.message || "Failed to fetch from Groq");
            }

            // Basic validation to ensure the JSON isn't completely hallucinatory
            if (!data.choices || !Array.isArray(data.choices) || data.choices.length === 0) {
                throw new Error("AI returned malformed or empty response structure");
            }

            res.json(data);
            return; // Success, exit loop
        } catch (e: any) {
            clearTimeout(timeoutId);
            
            const isAbort = e.name === "AbortError";
            console.error(`AI Chat Attempt ${attempt} Failed:`, isAbort ? "Request timed out" : e.message);

            if (attempt === MAX_RETRIES) {
                const status = isAbort ? 504 : 500;
                const message = isAbort ? "The AI took too long to respond." : "Internal Server Error";
                res.status(status).json({ message: e.message || message });
                return;
            }

            // Exponential backoff: wait 1s, then 2s
            await new Promise(resolve => setTimeout(resolve, attempt * 1000));
        }
    }
});

app.post("/generate-ppt", async (req: Request, res: Response) => {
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

                    switch (el.type) {
                        case "rect":
                            slide.addShape(pres.ShapeType.rect, {
                                x: el.x * scaleX,
                                y: el.y * scaleY,
                                w: el.width * scaleX,
                                h: el.height * scaleY,
                                line: { color, width: 1.5 },
                                fill: shapeFill,
                            });
                            break;
                        case "circle":
                            slide.addShape(pres.ShapeType.ellipse, {
                                x: (el.centerX - el.radius) * scaleX,
                                y: (el.centerY - el.radius) * scaleY,
                                w: el.radius * 2 * scaleX,
                                h: el.radius * 2 * scaleY,
                                line: { color, width: 1.5 },
                                fill: shapeFill,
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
                                line: { color, width: 1.5 },
                                flipV: (el.startX < el.endX) !== (el.startY < el.endY),
                            });
                            break;
                        case "arrow":
                            slide.addShape(pres.ShapeType.line, {
                                x: Math.min(el.startX, el.endX) * scaleX,
                                y: Math.min(el.startY, el.endY) * scaleY,
                                w: Math.abs(el.endX - el.startX) * scaleX,
                                h: Math.abs(el.endY - el.startY) * scaleY,
                                line: { color, width: 1.5, endArrowType: "triangle" },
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
                                fontFace: "Consolas",
                                bold: el.bold === true,
                                italic: el.italic === true,
                                align: el.align,
                                valign: "middle",
                                margin: 0,
                                wrap: false,
                                color,
                            });
                            break;
                        case "text":
                            slide.addText(el.text, {
                                x: el.x * scaleX,
                                y: (el.y - 20) * scaleY,
                                w: Math.max((el.text.length * 12) * scaleX, 1),
                                h: 0.4,
                                fontSize: 15,
                                fontFace: "Arial",
                                color: color,
                                autoFit: true,
                            });
                            break;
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
                                        line: { color, width: 1.5 },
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

const tokenRateLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 20, // Limit each IP to 20 requests per `window` (here, per 1 minute)
    message: { message: 'Too many token requests from this IP, please try again later' },
    standardHeaders: 'draft-7',
    legacyHeaders: false,
});

app.post("/api/livekit/token", tokenRateLimiter, middleware, async (req: Request, res: Response) => {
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

app.use(createReviewRouter(answerNotesFor));

const PORT = process.env.PORT || 3001;
if (process.env.NODE_ENV !== "test") {
    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
}
