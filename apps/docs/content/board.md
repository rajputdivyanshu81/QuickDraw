---
title: Drawing on the board
description: Every drawing tool, how to move around, and what the others in the room see.
---

The board has no edges. You draw on it with the tools beside it, and everyone in the room sees each shape when you finish it.

## The tools

| Tool | Key | How to use it |
| --- | --- | --- |
| Select | <kbd>V</kbd> | Click a shape, then drag to move it. |
| Move the board | <kbd>H</kbd> | Drag to look at another part of the board. |
| Pencil | <kbd>P</kbd> | Draw freely. |
| Eraser | <kbd>E</kbd> | Click a shape or drag over it. It removes whole shapes, not parts of them. |
| Rectangle | <kbd>R</kbd> | Drag from one corner to the other. |
| Circle | <kbd>C</kbd> | Drag from the middle to the edge. |
| Arrow | <kbd>A</kbd> | Drag from the start to the tip. It joins the shapes at its ends. See [Arrows](#arrows). |
| Line | <kbd>L</kbd> | Drag from one end to the other. |
| Text | <kbd>T</kbd> | Click, type one line and press <kbd>Enter</kbd>. <kbd>Esc</kbd> cancels. |
| Class box | <kbd>U</kbd> | Click to place a box. See [Diagrams](/docs/board/diagrams). |
| Connect classes | <kbd>K</kbd> | Drag from one class box to another. |
| Sequence diagram | <kbd>S</kbd> | Click where the diagram should start, then type its steps. |
| Lasso copy | none | Draw a loop around shapes to copy them. |
| Laser pointer | none | Move the pointer to show something. The line fades by itself. |

## Change what you drew

- **Move it:** choose Select, then drag the shape.
- **Resize it:** select it and drag a corner. This works for rectangles, pencil lines, images, icons and the width of class boxes. For a line or an arrow, drag one of its ends. Circles cannot be resized. Remove them and draw them again. For text, choose another [text size](#words-and-looks-of-shapes).
- **Change a text:** double-click it. You can also double-click rectangles, circles, arrows, class boxes, connectors, sequence diagrams and the names of icons.
- **Delete it:** select it and press <kbd>Delete</kbd>, or use the eraser.
- **Go back:** <kbd>Ctrl</kbd> + <kbd>Z</kbd> takes back your last change, and <kbd>Ctrl</kbd> + <kbd>Y</kbd> brings it back. Undo works on your own changes, not on those of others.

### Copy several shapes

1. Choose **Lasso copy** and draw a loop around the shapes. Each shape whose middle is inside the loop is copied.
2. Press <kbd>Ctrl</kbd> + <kbd>V</kbd>. The copies appear and are selected.
3. Choose Select and drag one of the copies. They move together.

To copy one shape, select it and press <kbd>Ctrl</kbd> + <kbd>C</kbd>, then <kbd>Ctrl</kbd> + <kbd>V</kbd>. Copies stay inside the room: you cannot paste them into another one.

## Words and looks of shapes

**Write in a shape:** double-click a rectangle or a circle and type. <kbd>Enter</kbd> saves, <kbd>Shift</kbd> + <kbd>Enter</kbd> starts a new line, and <kbd>Esc</kbd> cancels. The words stay in the middle, break to fit the width, and move with the shape. They have up to 200 characters.

**Change the look:** a small bar shows on the board when you pick a drawing tool, for what you draw next. When you select shapes, it changes those.

| Shape | What you can choose |
| --- | --- |
| Rectangle and circle | Fill, thin, medium or thick line, dashed line, and the size of the words |
| Line and arrow | Thin, medium or thick line, and dashed line |
| Pencil | Thin, medium or thick line |
| Text | Small, medium or large |

The fill is a light tint of the color of the shape.

## Arrows

Start or end an arrow on a shape, and it stays joined to that shape. When someone moves the shape, the arrow follows. The shapes that will be joined are marked while you drag.

- **What can be joined:** rectangles, circles, icons, class boxes, texts and images. Lines made with the Line tool do not join.
- **Write on it:** double-click the arrow and type, for example `HTTP`. The text has up to 60 characters. Leave it empty to take it away.
- **Keep it loose:** hold <kbd>Alt</kbd> while you draw.
- **Join it to something else:** select the arrow and drag one of its ends. With <kbd>Alt</kbd>, that end becomes loose.
- **Delete a shape:** its arrows stay where they are and become loose. Undo joins them again.

Arrows from before this feature stay loose until you drag their ends onto a shape. To connect class boxes with the signs of UML, use [Connect classes](/docs/board/diagrams#connect-classes).

## Pointers of the others

While someone else is in the room, you see where they point on the board, with their name. A pointer fades after it rests for 5 seconds. Pointers are not saved, and they are not in exported files or slides.

To hide them, press **Hide other people's pointers** above the board. The button is there only while someone else is in the room, and your browser remembers the choice. The others still see your pointer.

## Move around

- Turn the mouse wheel to zoom, from 10% to 1000%. The place under the pointer stays where it is.
- Hold <kbd>Space</kbd> and drag to move the board with any tool. The middle mouse button does the same.
- The number above the board is the zoom. Click it to go back to 100% and the starting place.
- **Show everything**, or <kbd>Shift</kbd> + <kbd>1</kbd>, fits the whole drawing on your screen. Use it when you cannot find your drawing.

Your place and zoom are only yours. Moving your view does not move anyone else's.

### On a phone or tablet

Draw with one finger. To move the board, choose **Move the board** first. Pinching does not zoom, so use **Show everything** to see the whole drawing. Pasting needs a keyboard.

## Colors and images

There are six colors: ink, red, blue, green, violet and amber. They become lighter on a dark board and darker on a light one, so that a drawing stays readable for everybody.

The palette button changes the **board color**: match the theme, white, paper, light gray, gray, dark gray or black. Only you see this change.

The picture button adds an image from your computer. It lands in the middle of your view and is made smaller if it is very large. The image is saved with the board, and everyone in the room sees it.

## Saving and lost connections

Each change is saved in our database as soon as it reaches the server. If your connection drops, a message appears: "Connection lost. Reconnecting... Keep this tab open so your drawing is saved."

Do what it says. The tab keeps up to 2,000 changes and sends them when the connection is back. If you close the tab before that, those changes are lost.
