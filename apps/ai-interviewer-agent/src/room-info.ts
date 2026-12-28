import type { Track } from './prompts.js';

export interface Brief {
  title: string;
  description: string;
  requirements: string[];
  constraints: string[];
}

export interface RoomInfo {
  track: Track;
  problemId?: string;
  /** The question, when the interviewer wrote their own. */
  brief?: Brief;
  /** A company interview. The AI may only speak while the room says it is enabled. */
  private: boolean;
  role?: string;
  /** When this person has to leave, in milliseconds. A moment and not a length, or a second agent in the same call would start again. */
  endsAt?: number;
}

function parseObject(text: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text || '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readBrief(value: unknown): Brief | undefined {
  const brief = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  if (typeof brief.title !== 'string') return undefined;
  const lines = (v: unknown) => (Array.isArray(v) ? v.filter((line): line is string => typeof line === 'string') : []);
  return {
    title: brief.title,
    description: typeof brief.description === 'string' ? brief.description : '',
    requirements: lines(brief.requirements),
    constraints: lines(brief.constraints),
  };
}

/**
 * Reads what the backend signed into a participant's voice token. Browsers cannot change it.
 * Empty metadata means a room with no track, which gets the HLD interview.
 */
export function readRoomInfo(participantMetadata: string | undefined): RoomInfo {
  const data = parseObject(participantMetadata);
  const endsAt = typeof data.endsAt === 'string' ? Date.parse(data.endsAt) : NaN;
  return {
    track: data.track === 'LLD' ? 'LLD' : 'HLD',
    problemId: typeof data.problemId === 'string' ? data.problemId : undefined,
    brief: readBrief(data.brief),
    private: data.private === true,
    role: typeof data.role === 'string' ? data.role : undefined,
    endsAt: Number.isNaN(endsAt) ? undefined : endsAt,
  };
}

/**
 * Room metadata is written by the backend after it checks the database, and is lost when the
 * room closes. So an old token cannot bring the AI back after it was turned off.
 */
export function mayTakePart(info: RoomInfo, roomMetadata: string | undefined): boolean {
  return !info.private || parseObject(roomMetadata).aiEnabled === true;
}
