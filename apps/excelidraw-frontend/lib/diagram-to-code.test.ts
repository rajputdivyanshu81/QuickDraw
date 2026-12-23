import { describe, expect, it } from 'vitest';
import type { CodeLanguage } from '@repo/common/code';
import type { Shape } from '../draw/shapes';
import type { ClassKind, Relation } from '../draw/uml';
import { diagramToCode } from './diagram-to-code';

const box = (id: string, kind: ClassKind, name: string, fields: string[] = [], methods: string[] = []): Shape =>
    ({ type: 'class', id, kind, name, fields, methods, x: 0, y: 0, width: 180 });
const link = (fromId: string, relation: Relation, toId: string, toLabel?: string): Shape =>
    ({ type: 'connector', id: `${fromId}-${relation}-${toId}`, fromId, toId, relation, toLabel });

const LANGUAGES: CodeLanguage[] = ['java', 'python', 'cpp', 'typescript', 'text' as CodeLanguage];
/** The code on one line, so that tests do not depend on the layout. */
const flat = (shapes: Shape[], language: CodeLanguage) => diagramToCode(shapes, language).replace(/\s+/g, ' ');

const parkingLot: Shape[] = [
    box('lot', 'class', 'Parking Lot', ['- capacity: int'], ['+ park(v: Vehicle): Ticket']),
    box('spot', 'class', 'Spot', ['- size: SpotSize'], ['isFree(): boolean']),
    box('size', 'enum', 'SpotSize', ['SMALL', 'LARGE']),
    box('car', 'class', 'Car', [], ['spotSize()']),
    box('vehicle', 'abstract', 'Vehicle', ['# plate: String'], ['+ spotSize(): SpotSize']),
    box('ticket', 'class', 'Ticket', ['- entry: Date']),
    box('fee', 'interface', 'FeeStrategy', [], ['+ calculate(t: Ticket): double']),
    box('hourly', 'class', 'HourlyFee'),
    link('lot', 'composition', 'spot', '1..*'),
    link('lot', 'association', 'fee', '1'),
    link('lot', 'dependency', 'ticket'),
    link('car', 'inheritance', 'vehicle'),
    link('hourly', 'implementation', 'fee')
];

it('is empty without classes', () => {
    for (const language of LANGUAGES) {
        expect(diagramToCode([], language)).toBe('');
        expect(diagramToCode([link('a', 'inheritance', 'b')], language)).toBe('');
    }
});

it('writes Java', () => {
    expect(diagramToCode(parkingLot, 'java')).toBe(`import java.util.*;

enum SpotSize {
    SMALL, LARGE
}

class ParkingLot {
    private int capacity;
    private List<Spot> spots;
    private FeeStrategy feeStrategy;

    public Ticket park(Vehicle v) {
        throw new UnsupportedOperationException("not implemented");
    }
}

class Spot {
    private SpotSize size;

    public boolean isFree() {
        throw new UnsupportedOperationException("not implemented");
    }
}

abstract class Vehicle {
    protected String plate;

    public abstract SpotSize spotSize();
}

class Car extends Vehicle {
    @Override
    public SpotSize spotSize() {
        throw new UnsupportedOperationException("not implemented");
    }
}

class Ticket {
    private Date entry;
}

interface FeeStrategy {
    double calculate(Ticket t);
}

class HourlyFee implements FeeStrategy {
    @Override
    public double calculate(Ticket t) {
        throw new UnsupportedOperationException("not implemented");
    }
}
`);
});

it('writes Python, with parents before children', () => {
    const code = diagramToCode(parkingLot, 'python');
    expect(code).toMatch(/^from __future__ import annotations\n\nfrom abc import ABC, abstractmethod\nfrom datetime import datetime\nfrom enum import Enum, auto\n/);
    expect(code).toContain('class SpotSize(Enum):\n    SMALL = auto()\n    LARGE = auto()\n');
    expect(code).toContain('class ParkingLot:\n    _capacity: int\n    spots: list[Spot]\n    fee_strategy: FeeStrategy\n\n    def park(self, v: Vehicle) -> Ticket:\n        raise NotImplementedError\n');
    expect(code).toContain('class Vehicle(ABC):\n    _plate: str\n\n    @abstractmethod\n    def spot_size(self) -> SpotSize:');
    expect(code).toContain('class HourlyFee(FeeStrategy):\n    def calculate(self, t: Ticket) -> float:');
    expect(code.indexOf('class Vehicle')).toBeLessThan(code.indexOf('class Car'));
});

it('writes C++ that can refer to classes further down', () => {
    const code = flat(parkingLot, 'cpp');
    expect(code).toContain('class ParkingLot; class Spot; class Vehicle; class Car;');
    expect(code).toContain('enum class SpotSize { SMALL, LARGE };');
    expect(code).toContain('std::vector<std::shared_ptr<Spot>> spots;');
    expect(code).toContain('class FeeStrategy { public: virtual ~FeeStrategy() = default; virtual double calculate(std::shared_ptr<Ticket> t) = 0; };');
    expect(code).toContain('class HourlyFee : public FeeStrategy { public: double calculate(std::shared_ptr<Ticket> t) override { throw');
    expect(code.indexOf('class Vehicle {')).toBeLessThan(code.indexOf('class Car :'));
});

