import { randomBytes } from 'node:crypto';

/** 256 random bits, so nobody can guess one. It looks like SHARE_KEY in @repo/common/share. */
export const newShareKey = () => randomBytes(32).toString('base64url');
