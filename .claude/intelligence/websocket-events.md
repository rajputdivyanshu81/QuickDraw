# WebSocket Event Catalog

## 📥 Incoming (Client -> Server)
| Event Type | Payload | Description |
| :--- | :--- | :--- |
| `join_room` | `{ roomId: string }` | Joins a room and begins receiving broadcasts. |
| `leave_room` | `{ roomId: string }` | Stops receiving broadcasts for a room. |
| `chat` | `{ roomId: string, message: string }` | Sends a chat message to the room. |
| `update_shape` | `{ roomId: string, shape: object }` | Updates/Creates a shape on the canvas. |
| `delete_shape` | `{ roomId: string, shapeId: string }` | Deletes a shape from the canvas. |
| `laser_pointer` | `{ roomId: string, x: number, y: number }` | Broadcasts real-time cursor position. |
| `call_presence` | `{ roomId: string, inCall: boolean }` | Says whether this window is in the room's video call. Send it on opening a room too: the answer is always `call_people`. |

## 📤 Outgoing (Server -> Client)
| Event Type | Payload | Description |
| :--- | :--- | :--- |
| `chat` | `{ roomId: string, message: string }` | Relayed chat message. |
| `update_shape` | `{ roomId: string, shape: object }` | Relayed shape update. |
| `delete_shape` | `{ roomId: string, shapeId: string }` | Relayed shape deletion. |
| `laser_pointer` | `{ userId: string, x: number, y: number }` | Real-time cursor of another user. |
| `call_people` | `{ roomId: string, people: { userId: string, name: string }[] }` | Who is in the video call. Goes to the sender of `call_presence`, and to the whole room when the list changed: also after someone leaves, disconnects or is removed. One person with two windows is listed once. |

The calls themselves run at Stream, not over this socket. The old `voice_*` messages are gone. Browsers that were not reloaded still send them, and the server ignores them without closing the connection.
