/**
 * AirDrop — P2P file & text transfer — Wave 4 (2026-12-13),
 * auto-discovery rework (2026-12-16).
 *
 * Transfer itself is unchanged: a real peer-to-peer WebRTC
 * RTCDataChannel; files and text flow directly between the two
 * browsers and never pass through a Web OS server.
 *
 * What changed is how the two sides find each other. Originally the
 * SDP "connection codes" had to be copied between devices by hand —
 * long strings that chat apps mangle (zero-width characters,
 * full-width conversion, surrounding text), which the strict parser
 * then rejected as "invalid format". Now the relay brokers the
 * introduction (see lib/dropNet.ts): opening this app registers a
 * short-lived presence, devices signed into the same Web OS account
 * discover each other automatically, and the signals travel through
 * a relay mailbox. For a partner on a different account there is a
 * 5-digit room code ("合言葉"). The manual code flow remains only
 * as an emergency fallback under 詳細設定.
 *
 * Received files are saved through the OS-wide pipeline
 * (lib/download.ts saveDownloadedBlob): into the user's shared
 * File System Access folder when one is configured, with a plain
 * browser download as fallback, and mirrored into the VFS
 * 「ダウンロード」 folder — the same direct-save behaviour as the
 * Browser and the other apps.
 *
 * Wire protocol on the channel (ordered, reliable):
 *   text frame  {"kind":"text","text": "..."}
 *   text frame  {"kind":"file-start","id","name","size","mime"}
 *   binary frames: raw file chunks (16 KiB) until `size` bytes arrived
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { LucideGlyph } from "../components/AppIcon";
import qrcode from "qrcode-generator";

import { t } from "../lib/i18n";
import "./i18n/AirdropApp";
import { I18nText } from "../components/I18nText";
import { getCloudSession, useCloudSession } from "../lib/cloudSync";
import {
  prepareDownloadDirPermission,
  saveDownloadedBlob,
  type SaveOutcome,
} from "../lib/download";
import {
  DropError,
  dropHello,
  dropLeave,
  dropList,
  dropPoll,
  dropRoomCreate,
  dropRoomJoin,
  dropSignal,
  type DropMessage,
  type DropPeer,
} from "../lib/dropNet";

const CHUNK_SIZE = 16 * 1024;
const BUFFER_HIGH = 4 * 1024 * 1024;
const BUFFER_LOW = 256 * 1024;
const DEFAULT_STUN = "stun:stun.l.google.com:19302";

type ConnStatus = "idle" | "creating" | "connecting" | "connected" | "disconnected" | "failed";

type SignalPayload = { t: "offer" | "answer"; sdp: string };

type Transfer = {
  id: string;
  name: string;
  size: number;
  done: number;
  dir: "send" | "recv";
  state: "active" | "done";
  url?: string;
  /** Received file bytes, kept so the save button can run the shared save pipeline. */
  blob?: Blob;
  saving?: boolean;
  savedNote?: string;
};

type ChatLine = { from: "me" | "peer"; text: string; at: number };

type RecvState = {
  id: string;
  name: string;
  size: number;
  mime: string;
  chunks: Uint8Array[];
  received: number;
} | null;

/** A peer we are negotiating with (or connected to) via the relay. */
type Negotiation = { peerId: string; peerName: string; room?: string };

type IncomingOffer = { from: string; fromName: string; payload: string; room?: string };

/* ---------- connection-code codec (gzip + base64url, plain fallback) ---------- */

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function packSignal(payload: SignalPayload): Promise<string> {
  const json = JSON.stringify(payload);
  const raw = new TextEncoder().encode(json);
  try {
    const cs = new CompressionStream("gzip");
    const stream = new Blob([raw as BlobPart]).stream().pipeThrough(cs);
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    return `WOS1G.${bytesToB64Url(packed)}`;
  } catch {
    return `WOS1P.${bytesToB64Url(raw)}`;
  }
}

/**
 * Pull a connection code out of whatever the user actually pasted.
 * Codes that travelled through chat apps come back with zero-width
 * characters inside, full-width letters, surrounding sentences or
 * quote markers — the old parser rejected all of those as "invalid
 * format" even though the code itself was fine. Normalize first
 * (full-width ASCII -> half-width, strip zero-width characters),
 * then search for the code pattern anywhere in the text.
 */
function extractSignalCode(text: string): string | null {
  const half = text
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, " ");
  const cleaned = half.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");
  const m = cleaned.match(/WOS1[GP]\.[A-Za-z0-9\-_]+/i);
  return m ? m[0] : null;
}

/** Throws Error("format") only when the code itself cannot be read. */
async function unpackSignal(code: string): Promise<SignalPayload> {
  const found = extractSignalCode(code);
  if (!found) throw new Error("format");
  const dot = found.indexOf(".");
  const prefix = found.slice(0, dot).toUpperCase();
  const body = found.slice(dot + 1).replace(/\s+/g, "");
  const bytes = b64UrlToBytes(body);
  let json: string;
  if (prefix === "WOS1G") {
    const ds = new DecompressionStream("gzip");
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(ds);
    json = new TextDecoder().decode(await new Response(stream).arrayBuffer());
  } else if (prefix === "WOS1P") {
    json = new TextDecoder().decode(bytes);
  } else {
    throw new Error("format");
  }
  const parsed = JSON.parse(json) as SignalPayload;
  if ((parsed.t !== "offer" && parsed.t !== "answer") || typeof parsed.sdp !== "string") {
    throw new Error("format");
  }
  return parsed;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/** Human note for where a received file landed, from the shared save outcome. */
function savedDestLabel(outcome: SaveOutcome): string {
  let base: string;
  if (outcome.method === "folder") {
    base = t("フォルダ「{dir}」に保存しました", { dir: outcome.dirName });
  } else {
    switch (outcome.reason) {
      case "no-dir":
        base = t("通常のダウンロードで保存しました（保存先フォルダ未設定）");
        break;
      case "no-permission":
        base = t("通常のダウンロードで保存しました（フォルダの書き込み権限なし）");
        break;
      case "write-failed":
        base = t("通常のダウンロードで保存しました（フォルダへの書き込みに失敗）");
        break;
      case "unsupported":
        base = t("通常のダウンロードで保存しました");
        break;
    }
  }
  if (outcome.vfs.imported) {
    return `${base}（${t("仮想ファイル「ダウンロード」にも保存")}）`;
  }
  return base;
}

function waitIceGatheringComplete(pc: RTCPeerConnection, timeoutMs = 5000): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    }, timeoutMs);
    const onChange = () => {
      if (pc.iceGatheringState === "complete") {
        window.clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", onChange);
        resolve();
      }
    };
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

