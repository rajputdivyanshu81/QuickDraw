/** What an interview is about: a system, classes, or a problem to solve in code. */
export type Round = 'hld' | 'lld' | 'dsa';

export interface Brief {
  title: string;
  description: string;
  requirements: string[];
  constraints: string[];
}

export interface RoomInfo {
  /** The round of the room itself. Empty when everyone picks their own, or when the interviewer shows a problem. */
  round?: Round;
  problemId?: string;
  /** The question, when the interviewer wrote their own. */
  brief?: Brief;
  /** A company interview. The AI may only speak while the room says it is enabled. */
  private: boolean;
  role?: string;
  /** When this person has to leave, in milliseconds. A moment and not a length, or a second agent in the same call would start again. */
  endsAt?: number;
}

export interface Topic {
  round: Round;
  problemId?: string;
}

function parseObject(text: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text || '{}');
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const readText = (value: unknown) => (typeof value === 'string' ? value : undefined);
export const readRound = (value: unknown): Round | undefined =>
  value === 'hld' || value === 'lld' || value === 'dsa' ? value : undefined;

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

/** Reads what the backend signed into a participant's voice token. Browsers cannot change it. */
export function readRoomInfo(participantMetadata: string | undefined): RoomInfo {
  const data = parseObject(participantMetadata);
  const endsAt = typeof data.endsAt === 'string' ? Date.parse(data.endsAt) : NaN;
  return {
    round: readRound(readText(data.track)?.toLowerCase()),
    problemId: readText(data.problemId),
    brief: readBrief(data.brief),
    private: data.private === true,
    role: readText(data.role),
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

/** The interviewer pressed Pause AI. The backend keeps this in the room, so a new token or a reload does not end the pause. */
export function isPaused(info: RoomInfo, roomMetadata: string | undefined): boolean {
  return info.private && parseObject(roomMetadata).paused === true;
}

/** What a company interview is about now. The backend writes it into the room, again when the interviewer shows another problem. */
export function readTopic(roomMetadata: string | undefined): Topic | undefined {
  const data = parseObject(roomMetadata), round = readRound(data.round);
  return round && { round, problemId: readText(data.problemId) };
}