it('writes TypeScript and a plain outline', () => {
    const code = flat(parkingLot, 'typescript');
    expect(code).toContain('class ParkingLot { private capacity!: number; private spots!: Spot[]; private feeStrategy!: FeeStrategy; park(v: Vehicle): Ticket { throw');
    expect(code).toContain('interface FeeStrategy { calculate(t: Ticket): number; }');
    expect(code).toContain('class HourlyFee implements FeeStrategy { calculate(t: Ticket): number { throw');

    const outline = diagramToCode(parkingLot, 'text' as CodeLanguage);
    expect(outline).toContain('class ParkingLot\n    - capacity: int\n    - spots: List<Spot>\n    - feeStrategy: FeeStrategy\n    + park(v: Vehicle): Ticket\n');
    expect(outline).toContain('class Car extends Vehicle\n');
    expect(outline).not.toMatch(/[{};]/);
});

it('reads the different ways people write members', () => {
    const code = flat([
        box('spot', 'class', 'Spot'),
        box('a', 'class', 'A',
            ['int capacity', 'fee double', 'name', 'spots', 'Map<String, Spot> byId', 'private static final int MAX = 5;', 'license plate: string', 'final price: double', 'codes: int[]', 'Spot'],
            ['park(spot)', 'getFee() double', 'Spot find(String id, int level)', 'all() -> List<Spot>', '- helper', 'move(Spot)', 'byLevel(m: Map<int, List<Spot>>, n: int)'])
    ], 'java');
    for (const expected of [
        'private int capacity;', 'private double fee;', 'private Object name;', 'private List<Spot> spots;', 'private Map<String, Spot> byId;',
        'private static int MAX;', 'private String licensePlate;', 'private double finalPrice;', 'private List<Integer> codes;', 'private Spot spot;',
        'public void park(Spot spot)', 'public double getFee()', 'public Spot find(String id, int level)', 'public List<Spot> all()',
        'private void helper()', 'public void move(Spot spot)', 'public void byLevel(Map<Integer, List<Spot>> m, int n)'
    ]) expect(code).toContain(expected);
});

it('takes only Move() for a constructor of Move, not move()', () => {
    const code = flat([
        box('s', 'interface', 'Search', [], ['search(q: String): List<int>']), box('c', 'class', 'Catalog'), link('c', 'implementation', 's'),
        box('m', 'class', 'Move', [], ['Move(from: int)', 'move(to: int): bool'])
    ], 'java');
    expect(code).toContain('interface Search { List<Integer> search(String q); }');
    expect(code).toContain('class Catalog implements Search { @Override public List<Integer> search(String q) {');
    expect(code).toContain('public Move(int from) { throw');
    expect(code).toContain('public boolean move(int to) { throw');
});

it('adds a field for a relationship only when no field has that type yet', () => {
    const fields = (toLabel: string | undefined, listed: string[] = []) =>
        flat([box('a', 'class', 'Lot', listed), box('b', 'class', 'Spot'), link('a', 'aggregation', 'b', toLabel)], 'java').match(/class Lot \{(.*?)\}/)![1]!.trim();
    for (const many of ['*', '0..*', '1..*', 'many', '1..n', '2..5', '4']) expect(fields(many)).toBe('private List<Spot> spots;');
    for (const single of [undefined, '1', '0..1', 'has']) expect(fields(single)).toBe('private Spot spot;');
    expect(fields('*', ['free: List<Spot>'])).toBe('private List<Spot> free;');
    expect(fields('*', ['spots: List'])).toBe('private List<Spot> spots;');
    expect(fields('*', ['hotspot: bool'])).toBe('private boolean hotspot; private List<Spot> spots;');
});

