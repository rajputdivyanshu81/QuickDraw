/**
 * Sizes that the browser and the WebSocket server must agree on. No imports here, so that the site
 * can use them without loading the message schemas.
 */

/**
 * The largest WebSocket message. A longer one ends the connection of its sender with code 1009.
 * Only pictures inside a drawing come near it. Code is at most about 1.4 MB, everything else is far smaller.
 */
export const MAX_MESSAGE_BYTES = 32 * 1024 * 1024;

/** The largest picture file for the board. Inside a drawing it travels as base64, which makes it a third longer. */
export const MAX_PICTURE_BYTES = 24_000_000;

/** What the store for pictures takes, when the server has one. Other kinds stay inside the drawing. */
export const PICTURE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
/** What a drawing holds in place of a stored picture. */
export const PICTURE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
