# Live Bidding Platform

Real-time auction demo using Node.js, Socket.io, and React.

## Features
- REST API to list items with server time
- WebSocket bid handling with race-condition protection
- Server-synced countdown timers
- Visual feedback for winning/outbid states
- Docker setup for quick spin-up

## Local Setup

### Backend
```
cd backend
npm install
npm run dev
```

### Frontend
```
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Docker
```
docker compose up --build
```

Frontend: `http://localhost:5173`  
Backend: `http://localhost:4000`

## API

`GET /items` -> list items and `serverTime` for sync.

## Socket Events

Client -> Server:
- `BID_PLACED` `{ itemId, amount }`

Server -> Client:
- `UPDATE_BID` `{ id, currentBid, endTime, highestBidderId, serverTime }`