describe('inheritance', () => {
    it('gives a class one stub for each method of its interfaces, also inherited ones', () => {
        const code = flat([
            box('a', 'interface', 'A', [], ['one(x: int): bool', 'two()']), box('b', 'interface', 'B', [], ['three()']),
            box('c', 'class', 'C', [], ['one(x)']), link('b', 'inheritance', 'a'), link('c', 'implementation', 'b')
        ], 'java');
        expect(code).toContain('interface B extends A {');
        const body = code.slice(code.indexOf('class C implements B'));
        expect(body.match(/public \w+ \w+\(.*?\)/g)).toEqual(['public boolean one(int x)', 'public void three()', 'public void two()']);
    });

    it('gives a C++ class the method again when its interface comes in twice', () => {
        const code = flat([
            box('i', 'interface', 'I', [], ['stop()']), box('j', 'interface', 'J'), box('a', 'class', 'A'), box('c', 'class', 'C'),
            link('j', 'inheritance', 'i'), link('a', 'implementation', 'i'), link('c', 'inheritance', 'a'), link('c', 'implementation', 'j')
        ], 'cpp');
        expect(code).toContain('class C : public A, public J { public: void stop() override { throw');
    });

    it('survives cycles, several parents, enums and deleted boxes', () => {
        const shapes = [
            box('a', 'class', 'A'), box('b', 'class', 'B'), box('c', 'class', 'C'), box('e', 'enum', 'E'),
            link('a', 'inheritance', 'b'), link('b', 'inheritance', 'a'), link('a', 'inheritance', 'a'), link('a', 'inheritance', 'c'),
            link('a', 'inheritance', 'e'), link('a', 'composition', 'gone'), link('gone', 'inheritance', 'a')
        ];
        expect(diagramToCode(shapes, 'java')).toContain(`class A extends B {
    // Also extends C on the board (only one parent class is allowed)
    // Also extends E on the board (not possible with an enum)
}`);
        expect(diagramToCode(shapes, 'java')).toContain('// Also extends A on the board (that would be a cycle)');
        expect(diagramToCode(shapes, 'cpp')).toContain('class A : public B, public C {');
        expect(diagramToCode(shapes, 'python')).toMatch(/class A\((B, C|C, B)\):/);
    });

    it('leaves out a base that Python would reject', () => {
        const code = diagramToCode([
            box('i', 'interface', 'Movable'), box('v', 'class', 'Vehicle'), box('c', 'class', 'Car'),
            link('v', 'implementation', 'i'), link('c', 'implementation', 'i'), link('c', 'inheritance', 'v')
        ], 'python');
        expect(code).toContain('class Car(Vehicle):');
    });

    it('calls the constructor of the parent', () => {
        const shapes = [
            box('v', 'class', 'Vehicle', [], ['Vehicle(plate: String, wheels: int)']), box('c', 'class', 'Car', [], ['Car(plate: String)']),
            box('b', 'class', 'Bike'), link('c', 'inheritance', 'v'), link('b', 'inheritance', 'v')
        ];
        expect(flat(shapes, 'java')).toContain('public Car(String plate) { super(plate, 0);');
        expect(flat(shapes, 'java')).toContain('public Bike(String plate, int wheels) { super(plate, wheels); }');
        expect(flat(shapes, 'cpp')).toContain('Car(std::string plate) : Vehicle(plate, int{})');
        expect(flat(shapes, 'typescript')).toContain('constructor(plate: string) { super(plate, undefined!);');
    });
});

describe('names from the board', () => {
    it('become valid and unique', () => {
        const java = flat([
            box('1', 'class', '2wheeler'), box('2', 'class', ''), box('3', 'class', 'Car'), box('4', 'class', 'CAR'), box('5', 'class', 'String'),
            box('6', 'class', 'पार्किंग'), box('7', 'enum', 'State', ['in progress', 'class', 'A, B', 'DONE(1)', '2x'])
        ], 'java');
        for (const name of ['_2wheeler', 'Unnamed', 'Car', 'CAR2', 'String_', 'पार्किंग']) expect(java).toContain(`class ${name} {}`);
        expect(java).toContain('in_progress, class_, A, B, DONE, _2x');
    });

    it('avoid the words and members of each language', () => {
        const shapes = [box('a', 'class', 'Subject', ['size: int', 'from: String'], ['notify()', 'delete(in: int)', 'size(): int'])];
        const java = flat(shapes, 'java');
        expect(java).toContain('void notify_()'); // notify() is final in Java
        expect(java).toContain('void delete(int in)');
        expect(java).toContain('private int size;');
        expect(flat(shapes, 'cpp')).toContain('int size_;');
        expect(flat(shapes, 'cpp')).toContain('void delete_(int in)');
        expect(flat(shapes, 'python')).toContain('from_: str');
        expect(flat(shapes, 'python')).toContain('def delete(self, in_: int)');
        expect(flat(shapes, 'typescript')).toContain('delete(in_: number)');
    });

    it('cannot break out of a comment', () => {
        const evil = 'x\n} \u2028evil(); \\u000a evil(); */ ??/ \\';
        const shapes = [box('a', 'interface', `A<${evil}>`, [evil], ['(((']), box('b', 'enum', 'B', [`a: ${evil}`], [evil])];
        for (const language of LANGUAGES) {
            const code = diagramToCode(shapes, language);
            expect(code).not.toMatch(/\\|\u2028|\?\?\//);
            for (const line of code.split('\n')) {
                if (line.includes('evil()')) expect(line).toMatch(/^\s*(\/\/|#) /);
            }
        }
    });

    it('never throw, and give the same code every time', () => {
        const odd = ['', '(', ')', ':', '=', '<', '>', '[', ']', '<>', '?', '|', '-', '+ ', '...', '\\', 'a<b', 'List<', 'x:', ':x', '(()', 'constructor', '__proto__', 'toString', 'hasOwnProperty: __proto__', '\ud800', 'List<List<List<int>>>'];
        for (const kind of ['class', 'interface', 'abstract', 'enum'] as const) {
            const shapes = [...odd.map((name, i) => box(`${i}`, kind, name, odd, odd)), link('1', 'inheritance', '2', '('), link('2', 'composition', '3', '*')];
            for (const language of LANGUAGES) expect(diagramToCode(shapes, language)).toBe(diagramToCode(structuredClone(shapes), language));
        }
    }, 20000);
});
