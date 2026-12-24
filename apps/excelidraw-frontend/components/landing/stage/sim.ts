// Adapted from CodeSync by Akarsh Kushwaha (MIT). See THIRD_PARTY_NOTICES.md.
/**
 * The small system on the landing page: a client, a balancer, three services, a queue and a database.
 * Every number shown on the page is read from here. Nothing in `step` allocates.
 */
export type V3 = readonly [number, number, number];

export const SERVICES = ["Feed", "Chat", "Search"] as const;
export const TRAYS = 4;
export const QUEUE_SIZE = 24;
export const POOL = 200;

const SERVICE_X = 1.6;
export const SERVICE_AT: readonly V3[] = [
  [SERVICE_X, 0, -3],
  [SERVICE_X, 0, 0],
  [SERVICE_X, 0, 3],
];
export const CLIENT_AT: V3 = [-6.8, 0, 0];
export const BALANCER_AT: V3 = [-3, 0, 0];
export const DATA_AT: V3 = [6.5, 0, -1.5];
export const QUEUE_Z = 5.6;
export const QUEUE_X = [0.4, 5.4] as const;
const Y = 0.22;

export class Path {
  readonly points: V3[];
  readonly lengths: number[];
  readonly total: number;
  constructor(points: V3[]) {
    this.points = points;
    this.lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[2] - points[i][2]));
    this.total = this.lengths.reduce((a, b) => a + b, 0);
  }
  /** Writes the point `distance` along the path into `out` at `o`. */
  at(distance: number, out: Float32Array, o: number) {
    let d = Math.max(0, Math.min(this.total, distance));
    for (let i = 0; i < this.lengths.length; i++) {
      const length = this.lengths[i];
      if (d <= length || i === this.lengths.length - 1) {
        const k = length ? Math.min(1, d / length) : 1;
        const a = this.points[i];
        const b = this.points[i + 1];
        out[o] = a[0] + (b[0] - a[0]) * k;
        out[o + 1] = Y;
        out[o + 2] = a[2] + (b[2] - a[2]) * k;
        return;
      }
      d -= length;
    }
  }
}

export const IN = new Path([[-6.1, 0, 0], [-3, 0, 0]]);
export const TO_SERVICE = SERVICE_AT.map(([x, , z]) => new Path(z ? [[-3, 0, 0], [-1.1, 0, 0], [-1.1, 0, z], [x, 0, z]] : [[-3, 0, 0], [x, 0, 0]]));
export const TO_DATA = SERVICE_AT.map(([x, , z]) => new Path([[x, 0, z], [3.7, 0, z], [3.7, 0, DATA_AT[2]], [DATA_AT[0], 0, DATA_AT[2]]]));
export const TO_QUEUE = new Path([[-3, 0, 0], [-3, 0, QUEUE_Z], [QUEUE_X[0], 0, QUEUE_Z]]);
export const FROM_QUEUE = new Path([[QUEUE_X[1], 0, QUEUE_Z], [DATA_AT[0], 0, QUEUE_Z], [DATA_AT[0], 0, DATA_AT[2]]]);

const enum S {
  Free,
  In,
  ToService,
  Back,
  ToQueue,
  Queued,
  FromQueue,
  ToData,
  Refused,
}

const SPEED = 4.4;
const RATE = 8;
const WORK = 1.05;
const DOWN_FOR = 7;
/** Trays plus a short line at the door. Past this, the balancer parks work in the queue. */
const LIMIT = 9;

export class Sim {
  readonly position = new Float32Array(POOL * 3);
  readonly scale = new Float32Array(POOL);
  /** 0 ordinary, 1 rerouted, 2 from the queue */
  readonly tint = new Uint8Array(POOL);
  private state = new Uint8Array(POOL);
  private travelled = new Float32Array(POOL);
  private target = new Uint8Array(POOL);
  private order = new Float64Array(POOL);
  private velocity = new Float32Array(POOL * 3);

  /** Seconds of work left in each tray. */
  readonly trays = SERVICES.map(() => new Float32Array(TRAYS));
  readonly up = [true, true, true];
  /** Seconds until each service is back. */
  readonly backIn = [0, 0, 0];
  private assigned = [0, 0, 0];
  private waiting = [0, 0, 0];
  private headed = 0;

