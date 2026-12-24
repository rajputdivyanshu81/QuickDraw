import { expect, it } from "vitest";
import type { Signature } from "@/config/dsa-tests";
import { isRight } from "./compare";

const gives = (returns: Signature["returns"], anyOrder?: Signature["anyOrder"]): Signature => ({ name: "f", params: [], returns, anyOrder });

it("wants the same order unless the problem says otherwise", () => {
    expect(isRight([1, 2], [1, 2], gives("int[]"))).toBe(true);
    expect(isRight([2, 1], [1, 2], gives("int[]"))).toBe(false);
    expect(isRight([2, 10, 1], [1, 2, 10], gives("int[]", "outer"))).toBe(true);
    expect(isRight([[2, 1], [3]], [[3], [1, 2]], gives("int[][]", "outer"))).toBe(false);
    expect(isRight([[2, 1], [3]], [[3], [1, 2]], gives("int[][]", "all"))).toBe(true);
});

it("still counts how often a value is there, and its kind", () => {
    expect(isRight([1, 1, 2], [1, 2, 2], gives("int[]", "outer"))).toBe(false);
    expect(isRight([1], [1, 1], gives("int[]", "outer"))).toBe(false);
    expect(isRight(["1"], [1], gives("int[]", "outer"))).toBe(false);
    expect(isRight(null, [], gives("int[]", "all"))).toBe(false);
});

it("lets only decimal numbers be off by a little", () => {
    expect(isRight(0.1 + 0.2, 0.3, gives("float"))).toBe(true);
    expect(isRight([2.5, 3], [2.5, 3.1], gives("float[]"))).toBe(false);
    expect(isRight(1000000, 1000001, gives("int"))).toBe(false);
    expect(isRight("NaN", 1, gives("float"))).toBe(false);
});
