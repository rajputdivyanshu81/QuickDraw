---
title: Class and sequence diagrams
description: Draw UML class boxes that stay connected, and type sequence diagrams as text.
---

These tools are for low-level design, but they work in every room.

## Class boxes

1. Press <kbd>U</kbd> and choose the kind of box: **Class**, **Interface**, **Abstract** or **Enum**.
2. Click on the board. To choose the width yourself, drag instead.
3. Type the name, then the fields and the methods, one in each line. An enum has values instead of fields.

```text What to type
- capacity: int
+ park(v: Vehicle): Ticket
```

The signs are the usual ones of UML: `+` is public, `-` is private and `#` is protected. You can leave them out.

To change a box later, double-click it with the Select tool. With the class tool, one click is enough.

## Connect classes

1. Press <kbd>K</kbd> and choose the relationship.
2. Drag from one box to the other. The direction matters, so check the table.
3. Double-click the line to add labels at its ends, such as `1` and `0..*`.

| Relationship | Drag from | Looks like |
| --- | --- | --- |
| Association | One class to the other | A plain line |
| Aggregation | The whole to the part | An empty diamond at the whole |
| Composition | The whole to the part it owns | A filled diamond at the whole |
| Inheritance | The child to the parent | A triangle at the parent |
| Implementation | The class to the interface | A dashed line with a triangle |
| Dependency | The user to the class it uses | A dashed line with an arrow |

For a simple arrow between any two shapes, use the [Arrow tool](/docs/board#arrows).

A connector stays attached when you move a box. If you delete a box, its connectors go too, and one undo brings all of them back.

## Sequence diagrams

Press <kbd>S</kbd> and click on the board. A text field opens. Each line is one step, and the diagram draws itself while you type.

```text A car parks
Gate -> ParkingLot: park(car) => spot is taken
ParkingLot -> Ticket: create(spot)
Ticket --> ParkingLot: ticket
ParkingLot --> Gate: ticket
```

| You type | It means |
| --- | --- |
| `A -> B: go()` | A calls B |
| `A --> B: value` | A reply, drawn as a dashed line |
| `=> spot is taken` | What changed because of the call |
| `# text` or `// text` | A comment. It is not drawn. |

- Suggestions for names and methods appear while you type. Choose one with the arrow keys, then press <kbd>Tab</kbd> or <kbd>Enter</kbd>.
- A line that cannot be read is not drawn. The reason is shown below the text.
- <kbd>Esc</kbd>, or a click on the board, saves and closes the text field.
- Double-click a diagram to change it.

## From diagram to code

On the [LLD screen](/docs/screens) and in an LLD interview, the code editor has the button **From diagram**. It writes the classes on the board as outlines, in the language of the open file. You get names, fields and method signatures, but no logic. This runs in your browser and does not use AI.

## Limits

| Thing | Limit |
| --- | --- |
| Fields or methods in one box | 100 of each |
| One line in a box | 200 characters |
| Name of a class | 100 characters |
| Label on a connector | 40 characters |
| Text of a sequence diagram | 4,000 characters |
| Steps in a sequence diagram | 60 |
| Names in a sequence diagram | 12 |