  queued = 0;
  rerouted = 0;
  refused = 0;
  /** Smoothed requests per second. */
  arriving = 0;
  finishing = 0;
  /** Counts up on each event, so the scene can react to a change. */
  sent = 0;
  written = 0;
  lastTarget = 1;

  private clock = 0;
  private untilNext = 0;
  private untilDrain = 0;
  private burstLeft = 0;
  private ticket = 0;

  burst() {
    this.burstLeft = Math.min(90, this.burstLeft + 45);
  }

  knock(i: number) {
    if (!this.up[i]) return;
    this.up[i] = false;
    this.backIn[i] = DOWN_FOR;
    // Work in the trays goes back out; anything on the way turns round.
    for (let t = 0; t < TRAYS; t++) {
      if (this.trays[i][t] > 0) {
        this.trays[i][t] = 0;
        const p = this.take(S.Back);
        if (p >= 0) {
          this.target[p] = i;
          this.travelled[p] = TO_SERVICE[i].total - 0.9 - t * 0.35;
          this.tint[p] = 1;
        }
      }
    }
    for (let p = 0; p < POOL; p++) {
      if (this.state[p] === S.ToService && this.target[p] === i) {
        this.state[p] = S.Back;
        this.tint[p] = 1;
      }
    }
    this.assigned[i] = 0;
  }

  /** One plain sentence about what is going on. */
  status(): string {
    const down = this.up.filter((u) => !u).length;
    if (this.queued + this.headed >= QUEUE_SIZE) return "The queue is full, so new requests are refused.";
    if (down === 3) return "Every service is down. Work is piling up in the queue.";
    if (down === 2) return `Only ${SERVICES[this.up.indexOf(true)]} is left, and it can’t keep up.`;
    if (down === 1) return `${SERVICES[this.up.indexOf(false)]} is down. The other two take its work.`;
    if (this.queued > 3) return "More work than the services can take. The queue holds the rest.";
    return "Every service is keeping up.";
  }

  private take(state: S) {
    for (let p = 0; p < POOL; p++) {
      if (this.state[p] === S.Free) {
        this.state[p] = state;
        this.travelled[p] = 0;
        this.scale[p] = 0;
        this.tint[p] = 0;
        return p;
      }
    }
    return -1;
  }

  private dispatch(p: number) {
    let best = -1;
    for (let n = 1; n <= 3; n++) {
      // Start after the last choice, so equal services take turns.
      const i = (this.lastTarget + n) % 3;
      if (this.up[i] && this.assigned[i] < LIMIT && (best < 0 || this.assigned[i] < this.assigned[best])) best = i;
    }
    this.travelled[p] = 0;
    if (best >= 0) {
      this.lastTarget = best;
      this.assigned[best]++;
      this.target[p] = best;
      this.state[p] = S.ToService;
    } else if (this.queued + this.headed < QUEUE_SIZE) {
      this.headed++;
      this.state[p] = S.ToQueue;
    } else {
      this.refused++;
      this.state[p] = S.Refused;
      this.velocity[p * 3] = -1.5 - Math.random() * 2;
      this.velocity[p * 3 + 1] = 6 + Math.random() * 2;
      this.velocity[p * 3 + 2] = 2 + Math.random() * 3;
    }
  }

