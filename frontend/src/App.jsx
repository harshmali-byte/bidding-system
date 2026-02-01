import { useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const BID_INCREMENT = 10;

const formatCountdown = (ms) => {
  if (ms <= 0) return "00:00";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const buildNextState = (prev, update, myId) => {
  const prevItem = prev.find((item) => item.id === update.id);
  const next = prev.map((item) =>
    item.id === update.id ? { ...item, ...update } : item
  );

  if (!prevItem) {
    return next;
  }

  if (update.highestBidderId === myId) {
    next.forEach((item) => {
      if (item.id === update.id) {
        item.uiStatus = "winning";
      }
    });
  } else if (prevItem.highestBidderId === myId) {
    next.forEach((item) => {
      if (item.id === update.id) {
        item.uiStatus = "outbid";
      }
    });
  } else {
    next.forEach((item) => {
      if (item.id === update.id) {
        item.uiStatus = "neutral";
      }
    });
  }

  return next;
};

const App = () => {
  const [items, setItems] = useState([]);
  const [serverOffset, setServerOffset] = useState(0);
  const [serverNow, setServerNow] = useState(Date.now());
  const [myId, setMyId] = useState(null);
  const socketRef = useRef(null);
  const flashTimers = useRef(new Map());

  useEffect(() => {
    const fetchItems = async () => {
      const response = await fetch(`${API_URL}/items`);
      const data = await response.json();
      setServerOffset(data.serverTime - Date.now());
      setItems(data.items.map((item) => ({ ...item, uiStatus: "neutral" })));
    };

    fetchItems();
  }, []);

  useEffect(() => {
    socketRef.current = io(API_URL, { transports: ["websocket"] });

    socketRef.current.on("connect", () => {
      setMyId(socketRef.current.id);
    });

    socketRef.current.on("UPDATE_BID", (payload) => {
      setServerOffset(payload.serverTime - Date.now());
      setItems((prev) => buildNextState(prev, payload, socketRef.current?.id));

      if (flashTimers.current.has(payload.id)) {
        clearTimeout(flashTimers.current.get(payload.id));
      }

      setItems((prev) =>
        prev.map((item) =>
          item.id === payload.id ? { ...item, flash: "up" } : item
        )
      );

      const timer = setTimeout(() => {
        setItems((prev) =>
          prev.map((item) =>
            item.id === payload.id ? { ...item, flash: null } : item
          )
        );
        flashTimers.current.delete(payload.id);
      }, 500);

      flashTimers.current.set(payload.id, timer);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setServerNow(Date.now() + serverOffset);
    }, 250);

    return () => clearInterval(interval);
  }, [serverOffset]);

  const handleBid = (item) => {
    const socket = socketRef.current;
    if (!socket) return;

    const amount = item.currentBid + BID_INCREMENT;

    socket.emit("BID_PLACED", { itemId: item.id, amount }, (response) => {
      if (!response?.ok) {
        if (response?.error === "OUTBID") {
          setItems((prev) =>
            prev.map((entry) =>
              entry.id === item.id ? { ...entry, uiStatus: "outbid" } : entry
            )
          );
        }
      }
    });
  };

  const renderedItems = useMemo(() => {
    return items.map((item) => {
      const remaining = item.endTime - serverNow;
      const ended = remaining <= 0;
      const status = item.uiStatus;
      const statusLabel =
        status === "winning" ? "Winning" : status === "outbid" ? "Outbid" : "Active";
      return {
        ...item,
        countdown: ended ? "Ended" : formatCountdown(remaining),
        ended,
        status,
        statusLabel
      };
    });
  }, [items, serverNow]);

  return (
    <div className="app">
      <header className="header">
        <h1>Live Bidding Platform</h1>
        <p>Server-synced auctions in real time.</p>
      </header>

      <section className="grid">
        {renderedItems.map((item) => (
          <article
            key={item.id}
            className={`card ${item.flash ? "flash" : ""}`}
          >
            <div className="card-header">
              <h2>{item.title}</h2>
              <span className={`badge ${item.status}`}>{item.statusLabel}</span>
            </div>

            <div className="price">
              <span className="label">Current Bid</span>
              <span className="value">${item.currentBid}</span>
            </div>

            <div className="countdown">
              <span className="label">Time Left</span>
              <span className={`timer ${item.ended ? "ended" : ""}`}>
                {item.countdown}
              </span>
            </div>

            <button
              className="bid-button"
              onClick={() => handleBid(item)}
              disabled={item.ended}
            >
              Bid +${BID_INCREMENT}
            </button>
          </article>
        ))}
      </section>

      <footer className="footer">
        <span>Connected as: {myId || "connecting..."}</span>
      </footer>
    </div>
  );
};

export default App;
