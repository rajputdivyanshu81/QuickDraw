// What the drawing test measures. README.md explains how to read it.
import { Counter, Rate, Trend } from 'k6/metrics';

export const joinMs = new Trend('join_ms', true);
export const backMs = new Trend('back_ms', true);
export const editMs = new Trend('edit_ms', true);
export const pointerMs = new Trend('pointer_ms', true);
export const codeMs = new Trend('code_ms', true);
export const k6LateMs = new Trend('k6_late_ms', true);

export const joinsFailed = new Rate('joins_failed');
export const cutOff = new Counter('cut_off');

export const editsArrived = new Counter('edits_arrived');
export const editsLost = new Counter('edits_lost');
export const editsDoubled = new Counter('edits_doubled');
export const editsInFlight = new Counter('edits_in_flight');
export const pointersLost = new Rate('pointers_lost');
export const codeArrived = new Counter('code_arrived');
export const codeLost = new Counter('code_lost');
export const codeDoubled = new Counter('code_doubled');
export const codeRefused = new Counter('code_refused');

export const roomsChecked = new Counter('rooms_checked');
export const roomsNotChecked = new Counter('rooms_not_checked');