  step(dt: number) {
    this.clock += dt;
    const settle = 1 - Math.exp(-dt * 1.2);
    let started = 0;
    let finished = 0;

    this.untilNext -= dt;
    while (this.untilNext <= 0) {
      const p = this.take(S.In);
      if (p >= 0) {
        this.sent++;
        started++;
      }
      if (this.burstLeft > 0) {
        this.burstLeft--;
        this.untilNext += 1 / 26;
      } else this.untilNext += (0.6 + Math.random() * 0.8) / RATE;
    }

    let spare = false;
    for (let i = 0; i < 3; i++) {
      this.waiting[i] = 0;
      if (!this.up[i]) {
        this.backIn[i] = Math.max(0, this.backIn[i] - dt);
        if (this.backIn[i] === 0) this.up[i] = true;
        continue;
      }
      if (this.assigned[i] < 5) spare = true;
      for (let t = 0; t < TRAYS; t++) {
        if (this.trays[i][t] <= 0) continue;
        this.trays[i][t] -= dt;
        if (this.trays[i][t] <= 0) {
          this.trays[i][t] = 0;
          this.assigned[i]--;
          const p = this.take(S.ToData);
          if (p >= 0) this.target[p] = i;
        }
      }
    }

    this.untilDrain -= dt;
    if (this.queued > 0 && this.untilDrain <= 0) {
      this.untilDrain = spare ? 0.24 : 1;
      let first = -1;
      for (let p = 0; p < POOL; p++)
        if (this.state[p] === S.Queued && (first < 0 || this.order[p] < this.order[first])) first = p;
      if (first >= 0) {
        this.state[first] = S.FromQueue;
        this.travelled[first] = 0;
        this.queued--;
      }
    }

    const move = SPEED * dt;
    for (let p = 0; p < POOL; p++) {
      const state = this.state[p];
      if (state === S.Free) {
        this.scale[p] = 0;
        continue;
      }
      const o = p * 3;
      let size = 1;
      switch (state) {
        case S.In:
          this.travelled[p] += move;
          IN.at(this.travelled[p], this.position, o);
          if (this.travelled[p] >= IN.total) this.dispatch(p);
          break;
        case S.ToService: {
          const i = this.target[p];
          const path = TO_SERVICE[i];
          const door = path.total - 1.15;
          const next = this.travelled[p] + move;
          if (next >= door - this.waiting[i] * 0.4) {
            let free = -1;
            for (let t = 0; t < TRAYS; t++) if (this.trays[i][t] <= 0) free = t;
            if (free >= 0 && next >= door) {
              this.trays[i][free] = WORK * (0.8 + Math.random() * 0.4);
              this.state[p] = S.Free;
              size = 0;
            } else {
              this.travelled[p] = Math.max(this.travelled[p], Math.min(next, door - this.waiting[i] * 0.4));
              this.waiting[i]++;
            }
          } else this.travelled[p] = next;
          path.at(this.travelled[p], this.position, o);
          break;
        }
        case S.Back:
          this.travelled[p] -= move * 1.3;
          TO_SERVICE[this.target[p]].at(this.travelled[p], this.position, o);
          if (this.travelled[p] <= 0) {
            this.rerouted++;
            this.dispatch(p);
          }
          break;
        case S.ToQueue:
          this.travelled[p] += move * 1.25;
          TO_QUEUE.at(this.travelled[p], this.position, o);
          if (this.travelled[p] >= TO_QUEUE.total) {
            this.state[p] = S.Queued;
            this.order[p] = ++this.ticket;
            this.headed--;
            this.queued++;
            this.tint[p] = 2;
          }
          break;
        case S.Queued: {
          let ahead = 0;
          for (let q = 0; q < POOL; q++) if (this.state[q] === S.Queued && this.order[q] < this.order[p]) ahead++;
          const k = 1 - Math.exp(-dt * 7);
          this.position[o] += (queueSlotX(ahead) - this.position[o]) * k;
          this.position[o + 1] += (0.52 - this.position[o + 1]) * k;
          this.position[o + 2] += (queueSlotZ(ahead) - this.position[o + 2]) * k;
          break;
        }
        case S.FromQueue:
        case S.ToData: {
          const path = state === S.ToData ? TO_DATA[this.target[p]] : FROM_QUEUE;
          this.travelled[p] += move;
          path.at(this.travelled[p], this.position, o);
          if (this.travelled[p] >= path.total - 1) {
            this.state[p] = S.Free;
            size = 0;
            finished++;
            this.written++;
          }
          break;
        }
        case S.Refused:
          this.velocity[o + 1] -= 14 * dt;
          for (let a = 0; a < 3; a++) this.position[o + a] += this.velocity[o + a] * dt;
          size = Math.min(1, Math.max(0, (this.position[o + 1] + 1.5) / 1.5));
          if (this.position[o + 1] < -1.4) this.state[p] = S.Free;
          break;
      }
      this.scale[p] = size === 0 ? 0 : Math.min(size, this.scale[p] + dt * 6);
    }

    if (dt > 0) {
      this.arriving += (started / dt - this.arriving) * settle;
      this.finishing += (finished / dt - this.finishing) * settle;
    }
  }
}

export const queueSlotX = (n: number) => QUEUE_X[1] - 0.25 - Math.floor(n / 2) * 0.415;
export const queueSlotZ = (n: number) => QUEUE_Z + (n % 2 ? 0.27 : -0.27);
