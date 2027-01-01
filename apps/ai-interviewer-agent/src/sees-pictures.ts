import { randomInt } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { llm } from '@livekit/agents';

/** Digits of 5 by 7 dots. Each number is one row of dots. */
const DIGITS = [
  [14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 2, 4, 8, 31], [31, 2, 4, 2, 1, 17, 14], [2, 6, 10, 18, 31, 2, 2],
  [31, 16, 30, 1, 1, 17, 14], [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 8, 8], [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 2, 12],
];
/** In pixels. With four digits the picture has 600 by 220, because models see badly below 200. */
const DOT = 20;

const uint32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
const pngPart = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))]);
};

/** A PNG with large black digits on white, as a data URL. */
export function pictureOfNumber(digits: string): string {
  const rows = DIGITS[0]!.map((_, row) => `00${[...digits].map((digit) => DIGITS[Number(digit)]![row]!.toString(2).padStart(5, '0')).join('00')}00`);
  const empty = '0'.repeat(rows[0]!.length);
  const lines = [empty, empty, ...rows, empty, empty].flatMap((row) => {
    // The 0 at the start of a line says that its pixels are not packed
    const line = Buffer.from([0, ...[...row].flatMap((dot) => Array<number>(DOT).fill(dot === '1' ? 0 : 255))]);
    return Array<Buffer>(DOT).fill(line);
  });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngPart('IHDR', Buffer.concat([uint32(lines[0]!.length - 1), uint32(lines.length), Buffer.from([8, 0, 0, 0, 0])])), // 8 bits of grey for each pixel
    pngPart('IDAT', deflateSync(Buffer.concat(lines))),
    pngPart('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

/**
 * Shows the model a picture of a number and asks for it. There is no list of models that can see, because people can type any name.
 * Give it a client of its own: many models refuse pictures, and in the call that would count as an error.
 */
export async function seesPictures(model: llm.LLM): Promise<boolean> {
  // One of 6,561 numbers, so nobody guesses it. No 0, because it looks like an 8.
  const number = Array.from({ length: 4 }, () => randomInt(1, 10)).join('');
  model.on('error', () => {});
  const chatCtx = llm.ChatContext.empty();
  chatCtx.addMessage({
    role: 'user',
    content: [llm.createImageContent({ image: pictureOfNumber(number) }), 'Which number is in this picture? Answer only with its digits. If you cannot see a picture, answer "no".'],
  });
  let answer = '';
  for await (const { delta } of model.chat({ chatCtx })) answer += delta?.content ?? '';
  return answer.replace(/\D/g, '').includes(number);
}
