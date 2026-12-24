/** Pictures that are drawn on the page instead of loaded. A page shows one with a code block ```drawing name. The text says what is in it. */
export const DRAWINGS = {
    system: "The browsers of two people. Both send drawings to the WebSocket server and requests to the HTTP server. Both servers use one PostgreSQL database. The HTTP server also talks to outside services for calls, running code and AI.",
};
export type DrawingName = keyof typeof DRAWINGS;
export const isDrawing = (name: string | undefined): name is DrawingName => !!name && Object.hasOwn(DRAWINGS, name);