/* ---------- QR display for a connection code ---------- */

function CodeQr({ code, onTooLong }: { code: string; onTooLong: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !code) return;
    try {
      const qr = qrcode(0, "L");
      qr.addData(code);
      qr.make();
      const count = qr.getModuleCount();
      const quiet = 2;
      const scale = Math.max(2, Math.floor(220 / (count + quiet * 2)));
      const px = (count + quiet * 2) * scale;
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = "#111827";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    } catch {
      onTooLong();
    }
  }, [code, onTooLong]);
  if (!code) return null;
  return <canvas ref={ref} className="rounded bg-white p-1" aria-label="QR" />;
}

/* ---------- main app ---------- */

export default function AirdropApp() {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const recvRef = useRef<RecvState>(null);
  const sendChainRef = useRef<Promise<void>>(Promise.resolve());
  const fileRef = useRef<HTMLInputElement>(null);

  const [status, setStatus] = useState<ConnStatus>("idle");
  const [stun, setStun] = useState(DEFAULT_STUN);
  const [myCode, setMyCode] = useState("");
  const [myCodeIsAnswer, setMyCodeIsAnswer] = useState(false);
  const [peerCode, setPeerCode] = useState("");
  const [answerCode, setAnswerCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [qrTooLong, setQrTooLong] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [copiedLineAt, setCopiedLineAt] = useState<number | null>(null);
  const [pasteFailed, setPasteFailed] = useState(false);

  /* --- auto discovery (relay presence + signaling) --- */
  const session = useCloudSession();
  const [peers, setPeers] = useState<DropPeer[]>([]);
  const [roomPeers, setRoomPeers] = useState<DropPeer[]>([]);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomInput, setRoomInput] = useState("");
  const [roomMsg, setRoomMsg] = useState("");
  const [roomBusy, setRoomBusy] = useState(false);
  const [incoming, setIncoming] = useState<IncomingOffer | null>(null);
  const [pendingOut, setPendingOut] = useState<Negotiation | null>(null);

  const pendingOutRef = useRef<Negotiation | null>(null);
  const incomingRef = useRef<IncomingOffer | null>(null);
  const connectedPeerRef = useRef<Negotiation | null>(null);
  /** Fingerprints of relay messages already handled. KV is only
   *  eventually consistent, so a drained mailbox can reappear on the
   *  next poll; without this, a duplicated offer would be mistaken
   *  for a new one (and auto-declined while the user is deciding),
   *  and a duplicated answer would be applied twice and break the
   *  negotiation it belongs to. */
  const seenSignalsRef = useRef<Map<string, number>>(new Map());
  const answerAppliedRef = useRef<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  roomCodeRef.current = roomCode;

  const connected = status === "connected";
  const busy = status === "creating" || status === "connecting";

  const statusLabel = (s: ConnStatus): string => {
    switch (s) {
      case "creating":
        return t("準備しています…");
      case "connecting":
        return t("つなぎ中…");
      case "connected":
        return t("接続しました");
      case "disconnected":
        return t("切断しました");
      case "failed":
        return t("うまくつながりませんでした");
      default:
        return t("まだつながっていません");
    }
  };

  const upsertTransfer = useCallback((tr: Transfer) => {
    setTransfers((prev) => {
      const i = prev.findIndex((x) => x.id === tr.id);
      if (i < 0) return [...prev, tr];
      const next = prev.slice();
      next[i] = tr;
      return next;
    });
  }, []);

  /* ---------- data channel ---------- */

  const handleControl = useCallback(
    (raw: string) => {
      let msg: { kind?: string; text?: string; id?: string; name?: string; size?: number; mime?: string };
      try {
        msg = JSON.parse(raw) as typeof msg;
      } catch {
        return;
      }
      if (msg.kind === "text" && typeof msg.text === "string") {
        setLines((prev) => [...prev, { from: "peer", text: msg.text as string, at: Date.now() }]);
      } else if (msg.kind === "file-start" && msg.id && typeof msg.size === "number") {
        recvRef.current = {
          id: msg.id,
          name: msg.name ?? "file",
          size: msg.size,
          mime: msg.mime ?? "application/octet-stream",
          chunks: [],
          received: 0,
        };
        upsertTransfer({
          id: msg.id,
          name: msg.name ?? "file",
          size: msg.size,
          done: 0,
          dir: "recv",
          state: "active",
        });
        if (msg.size === 0) {
          const blob = new Blob([], { type: msg.mime ?? "application/octet-stream" });
          upsertTransfer({
            id: msg.id,
            name: msg.name ?? "file",
            size: 0,
            done: 0,
            dir: "recv",
            state: "done",
            url: URL.createObjectURL(blob),
            blob,
          });
          recvRef.current = null;
        }
      }
    },
    [upsertTransfer],
  );

  const handleBinary = useCallback(
    (data: ArrayBuffer) => {
      const cur = recvRef.current;
      if (!cur) return;
      const chunk = new Uint8Array(data);
      cur.chunks.push(chunk);
      cur.received += chunk.byteLength;
      if (cur.received >= cur.size) {
        const blob = new Blob(cur.chunks as BlobPart[], { type: cur.mime });
        upsertTransfer({
          id: cur.id,
          name: cur.name,
          size: cur.size,
          done: cur.size,
          dir: "recv",
          state: "done",
          url: URL.createObjectURL(blob),
          blob,
        });
        recvRef.current = null;
      } else {
        upsertTransfer({
          id: cur.id,
          name: cur.name,
          size: cur.size,
          done: cur.received,
          dir: "recv",
          state: "active",
        });
      }
    },
    [upsertTransfer],
  );

  const setupChannel = useCallback(
    (dc: RTCDataChannel) => {
      dcRef.current = dc;
      dc.binaryType = "arraybuffer";
      dc.bufferedAmountLowThreshold = BUFFER_LOW;
      dc.onopen = () => {
        setStatus("connected");
        const peer = pendingOutRef.current ?? connectedPeerRef.current;
        if (peer) {
          connectedPeerRef.current = peer;
          pendingOutRef.current = null;
          setPendingOut(null);
          setNotice(t("{name} とつながりました", { name: peer.peerName }));
        }
      };
      dc.onclose = () => {
        // A stale channel (replaced by a newer negotiation) must not
        // tear down the current state.
        if (dcRef.current !== dc) return;
        if (connectedPeerRef.current) {
          connectedPeerRef.current = null;
          setNotice(t("相手が接続を切りました"));
        }
        if (pendingOutRef.current) {
          pendingOutRef.current = null;
          setPendingOut(null);
        }
        if (pcRef.current) setStatus("disconnected");
      };
      dc.onmessage = (e: MessageEvent) => {
        if (typeof e.data === "string") handleControl(e.data);
        else if (e.data instanceof ArrayBuffer) handleBinary(e.data);
      };
    },
    [handleBinary, handleControl],
  );

  const createPc = useCallback(() => {
    const urls = stun
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const pc = new RTCPeerConnection({
      iceServers: urls.length ? [{ urls }] : [],
    });
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") setStatus("connected");
      else if (pc.connectionState === "failed") setStatus("failed");
      else if (pc.connectionState === "disconnected" || pc.connectionState === "closed") {
        if (pcRef.current === pc) setStatus("disconnected");
      }
    };
    pcRef.current = pc;
    return pc;
  }, [stun]);

  const closePc = useCallback(() => {
    try {
      dcRef.current?.close();
      pcRef.current?.close();
    } catch {
      /* ignore */
    }
    dcRef.current = null;
    pcRef.current = null;
    recvRef.current = null;
  }, []);

  const clearNegotiation = useCallback(() => {
    pendingOutRef.current = null;
    incomingRef.current = null;
    connectedPeerRef.current = null;
    answerAppliedRef.current = null;
    setPendingOut(null);
    setIncoming(null);
  }, []);

  const disconnect = useCallback(() => {
    const peer = connectedPeerRef.current ?? pendingOutRef.current;
    if (peer) {
      void dropSignal(peer.peerId, "bye", "", peer.room).catch(() => {});
    }
    closePc();
    clearNegotiation();
    setMyCode("");
    setAnswerCode("");
    setPeerCode("");
    setQrTooLong(false);
    setStatus("disconnected");
  }, [clearNegotiation, closePc]);

  useEffect(() => {
    return () => {
      const peer = connectedPeerRef.current ?? pendingOutRef.current;
      if (peer) {
        void dropSignal(peer.peerId, "bye", "", peer.room).catch(() => {});
      }
      if (getCloudSession()) void dropLeave();
      const room = roomCodeRef.current;
      if (room) void dropLeave(room);
      try {
        dcRef.current?.close();
        pcRef.current?.close();
      } catch {
        /* ignore */
      }
      dcRef.current = null;
      pcRef.current = null;
    };
  }, []);

  /* ---------- relay signaling ---------- */

  const startConnect = async (peer: DropPeer, room?: string) => {
    if (connected || pendingOutRef.current || incomingRef.current) return;
    setError("");
    setNotice("");
    closePc();
    clearNegotiation();
    const pc = createPc();
    const dc = pc.createDataChannel("wos-airdrop", { ordered: true });
    setupChannel(dc);
    const neg: Negotiation = { peerId: peer.id, peerName: peer.name, room };
    pendingOutRef.current = neg;
    setPendingOut(neg);
    setStatus("connecting");
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIceGatheringComplete(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("sdp");
      const packed = await packSignal({ t: "offer", sdp });
      // Signaling requires our presence record; re-register first
      // if it expired (relay read-check makes this write-free
      // while the record is still fresh).
      await dropHello(room).catch(() => {});
      await dropSignal(peer.id, "offer", packed, room);
    } catch {
      pendingOutRef.current = null;
      setPendingOut(null);
      closePc();
      setStatus("failed");
      setError(t("申し込みを送れませんでした。相手が一覧にいることを確かめてください。"));
    }
  };

  const cancelOutgoing = () => {
    const neg = pendingOutRef.current;
    if (neg) {
      void dropSignal(neg.peerId, "bye", "", neg.room).catch(() => {});
    }
    closePc();
    clearNegotiation();
    setStatus("idle");
  };

  const acceptIncoming = async () => {
    const inc = incomingRef.current;
    if (!inc) return;
    incomingRef.current = null;
    setIncoming(null);
    setError("");
    setNotice("");
    try {
      let payload: SignalPayload;
      try {
        payload = await unpackSignal(inc.payload);
      } catch {
        setError(t("コードを読み取れませんでした。相手から受け取ったコードを、そのまま全部貼ってください。"));
        return;
      }
      if (payload.t !== "offer") {
        setError(t("コードを読み取れませんでした。相手から受け取ったコードを、そのまま全部貼ってください。"));
        return;
      }
      closePc();
      clearNegotiation();
      const pc = createPc();
      pc.ondatachannel = (e) => setupChannel(e.channel);
      await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGatheringComplete(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("sdp");
      const packed = await packSignal({ t: "answer", sdp });
      connectedPeerRef.current = { peerId: inc.from, peerName: inc.fromName, room: inc.room };
      setStatus("connecting");
      await dropHello(inc.room).catch(() => {});
      await dropSignal(inc.from, "answer", packed, inc.room);
    } catch {
      connectedPeerRef.current = null;
      closePc();
      setStatus("failed");
      setError(t("コードは読み取れましたが、接続を始められませんでした。お互いにコードを作り直して、もう一度試してください。"));
    }
  };

  const declineIncoming = () => {
    const inc = incomingRef.current;
    if (inc) {
      void dropSignal(inc.from, "decline", "", inc.room).catch(() => {});
    }
    incomingRef.current = null;
    setIncoming(null);
  };

  const handleSignal = async (msg: DropMessage, room?: string) => {
    if (msg.kind === "offer") {
      const occupied =
        status === "connected" ||
        status === "creating" ||
        status === "connecting" ||
        pendingOutRef.current ||
        incomingRef.current ||
        connectedPeerRef.current;
      if (occupied) {
        void dropSignal(msg.from, "decline", "", room).catch(() => {});
        return;
      }
      const inc: IncomingOffer = {
        from: msg.from,
        fromName: msg.fromName || t("相手"),
        payload: msg.payload,
        room,
      };
      incomingRef.current = inc;
      setIncoming(inc);
      return;
    }
    if (msg.kind === "answer") {
      const neg = pendingOutRef.current;
      if (!neg || neg.peerId !== msg.from) return;
      const pc = pcRef.current;
      if (!pc) return;
      if (answerAppliedRef.current === msg.from) return; // duplicate delivery
      answerAppliedRef.current = msg.from;
      try {
        const payload = await unpackSignal(msg.payload);
        if (payload.t !== "answer") return;
        await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
        setStatus("connecting");
      } catch {
        pendingOutRef.current = null;
        setPendingOut(null);
        closePc();
        setStatus("failed");
        setError(t("コードは読み取れましたが、接続を始められませんでした。お互いにコードを作り直して、もう一度試してください。"));
      }
      return;
    }
    if (msg.kind === "decline") {
      const neg = pendingOutRef.current;
      if (neg && neg.peerId === msg.from) {
        pendingOutRef.current = null;
        setPendingOut(null);
        closePc();
        setStatus("idle");
        setNotice(t("{name} さんは今は受け取れませんでした", { name: neg.peerName }));
      }
      return;
    }
    if (msg.kind === "bye") {
      const mine = connectedPeerRef.current ?? pendingOutRef.current;
      if (mine && mine.peerId === msg.from) {
        closePc();
        clearNegotiation();
        setStatus("disconnected");
        setNotice(t("相手が接続を切りました"));
      }
      if (incomingRef.current && incomingRef.current.from === msg.from) {
        incomingRef.current = null;
        setIncoming(null);
      }
    }
  };
  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;

  /* Drop messages this client has already handled (KV eventual
   * consistency can redeliver a drained mailbox once or twice). */
  const freshSignals = (ms: DropMessage[], room?: string): DropMessage[] => {
    const now = Date.now();
    const seen = seenSignalsRef.current;
    for (const [k, exp] of seen) if (exp < now) seen.delete(k);
    const out: DropMessage[] = [];
    for (const m of ms) {
      let h = 0;
      const p = typeof m.payload === "string" ? m.payload : "";
      for (let i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) | 0;
      const fp = `${room ?? ""}|${m.from}|${m.kind}|${m.at}|${p.length}|${h}`;
      if (seen.has(fp)) continue;
      seen.set(fp, now + 5 * 60_000);
      out.push(m);
    }
    return out;
  };

  /* Presence + mailbox polling while the app is open. list/poll
   * are read-only on the relay (KV write discipline, 2026-12-16):
   * presence is written only by dropHello, and only when the
   * record is actually gone (list reports selfPresent=false) —
   * re-registration attempts are throttled so a failing write
   * (e.g. KV quota) is not retried every tick. */
  const helloAttemptRef = useRef<Map<string, number>>(new Map());
  const ensureHello = useCallback((room?: string) => {
    const key = room ?? "";
    const now = Date.now();
    if (now - (helloAttemptRef.current.get(key) ?? 0) < 60_000) return;
    helloAttemptRef.current.set(key, now);
    void dropHello(room).catch(() => {});
  }, []);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (getCloudSession()) {
        try {
          const res = await dropList();
          if (alive) {
            setPeers(res.peers);
            if (!res.selfPresent) ensureHello();
          }
        } catch {
          /* transient: keep the last list */
        }
        try {
          const ms = await dropPoll();
          for (const m of freshSignals(ms, undefined)) void handleSignalRef.current(m, undefined);
        } catch {
          /* transient */
        }
      }
      const room = roomCodeRef.current;
      if (room) {
        try {
          const res = await dropList(room);
          if (alive) {
            setRoomPeers(res.peers);
            if (!res.selfPresent) ensureHello(room);
          }
        } catch (e) {
          if (alive && e instanceof DropError && e.code === "not_a_member") {
            setRoomCode(null);
            setRoomPeers([]);
            setRoomMsg(t("合言葉の有効期限が切れました。もう一度作り直してください。"));
          }
        }
        try {
          const ms = await dropPoll(room);
          for (const m of freshSignals(ms, room)) void handleSignalRef.current(m, room);
        } catch {
          /* transient */
        }
      }
    };
    if (getCloudSession()) void dropHello().catch(() => {});
    if (roomCode) void dropHello(roomCode).catch(() => {});
    void tick();
    const iv = window.setInterval(() => void tick(), 3000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.accountId, roomCode]);

  /* ---------- room (合言葉) ---------- */

  const dropErrorMessage = (e: unknown): string => {
    if (e instanceof DropError) {
      switch (e.code) {
        case "room_not_found":
          return t("その番号の部屋は見つかりませんでした。番号が違うか、10分の有効期限が切れています。");
        case "too_many_attempts":
          return t("試す回数が多すぎます。少し待ってからもう一度どうぞ。");
        case "network":
          return t("通信できませんでした。ネット接続を確かめてください。");
        case "session_required":
          return t("アカウントでログインすると、自分の他の端末がここに自動で出てきます。合言葉でもつなげます。");
      }
    }
    return t("うまくつながりませんでした");
  };

  const createRoom = async () => {
    setRoomMsg("");
    setRoomBusy(true);
    try {
      const code = await dropRoomCreate();
      setRoomCode(code);
      setRoomPeers([]);
    } catch (e) {
      setRoomMsg(dropErrorMessage(e));
    } finally {
      setRoomBusy(false);
    }
  };

  const joinRoom = async () => {
    const code = roomInput.replace(/[^0-9]/g, "").slice(0, 5);
    if (code.length !== 5) {
      setRoomMsg(t("合言葉は5桁の数字で入れてください"));
      return;
    }
    setRoomMsg("");
    setRoomBusy(true);
    try {
      await dropRoomJoin(code);
      setRoomCode(code);
      setRoomPeers([]);
      setRoomInput("");
    } catch (e) {
      setRoomMsg(dropErrorMessage(e));
    } finally {
      setRoomBusy(false);
    }
  };

  const leaveRoom = async () => {
    const room = roomCodeRef.current;
    if (room) await dropLeave(room);
    setRoomCode(null);
    setRoomPeers([]);
    setRoomMsg("");
  };

  /* ---------- manual signaling steps (fallback, in 詳細設定) ---------- */

  const createOfferCode = async () => {
    setError("");
    setNotice("");
    setQrTooLong(false);
    setStatus("creating");
    try {
      disconnect();
      setStatus("creating");
      const pc = createPc();
      const dc = pc.createDataChannel("wos-airdrop", { ordered: true });
      setupChannel(dc);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIceGatheringComplete(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("sdp");
      setMyCode(await packSignal({ t: "offer", sdp }));
      setMyCodeIsAnswer(false);
      setStatus("connecting");
      setNotice(t("接続コードを作成しました"));
    } catch {
      setStatus("failed");
      setError(t("接続に失敗しました"));
    }
  };

  const acceptAnswerCode = async () => {
    setError("");
    const pc = pcRef.current;
    if (!pc || !answerCode.trim()) return;
    let payload: SignalPayload;
    try {
      payload = await unpackSignal(answerCode);
    } catch {
      setError(t("コードを読み取れませんでした。相手から受け取ったコードを、そのまま全部貼ってください。"));
      return;
    }
    if (payload.t !== "answer") {
      setError(t("これは応答コードではなく、接続コードのようです。相手が作った応答コードを貼ってください。"));
      return;
    }
    try {
      await pc.setRemoteDescription({ type: "answer", sdp: payload.sdp });
      setStatus("connecting");
    } catch {
      setError(t("コードは読み取れましたが、接続を始められませんでした。お互いにコードを作り直して、もう一度試してください。"));
    }
  };

  const createAnswerCode = async () => {
    setError("");
    setNotice("");
    setQrTooLong(false);
    if (!peerCode.trim()) return;
    let payload: SignalPayload;
    try {
      payload = await unpackSignal(peerCode);
    } catch {
      setStatus("failed");
      setError(t("コードを読み取れませんでした。相手から受け取ったコードを、そのまま全部貼ってください。"));
      return;
    }
    if (payload.t !== "offer") {
      setStatus("failed");
      setError(t("これは接続コードではなく応答コードのようです。相手に接続コードを作ってもらってください。"));
      return;
    }
    setStatus("creating");
    try {
      disconnect();
      setStatus("creating");
      const pc = createPc();
      pc.ondatachannel = (e) => setupChannel(e.channel);
      await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGatheringComplete(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error("sdp");
      setMyCode(await packSignal({ t: "answer", sdp }));
      setMyCodeIsAnswer(true);
      setStatus("connecting");
      setNotice(t("接続コードを作成しました"));
    } catch {
      setStatus("failed");
      setError(t("コードは読み取れましたが、接続を始められませんでした。お互いにコードを作り直して、もう一度試してください。"));
    }
  };

  /* ---------- sending ---------- */

  const waitForDrain = (dc: RTCDataChannel): Promise<void> => {
    if (dc.bufferedAmount <= BUFFER_HIGH) return Promise.resolve();
    return new Promise((resolve) => {
      const onLow = () => {
        dc.removeEventListener("bufferedamountlow", onLow);
        resolve();
      };
      dc.addEventListener("bufferedamountlow", onLow);
    });
  };

  const sendOneFile = async (file: File) => {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== "open") return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const entry: Transfer = {
      id,
      name: file.name,
      size: file.size,
      done: 0,
      dir: "send",
      state: "active",
    };
    upsertTransfer(entry);
    dc.send(
      JSON.stringify({
        kind: "file-start",
        id,
        name: file.name,
        size: file.size,
        mime: file.type || "application/octet-stream",
      }),
    );
    let offset = 0;
    while (offset < file.size) {
      const slice = file.slice(offset, offset + CHUNK_SIZE);
      const buf = await slice.arrayBuffer();
      await waitForDrain(dc);
      if (dc.readyState !== "open") return;
      dc.send(buf);
      offset += buf.byteLength;
      if (offset >= file.size || offset % (CHUNK_SIZE * 32) === 0) {
        upsertTransfer({ ...entry, done: offset });
      }
    }
    upsertTransfer({ ...entry, done: file.size, state: "done" });
  };

  const sendFiles = (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    sendChainRef.current = sendChainRef.current.then(async () => {
      for (const f of list) await sendOneFile(f);
    });
  };

  const sendText = () => {
    const dc = dcRef.current;
    const text = textDraft.trim();
    if (!dc || dc.readyState !== "open" || !text) return;
    dc.send(JSON.stringify({ kind: "text", text }));
    setLines((prev) => [...prev, { from: "me", text, at: Date.now() }]);
    setTextDraft("");
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(myCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable — the code stays visible to copy by hand */
    }
  };

  /* Paste a connection/answer code straight from the clipboard (real read;
     on failure a hint is shown and manual paste still works). */
  const pasteInto = async (setter: (v: string) => void) => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setter(text.trim());
        setPasteFailed(false);
        return;
      }
      setPasteFailed(true);
    } catch {
      setPasteFailed(true);
    }
  };

  const copyLine = async (line: ChatLine) => {
    try {
      await navigator.clipboard.writeText(line.text);
      setCopiedLineAt(line.at);
      window.setTimeout(() => setCopiedLineAt((cur) => (cur === line.at ? null : cur)), 1600);
    } catch {
      /* clipboard unavailable */
    }
  };

  /* Remove finished transfers from the list, revoking received-file
     object URLs so their blobs can be freed. Active transfers stay. */
  const clearFinishedTransfers = () => {
    setTransfers((prev) => {
      for (const tr of prev) {
        if (tr.state === "done" && tr.url) URL.revokeObjectURL(tr.url);
      }
      return prev.filter((tr) => tr.state !== "done");
    });
  };

  /* Save a received file through the shared pipeline (lib/download.ts):
     the user's File System Access folder when configured, a plain
     browser download otherwise, plus the VFS mirror — same as the
     Browser. The folder permission is secured first, while the
     click's user gesture is still fresh. */
  const saveReceived = async (tr: Transfer) => {
    const blob = tr.blob;
    if (!blob || tr.saving) return;
    upsertTransfer({ ...tr, saving: true, savedNote: undefined });
    try {
      await prepareDownloadDirPermission();
      const outcome = await saveDownloadedBlob(blob, tr.name, {
        requestPermission: true,
      });
      upsertTransfer({ ...tr, saving: false, savedNote: savedDestLabel(outcome) });
    } catch {
      upsertTransfer({ ...tr, saving: false, savedNote: t("保存に失敗しました") });
    }
  };

  const sentTotal = transfers.filter((tr) => tr.dir === "send").reduce((sum, tr) => sum + tr.done, 0);
  const recvTotal = transfers.filter((tr) => tr.dir === "recv").reduce((sum, tr) => sum + tr.done, 0);
  const hasFinishedTransfers = transfers.some((tr) => tr.state === "done");

  const onQrTooLong = useCallback(() => setQrTooLong(true), []);

  const btnCls =
    "rounded-lg bg-slate-200 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-300 disabled:opacity-40 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/20";
  const primaryCls =
    "rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-40";
  const bigBtnCls =
    "rounded-xl bg-sky-600 px-5 py-3 text-base font-semibold text-white hover:bg-sky-500 disabled:opacity-40";
  const cardCls =
    "rounded-xl border border-black/10 bg-white/70 p-4 shadow-sm dark:border-white/10 dark:bg-white/5";
  const areaCls =
    "w-full rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs break-all outline-none ring-sky-500 focus:ring-2 dark:bg-white/10";
  const inputCls =
    "w-full rounded-lg bg-slate-100 px-3 py-2 text-sm outline-none ring-sky-500 focus:ring-2 dark:bg-white/10";

  const peerRow = (peer: DropPeer, room?: string) => (
    <li
      key={`${room ?? "acct"}:${peer.id}`}
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-100 px-3 py-2 dark:bg-white/5"
    >
      <span className="min-w-0 break-all text-sm font-medium">
        <LucideGlyph name="monitor" size={14} /> {peer.name || t("相手")}
      </span>
      <button
        type="button"
        className={primaryCls}
        disabled={connected || busy || !!pendingOut || !!incoming}
        onClick={() => void startConnect(peer, room)}
      >
        {t("つなぐ")}
      </button>
    </li>
  );

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto bg-slate-50 p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      <header>
        <h1 className="text-lg font-bold">{<I18nText jp={"AirDrop（P2P転送）"} />}</h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {t("同じアカウントで開いている他の端末と、そのままファイルや文字を送り合えます。つなぐのにコードは要りません。")}
        </p>
        <p className="mt-2 text-sm">
          <span className="font-medium">{t("接続の状態")}: </span>
          <span className={connected ? "font-semibold text-emerald-600 dark:text-emerald-300" : ""}>
            {statusLabel(status)}
          </span>
          {(connected || busy || myCode) && (
            <button type="button" className={`${btnCls} ml-3`} onClick={disconnect}>
              {t("接続を切る")}
            </button>
          )}
        </p>
        {error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
        {notice && !error && <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      </header>

      {incoming && (
        <section className="rounded-xl border-2 border-sky-500 bg-sky-50 p-4 shadow-sm dark:bg-sky-950/40">
          <p className="text-sm font-semibold">
            {t("{name} さんから、つなぎたいと申し込みが来ています", { name: incoming.fromName })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={bigBtnCls} onClick={() => void acceptIncoming()}>
              {t("受けける")}
            </button>
            <button type="button" className={btnCls} onClick={declineIncoming}>
              {t("断る")}
            </button>
          </div>
        </section>
      )}

      {pendingOut && (
        <section className={cardCls}>
          <p className="text-sm">
            {t("{name} さんに申し込み中です。相手が受けるとつながります。", { name: pendingOut.peerName })}
          </p>
          <button type="button" className={`${btnCls} mt-2`} onClick={cancelOutgoing}>
            {t("やめる")}
          </button>
        </section>
      )}

      <section className={cardCls}>
        <h2 className="font-semibold">{t("つなげる端末")}</h2>
        {!session ? (
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("アカウントでログインすると、自分の他の端末がここに自動で出てきます。合言葉でもつなげます。")}
          </p>
        ) : peers.length === 0 ? (
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {t("いま他の端末が見つかりません。相手の端末でも Web OS を開いて、同じアカウントでログインしてください。")}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">{peers.map((p) => peerRow(p))}</ul>
        )}
      </section>

      <section className={cardCls}>
        <h2 className="font-semibold">{t("合言葉でつなぐ（別のアカウントの相手と）")}</h2>
        {!roomCode ? (
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <button type="button" className={primaryCls} disabled={roomBusy} onClick={() => void createRoom()}>
                {t("合言葉を作る")}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
                inputMode="numeric"
                autoComplete="one-time-code"
                className="w-36 rounded-lg bg-slate-100 px-3 py-2 text-center text-lg font-bold tracking-[0.3em] outline-none ring-sky-500 focus:ring-2 dark:bg-white/10"
                placeholder={t("5桁の数字")}
              />
              <button type="button" className={primaryCls} disabled={roomBusy || roomInput.length !== 5} onClick={() => void joinRoom()}>
                {t("部屋に入る")}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <div>
              <span className="text-sm font-medium">{t("あなたの合言葉")}</span>
              <p className="mt-1 text-4xl font-bold tracking-[0.25em]">{roomCode}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t("この番号を相手に伝えてください。番号の有効期限は10分です。")}
              </p>
            </div>
            {roomPeers.length > 0 ? (
              <ul className="flex flex-col gap-2">{roomPeers.map((p) => peerRow(p, roomCode))}</ul>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t("いま他の端末が見つかりません。相手の端末でも Web OS を開いて、同じアカウントでログインしてください。")}
              </p>
            )}
            <div>
              <button type="button" className={btnCls} onClick={() => void leaveRoom()}>
                {t("部屋を出る")}
              </button>
            </div>
          </div>
        )}
        {roomMsg && <p className="mt-2 text-sm text-amber-600 dark:text-amber-300">{roomMsg}</p>}
      </section>

      <section className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t("テキストを送る")}</h2>
          {lines.length > 0 && (
            <button type="button" className={btnCls} onClick={() => setLines([])}>
              {t("会話をクリア")}
            </button>
          )}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") sendText();
            }}
            disabled={!connected}
            className={inputCls}
            placeholder={connected ? t("送りたいテキストを入力") : t("接続してから送れます")}
          />
          <button type="button" className={primaryCls} onClick={sendText} disabled={!connected || !textDraft.trim()}>
            {t("送信")}
          </button>
        </div>
        {lines.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {lines.map((line, i) => (
              <li
                key={i}
                className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                  line.from === "me"
                    ? "self-end bg-sky-600 text-white"
                    : "self-start bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-slate-100"
                }`}
              >
                <span className="mb-0.5 flex items-center justify-between gap-2 text-[10px] opacity-70">
                  <span>
                    {line.from === "me" ? t("あなた") : t("相手")} ・ {new Date(line.at).toLocaleTimeString()}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 rounded bg-black/10 px-1.5 py-0.5 text-[10px] font-medium hover:bg-black/20 dark:bg-white/15 dark:hover:bg-white/25"
                    onClick={() => void copyLine(line)}
                  >
                    {copiedLineAt === line.at ? t("コピーしました") : t("コピー")}
                  </button>
                </span>
                <span className="whitespace-pre-wrap break-words">{line.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        className={`${cardCls} ${dragOver ? "ring-2 ring-sky-500" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (connected && e.dataTransfer.files.length) sendFiles(e.dataTransfer.files);
        }}
      >
        <h2 className="font-semibold">{t("ファイルを送る")}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={primaryCls} disabled={!connected} onClick={() => fileRef.current?.click()}>
            {t("ファイルを選ぶ（複数可）")}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) sendFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {connected ? t("ここにファイルをドロップしても送れます") : t("接続してから送れます")}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("送受信の状況")}</h3>
          {hasFinishedTransfers && (
            <button type="button" className={btnCls} onClick={clearFinishedTransfers}>
              {t("完了した履歴をクリア")}
            </button>
          )}
        </div>
        {transfers.length > 0 && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("合計 {count} 件 ・ 送信 {sent} / 受信 {recv}", {
              count: transfers.length,
              sent: formatBytes(sentTotal),
              recv: formatBytes(recvTotal),
            })}
          </p>
        )}
        {transfers.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("まだ送受信はありません")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {transfers.map((tr) => {
              const pct = tr.size > 0 ? Math.floor((tr.done / tr.size) * 100) : 100;
              return (
                <li key={tr.id} className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-white/5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-all font-medium">
                      <LucideGlyph name={tr.dir === "send" ? "upload" : "download"} size={12} /> {tr.name}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(tr.done)} / {formatBytes(tr.size)} ・{" "}
                      {tr.state === "done"
                        ? tr.dir === "send"
                          ? t("送信完了")
                          : t("受信完了")
                        : tr.dir === "send"
                          ? t("送信中")
                          : t("受信中")}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-300 dark:bg-white/10">
                    <div
                      className={`h-full ${tr.state === "done" ? "bg-emerald-500" : "bg-sky-500"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  {tr.state === "done" && tr.dir === "recv" && tr.blob && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void saveReceived(tr)}
                        disabled={tr.saving}
                        className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
                      >
                        {tr.saving ? t("保存中…") : t("保存する")}
                      </button>
                      {tr.savedNote && (
                        <span className="text-xs text-slate-500 dark:text-slate-400">{tr.savedNote}</span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <details className={cardCls}>
        <summary className="cursor-pointer font-semibold">{t("詳細設定（ふだんは使いません）")}</summary>
        <div className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t("STUN サーバー")}</span>
            <input
              value={stun}
              onChange={(e) => setStun(e.target.value)}
              disabled={busy || connected}
              className={inputCls}
              placeholder={DEFAULT_STUN}
            />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {t("カンマ区切りで複数指定できます。接続できない環境では空欄も試してください。")}
            </span>
          </label>

          <h3 className="text-sm font-semibold">{t("コードでつなぐ（非常用です）")}</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-xl border border-black/10 p-4 dark:border-white/10">
              <h4 className="font-semibold">{t("① 自分から接続する")}</h4>
              <button type="button" className={`${primaryCls} mt-3`} onClick={() => void createOfferCode()} disabled={busy || connected}>
                {t("接続コードを作成")}
              </button>
              {myCode && !myCodeIsAnswer && (
                <div className="mt-3 flex flex-col gap-2">
                  <span className="text-sm font-medium">{t("あなたの接続コード")}</span>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t("このコードを相手に渡し、相手が作った応答コードを下に貼ってください。")}
                  </p>
                  <textarea readOnly rows={4} value={myCode} className={areaCls} onFocus={(e) => e.target.select()} />
                  <div className="flex flex-wrap items-start gap-3">
                    <button type="button" className={btnCls} onClick={() => void copyCode()}>
                      {copied ? t("コピーしました") : t("コードをコピー")}
                    </button>
                    {!qrTooLong ? (
                      <CodeQr code={myCode} onTooLong={onQrTooLong} />
                    ) : (
                      <p className="text-xs text-amber-600 dark:text-amber-300">
                        {t("接続コードが長すぎて QR コードに収まりませんでした。テキストで渡してください。")}
                      </p>
                    )}
                  </div>
                  <label className="mt-2 flex flex-col gap-1 text-sm">
                    <span className="font-medium">{t("相手の応答コード")}</span>
                    <textarea
                      rows={4}
                      value={answerCode}
                      onChange={(e) => setAnswerCode(e.target.value)}
                      className={areaCls}
                      placeholder={t("応答コードをここに貼り付け")}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btnCls} onClick={() => void pasteInto(setAnswerCode)}>
                      {t("クリップボードから貼り付け")}
                    </button>
                    {pasteFailed && (
                      <span className="text-xs text-amber-600 dark:text-amber-300">
                        {t("クリップボードを読めませんでした。手動で貼り付けてください。")}
                      </span>
                    )}
                  </div>
                  <button type="button" className={primaryCls} onClick={() => void acceptAnswerCode()} disabled={!answerCode.trim()}>
                    {t("応答コードで接続")}
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-black/10 p-4 dark:border-white/10">
              <h4 className="font-semibold">{t("② 相手から接続する")}</h4>
              <label className="mt-3 flex flex-col gap-1 text-sm">
                <span className="font-medium">{t("相手の接続コード")}</span>
                <textarea
                  rows={4}
                  value={peerCode}
                  onChange={(e) => setPeerCode(e.target.value)}
                  className={areaCls}
                  placeholder={t("相手の接続コードをここに貼り付け")}
                />
              </label>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className={btnCls} onClick={() => void pasteInto(setPeerCode)}>
                  {t("クリップボードから貼り付け")}
                </button>
                {pasteFailed && (
                  <span className="text-xs text-amber-600 dark:text-amber-300">
                    {t("クリップボードを読めませんでした。手動で貼り付けてください。")}
                  </span>
                )}
              </div>
              <button type="button" className={`${primaryCls} mt-3`} onClick={() => void createAnswerCode()} disabled={busy || connected || !peerCode.trim()}>
                {t("応答コードを作成")}
              </button>
              {myCode && myCodeIsAnswer && (
                <div className="mt-3 flex flex-col gap-2">
                  <span className="text-sm font-medium">{t("あなたの応答コード")}</span>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t("この応答コードを相手に渡してください。渡し終わると自動で接続します。")}
                  </p>
                  <textarea readOnly rows={4} value={myCode} className={areaCls} onFocus={(e) => e.target.select()} />
                  <div className="flex flex-wrap items-start gap-3">
                    <button type="button" className={btnCls} onClick={() => void copyCode()}>
                      {copied ? t("コピーしました") : t("コードをコピー")}
                    </button>
                    {!qrTooLong ? (
                      <CodeQr code={myCode} onTooLong={onQrTooLong} />
                    ) : (
                      <p className="text-xs text-amber-600 dark:text-amber-300">
                        {t("接続コードが長すぎて QR コードに収まりませんでした。テキストで渡してください。")}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </details>
    </div>
  );
}
