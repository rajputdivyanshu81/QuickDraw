import { z } from 'zod';

/** The browser says this often that it is still in the call with the AI interviewer. */
export const VOICE_ALIVE_MS = 60_000;
/** `left`: this is the last sign, because the person leaves. */
export const VoiceAliveSchema = z.object({ left: z.boolean().default(false) });
export const VoiceTokenSchema = z.object({ roomName: z.string().max(300).optional() });

/** What the browser needs to join. How long is left, and not until when, because the clock of a computer can be wrong. */
export interface VoiceTicket {
    token: string;
    roomName: string;
    url: string;
    call: { id: string; msLeft: number };
}

/** `again` is there when the voice minutes of the month are used up: new ones come then. */
export interface VoiceRefusal {
    message: string;
    again?: string;
}

/** null: this call is over for the person who asks. */
export interface VoiceAlive {
    msLeft: number | null;
}
