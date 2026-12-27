"use client";

import { useRef, useState } from "react";
import { uploadPicture } from "@/lib/pictures";

/** Where the picture is: its name in the store of the server, or inside itself. */
export type NewPicture = { stored: string; file: Blob } | { data: string };
/** A picture on its way to the board. With an `error` it did not get there. */
export interface PictureUpload { id: number; file: File; error: string | null }

async function sizeOf(file: File): Promise<{ width: number; height: number }> {
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error("This file could not be read as a picture."));
            image.src = url;
        });
        return { width: image.width, height: image.height };
    } finally {
        URL.revokeObjectURL(url);
    }
}

const dataUrlOf = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("This file could not be read."));
    reader.readAsDataURL(file);
});

/**
 * Sends a picture away first, and then puts it on the board, so that nobody sees one that is not there. `insert` gives
 * back false when the board cannot take it any more. What fails stays in `uploads` until the person has seen it.
 */
export function usePictureUpload(roomId: string, getToken: () => Promise<string | null>, insert: (picture: NewPicture, size: { width: number; height: number }) => boolean) {
    const [uploads, setUploads] = useState<PictureUpload[]>([]);
    const latest = useRef({ roomId, getToken, insert });
    latest.current = { roomId, getToken, insert };
    const count = useRef(0);

    const forget = (id: number) => setUploads((all) => all.filter((u) => u.id !== id));

    const add = async (file: File) => {
        const id = ++count.current;
        setUploads((all) => [...all, { id, file, error: null }]);
        try {
            const size = await sizeOf(file);
            const stored = await uploadPicture(roomId, file, () => latest.current.getToken());
            const picture = stored ? { stored, file } : { data: await dataUrlOf(file) };
            // It belongs to the room it was sent to, and they may have opened another one
            if (latest.current.roomId === roomId && !latest.current.insert(picture, size)) throw new Error("The board cannot be changed now.");
            forget(id);
        } catch (e) {
            const error = e instanceof Error ? e.message : "Something went wrong.";
            setUploads((all) => all.map((u) => (u.id === id ? { ...u, error } : u)));
        }
    };

    const retry = ({ id, file }: PictureUpload) => {
        forget(id);
        void add(file);
    };

    return { uploads, add, retry, forget };
}
