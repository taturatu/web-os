import { useEffect, useMemo, useState } from "react";

const EMOJIS = ["🍎", "🍋", "🍇", "🍓", "🥝", "🍑", "🫐", "🍒"];

interface Card {
  id: number;
  emoji: string;
  open: boolean;
  matched: boolean;
}

function shuffle(): Card[] {
  const deck = [...EMOJIS, ...EMOJIS].map((emoji, i) => ({ id: i, emoji, open: false, matched: false }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export default function MemoryApp() {
  const [cards, setCards] = useState<Card[]>(shuffle);
  const [picked, setPicked] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [lock, setLock] = useState(false);

  const matchedCount = useMemo(() => cards.filter((c) => c.matched).length, [cards]);
  const won = matchedCount === cards.length && cards.length > 0;

  useEffect(() => {
    if (picked.length !== 2) return;
    setLock(true);
    const [a, b] = picked;
    const timer = setTimeout(() => {
      setCards((cs) => {
        if (cs[a].emoji === cs[b].emoji) {
          return cs.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
        }
        return cs.map((c, i) => (i === a || i === b ? { ...c, open: false } : c));
      });
      setPicked([]);
      setLock(false);
    }, 700);
    return () => clearTimeout(timer);
  }, [picked]);

  const flip = (i: number) => {
    if (lock || cards[i].open || cards[i].matched || picked.length >= 2) return;
    if (picked.length === 0) setMoves((m) => m + 1);
    setCards((cs) => cs.map((c, j) => (j === i ? { ...c, open: true } : c)));
    setPicked((p) => [...p, i]);
  };

  return (
    <div className="flex h-full flex-col items-center bg-slate-900 p-4 text-slate-100">
      <div className="mb-3 flex w-full max-w-sm items-center justify-between text-sm">
        <span>手数 {moves}</span>
        <span className="text-slate-400">ペア {matchedCount / 2} / {EMOJIS.length}</span>
        <button
          className="rounded-lg bg-sky-600 px-4 py-1.5 font-medium hover:bg-sky-500"
          onClick={() => {
            setCards(shuffle());
            setPicked([]);
            setMoves(0);
            setLock(false);
          }}
        >
          リスタート
        </button>
      </div>
      {won && <p className="mb-3 text-xl font-bold text-amber-300">🎉 全ペア制覇！ {moves} 手でした</p>}
      <div className="grid w-full max-w-sm grid-cols-4 gap-2">
        {cards.map((c, i) => (
          <button
            key={c.id}
            className={`flex aspect-square items-center justify-center rounded-xl text-4xl transition ${
              c.open || c.matched ? "bg-white/15" : "bg-gradient-to-br from-sky-600 to-violet-600 hover:brightness-125"
            } ${c.matched ? "ring-2 ring-emerald-400" : ""}`}
            onClick={() => flip(i)}
          >
            {c.open || c.matched ? c.emoji : "🂠"}
          </button>
        ))}
      </div>
    </div>
  );
}
