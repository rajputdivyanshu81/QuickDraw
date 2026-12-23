# API Surface (REST)

All routes are hosted on the `http-backend` service.

## 🔑 Authentication
Most routes require a `Authorization` header containing a Clerk JWT and are protected by the `middleware.ts`.

## 🏠 Room Management
| Method | Endpoint | Description | Auth |
| :--- | :--- | :--- | :--- |
| `POST` | `/room` | Creates a new drawing room. | Yes |
| `GET` | `/room/:slug` | Fetches metadata for a room by its slug. | No |
| `GET` | `/chats/:roomId` | Fetches the message/event history for a room. | Yes |

## 🧠 AI & Utilities
| Method | Endpoint | Description | Auth |
| :--- | :--- | :--- | :--- |
| `POST` | `/ai-chat` | Asks the AI assistant with the caller's own key. | Yes |
| `POST` | `/ai/check` | Checks an AI key and model. | Yes |
| `POST` | `/generate-ppt` | Generates a .pptx file from canvas captures. | No |

