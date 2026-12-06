# Splitwise Mobile

An Expo Router app for shared group expenses, member management, and settlement tracking.

## Setup

1. Install dependencies declared in `package.json` and locked in `package-lock.json` with `npm install`.
2. Copy `.env.example` to `.env.local` and set `EXPO_PUBLIC_API_URL` to the app backend URL and `EXPO_PUBLIC_CHAT_API_URL` to the chatbot API URL.
3. Start the app with `npx expo start`.

The app backend guide uses port `8088`; the chatbot API uses port `9898`. For the chatbot API, use `http://10.0.2.2:9898` on an Android emulator, `http://localhost:9898` on an iOS simulator, or the development computer's LAN IP on a physical device. Production chatbot URLs must use HTTPS. The app intentionally has no baked-in API host.

`EXPO_PUBLIC_CURRENCY_CODE` optionally sets the display currency; it defaults to `INR`. Expo public environment variables are included in the app bundle, so do not put secrets in them.

## App Flows

- Register and sign in; mobile auth sessions are stored with Expo SecureStore.
- Create groups, open groups by ID, add registered users by ID, and view group members.
- Add expenses, select participants and a split type, and view expense splits.
- View pending settlements or a group summary; debtors can mark pending settlements as paid.
- The backend contract does not define a list-my-groups endpoint. Groups are saved on this device after creation or explicit ID lookup.
- Open the AI assistant to check chatbot availability, reuse the newest chat, load its history, and send messages.

## AI Assistant

Every chatbot `/v1/*` request uses the signed-in app JWT and `X-App-Version`. On screen entry, the app checks `GET /v1/config`, then requests `GET /v1/chats?limit=1`; it creates a chat with `POST /v1/chats` only when that successful list response is empty. Chat history and messages use the returned chat ID. The Groq API key must remain on the backend and must not be added to mobile environment variables.

The list-then-create sequence is not atomic. If two devices open the assistant simultaneously for a user with no chats, both can create a chat. Backend hardening should eventually enforce a per-user default conversation or provide an atomic get-or-create operation; the mobile client intentionally does not add a new endpoint.

## Backend Coverage

| Contract endpoint                                   | App flow                          |
| --------------------------------------------------- | --------------------------------- |
| `POST /api/auth/register`                           | Create account                    |
| `POST /api/auth/login`                              | Sign in                           |
| `POST /api/groups`                                  | Create group                      |
| `GET /api/groups/{groupId}`                         | Open group and load its members   |
| `POST /api/groups/{groupId}/members/{userId}`       | Add a registered member           |
| `POST /api/expenses`                                | Add a group expense               |
| `GET /api/expenses/{expenseId}`                     | View expense and split details    |
| `GET /api/expenses/group/{groupId}`                 | Load group and home activity      |
| `GET /api/settlements/group/{groupId}/user/pending` | Load pending settlements          |
| `GET /api/settlements/group/{groupId}/summary`      | Load the group settlement summary |
| `POST /api/settlements/{settlementId}/pay`          | Mark a debtor's payment as paid   |

API base URLs are in `src/constants/config.ts`, requests are centralized in `src/lib/api-client.ts`, app state is managed by Zustand in `src/stores/app-store.ts`, and visual tokens are centralized in `src/theme`.

## Checks

- `npx expo lint`
- `npx tsc --noEmit`
