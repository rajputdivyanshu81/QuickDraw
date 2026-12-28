const CUT = '\n(the rest is left out)';

/** Always says when something is missing, so that nobody takes a long text for a short or an empty one. */
export function shorten(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, Math.max(0, max - CUT.length)) + CUT;
}

export const isShortened = (text: string): boolean => text.endsWith(CUT);
