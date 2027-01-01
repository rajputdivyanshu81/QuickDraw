export interface Env {
  DB: D1Database;
  SITE_NAME: string;
  SITE_URL: string;
  API_URL: string;
  WS_URL: string;
}

export const PARTS = [
  { id: 'website', name: 'Website', about: 'The pages of the site' },
  { id: 'api', name: 'Boards and interviews', about: 'Opening boards, interviews and teams' },
  { id: 'drawing', name: 'Drawing together', about: 'Live drawing, chat and shared code' },
  { id: 'database', name: 'Saved work', about: 'Saving and loading what you made' },
] as const;
export type PartId = (typeof PARTS)[number]['id'];

const at = (base: string, path: string) => base.replace(/\/+$/, '') + path;

export const addressesOf = (env: Env): Record<PartId, string> => ({
  website: at(env.SITE_URL, '/'),
  api: at(env.API_URL, '/health'),
  drawing: at(env.WS_URL, '/health'),
  database: at(env.API_URL, '/health/database'),
});
