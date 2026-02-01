import http from "http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { items as seedItems } from "./items.js";

const PORT = process.env.PORT || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: CLIENT_ORIGIN }
});

const items = new Map(
  seedItems.map((item) => [
    item.id,
    {
      ...item,
      highestBidderId: null,
      lastBidAt: null
    }
  ])
);

const itemLocks = new Map();

const now = () => Date.now();

const withItemLock = (itemId, fn) => {
  const current = itemLocks.get(itemId) || Promise.resolve();
  const next = current.then(() => fn());
  itemLocks.set(
    itemId,
    next.catch(() => {
      // keep chain alive even if a bid fails
    })
  );
  return next;
};

const serializeItem = (item) => ({
  id: item.id,
  title: item.title,
  startingPrice: item.startingPrice,
  currentBid: item.currentBid,
  endTime: item.endTime,
  highestBidderId: item.highestBidderId
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", serverTime: now() });
});

app.get("/items", (req, res) => {
  res.json({
    serverTime: now(),
    items: Array.from(items.values()).map(serializeItem)
  });
});

io.on("connection", (socket) => {
  socket.on("BID_PLACED", async (payload, ack) => {
    const { itemId, amount } = payload || {};

    if (!itemId || typeof amount !== "number") {
      ack?.({ ok: false, error: "INVALID_PAYLOAD" });
      return;
    }

    try {
      const result = await withItemLock(itemId, () => {
        const item = items.get(itemId);
        if (!item) {
          return { ok: false, error: "ITEM_NOT_FOUND" };
        }

        if (now() >= item.endTime) {
          return { ok: false, error: "AUCTION_ENDED", currentBid: item.currentBid };
        }

        if (amount <= item.currentBid) {
          return { ok: false, error: "OUTBID", currentBid: item.currentBid };
        }

        item.currentBid = amount;
        item.highestBidderId = socket.id;
        item.lastBidAt = now();

        return { ok: true, item };
      });

      if (!result.ok) {
        ack?.(result);
        return;
      }

      const updated = serializeItem(result.item);

      io.emit("UPDATE_BID", {
        ...updated,
        serverTime: now()
      });

      ack?.({ ok: true, item: updated });
    } catch (error) {
      ack?.({ ok: false, error: "SERVER_ERROR" });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Auction server running on port ${PORT}`);
});
