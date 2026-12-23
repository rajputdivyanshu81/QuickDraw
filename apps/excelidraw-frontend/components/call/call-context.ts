"use client";

import { createContext, useContext } from "react";

export type CallDock = "right" | "bottom" | "hidden";

export interface RoomCall {
    /** false until the server answered, and when it has no video service */
    available: boolean;
    phase: "off" | "lobby" | "joining" | "in";
    /** How many people the room's socket says are in the call, including this one */
    people: number;
    recording: boolean;
    /** Came into an interview without our video, because the call is on Meet or Zoom */
    external: boolean;
    dock: CallDock;
    setDock: (dock: CallDock) => void;
    /** Shows the lobby. While in the call it brings the videos back. */
    open: () => void;
}

const NO_CALL: RoomCall = {
    available: false, phase: "off", people: 0, recording: false, external: false, dock: "right", setDock: () => {}, open: () => {},
};

/** Provided by RoomCanvas, above the board, so nothing that happens on the board can drop the call. */
export const RoomCallContext = createContext<RoomCall>(NO_CALL);
export const useRoomCall = () => useContext(RoomCallContext);
