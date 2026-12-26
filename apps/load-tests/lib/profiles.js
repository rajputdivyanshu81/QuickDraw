// The shapes of load: how many people are online, and when.

const env = (name, usual) => (__ENV[name] === undefined ? usual : __ENV[name]);

/** "90", "90s", "3m" or "8h" in milliseconds. */
function ms(text) {
    const [, number, unit = 's'] = /^(\d+(?:\.\d+)?)(s|m|h)?$/.exec(text) ?? [];
    if (!number) throw new Error(`"${text}" is not a time like 90s, 3m or 8h`);
    return number * { s: 1_000, m: 60_000, h: 3_600_000 }[unit];
}
const SHAPES = {
    /** Does everything work at all? */
    smoke: { people: 20, time: '1m' },
    /** The first target of the plan, long enough for the memory to settle. */
    steady: { people: 1_000, time: '15m' },
    /** More and more people, in flat steps. A step shows what that many people cost, a slope does not. */
    climb: { people: 2_000, time: '3m', steps: 8 },
    /** Interviews begin at the full hour, so nearly everybody comes within a minute. */
    rush: { people: 1_000, time: '10m' },
    /** A leak of 1 MB a minute is 480 MB after this, and cannot hide any more. */
    long: { people: 300, time: '8h' }
};

const name = env('PROFILE', 'smoke');
const shape = SHAPES[name];
if (!shape) throw new Error(`PROFILE is one of ${Object.keys(SHAPES).join(', ')}`);

const people = Number(env('PEOPLE', shape.people));
if (!Number.isInteger(people) || people < 1) throw new Error('PEOPLE has to be a whole number');
/** For climb this is the time of one step. */
const time = ms(env('TIME', shape.time));
const steps = shape.steps && Number(env('STEPS', shape.steps));

/** `{ until, people }`, one after the other: until then, the number of people goes to `people` in a straight line. */
function planOf() {
    if (name === 'climb') {
        return Array.from({ length: steps }, (_, i) => {
            const goal = Math.ceil(people * (i + 1) / steps);
            // One third to come in, two thirds to look at it
            return [{ until: (i + 1 / 3) * time, people: goal }, { until: (i + 1) * time, people: goal, step: goal }];
        }).flat();
    }
    if (name === 'rush') {
        const few = Math.ceil(people / 10), minute = Math.min(60_000, time / 5);
        return [{ until: minute / 4, people: few }, { until: minute, people: few }, { until: 2 * minute, people }, { until: time, people }];
    }
    // Not faster than 500 a minute: `rush` is for that
    const start = Math.min(time / 4, Math.max(10_000, people / 500 * 60_000));
    return [{ until: start, people }, { until: time, people }];
}
const plan = planOf();
const total = plan[plan.length - 1].until;

export const profile = { name, people, total, steps: plan.flatMap(part => part.step ?? []) };

/** The tag of a step, once everybody of that step has arrived. Measured values get it, so each step has its own result. */
export function stepTag(sinceStart) {
    const part = plan.find(({ until }) => sinceStart < until);
    return part?.step ? { step: String(part.step) } : {};
}

/** `usersFor`: how many virtual users make that many people. */
export function scenario(usersFor) {
    let before = 0;
    const stages = plan.map(part => {
        const stage = { duration: `${Math.round(part.until - before)}ms`, target: usersFor(part.people) };
        before = part.until;
        return stage;
    });
    return {
        executor: 'ramping-vus', startVUs: 0, stages,
        // They stop by themselves just before the end, and then look if everything arrived
        gracefulStop: '45s', gracefulRampDown: '45s'
    };
}

/** The same limits for each step of a climb. */
export const eachStep = (metric, limits) => Object.fromEntries(profile.steps.map(step => [`${metric}{step:${step}}`, limits]));

/**
 * The same limit for the whole run and for each step of a climb. When even half of a step is over it, the servers cannot
 * keep up, and going on only costs money. Not already at p(95): the first moments of a step have few values.
 */
export const slowerThan = (metric, limit) => ({
    [metric]: [`p(95)<${limit}`],
    ...eachStep(metric, [{ threshold: `p(95)<${limit}` }, { threshold: `med<${limit}`, abortOnFail: true }])
});
