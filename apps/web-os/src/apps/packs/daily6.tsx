import { useMemo, useState } from "react";
import { LucideGlyph, NamedIcon } from "../../components/AppIcon";
import { BTN, BTN2, H, IN, LBL, ROOT, useLocal } from "./shared";
import { t } from "../../lib/i18n";
import "../i18n/pack-daily6";
import { I18nText } from "../../components/I18nText";

/* ---------- daily6 共通の小さな部品（daily5 と同型） ---------- */
const SECT = "text-xs font-semibold tracking-wide text-slate-400";
const ACC: Record<string, { chip: string; grad: string; bar: string }> = {
  sky: { chip: "bg-sky-500/15 text-sky-300 ring-sky-400/40", grad: "from-sky-500/20", bar: "bg-sky-500" },
  emerald: { chip: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/40", grad: "from-emerald-500/20", bar: "bg-emerald-500" },
  amber: { chip: "bg-amber-500/15 text-amber-300 ring-amber-400/40", grad: "from-amber-500/20", bar: "bg-amber-500" },
  rose: { chip: "bg-rose-500/15 text-rose-300 ring-rose-400/40", grad: "from-rose-500/20", bar: "bg-rose-500" },
};
function Head({ icon, title, sub, acc }: { icon: string; title: string; sub: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className="flex items-center gap-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl ring-1 ${a.chip}`}><NamedIcon name={icon} size={20} /></div>
      <div className="min-w-0">
        <div className={H}>{title}</div>
        <div className="truncate text-xs text-slate-400">{sub}</div>
      </div>
    </div>
  );
}
function Kpi({ k, v, acc }: { k: string; v: string; acc: string }) {
  const a = ACC[acc] ?? ACC.sky;
  return (
    <div className={`rounded-2xl bg-gradient-to-br ${a.grad} to-transparent bg-slate-800/60 p-3 ring-1 ring-slate-600`}>
      <div className="text-[11px] text-slate-400">{k}</div>
      <div className="mt-0.5 break-all font-mono text-lg font-semibold leading-tight">{v}</div>
    </div>
  );
}
function CopyBtn({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className={BTN2}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        } catch { /* clipboard unavailable */ }
      }}
    >
      {ok ? <I18nText jp={"コピーしました"} /> : label}
    </button>
  );
}
/* テキストをファイルとして保存するボタン（コピーは端末内共有向けだが、CSV等はファイルに残して表計算へ渡したい場面があるため、3アプリ共通で使う） */
function DownloadBtn({ text, filename, label }: { text: string; filename: string; label: string }) {
  return (
    <button
      className={BTN2}
      onClick={() => {
        try {
          const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        } catch { /* download unavailable */ }
      }}
    >
      <LucideGlyph name="download" size={13} /> {label}
    </button>
  );
}
/* 一括削除の2段階確認ボタン（1回目のタップで確認状態になり、もう1回押して初めて実行される。誤タップで全件消える事故を防ぐため、3アプリの一括削除で共通して使う。キャンセルで確認状態を解除できる。削除後の「元に戻す」とは別に、削除の前に止める仕組み） */
function DangerBtn({ label, ariaLabel, className, onAction }: { label: string; ariaLabel?: string; className?: string; onAction: () => void }) {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <button className={className ?? BTN2} aria-label={ariaLabel} onClick={() => setArmed(true)}>{label}</button>
    );
  }
  return (
    <span className="inline-flex gap-1">
      <button className={BTN} aria-label={ariaLabel} aria-pressed={true} onClick={() => { setArmed(false); onAction(); }}>{label}？</button>
      <button className={BTN2} onClick={() => setArmed(false)}>{t("キャンセル")}</button>
    </span>
  );
}
function todayStr(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function yen(n: number): string {
  return `¥${Math.round(n).toLocaleString("ja-JP")}`;
}
/* 数値入力の正規化（3アプリ共通）：全角数字を半角にし、カンマ・円記号・空白を取り除く。日本語IMEやコピペで「９，０００円」のように入っても parseInt が化けず金額・期間・時間として読めるようにするため、数値欄は type="text" + inputMode="numeric" にして生の文字列をここへ通す */
function normNum(s: string): string {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[，、,¥￥\s]/g, "").replace(/円/g, "").replace(/−/g, "-");
}

/* ---------------- 割り勘精算 ---------------- */
export interface SplitExpense { id: number; payer: string; title: string; amount: number; targets: string[] }
export function SplitsmartApp() {
  const [members, setMembers] = useLocal<string[]>("webos.splitsmart.members.v1", ["A", "B", "C"]);
  const [expenses, setExpenses] = useLocal<SplitExpense[]>("webos.splitsmart.expenses.v1", []);
  const [newMember, setNewMember] = useState("");
  // 追加フォームの下書き保存（入力途中でアプリを閉じても、払った人・何に・金額・負担する人が端末に残り、次に開いた時に続きから入力できる）
  const [payer, setPayer] = useLocal<string>("webos.splitsmart.draftPayer.v1", "");
  const [title, setTitle] = useLocal<string>("webos.splitsmart.draftTitle.v1", "");
  const [amount, setAmount] = useLocal<string>("webos.splitsmart.draftAmount.v1", "");
  const [targets, setTargets] = useLocal<string[]>("webos.splitsmart.draftTargets.v1", []);
  const [payerFilter, setPayerFilter] = useState("");
  const [bearerFilter, setBearerFilter] = useState("");
  // 負担範囲フィルター（未選択＝全員負担の立替と、負担者を指定した立替を切り分けて表示する。支払者・負担者フィルターとは別軸）
  const [expScope, setExpScope] = useState<"" | "all" | "part">("");
  const [expQuery, setExpQuery] = useState("");
  // 立替・精算の金額ソート設定は端末に保存する（保証書管理の並び順は保存されるのに、こちらはアプリを開き直すたび初期状態に戻っていたため揃える）
  const [expSortAmt, setExpSortAmt] = useLocal<boolean>("webos.splitsmart.expSortAmt.v1", false);
  const [expSortAsc, setExpSortAsc] = useLocal<boolean>("webos.splitsmart.expSortAsc.v1", false);
  const [doneSettle, setDoneSettle] = useLocal<string[]>("webos.splitsmart.doneSettle.v1", []);
  const [settleOpenOnly, setSettleOpenOnly] = useState(false);
  // 精算済みだけ表示（未精算だけ表示とは逆の絞り込み。完了した送金だけを確認・共有したい時に使う。両方は同時ONにしない）
  const [settleDoneOnly, setSettleDoneOnly] = useState(false);
  const [settleFromFilter, setSettleFromFilter] = useState("");
  const [settleToFilter, setSettleToFilter] = useState("");
  const [settleSortAmt, setSettleSortAmt] = useLocal<boolean>("webos.splitsmart.settleSortAmt.v1", false);
  const [settleSortAsc, setSettleSortAsc] = useLocal<boolean>("webos.splitsmart.settleSortAsc.v1", false);
  const [renameFrom, setRenameFrom] = useState("");
  const [renameVal, setRenameVal] = useState("");
  // メンバーの統合用（同じ人が別名で二重登録された場合の付け替え先。名前変更は同名が居ると弾かれるため、統合は専用の選択欄から行う）
  const [mergeFrom, setMergeFrom] = useState("");
  const [mergeTo, setMergeTo] = useState("");
  // 立替の複数選択（フィルターでは作れない任意の組み合わせを選び、その分だけの小計を読んだりまとめて消したりするため。フィルター・ソートとは独立した選択状態）
  const [selectedExpIds, setSelectedExpIds] = useState<number[]>([]);
  const toggleExpSelect = (id: number) => setSelectedExpIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // 立替1件のタイトル行内編集用（削除して登録し直さなくても「何に」をその場で直せる。メンバー名変更とは別に、1件だけを直す）
  const [editExpId, setEditExpId] = useState<number | null>(null);
  const [editExpTitle, setEditExpTitle] = useState("");
  const saveExpTitle = () => {
    const name = editExpTitle.trim();
    if (editExpId === null) return;
    if (name) setExpenses((p) => p.map((x) => (x.id === editExpId ? { ...x, title: name } : x)));
    setEditExpId(null);
    setEditExpTitle("");
  };
  // 立替1件の金額の行内直接編集用（±500の微調整だけでは端数や桁違いの訂正ができないため、金額そのものをその場で書き換えられるようにする。正規化 normNum 経由で全角・カンマ入りでも読める）
  const [editExpAmtId, setEditExpAmtId] = useState<number | null>(null);
  const [editExpAmt, setEditExpAmt] = useState("");
  const saveExpAmt = () => {
    if (editExpAmtId === null) return;
    const amt = parseInt(editExpAmt, 10);
    if (Number.isFinite(amt) && amt > 0) setExpenses((p) => p.map((x) => (x.id === editExpAmtId ? { ...x, amount: amt } : x)));
    setEditExpAmtId(null);
    setEditExpAmt("");
  };
  // 立替1件の負担者の行内編集用（タイトル・金額・払った人は行内で直せるのに負担者は削除して登録し直すしかなかったため、負担範囲の付け間違いもその場で直せるようにする。未選択＝全員負担として保存する）
  const [editExpTargetsId, setEditExpTargetsId] = useState<number | null>(null);
  const [editExpTargets, setEditExpTargets] = useState<string[]>([]);
  const toggleEditTarget = (m: string) => setEditExpTargets((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]));
  const saveExpTargets = () => {
    if (editExpTargetsId === null) return;
    const ts = editExpTargets.filter((m) => members.includes(m));
    setExpenses((p) => p.map((x) => (x.id === editExpTargetsId ? { ...x, targets: ts } : x)));
    setEditExpTargetsId(null);
    setEditExpTargets([]);
  };
  // 直前に削除した立替の控え（単品削除・全削除の取り消し用。精算済みチェックも一緒に控えて、復元時にチェック状態まで戻せるようにする。保証書管理の取り消しと同型だが、このアプリには無かった）
  const [deletedExpBackup, setDeletedExpBackup] = useState<{ items: SplitExpense[]; done: string[] } | null>(null);
  const undoExpenseDelete = () => {
    if (!deletedExpBackup) return;
    setExpenses((p) => [...p, ...deletedExpBackup.items.filter((b) => !p.some((x) => x.id === b.id))]);
    setDoneSettle((p) => [...new Set([...p, ...deletedExpBackup.done])]);
    setDeletedExpBackup(null);
  };
  const effPayer = members.includes(payer) ? payer : (members[0] ?? "");
  const effTargets = targets.filter((m) => members.includes(m));
  const allSelected = effTargets.length === 0; // 未選択＝全員負担

  const calc = useMemo(() => {
    const paid: Record<string, number> = {};
    const share: Record<string, number> = {};
    for (const m of members) { paid[m] = 0; share[m] = 0; }
    let total = 0;
    for (const e of expenses) {
      total += e.amount;
      if (paid[e.payer] !== undefined) paid[e.payer] += e.amount;
      const ts = e.targets.length ? e.targets.filter((m) => members.includes(m)) : members;
      if (ts.length === 0) continue;
      const base = Math.floor(e.amount / ts.length);
      let rest = e.amount - base * ts.length;
      for (const m of ts) {
        share[m] += base + (rest > 0 ? 1 : 0);
        if (rest > 0) rest--;
      }
    }
    const balances = members.map((m) => ({ name: m, paid: paid[m], share: share[m], bal: paid[m] - share[m] }));
    // 最小送金回数の精算（大きい債務・債権から貪欲に相殺）
    const debtors = balances.filter((b) => b.bal < 0).map((b) => ({ name: b.name, amt: -b.bal })).sort((a, b) => b.amt - a.amt);
    const creditors = balances.filter((b) => b.bal > 0).map((b) => ({ name: b.name, amt: b.bal })).sort((a, b) => b.amt - a.amt);
    const transfers: { from: string; to: string; amount: number }[] = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amt, creditors[j].amt);
      if (pay > 0) transfers.push({ from: debtors[i].name, to: creditors[j].name, amount: pay });
      debtors[i].amt -= pay;
      creditors[j].amt -= pay;
      if (debtors[i].amt === 0) i++;
      if (creditors[j].amt === 0) j++;
    }
    return { total, balances, transfers };
  }, [members, expenses]);

  const addMember = () => {
    const name = newMember.trim();
    if (!name || members.includes(name)) return;
    setMembers((p) => [...p, name]);
    setNewMember("");
  };
  const removeMember = (name: string) => {
    setMembers((p) => p.filter((m) => m !== name));
    setExpenses((p) => p.filter((e) => e.payer !== name).map((e) => ({ ...e, targets: e.targets.filter((x) => x !== name) })));
  };
  // メンバー名の変更（削除＋再追加では立替が消えてしまうため、登録済みの立替の支払者・負担者と、選択中・フィルター中の名前も一緒に付け替える）
  const renameMember = () => {
    const name = renameVal.trim();
    if (!renameFrom || !members.includes(renameFrom)) { setRenameFrom(""); setRenameVal(""); return; }
    if (!name || (name !== renameFrom && members.includes(name))) return;
    const from = renameFrom;
    if (name !== from) {
      setMembers((p) => p.map((m) => (m === from ? name : m)));
      setExpenses((p) => p.map((e) => ({ ...e, payer: e.payer === from ? name : e.payer, targets: e.targets.map((x) => (x === from ? name : x)) })));
      if (payer === from) setPayer(name);
      if (payerFilter === from) setPayerFilter(name);
      if (bearerFilter === from) setBearerFilter(name);
      if (settleFromFilter === from) setSettleFromFilter(name);
      if (settleToFilter === from) setSettleToFilter(name);
    }
    setRenameFrom("");
    setRenameVal("");
  };
  // メンバーの統合（同一人物が別名で二重登録された場合に、片方をもう片方へ寄せる。立替の支払者・負担者、下書き・フィルター中の名前も付け替え、負担者が重複したら1人に畳む。名前変更では同名が居ると弾かれて寄せられなかった）
  const mergeMembers = () => {
    if (!members.includes(mergeFrom) || !members.includes(mergeTo) || mergeFrom === mergeTo) return;
    const from = mergeFrom;
    const to = mergeTo;
    setMembers((p) => p.filter((m) => m !== from));
    setExpenses((p) => p.map((e) => ({ ...e, payer: e.payer === from ? to : e.payer, targets: [...new Set(e.targets.map((x) => (x === from ? to : x)))] })));
    if (payer === from) setPayer(to);
    setTargets((p) => [...new Set(p.map((x) => (x === from ? to : x)))]);
    if (payerFilter === from) setPayerFilter(to);
    if (bearerFilter === from) setBearerFilter(to);
    if (settleFromFilter === from) setSettleFromFilter(to);
    if (settleToFilter === from) setSettleToFilter(to);
    if (renameFrom === from) { setRenameFrom(""); setRenameVal(""); }
    setMergeFrom("");
    setMergeTo("");
  };
  const addExpense = () => {
    const amt = parseInt(amount, 10);
    if (!effPayer || !title.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setExpenses((p) => [...p, { id: Date.now(), payer: effPayer, title: title.trim(), amount: amt, targets: allSelected ? [] : [...effTargets] }]);
    setTitle("");
    setAmount("");
  };
  const toggleTarget = (m: string) => setTargets((p) => (p.includes(m) ? p.filter((x) => x !== m) : [...p, m]));
  // 精算の完了チェックは立替の構成が変わると無効になるよう、立替ID列をキーに含める
  const settleSig = expenses.map((e) => e.id).join(",");
  const trKey = (tr: { from: string; to: string; amount: number }) => `${settleSig}|${tr.from}>${tr.to}|${tr.amount}`;
  const toggleSettle = (tr: { from: string; to: string; amount: number }) => {
    const k = trKey(tr);
    setDoneSettle((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  };
  const openTransfers = calc.transfers.filter((tr) => !doneSettle.includes(trKey(tr)));
  const doneTransfers = calc.transfers.filter((tr) => doneSettle.includes(trKey(tr)));
  // 精算済みの送金を隠して未精算だけに絞る表示切替（計算・完了チェックには影響せず表示だけを絞る。全て精算済みなら切替自体を出さない）
  const effSettleOpenOnly = settleOpenOnly && doneTransfers.length > 0 && openTransfers.length > 0;
  const effSettleDoneOnly = settleDoneOnly && doneTransfers.length > 0 && openTransfers.length > 0;
  const baseTransfers = effSettleOpenOnly ? openTransfers : effSettleDoneOnly ? doneTransfers : calc.transfers;
  // 精算リストの金額が高い順／低い順ソート（表示のみ。最小送金回数の計算結果そのものや完了チェックのキーは変えない。両方は同時ONにしない）
  const sortedTransfers = settleSortAsc ? [...baseTransfers].sort((a, b) => a.amount - b.amount) : settleSortAmt ? [...baseTransfers].sort((a, b) => b.amount - a.amount) : baseTransfers;
  // 精算リストの送金元フィルター（送る人ごとに表示だけを絞る。送金元でなくなったメンバーは全員表示に戻す。未精算だけ表示・金額ソートと併用できる）
  const settleFromMembers = [...new Set(calc.transfers.map((tr) => tr.from))];
  const effSettleFromFilter = settleFromMembers.includes(settleFromFilter) ? settleFromFilter : "";
  // 精算リストの送金先フィルター（送金元フィルターとは別に、受け取る人ごとに表示だけを絞る。送金先でなくなったメンバーは全員表示に戻す。送金元フィルター・未精算だけ表示・金額ソートと併用できる）
  const settleToMembers = [...new Set(calc.transfers.map((tr) => tr.to))];
  const effSettleToFilter = settleToMembers.includes(settleToFilter) ? settleToFilter : "";
  const shownTransfers = sortedTransfers.filter((tr) => (!effSettleFromFilter || tr.from === effSettleFromFilter) && (!effSettleToFilter || tr.to === effSettleToFilter));
  const settleTotalAmt = calc.transfers.reduce((s, tr) => s + tr.amount, 0);
  const settledAmt = doneTransfers.reduce((s, tr) => s + tr.amount, 0);
  const settlePct = settleTotalAmt > 0 ? Math.round((settledAmt / settleTotalAmt) * 100) : 0;
  const allSettled = calc.transfers.length > 0 && openTransfers.length === 0;
  const markAllSettled = () => setDoneSettle((p) => [...new Set([...p, ...calc.transfers.map(trKey)])]);
  const resetSettled = () => { const ks = new Set(calc.transfers.map(trKey)); setDoneSettle((p) => p.filter((x) => !ks.has(x))); };
  const settleText = openTransfers.map((tr) => `${tr.from} → ${tr.to}: ${yen(tr.amount)}`).join("\n");
  // 精算済み分だけのテキストコピー用（未精算だけの精算リストとは別に、完了した送金だけを共有・記録できる）
  const doneSettleText = doneTransfers.map((tr) => `${tr.from} → ${tr.to}: ${yen(tr.amount)}`).join("\n");
  // 精算リスト全体（未精算＋精算済みを✓付きで区別）のテキストコピー用。未精算だけ・精算済みだけのコピーとは別に、記録用に全送金をまとめて残せる
  const allSettleText = calc.transfers.map((tr) => `${doneSettle.includes(trKey(tr)) ? "✓ " : ""}${tr.from} → ${tr.to}: ${yen(tr.amount)}`).join("\n");
  // フィルター（送金元／送金先／未精算だけ）で今表示されている精算送金だけのテキストコピー用。全体・未精算だけ・精算済みだけのコピーとは別に、絞り込んで見えている分だけを共有できる
  const shownSettleText = shownTransfers.map((tr) => `${doneSettle.includes(trKey(tr)) ? "✓ " : ""}${tr.from} → ${tr.to}: ${yen(tr.amount)}`).join("\n");
  // 精算済み分だけのCSV（送金元・送金先・金額）。精算済み分はテキストコピーしか無く、全体CSV・表示中CSVとは別に、完了した送金だけを列形式で表計算へ渡す手段は無かったため、精算済み分だけもCSVで残せるようにする
  const doneTransfersCsv = [
    "from,to,amount,settled",
    ...doneTransfers.map((tr) => [`"${tr.from.replaceAll('"', '""')}"`, `"${tr.to.replaceAll('"', '""')}"`, tr.amount, 1].join(",")),
  ].join("\n");
  // 精算リスト全体のCSV（送金元・送金先・金額・精算済みフラグ）。立替CSVは立替明細の列形式だが、精算送金そのものを表計算へ渡す手段は無かったため、送金一覧も列形式で残せるようにする
  const transfersCsv = [
    "from,to,amount,settled",
    ...calc.transfers.map((tr) => [`"${tr.from.replaceAll('"', '""')}"`, `"${tr.to.replaceAll('"', '""')}"`, tr.amount, doneSettle.includes(trKey(tr)) ? 1 : 0].join(",")),
  ].join("\n");
  // フィルター（送金元／送金先／未精算だけ）で今表示されている精算送金だけのCSV。精算リスト全体のCSVはあるが、絞り込んで見えている分だけを列形式で表計算へ渡す手段は無かったため、表示中テキストコピーとは別にCSVでも残せるようにする
  const shownTransfersCsv = [
    "from,to,amount,settled",
    ...shownTransfers.map((tr) => [`"${tr.from.replaceAll('"', '""')}"`, `"${tr.to.replaceAll('"', '""')}"`, tr.amount, doneSettle.includes(trKey(tr)) ? 1 : 0].join(",")),
  ].join("\n");
  const settleFiltered = !!effSettleFromFilter || !!effSettleToFilter || effSettleOpenOnly || effSettleDoneOnly;
  // メンバー別サマリー（立替・負担・差額）のテキストコピー用。精算リスト・CSVとは別に、誰がどれだけ負担したかだけを共有できる
  const balanceText = calc.balances.map((b) => `${b.name}：${t("立替")} ${yen(b.paid)} ／ ${t("負担")} ${yen(b.share)} ／ ${b.bal > 0 ? `+${yen(b.bal)} ${t("受け取る")}` : b.bal < 0 ? `-${yen(-b.bal)} ${t("払う")}` : t("精算済み")}`).join("\n");
  const csv = [
    "payer,title,amount,targets",
    ...expenses.map((e) => [e.payer, `"${e.title.replaceAll('"', '""')}"`, e.amount, `"${(e.targets.length ? e.targets : members).join(" ")}"`].join(",")),
  ].join("\n");
  // 立替一覧の支払者フィルター（計算には影響せず表示だけを絞る。削除されたメンバーは全員表示に戻す）
  const effPayerFilter = members.includes(payerFilter) ? payerFilter : "";
  // 負担者フィルター（未選択＝全員負担の立替も、そのメンバーが負担に含まれるものとして表示する）
  const effBearerFilter = members.includes(bearerFilter) ? bearerFilter : "";
  const expQ = expQuery.trim().toLowerCase();
  const shownExpensesBase = expenses.filter((e) => (!effPayerFilter || e.payer === effPayerFilter) && (!effBearerFilter || e.targets.length === 0 || e.targets.includes(effBearerFilter)) && (!expScope || (expScope === "all" ? e.targets.length === 0 : e.targets.length > 0)) && (!expQ || e.title.toLowerCase().includes(expQ)));
  const allScopeCount = expenses.filter((e) => e.targets.length === 0).length;
  const partScopeCount = expenses.length - allScopeCount;
  // 金額が高い順／低い順ソート（表示のみ。登録順データ自体は並べ替えない。両方は同時ONにしない）
  const shownExpenses = expSortAsc ? [...shownExpensesBase].sort((a, b) => a.amount - b.amount) : expSortAmt ? [...shownExpensesBase].sort((a, b) => b.amount - a.amount) : shownExpensesBase;
  const shownTotal = shownExpenses.reduce((s, e) => s + e.amount, 0);
  // 絞り込み中に見えている立替だけの1件あたり平均（全体の平均とは別に、フィルターで絞った範囲の規模感も読めるようにする）
  const shownAvg = shownExpenses.length > 0 ? Math.round(shownTotal / shownExpenses.length) : 0;
  // 選択中の立替（表示フィルターに関係なく、選択した全件が対象。削除済みのIDは自然に外れる）
  const selectedExpenses = expenses.filter((e) => selectedExpIds.includes(e.id));
  const selectedTotal = selectedExpenses.reduce((s, e) => s + e.amount, 0);
  // 立替の平均額（1件あたり／1人あたり）。合計だけでは1件の規模感や1人分の目安が読めないため、件数と人数で割った平均も示す
  const avgExpense = expenses.length > 0 ? Math.round(calc.total / expenses.length) : 0;
  const avgShare = members.length > 0 ? Math.round(calc.total / members.length) : 0;
  const avgText = `${t("1件あたりの平均")}：${yen(avgExpense)} ／ ${t("1人あたりの負担")}：${yen(avgShare)}`;
  // 最大の立替（金額が最も大きい1件）。一覧を並べ替えなくても一番大きい支出がすぐ分かり、タップでそのタイトルに絞り込める
  const maxExpense = expenses.length > 0 ? expenses.reduce((mx, e) => (e.amount > mx.amount ? e : mx), expenses[0]) : null;
  const maxExpenseText = maxExpense ? `${maxExpense.payer}：${maxExpense.title} ${yen(maxExpense.amount)}（${t("負担")}：${maxExpense.targets.length ? maxExpense.targets.join("・") : t("全員")}）` : "";
  // 最小の立替（金額が最も小さい1件）。最大の立替とは別に、一番小さい支出もタップでそのタイトルに絞り込める
  const minExpense = expenses.length > 0 ? expenses.reduce((mn, e) => (e.amount < mn.amount ? e : mn), expenses[0]) : null;
  const minExpenseText = minExpense ? `${minExpense.payer}：${minExpense.title} ${yen(minExpense.amount)}（${t("負担")}：${minExpense.targets.length ? minExpense.targets.join("・") : t("全員")}）` : "";
  // 負担が最も多いメンバー（負担額が最大の1人）。金額の最大の立替とは別に、誰の負担が一番重いかが分かり、タップでその人の負担分に絞り込める
  const topBearer = calc.balances.length > 0 ? calc.balances.reduce((mx, b) => (b.share > mx.share ? b : mx), calc.balances[0]) : null;
  const topBearerText = topBearer ? `${topBearer.name}：${t("負担")} ${yen(topBearer.share)} ／ ${t("立替")} ${yen(topBearer.paid)}` : "";
  // 立替が最も多いメンバー（立替額が最大の1人）。負担が最も多いメンバーとは別に、誰が一番多く立て替えたかが分かり、タップでその人の支払分に絞り込める
  const topPayer = calc.balances.length > 0 ? calc.balances.reduce((mx, b) => (b.paid > mx.paid ? b : mx), calc.balances[0]) : null;
  const topPayerText = topPayer ? `${topPayer.name}：${t("立替")} ${yen(topPayer.paid)} ／ ${t("負担")} ${yen(topPayer.share)}` : "";
  // 負担が最も少ないメンバー（負担額が最小の1人）。負担が最も多いメンバーとは別に、誰の負担が一番軽いかが分かり、タップでその人の負担分に絞り込める
  const bottomBearer = calc.balances.length > 0 ? calc.balances.reduce((mn, b) => (b.share < mn.share ? b : mn), calc.balances[0]) : null;
  const bottomBearerText = bottomBearer ? `${bottomBearer.name}：${t("負担")} ${yen(bottomBearer.share)} ／ ${t("立替")} ${yen(bottomBearer.paid)}` : "";
  // 立替が最も少ないメンバー（立替額が最小の1人）。立替が最も多いメンバーとは別に、誰の立替が一番少ないかが分かり、タップでその人の支払分に絞り込める
  const bottomPayer = calc.balances.length > 0 ? calc.balances.reduce((mn, b) => (b.paid < mn.paid ? b : mn), calc.balances[0]) : null;
  const bottomPayerText = bottomPayer ? `${bottomPayer.name}：${t("立替")} ${yen(bottomPayer.paid)} ／ ${t("負担")} ${yen(bottomPayer.share)}` : "";
  // 最も大きい精算送金（精算リストの中で金額が最大の1件）。精算リスト全体を見なくても一番大きい送金がすぐ分かり、タップで送る人の支払分に絞り込める
  const maxTransfer = calc.transfers.length > 0 ? calc.transfers.reduce((mx, tr) => (tr.amount > mx.amount ? tr : mx), calc.transfers[0]) : null;
  const maxTransferText = maxTransfer ? `${maxTransfer.from} → ${maxTransfer.to}: ${yen(maxTransfer.amount)}` : "";
  // 最も小さい精算送金（精算リストの中で金額が最小の1件）。最大の精算とは別に、一番小さい送金もすぐ分かり、タップで送る人の支払分に絞り込める
  const minTransfer = calc.transfers.length > 0 ? calc.transfers.reduce((mn, tr) => (tr.amount < mn.amount ? tr : mn), calc.transfers[0]) : null;
  const minTransferText = minTransfer ? `${minTransfer.from} → ${minTransfer.to}: ${yen(minTransfer.amount)}` : "";
  // 絞り込み結果だけのテキストコピー用（全件CSV・精算リスト・負担サマリーとは別に、フィルターで見えている立替だけを共有できる）
  const shownText = shownExpenses.map((e) => `${e.payer}：${e.title} ${yen(e.amount)}（${t("負担")}：${e.targets.length ? e.targets.join("・") : t("全員")}）`).join("\n");
  // 絞り込み結果だけのCSV（全件CSVはあるが、支払者／負担者／負担範囲／検索で見えている分だけを列形式で表計算へ渡す手段は無かったため、表示中テキストコピーとは別にCSVでも残せるようにする）
  const shownExpensesCsv = [
    "payer,title,amount,targets",
    ...shownExpenses.map((e) => [e.payer, `"${e.title.replaceAll('"', '""')}"`, e.amount, `"${(e.targets.length ? e.targets : members).join(" ")}"`].join(",")),
  ].join("\n");
  // 過去の立替タイトルを頻度順に並べた履歴チップ（タップでタイトル欄に入る）
  const titleHistory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) map.set(e.title, (map.get(e.title) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([ttl]) => ttl);
  }, [expenses]);
  // タイトル（何に）別の合計ランキング。メンバー別サマリーはあるが項目別の集計は無かったため、何にいくら使ったかが分かるようにする。チップのタップでそのタイトルに検索フィルターを掛けられ、すでに絞り込み中のチップをもう一度タップすると解除できる（保証書管理の月別チップと同じトグル式。押下状態の見た目だけトグル風で実際は解除できなかったため揃える）
  const titleTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const e of expenses) {
      const cur = map.get(e.title) ?? { total: 0, count: 0 };
      cur.total += e.amount;
      cur.count += 1;
      map.set(e.title, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  }, [expenses]);
  const titleTotalsText = titleTotals.map(([ttl, v]) => `${ttl}：${yen(v.total)}（${v.count}${t("件")}）`).join("\n");

  return (
    <div className={ROOT}>
      <Head icon="receipt" title={t("割り勘精算")} sub={t("立替を登録して最小回数の送金で精算")} acc="emerald" />
      <p className="text-xs text-slate-400">{t("メンバーと立替（誰が・何に・いくら払い、誰の分か）を登録すると、1人あたりの負担と、送金回数が最小になる精算リストを計算します。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("立替の合計")} v={yen(calc.total)} acc="emerald" />
        <Kpi k={t("メンバー")} v={`${members.length}${t("人")}`} acc="emerald" />
        <Kpi k={t("精算の送金")} v={`${openTransfers.length}${t("件")}`} acc="emerald" />
      </div>
      {deletedExpBackup && deletedExpBackup.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{deletedExpBackup.items.length}{t("件")}を削除しました</span>
          <button className={BTN2} onClick={undoExpenseDelete}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button className={BTN2} aria-label="✕" onClick={() => setDeletedExpBackup(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {expenses.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("1件あたりの平均")}：<b className="font-mono text-slate-200">{yen(avgExpense)}</b>{" ／ "}{t("1人あたりの負担")}：<b className="font-mono text-slate-200">{yen(avgShare)}</b></span>
          <span className="ml-auto"><CopyBtn text={avgText} label={t("コピー")} /></span>
        </div>
      )}
      {maxExpense && expenses.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最大の立替")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${maxExpense.payer}：${maxExpense.title} ${yen(maxExpense.amount)}`} onClick={() => setExpQuery(maxExpense.title)}>{maxExpense.title}</button>
            {" ／ "}{maxExpense.payer}：<b className="font-mono text-slate-200">{yen(maxExpense.amount)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={maxExpenseText} label={t("コピー")} /></span>
        </div>
      )}
      {minExpense && maxExpense && expenses.length > 1 && minExpense.id !== maxExpense.id && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最小の立替")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${minExpense.payer}：${minExpense.title} ${yen(minExpense.amount)}`} onClick={() => setExpQuery(minExpense.title)}>{minExpense.title}</button>
            {" ／ "}{minExpense.payer}：<b className="font-mono text-slate-200">{yen(minExpense.amount)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={minExpenseText} label={t("コピー")} /></span>
        </div>
      )}
      {topBearer && topBearer.share > 0 && members.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("負担が最も多いメンバー")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${topBearer.name}：${t("負担")} ${yen(topBearer.share)}`} onClick={() => setBearerFilter(topBearer.name)}>{topBearer.name}</button>
            {" ／ "}{t("負担")} <b className="font-mono text-slate-200">{yen(topBearer.share)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={topBearerText} label={t("コピー")} /></span>
        </div>
      )}
      {topPayer && topPayer.paid > 0 && members.length > 1 && (!topBearer || topPayer.name !== topBearer.name || topPayer.paid !== topBearer.share) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("立替が最も多いメンバー")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${topPayer.name}：${t("立替")} ${yen(topPayer.paid)}`} onClick={() => setPayerFilter(topPayer.name)}>{topPayer.name}</button>
            {" ／ "}{t("立替")} <b className="font-mono text-slate-200">{yen(topPayer.paid)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={topPayerText} label={t("コピー")} /></span>
        </div>
      )}
      {bottomBearer && topBearer && members.length > 1 && bottomBearer.name !== topBearer.name && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("負担が最も少ないメンバー")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${bottomBearer.name}：${t("負担")} ${yen(bottomBearer.share)}`} onClick={() => setBearerFilter(bottomBearer.name)}>{bottomBearer.name}</button>
            {" ／ "}{t("負担")} <b className="font-mono text-slate-200">{yen(bottomBearer.share)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={bottomBearerText} label={t("コピー")} /></span>
        </div>
      )}
      {bottomPayer && topPayer && members.length > 1 && bottomPayer.name !== topPayer.name && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("立替が最も少ないメンバー")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${bottomPayer.name}：${t("立替")} ${yen(bottomPayer.paid)}`} onClick={() => setPayerFilter(bottomPayer.name)}>{bottomPayer.name}</button>
            {" ／ "}{t("立替")} <b className="font-mono text-slate-200">{yen(bottomPayer.paid)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={bottomPayerText} label={t("コピー")} /></span>
        </div>
      )}
      {maxTransfer && calc.transfers.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最大の精算")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${maxTransfer.from}：${t("立替")} ${yen(maxTransfer.amount)}`} onClick={() => setPayerFilter(maxTransfer.from)}>{maxTransfer.from}</button>
            {" → "}{maxTransfer.to}：<b className="font-mono text-slate-200">{yen(maxTransfer.amount)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={maxTransferText} label={t("コピー")} /></span>
        </div>
      )}
      {minTransfer && maxTransfer && calc.transfers.length > 1 && (minTransfer.from !== maxTransfer.from || minTransfer.to !== maxTransfer.to || minTransfer.amount !== maxTransfer.amount) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最小の精算")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${minTransfer.from}：${t("立替")} ${yen(minTransfer.amount)}`} onClick={() => setPayerFilter(minTransfer.from)}>{minTransfer.from}</button>
            {" → "}{minTransfer.to}：<b className="font-mono text-slate-200">{yen(minTransfer.amount)}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={minTransferText} label={t("コピー")} /></span>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("メンバー")}</div>
        <div className="mt-2 flex flex-wrap gap-1">
          {members.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded-full bg-slate-900/70 px-2.5 py-1 text-sm ring-1 ring-slate-600">
              {m}
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${m}の名前を変更`} title={t("メンバー")} onClick={() => { setRenameFrom(m); setRenameVal(m); }}><LucideGlyph name="pencil" size={13} /></button>
              {/* メンバー削除はその人が払った立替も一緒に消え、立替削除と違って取り消しもできないため、単品削除と同じ2段階確認（DangerBtn）を通して誤タップでメンバーと立替が丸ごと消える事故を防ぐ */}
              <DangerBtn className="text-rose-400" ariaLabel={`${m}を削除`} label="✕" onAction={() => removeMember(m)} />
            </span>
          ))}
        </div>
        {renameFrom && members.includes(renameFrom) && (
          <div className="mt-2 flex flex-wrap gap-2">
            <input autoFocus className={`${IN} min-w-32 flex-1`} value={renameVal} onChange={(e) => setRenameVal(e.target.value)} placeholder={t("メンバー名を追加")} onKeyDown={(e) => { if (e.key === "Enter") renameMember(); if (e.key === "Escape") { setRenameFrom(""); setRenameVal(""); } }} />
            <button className={BTN} onClick={renameMember}>{t("保存")}</button>
            <button className={BTN2} onClick={() => { setRenameFrom(""); setRenameVal(""); }}>{t("キャンセル")}</button>
          </div>
        )}
        {members.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{t("メンバー")}の統合:</span>
            <select className={`${IN} w-32`} value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} aria-label={t("メンバー")}>
              <option value="">—</option>
              {members.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <span className="text-slate-400">→</span>
            <select className={`${IN} w-32`} value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} aria-label={t("メンバー")}>
              <option value="">—</option>
              {members.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            {mergeFrom && mergeTo && mergeFrom !== mergeTo && (
              <DangerBtn ariaLabel={`${mergeFrom}→${mergeTo}`} label={`${mergeFrom}→${mergeTo} に統合`} onAction={mergeMembers} />
            )}
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={newMember} onChange={(e) => setNewMember(e.target.value)} placeholder={t("メンバー名を追加")} onKeyDown={(e) => e.key === "Enter" && addMember()} />
          <button className={BTN} onClick={addMember}>{t("追加")}</button>
        </div>
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("立替を追加")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={LBL}>{t("払った人")}
            <select className={`${IN} w-32`} value={effPayer} onChange={(e) => setPayer(e.target.value)}>
              {members.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <input className={`${IN} min-w-32 flex-1`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("何に（例：夕食）")} onKeyDown={(e) => e.key === "Enter" && addExpense()} />
          <label className={LBL}>{t("金額（円）")}
            <input className={`${IN} w-32 font-mono`} type="text" inputMode="numeric" value={amount} onChange={(e) => setAmount(normNum(e.target.value))} placeholder="9000" />
          </label>
          <button className={`${BTN} self-end`} onClick={addExpense}>{t("追加")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-400">{t("金額（円）")}:</span>
          {[1000, 3000, 5000, 10000].map((v) => (
            <button key={v} className={amount === String(v) ? BTN : BTN2} aria-pressed={amount === String(v)} onClick={() => setAmount(String(v))}>{yen(v)}</button>
          ))}
          {/* 入力中の金額そのものを±500円で微調整する（登録済みの各立替行の±500とは別に、追加前の入力欄にも効かせる） */}
          <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("金額（円）")} -500`} title={`${t("金額（円）")} -500`} disabled={!(parseInt(amount, 10) > 0)} style={!(parseInt(amount, 10) > 0) ? { opacity: 0.4 } : undefined} onClick={() => { const cur = parseInt(amount, 10) || 0; setAmount(cur > 500 ? String(cur - 500) : ""); }}>-500</button>
          <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("金額（円）")} +500`} title={`${t("金額（円）")} +500`} onClick={() => setAmount(String((parseInt(amount, 10) || 0) + 500))}>+500</button>
        </div>
        {titleHistory.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("履歴")}:</span>
            {titleHistory.map((ttl) => (
              <button key={ttl} className={title === ttl ? BTN : BTN2} aria-pressed={title === ttl} onClick={() => setTitle(ttl)}>{ttl}</button>
            ))}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-400">{t("負担する人（未選択なら全員）")}:</span>
          <button className={allSelected ? BTN : BTN2} aria-pressed={allSelected} onClick={() => setTargets([])}>{t("全員")}</button>
          {members.length > 1 && effPayer && (() => {
            const others = members.filter((m) => m !== effPayer);
            const othersSelected = others.length > 0 && effTargets.length === others.length && others.every((m) => effTargets.includes(m));
            const payerOnlySelected = effTargets.length === 1 && effTargets[0] === effPayer;
            return (
              <>
                <button className={othersSelected ? BTN : BTN2} aria-pressed={othersSelected} onClick={() => setTargets(others)}>{t("払った人以外")}</button>
                <button className={payerOnlySelected ? BTN : BTN2} aria-pressed={payerOnlySelected} onClick={() => setTargets([effPayer])}>{t("払った人のみ")}</button>
              </>
            );
          })()}
          {members.map((m) => (
            <button key={m} className={effTargets.includes(m) ? BTN : BTN2} onClick={() => toggleTarget(m)}>{m}</button>
          ))}
        </div>
        {/* 追加前のライブプレビュー：入力中の金額と負担者から1人あたり負担をその場で計算して見せる（登録してから行を見るのではなく、登録前に割り勘結果を確認できる） */}
        {(() => {
          const amt = parseInt(amount, 10);
          if (!Number.isFinite(amt) || amt <= 0) return null;
          const bearers = allSelected ? members : effTargets;
          if (bearers.length === 0) return null;
          const base = Math.floor(amt / bearers.length);
          const rest = amt - base * bearers.length;
          return (
            <div className="mt-2 text-xs text-slate-400">{t("1人あたりの負担")}：<b className="font-mono text-slate-200">{yen(base)}{rest > 0 ? `〜${yen(base + 1)}` : ""}</b>（{bearers.length}{t("人")}）</div>
          );
        })()}
        {/* 重複登録の警告：同じ払った人・何に・金額の立替がすでにある時は、追加する前に二重登録に気づけるようにする（追加自体は止めない） */}
        {title.trim() && expenses.some((e) => e.payer === effPayer && e.title === title.trim() && e.amount === parseInt(amount, 10)) && (
          <div className="mt-2 text-xs font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ内容がすでに登録されています")}</div>
        )}
        {/* 入力不足の案内：何に・金額が未入力／不正な間は「追加」を押しても無言で何も起きないため、不足している項目名をその場で示す（入力が揃うと消える） */}
        {(!title.trim() || !(parseInt(amount, 10) > 0)) && (
          <div className="mt-2 text-xs text-slate-400">未入力：{[!title.trim() ? t("何に（例：夕食）") : "", !(parseInt(amount, 10) > 0) ? t("金額（円）") : ""].filter(Boolean).join(" ／ ")}</div>
        )}
        {/* 入力クリア：下書き保存された内容も含め、追加フォーム（何に・金額・負担する人）を初期状態に戻す。追加後の部分クリアとは別に、入力をやり直したい時に使う */}
        {(title || amount || effTargets.length > 0) && (
          <div className="mt-2">
            <button type="button" className={BTN2} onClick={() => { setTitle(""); setAmount(""); setTargets([]); }}><LucideGlyph name="x" size={13} /> {t("入力をクリア")}</button>
          </div>
        )}
        {expenses.length > 0 && (
          <input className={`${IN} mt-2 w-full`} value={expQuery} onChange={(e) => setExpQuery(e.target.value)} placeholder={t("何に（例：夕食）")} />
        )}
        {expenses.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("払った人")}:</span>
            <button className={effPayerFilter === "" ? BTN : BTN2} onClick={() => setPayerFilter("")}>{t("全員")} ({expenses.length})</button>
            {members.map((m) => (
              <button key={m} className={effPayerFilter === m ? BTN : BTN2} aria-pressed={effPayerFilter === m} onClick={() => setPayerFilter(m)}>{m} ({expenses.filter((e) => e.payer === m).length})</button>
            ))}
            <button className={expSortAmt ? BTN : BTN2} aria-pressed={expSortAmt} onClick={() => { setExpSortAmt((v) => !v); setExpSortAsc(false); }}>{t("金額（円）")} <LucideGlyph name="chevron-down" size={12} /></button>
            <button className={expSortAsc ? BTN : BTN2} aria-pressed={expSortAsc} onClick={() => { setExpSortAsc((v) => !v); setExpSortAmt(false); }}>{t("金額（円）")} <LucideGlyph name="chevron-up" size={12} /></button>
          </div>
        )}
        {expenses.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("負担")}:</span>
            <button className={effBearerFilter === "" ? BTN : BTN2} aria-pressed={effBearerFilter === ""} onClick={() => setBearerFilter("")}>{t("全員")} ({expenses.length})</button>
            {members.map((m) => (
              <button key={m} className={effBearerFilter === m ? BTN : BTN2} aria-pressed={effBearerFilter === m} onClick={() => setBearerFilter(m)}>{m} ({expenses.filter((e) => e.targets.length === 0 || e.targets.includes(m)).length})</button>
            ))}
            {expenses.length > 1 && (
              <span className="ml-auto"><DangerBtn ariaLabel={`${t("立替の合計")}：${t("すべて")}を削除`} label={`✕ ${t("すべて")} (${expenses.length}${t("件")})`} onAction={() => { setDeletedExpBackup({ items: expenses, done: doneSettle }); setExpenses([]); setDoneSettle([]); }} /></span>
            )}
          </div>
        )}
        {expenses.length > 0 && allScopeCount > 0 && partScopeCount > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("負担")}:</span>
            <button className={expScope === "" ? BTN : BTN2} aria-pressed={expScope === ""} onClick={() => setExpScope("")}>{t("すべて")} ({expenses.length})</button>
            <button className={expScope === "all" ? BTN : BTN2} aria-pressed={expScope === "all"} onClick={() => setExpScope("all")}>{t("全員")} ({allScopeCount})</button>
            <button className={expScope === "part" ? BTN : BTN2} aria-pressed={expScope === "part"} onClick={() => setExpScope("part")}>{t("負担")}：{t("一部")} ({partScopeCount})</button>
          </div>
        )}
        {(effPayerFilter || effBearerFilter || expQ || expScope) && expenses.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-400">
            <span>{effPayerFilter ? `${effPayerFilter}：` : ""}{effBearerFilter ? `${t("負担")} ${effBearerFilter}：` : ""}{expScope ? `${expScope === "all" ? t("全員") : `${t("負担")}：${t("一部")}`}：` : ""}{t("立替の合計")} <b className="font-mono text-slate-200">{yen(shownTotal)}</b>（{shownExpenses.length}{t("件")}）{shownExpenses.length > 0 && <>{" ／ "}{t("1件あたりの平均")} <b className="font-mono text-slate-200">{yen(shownAvg)}</b></>}</span>
            <button className={BTN2} onClick={() => { setPayerFilter(""); setBearerFilter(""); setExpQuery(""); setExpScope(""); }}><LucideGlyph name="x" size={13} /> {t("フィルターをクリア")}</button>
            <CopyBtn text={shownText} label={`${t("立替")}をコピー`} />
            {shownExpenses.length > 0 && <DownloadBtn text={shownExpensesCsv} filename="splitsmart-expenses-filtered.csv" label={`${t("表示中")}：${t("ダウンロード")}`} />}
            {/* 表示中（フィルター済み）の立替だけの一括削除。全件削除とは別に、絞り込んだ分だけをまとめて消せる。単品削除と同じ控えに残すため「元に戻す」で復元できる */}
            {shownExpenses.length > 0 && shownExpenses.length < expenses.length && (
              <DangerBtn ariaLabel={`${t("表示中")}：${t("立替")}を削除`} label={`✕ ${t("表示中")} (${shownExpenses.length}${t("件")})`} onAction={() => { const ids = new Set(shownExpenses.map((e) => e.id)); setDeletedExpBackup({ items: shownExpenses, done: doneSettle }); setExpenses((p) => p.filter((x) => !ids.has(x.id))); }} />
            )}
          </div>
        )}
        {selectedExpenses.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-1.5 text-sm text-slate-400 ring-1 ring-emerald-500/40">
            <span>{t("選択中")} <b className="font-mono text-slate-200">{selectedExpenses.length}{t("件")}</b> ／ {t("立替の合計")} <b className="font-mono text-slate-200">{yen(selectedTotal)}</b>{selectedExpenses.length > 0 && <> ／ {t("1件あたりの平均")} <b className="font-mono text-slate-200">{yen(Math.round(selectedTotal / selectedExpenses.length))}</b></>}</span>
            <button className={BTN2} onClick={() => setSelectedExpIds(shownExpenses.map((e) => e.id))}>{t("表示中")}：{t("すべて")}</button>
            <button className={BTN2} onClick={() => setSelectedExpIds([])}><LucideGlyph name="x" size={13} /> {t("選択中")}</button>
            <span className="ml-auto"><DangerBtn ariaLabel={`${t("選択中")}：${t("立替")}を削除`} label={`✕ ${t("選択中")} (${selectedExpenses.length}${t("件")})`} onAction={() => { const ids = new Set(selectedExpenses.map((e) => e.id)); setDeletedExpBackup({ items: selectedExpenses, done: doneSettle }); setExpenses((p) => p.filter((x) => !ids.has(x.id))); setSelectedExpIds([]); }} /></span>
          </div>
        )}
        <div className="mt-2 flex flex-col gap-1">
          {expenses.length === 0 && <p className="text-sm text-slate-400">{t("まだ立替が登録されていません。")}</p>}
          {expenses.length > 0 && shownExpenses.length === 0 && <p className="text-sm text-slate-400">{t("見つかりませんでした")}</p>}
          {shownExpenses.map((e) => {
            // この立替の1人あたり負担額（端数は先頭から1円ずつ配る精算計算と同方式で範囲表示）
            const bearers = e.targets.length ? e.targets.filter((m) => members.includes(m)) : members;
            const perBase = bearers.length > 0 ? Math.floor(e.amount / bearers.length) : 0;
            const perRest = bearers.length > 0 ? e.amount - perBase * bearers.length : 0;
            return (
            <div key={e.id} className={`flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/50 px-3 py-1.5 ring-1 ${selectedExpIds.includes(e.id) ? "ring-emerald-400" : "ring-slate-700"}`}>
              <input type="checkbox" className="h-4 w-4 shrink-0 accent-emerald-500" checked={selectedExpIds.includes(e.id)} aria-label={`${e.title}：${t("選択中")}`} onChange={() => toggleExpSelect(e.id)} />
              {/* 支払者名タップで支払者フィルター、負担者名タップで負担者フィルターへそのまま絞り込める（メンバー別サマリー経由でなく各行からも辿れるようにする） */}
              <span className="flex-1 text-sm"><button className="font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.payer}：${t("払った人")}`} title={t("払った人")} onClick={() => setPayerFilter(e.payer)}>{e.payer}</button>：{editExpId === e.id ? (<span className="inline-flex flex-wrap gap-1 align-middle"><input autoFocus className={`${IN} w-36`} value={editExpTitle} onChange={(ev) => setEditExpTitle(ev.target.value)} placeholder={t("何に（例：夕食）")} onKeyDown={(ev) => { if (ev.key === "Enter") saveExpTitle(); if (ev.key === "Escape") { setEditExpId(null); setEditExpTitle(""); } }} /><button className={BTN2} onClick={saveExpTitle}>{t("保存")}</button><button className={BTN2} onClick={() => { setEditExpId(null); setEditExpTitle(""); }}>{t("キャンセル")}</button></span>) : e.title}<span className="block text-xs text-slate-400">{t("負担")}：{e.targets.length ? e.targets.map((tg, tix) => (<span key={tg}>{tix > 0 ? "・" : ""}<button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${tg}：${t("負担")}`} title={t("負担")} onClick={() => setBearerFilter(tg)}>{tg}</button></span>)) : <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${t("負担")}：${t("全員")}`} title={t("負担")} onClick={() => setBearerFilter("")}>{t("全員")}</button>}{bearers.length > 0 && <> ／ {t("1人あたりの負担")}：{yen(perBase)}{perRest > 0 ? `〜${yen(perBase + 1)}` : ""}</>}</span></span>
              {editExpAmtId === e.id ? (
                <span className="inline-flex flex-wrap gap-1 align-middle">
                  <input autoFocus className={`${IN} w-28 font-mono`} type="text" inputMode="numeric" value={editExpAmt} onChange={(ev) => setEditExpAmt(normNum(ev.target.value))} placeholder="9000" onKeyDown={(ev) => { if (ev.key === "Enter") saveExpAmt(); if (ev.key === "Escape") { setEditExpAmtId(null); setEditExpAmt(""); } }} />
                  {/* 金額プリセットチップ（追加フォームには金額の定額チップがあるが、金額の行内編集は手打ちだけで、桁の大きい訂正時に打ち直すしかなかったため、編集欄にも同じ定額チップを置いてタップで編集値へそのまま入れて保存できるようにする） */}
                  {[1000, 3000, 5000, 10000].map((v) => (
                    <button key={v} type="button" className={editExpAmt === String(v) ? BTN : BTN2} aria-pressed={editExpAmt === String(v)} onClick={() => setEditExpAmt(String(v))}>{yen(v)}</button>
                  ))}
                  <button className={BTN2} onClick={saveExpAmt}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditExpAmtId(null); setEditExpAmt(""); }}>{t("キャンセル")}</button>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono text-sm">{yen(e.amount)}</span>
                  <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}：${t("金額（円）")}`} title={t("金額（円）")} onClick={() => { setEditExpAmtId(e.id); setEditExpAmt(String(e.amount)); }}><LucideGlyph name="pencil" size={13} /></button>
                </span>
              )}
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${e.title}：${t("金額（円）")} -500`} title={`${t("金額（円）")} -500`} disabled={e.amount <= 500} style={e.amount <= 500 ? { opacity: 0.4 } : undefined} onClick={() => setExpenses((p) => p.map((x) => (x.id === e.id ? { ...x, amount: Math.max(1, x.amount - 500) } : x)))}>-500</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}：${t("金額（円）")} +500`} title={`${t("金額（円）")} +500`} onClick={() => setExpenses((p) => p.map((x) => (x.id === e.id ? { ...x, amount: x.amount + 500 } : x)))}>+500</button>
              {/* 支払者の登録ミス訂正用：この立替の払った人を次のメンバーへ切り替える（削除して登録し直さなくても直せる。精算計算は自動で再計算される） */}
              {members.length > 1 && members.includes(e.payer) && (
                <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}：${t("払った人")}→${members[(members.indexOf(e.payer) + 1) % members.length]}`} title={`${t("払った人")}→${members[(members.indexOf(e.payer) + 1) % members.length]}`} onClick={() => setExpenses((p) => p.map((x) => (x.id === e.id ? { ...x, payer: members[(members.indexOf(e.payer) + 1) % members.length] } : x)))}><LucideGlyph name="arrow-right-left" size={14} /></button>
              )}
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}：${t("負担する人（未選択なら全員）")}`} title={t("負担")} onClick={() => { setEditExpTargetsId(e.id); setEditExpTargets(e.targets.filter((m) => members.includes(m))); }}><LucideGlyph name="users" size={14} /></button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}の名前を変更`} title={t("何に（例：夕食）")} onClick={() => { setEditExpId(e.id); setEditExpTitle(e.title); }}><LucideGlyph name="pencil" size={13} /></button>
              <span><CopyBtn text={`${e.payer}：${e.title} ${yen(e.amount)}（${t("負担")}：${e.targets.length ? e.targets.join("・") : t("全員")}）`} label={t("コピー")} /></span>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}を複製`} title={t("コピー")} onClick={() => setExpenses((p) => [...p, { ...e, id: Date.now() + Math.random() }])}><LucideGlyph name="copy" size={13} /></button>
              <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.title}を削除`} onClick={() => { setDeletedExpBackup({ items: [e], done: doneSettle }); setExpenses((p) => p.filter((x) => x.id !== e.id)); }}><LucideGlyph name="x" size={13} /></button>
              {editExpTargetsId === e.id && (
                <div className="flex w-full flex-wrap items-center gap-1">
                  <span className="text-xs text-slate-400">{t("負担する人（未選択なら全員）")}:</span>
                  <button className={editExpTargets.length === 0 ? BTN : BTN2} aria-pressed={editExpTargets.length === 0} onClick={() => setEditExpTargets([])}>{t("全員")}</button>
                  {/* 負担者の一括指定ショートカット（追加フォームにはあるが編集パネルには無く、付け間違いの訂正時に1人ずつトグルするしかなかったため、編集でも「払った人以外」「払った人のみ」を一括で指定できるようにする） */}
                  {members.length > 1 && members.includes(e.payer) && (() => {
                    const others = members.filter((m) => m !== e.payer);
                    const othersSelected = others.length > 0 && editExpTargets.length === others.length && others.every((m) => editExpTargets.includes(m));
                    const payerOnlySelected = editExpTargets.length === 1 && editExpTargets[0] === e.payer;
                    return (
                      <>
                        <button className={othersSelected ? BTN : BTN2} aria-pressed={othersSelected} onClick={() => setEditExpTargets(others)}>{t("払った人以外")}</button>
                        <button className={payerOnlySelected ? BTN : BTN2} aria-pressed={payerOnlySelected} onClick={() => setEditExpTargets([e.payer])}>{t("払った人のみ")}</button>
                      </>
                    );
                  })()}
                  {members.map((m) => (
                    <button key={m} className={editExpTargets.includes(m) ? BTN : BTN2} aria-pressed={editExpTargets.includes(m)} onClick={() => toggleEditTarget(m)}>{m}</button>
                  ))}
                  <button className={BTN} onClick={saveExpTargets}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditExpTargetsId(null); setEditExpTargets([]); }}>{t("キャンセル")}</button>
                </div>
              )}
            </div>
            );
          })}
        </div>
        {titleTotals.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("何に（例：夕食）")}:</span>
            {titleTotals.map(([ttl, v]) => (
              <button key={ttl} className={expQuery === ttl ? BTN : BTN2} aria-pressed={expQuery === ttl} onClick={() => setExpQuery((v) => (v === ttl ? "" : ttl))}>{ttl}：{yen(v.total)} ({v.count}{t("件")})</button>
            ))}
            <span className="ml-auto"><CopyBtn text={titleTotalsText} label={t("コピー")} /></span>
          </div>
        )}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{t("1人あたりの負担")}</div>
          {expenses.length > 0 && <span className="ml-auto"><CopyBtn text={balanceText} label={t("負担サマリーをコピー")} /></span>}
        </div>
        <div className="mt-1 flex flex-col gap-1">
          {calc.balances.map((b) => {
            // このメンバーの負担が立替合計に占める割合（金額だけでは偏りが読みにくいため％とバーでも示す）
            const sharePct = calc.total > 0 ? Math.round((b.share / calc.total) * 100) : 0;
            // このメンバーの立替件数と負担対象件数（金額だけでは「何件払い、何件分を負担したか」が読めないため件数も示す）
            const paidCount = expenses.filter((e) => e.payer === b.name).length;
            const bearCount = expenses.filter((e) => e.targets.length === 0 || e.targets.includes(b.name)).length;
            return (
            <div key={b.name} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
              {/* メンバー名タップで立替一覧をその人の支払分に絞り込む（最大の立替・次の期限と同じジャンプ型） */}
              <button className="w-20 text-left font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${b.name}：${t("立替")}`} title={t("立替")} onClick={() => setPayerFilter(b.name)}>{b.name}</button>
              <span className="flex-1 text-sm text-slate-400">{t("立替")} {yen(b.paid)} ({paidCount}{t("件")}) ／ {t("負担")} {yen(b.share)} ({bearCount}{t("件")})</span>
              <span className={`font-mono text-sm ${b.bal > 0 ? "text-emerald-300" : b.bal < 0 ? "text-rose-300" : ""}`}>
                {b.bal > 0 ? `+${yen(b.bal)} ${t("受け取る")}` : b.bal < 0 ? `-${yen(-b.bal)} ${t("払う")}` : t("精算済み")}
              </span>
              {/* メンバー別サマリー1人分だけの単品コピー（サマリー全体のコピーとは別に、このメンバー分だけを共有できる） */}
              <span><CopyBtn text={`${b.name}：${t("立替")} ${yen(b.paid)} ／ ${t("負担")} ${yen(b.share)} ／ ${b.bal > 0 ? `+${yen(b.bal)} ${t("受け取る")}` : b.bal < 0 ? `-${yen(-b.bal)} ${t("払う")}` : t("精算済み")}`} label={t("コピー")} /></span>
              {calc.total > 0 && (
                <div className="flex w-full items-center gap-2" role="img" aria-label={`${b.name}：${t("負担")} ${sharePct}%`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700/70">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${sharePct}%` }} />
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{sharePct}%</span>
                </div>
              )}
            </div>
            );
          })}
        </div>
      </div>
      <div className="rounded-2xl bg-emerald-500/10 p-3 ring-1 ring-emerald-500/40">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{t("精算リスト（最小の送金回数）")}</div>
          {doneTransfers.length > 0 && openTransfers.length > 0 && (
            <button className={`${effSettleOpenOnly ? BTN : BTN2} ml-auto`} aria-pressed={effSettleOpenOnly} onClick={() => { setSettleOpenOnly((v) => !v); setSettleDoneOnly(false); }}>{t("未精算だけ表示")} ({openTransfers.length}{t("件")})</button>
          )}
          {doneTransfers.length > 0 && openTransfers.length > 0 && (
            <button className={effSettleDoneOnly ? BTN : BTN2} aria-pressed={effSettleDoneOnly} onClick={() => { setSettleDoneOnly((v) => !v); setSettleOpenOnly(false); }}>{t("精算済みだけ表示")} ({doneTransfers.length}{t("件")})</button>
          )}
          {calc.transfers.length > 1 && (
            <button className={`${settleSortAmt ? BTN : BTN2} ${doneTransfers.length > 0 && openTransfers.length > 0 ? "" : "ml-auto"}`} aria-pressed={settleSortAmt} onClick={() => { setSettleSortAmt((v) => !v); setSettleSortAsc(false); }}>{t("金額（円）")} <LucideGlyph name="chevron-down" size={12} /></button>
          )}
          {calc.transfers.length > 1 && (
            <button className={settleSortAsc ? BTN : BTN2} aria-pressed={settleSortAsc} onClick={() => { setSettleSortAsc((v) => !v); setSettleSortAmt(false); }}>{t("金額（円）")} <LucideGlyph name="chevron-up" size={12} /></button>
          )}
        </div>
        {settleFromMembers.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("払う")}:</span>
            <button className={effSettleFromFilter === "" ? BTN : BTN2} aria-pressed={effSettleFromFilter === ""} onClick={() => setSettleFromFilter("")}>{t("全員")} ({calc.transfers.length})</button>
            {settleFromMembers.map((m) => (
              <button key={m} className={effSettleFromFilter === m ? BTN : BTN2} aria-pressed={effSettleFromFilter === m} onClick={() => setSettleFromFilter(m)}>{m} ({calc.transfers.filter((tr) => tr.from === m).length})</button>
            ))}
            {effSettleFromFilter && <span className="text-xs text-slate-400">{shownTransfers.length}{t("件")}</span>}
          </div>
        )}
        {settleToMembers.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("受け取る")}:</span>
            <button className={effSettleToFilter === "" ? BTN : BTN2} aria-pressed={effSettleToFilter === ""} onClick={() => setSettleToFilter("")}>{t("全員")} ({calc.transfers.length})</button>
            {settleToMembers.map((m) => (
              <button key={m} className={effSettleToFilter === m ? BTN : BTN2} aria-pressed={effSettleToFilter === m} onClick={() => setSettleToFilter(m)}>{m} ({calc.transfers.filter((tr) => tr.to === m).length})</button>
            ))}
            {effSettleToFilter && <span className="text-xs text-slate-400">{shownTransfers.length}{t("件")}</span>}
          </div>
        )}
        <div className="mt-1 flex flex-col gap-1">
          {calc.transfers.length === 0 && <p className="text-sm text-slate-400">{t("精算が必要な送金はありません。")}</p>}
          {calc.transfers.length > 0 && shownTransfers.length === 0 && <p className="text-sm text-slate-400">{t("見つかりませんでした")}</p>}
          {shownTransfers.map((tr, ix) => {
            const done = doneSettle.includes(trKey(tr));
            return (
              <div key={ix} className={`flex flex-wrap items-center gap-2 text-sm ${done ? "opacity-60" : ""}`}>
                <button
                  className={done ? BTN : BTN2}
                  aria-pressed={done}
                  aria-label={`${tr.from} → ${tr.to}: ${done ? t("精算済み") : t("払う")}`}
                  title={t("精算済み")}
                  onClick={() => toggleSettle(tr)}
                >{done ? "✓" : "○"}</button>
                {/* 送金元の名前タップで立替一覧をその人の支払分に、送金先の名前タップでその人の負担分に絞り込む（精算行からも立替の内訳へ辿れるようにする） */}
                <span className={`flex-1 ${done ? "line-through" : ""}`}><button className="font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${tr.from}：${t("払った人")}`} title={t("払った人")} onClick={() => setPayerFilter(tr.from)}>{tr.from}</button> → <button className="font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${tr.to}：${t("負担")}`} title={t("負担")} onClick={() => setBearerFilter(tr.to)}>{tr.to}</button></span>
                <span className={`font-mono font-semibold ${done ? "line-through" : ""}`}>{yen(tr.amount)}</span>
                {/* 精算送金1件だけの単品コピー（精算リスト全体・精算済み分だけのコピーとは別に、この送金だけを共有できる） */}
                <span><CopyBtn text={`${tr.from} → ${tr.to}: ${yen(tr.amount)}`} label={t("コピー")} /></span>
                {done && <span className="text-xs text-emerald-300">{t("精算済み")}</span>}
              </div>
            );
          })}
        </div>
        {calc.transfers.length > 0 && (
          <div className="mt-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{t("精算済み")} {doneTransfers.length}/{calc.transfers.length}{t("件")}</span>
              <span className="font-mono">{yen(settledAmt)} / {yen(settleTotalAmt)}</span>
              <span className="font-mono">{settlePct}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700/70" role="img" aria-label={`${t("精算済み")} ${settlePct}%`}>
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${settlePct}%` }} />
            </div>
          </div>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {/* 精算フィルターの一括クリア：送金元／送金先／未精算だけ／精算済みだけ表示は個別に切り替えるしかなく、立替側のフィルターにはクリアボタンがあるのに精算側には無かったため、絞り込みをまとめて初期状態へ戻せるようにする（金額ソートは立替側のクリアと同様に保持する） */}
          {settleFiltered && <button className={BTN2} onClick={() => { setSettleFromFilter(""); setSettleToFilter(""); setSettleOpenOnly(false); setSettleDoneOnly(false); }}><LucideGlyph name="x" size={13} /> {t("フィルターをクリア")}</button>}
          {calc.transfers.length > 1 && !allSettled && <button className={BTN2} onClick={markAllSettled}><LucideGlyph name="check" size={13} /> {t("すべて")}→{t("精算済み")}</button>}
          {/* フィルターで表示中の精算送金だけを一括で精算済みにチェックする。全件の一括チェックとは別に、送金元／送金先で絞った分だけをまとめて完了にできる */}
          {settleFiltered && shownTransfers.some((tr) => !doneSettle.includes(trKey(tr))) && (
            <button className={BTN2} onClick={() => setDoneSettle((p) => [...new Set([...p, ...shownTransfers.map(trKey)])])}><LucideGlyph name="check" size={13} /> {t("表示中")}→{t("精算済み")} ({shownTransfers.filter((tr) => !doneSettle.includes(trKey(tr))).length}{t("件")})</button>
          )}
          {/* フィルターで表示中の精算済み送金だけを未精算に戻す。全件のチェック解除（resetSettled）は絞り込み中でも全送金を戻してしまうため、送金元／送金先で絞った分だけを戻せるようにする */}
          {settleFiltered && shownTransfers.some((tr) => doneSettle.includes(trKey(tr))) && (
            <button className={BTN2} aria-label={`${t("表示中")}：${t("精算済み")}`} onClick={() => { const ks = new Set(shownTransfers.map(trKey)); setDoneSettle((p) => p.filter((x) => !ks.has(x))); }}><LucideGlyph name="circle" size={12} /> {t("表示中")}：{t("精算済み")} ({shownTransfers.filter((tr) => doneSettle.includes(trKey(tr))).length}{t("件")})</button>
          )}
          {calc.transfers.length > 1 && openTransfers.length < calc.transfers.length && <button className={BTN2} onClick={resetSettled}><LucideGlyph name="circle" size={12} /> {t("精算済み")}</button>}
          {settleFiltered && shownTransfers.length > 0 && shownTransfers.length < calc.transfers.length && <CopyBtn text={shownSettleText} label={t("表示中をコピー")} />}
          {settleFiltered && shownTransfers.length > 0 && shownTransfers.length < calc.transfers.length && <DownloadBtn text={shownTransfersCsv} filename="splitsmart-settlements-filtered.csv" label={`${t("表示中")}：${t("ダウンロード")}`} />}
          {openTransfers.length > 0 && <CopyBtn text={settleText} label={t("精算リストをコピー")} />}
          {doneTransfers.length > 0 && <CopyBtn text={doneSettleText} label={`${t("精算済み")}をコピー`} />}
          {doneTransfers.length > 0 && <DownloadBtn text={doneTransfersCsv} filename="splitsmart-settlements-done.csv" label={`${t("精算済み")}：${t("ダウンロード")}`} />}
          {doneTransfers.length > 0 && openTransfers.length > 0 && <CopyBtn text={allSettleText} label={`${t("精算リストをコピー")}（${t("すべて")}）`} />}
          {expenses.length > 0 && <CopyBtn text={csv} label={t("立替をCSVでコピー")} />}
          {expenses.length > 0 && <DownloadBtn text={csv} filename="splitsmart-expenses.csv" label={t("ダウンロード")} />}
          {calc.transfers.length > 0 && <DownloadBtn text={transfersCsv} filename="splitsmart-settlements.csv" label={t("ダウンロード")} />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- 保証書管理 ---------------- */
export interface WarrantyItem { id: number; name: string; buyDate: string; months: number; store: string; memo: string; pinned?: boolean }
function addMonths(dateStr: string, months: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setMonth(d.getMonth() + months);
  return d;
}
function fmtD(d: Date): string {
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
export function WarrantylogApp() {
  const [items, setItems] = useLocal<WarrantyItem[]>("webos.warrantylog.items.v1", []);
  // 直前に削除した製品の控え（単品削除・期限切れ一括削除・全削除の取り消し用。復元か破棄で消える）
  const [deletedBackup, setDeletedBackup] = useState<WarrantyItem[] | null>(null);
  const undoDelete = () => {
    if (!deletedBackup) return;
    setItems((p) => [...p, ...deletedBackup.filter((b) => !p.some((x) => x.id === b.id))]);
    setDeletedBackup(null);
  };
  // 製品1件のメモ行内編集用（型番・窓口などのメモを、削除して登録し直さなくてもその場で直せる。空欄での保存＝メモの消去もできる）
  const [editMemoId, setEditMemoId] = useState<number | null>(null);
  const [editMemoVal, setEditMemoVal] = useState("");
  const saveMemo = () => {
    if (editMemoId === null) return;
    const v = editMemoVal.trim();
    setItems((p) => p.map((x) => (x.id === editMemoId ? { ...x, memo: v } : x)));
    setEditMemoId(null);
    setEditMemoVal("");
  };
  // 製品1件の製品名行内編集用（メモは行内編集できるのに製品名は削除して登録し直すしかなかったため、製品名の付け間違いもその場で直せるようにする。空欄での保存はしない）
  const [editNameId, setEditNameId] = useState<number | null>(null);
  const [editNameVal, setEditNameVal] = useState("");
  const saveName = () => {
    if (editNameId === null) return;
    const v = editNameVal.trim();
    if (v) setItems((p) => p.map((x) => (x.id === editNameId ? { ...x, name: v } : x)));
    setEditNameId(null);
    setEditNameVal("");
  };
  // 製品1件の購入店行内編集用（製品名・メモは行内編集できるのに購入店は直せなかったため、店名の付け間違いもその場で直せるようにする。空欄での保存＝購入店の消去もできる。購入店フィルター・購入店別サマリーは自動で追随する）
  const [editStoreId, setEditStoreId] = useState<number | null>(null);
  const [editStoreVal, setEditStoreVal] = useState("");
  // 購入店名の一括変更用（店名の表記ゆれを全製品まとめて直す。製品ごとの行内編集だけでは同じ店の全件を1件ずつ直すしかなかった）
  const [renameStoreFrom, setRenameStoreFrom] = useState("");
  const [renameStoreVal, setRenameStoreVal] = useState("");
  const saveStore = () => {
    if (editStoreId === null) return;
    const v = editStoreVal.trim();
    setItems((p) => p.map((x) => (x.id === editStoreId ? { ...x, store: v } : x)));
    setEditStoreId(null);
    setEditStoreVal("");
  };
  // 製品1件の保証期間（か月）の行内直接編集用（製品名・メモ・購入店は行内編集できるのに保証期間は±1／±12ボタンで刻むしかなく、36→60のような飛んだ値への訂正が手間だったため、か月数そのものをその場で書き換えられるようにする。正規化 normNum 経由で全角・カンマ入りでも読める。0か月も保存できる）
  // 製品1件の購入日の行内直接編集用（製品名・メモ・購入店・保証期間は行内編集できるのに購入日は「今日にする」と±1か月ボタンしかなく、数か月単位の入力ミス訂正が手間だったため、日付そのものをその場で書き換えられるようにする。未来日は保存しない）
  const [editBuyId, setEditBuyId] = useState<number | null>(null);
  const [editBuyVal, setEditBuyVal] = useState("");
  const saveBuy = () => {
    if (editBuyId === null) return;
    if (addMonths(editBuyVal, 0) && editBuyVal <= todayStr()) setItems((p) => p.map((x) => (x.id === editBuyId ? { ...x, buyDate: editBuyVal } : x)));
    setEditBuyId(null);
    setEditBuyVal("");
  };
  const [editMonthsId, setEditMonthsId] = useState<number | null>(null);
  const [editMonthsVal, setEditMonthsVal] = useState("");
  const saveMonths = () => {
    if (editMonthsId === null) return;
    const v = parseInt(editMonthsVal, 10);
    if (Number.isFinite(v) && v >= 0) setItems((p) => p.map((x) => (x.id === editMonthsId ? { ...x, months: v } : x)));
    setEditMonthsId(null);
    setEditMonthsVal("");
  };
  // 追加フォームの下書き保存（入力途中でアプリを閉じても、製品名・購入日・保証期間・購入店・メモが端末に残り、次に開いた時に続きから入力できる）
  const [name, setName] = useLocal<string>("webos.warrantylog.draftName.v1", "");
  const [buyDate, setBuyDate] = useLocal<string>("webos.warrantylog.draftBuyDate.v1", todayStr());
  const [months, setMonths] = useLocal<string>("webos.warrantylog.draftMonths.v1", "12");
  const [store, setStore] = useLocal<string>("webos.warrantylog.draftStore.v1", "");
  const [memo, setMemo] = useLocal<string>("webos.warrantylog.draftMemo.v1", "");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useLocal<"expiry" | "expiryFar" | "buy" | "buyOld" | "name" | "months" | "monthsAsc" | "store">("webos.warrantylog.sort.v1", "expiry");
  const [status, setStatus] = useLocal<"all" | "soon" | "expired" | "valid" | "week">("webos.warrantylog.status.v1", "all");
  const [storeFilter, setStoreFilter] = useLocal<string>("webos.warrantylog.storeFilter.v1", "");
  // 保証終了月フィルター（月別の保証終了件数のチップをタップすると、その月に保証が終わる製品だけに表示を絞る。件数の集計表示しかなかった月別一覧から、その月の中身へそのまま辿れるようにする）
  const [expiryMonthFilter, setExpiryMonthFilter] = useState("");
  // ハイライト行（次の期限・最も遠い期限・最長／最短・購入が最新／最古・期限切れ最長／最近など）から製品へジャンプする時は、検索・ステータス・購入店に加えて保証終了月フィルターも解除する（月フィルターだけ残っていると、ジャンプ先の製品がその月に当てはまらず一覧に出てこないため）
  const jumpToItem = (nm: string) => { setQuery(nm); setStatus("all"); setStoreFilter(""); setExpiryMonthFilter(""); };
  const today = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }, []);
  // 購入日プリセット用：nか月前の日付文字列（月末日は対象月の末日に丸める）
  const monthsAgoStr = (n: number): string => {
    const d = new Date();
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() - n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  // 購入日を n か月ずらした日付文字列（月末日は対象月の末日に丸める。未来日になる場合は null）
  const buyShiftStr = (dateStr: string, deltaMonths: number): string | null => {
    const mm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!mm) return null;
    const day = Number(mm[3]);
    const d = new Date(Number(mm[1]), Number(mm[2]) - 1, 1);
    d.setMonth(d.getMonth() + deltaMonths);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return s > todayStr() ? null : s;
  };
  // 登録済み製品の購入日を1か月単位で前後させる（購入月の入力ミス訂正用。「購入日を今日にする」↻とは別に、任意の月からでもずらせる。保証終了日・残り日数は自動で再計算される）
  const shiftBuyDate = (item: WarrantyItem, deltaMonths: number) => {
    const s = buyShiftStr(item.buyDate, deltaMonths);
    if (!s || s === item.buyDate) return;
    setItems((p) => p.map((x) => (x.id === item.id ? { ...x, buyDate: s } : x)));
  };
  const enriched = useMemo(() => items.map((it) => {
    const exp = addMonths(it.buyDate, it.months);
    const remain = exp ? Math.round((exp.getTime() - today.getTime()) / 86400000) : null;
    return { ...it, exp, remain };
  }), [items, today]);
  // 購入店フィルター（計算・件数には影響せず表示だけを絞る。店が無くなったら全店表示に戻す）
  const stores = useMemo(() => [...new Set(items.map((it) => it.store).filter(Boolean))], [items]);
  // 過去の製品名を頻度順に並べた履歴チップ用（タップで製品名欄に入る）
  const nameHistory = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) map.set(it.name, (map.get(it.name) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([nm]) => nm);
  }, [items]);
  // 過去のメモを頻度順に並べた履歴チップ用（タップでメモ欄に入る。製品名・購入店の履歴とは別に、型番や窓口などの定型メモを再利用できる）
  const memoHistory = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) { const mm = it.memo.trim(); if (mm) map.set(mm, (map.get(mm) ?? 0) + 1); }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([mm]) => mm);
  }, [items]);
  const effStoreFilter = stores.includes(storeFilter) ? storeFilter : "";
  // 購入店名の一括変更（その店の全製品の購入店を付け替える。購入店フィルター・追加フォームの下書きで選択中の店名も追随させる。既にある別店舗への統合はしない＝割り勘のメンバー名変更・スクリーンタイムの用途名変更と同仕様）
  const renameStore = () => {
    const name = renameStoreVal.trim();
    if (!renameStoreFrom || !stores.includes(renameStoreFrom)) { setRenameStoreFrom(""); setRenameStoreVal(""); return; }
    if (!name || (name !== renameStoreFrom && stores.includes(name))) return;
    const from = renameStoreFrom;
    if (name !== from) {
      setItems((p) => p.map((x) => (x.store === from ? { ...x, store: name } : x)));
      if (storeFilter === from) setStoreFilter(name);
      if (store === from) setStore(name);
    }
    setRenameStoreFrom("");
    setRenameStoreVal("");
  };
  // 購入店別サマリー（店ごとの件数・期限切れ・間近の件数）のテキストコピー用。購入店フィルターのチップ件数とは別に、店ごとの要注意の偏りをまとめて共有できる
  const storeSummaryText = [...stores]
    .sort((a, b) => items.filter((it) => it.store === b).length - items.filter((it) => it.store === a).length)
    .map((s) => {
      const list = enriched.filter((it) => it.store === s);
      const expC = list.filter((it) => it.remain !== null && it.remain < 0).length;
      const soonC = list.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30).length;
      return `${s}：${list.length}${t("件")}（${t("期限切れ")} ${expC}${t("件")} ／ ${t("間近（30日以内）")} ${soonC}${t("件")}）`;
    })
    .join("\n");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = enriched.filter((it) => {
      if (status === "soon" && !(it.remain !== null && it.remain >= 0 && it.remain <= 30)) return false;
      if (status === "week" && !(it.remain !== null && it.remain >= 0 && it.remain <= 7)) return false;
      if (status === "expired" && !(it.remain !== null && it.remain < 0)) return false;
      if (status === "valid" && !(it.remain !== null && it.remain > 30)) return false;
      if (effStoreFilter && it.store !== effStoreFilter) return false;
      if (expiryMonthFilter && (!it.exp || `${it.exp.getFullYear()}-${String(it.exp.getMonth() + 1).padStart(2, "0")}` !== expiryMonthFilter)) return false;
      return !q || it.name.toLowerCase().includes(q) || it.store.toLowerCase().includes(q) || it.memo.toLowerCase().includes(q);
    });
    let sorted: typeof list;
    if (sort === "expiry") sorted = [...list].sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity));
    else if (sort === "expiryFar") sorted = [...list].sort((a, b) => (b.remain ?? -Infinity) - (a.remain ?? -Infinity));
    else if (sort === "months") sorted = [...list].sort((a, b) => b.months - a.months || (a.remain ?? Infinity) - (b.remain ?? Infinity));
    else if (sort === "monthsAsc") sorted = [...list].sort((a, b) => a.months - b.months || (a.remain ?? Infinity) - (b.remain ?? Infinity));
    else if (sort === "store") sorted = [...list].sort((a, b) => a.store.localeCompare(b.store, "ja") || (a.remain ?? Infinity) - (b.remain ?? Infinity));
    else if (sort === "buy") sorted = [...list].sort((a, b) => b.buyDate.localeCompare(a.buyDate));
    else if (sort === "buyOld") sorted = [...list].sort((a, b) => a.buyDate.localeCompare(b.buyDate));
    else sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, "ja"));
    // ピン留めした製品は、どの並び順でもその順序を保ったまま先頭に固定する（大事な製品を期限順・名前順に埋もれさせないため。並び順そのものは変えない安定分割）
    return [...sorted.filter((it) => it.pinned), ...sorted.filter((it) => !it.pinned)];
  }, [enriched, query, sort, status, effStoreFilter, expiryMonthFilter]);
  const expiredCount = enriched.filter((it) => it.remain !== null && it.remain < 0).length;
  const soonCount = enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30).length;
  // 残り7日以内の件数（間近30日の中でも特に対応が急がれる分を切り分けるためのフィルター用）
  const weekCount = enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 7).length;
  const validCount = enriched.filter((it) => it.remain !== null && it.remain > 30).length;
  const add = () => {
    const mo = parseInt(months, 10);
    if (!name.trim() || !addMonths(buyDate, 0) || !Number.isFinite(mo) || mo < 0) return;
    setItems((p) => [...p, { id: Date.now(), name: name.trim(), buyDate, months: mo, store: store.trim(), memo: memo.trim() }]);
    setName("");
    setStore("");
    setMemo("");
  };
  // 一括+12か月延長（期限切れ／間近／表示中）の取り消し用控え。単品の±12は行ごとに直せるが、一括延長は対象全件を手作業で戻すしかなかったため、延長前の全件スナップショットを控えて一括で戻せるようにする（削除の取り消しとは別の控え）
  const [extendBackup, setExtendBackup] = useState<{ items: WarrantyItem[]; count: number } | null>(null);
  const extendByIds = (ids: Set<number>) => {
    if (ids.size === 0) return;
    setExtendBackup({ items, count: ids.size });
    setItems((p) => p.map((x) => (ids.has(x.id) ? { ...x, months: x.months + 12 } : x)));
  };
  const undoExtend = () => {
    if (!extendBackup) return;
    setItems(extendBackup.items);
    setExtendBackup(null);
  };
  const csv = [
    "name,buyDate,months,expiry,remainingDays,store,memo",
    ...enriched.map((it) => [it.name, it.buyDate, it.months, it.exp ? fmtD(it.exp) : "", it.remain ?? "", it.store, it.memo].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")),
  ].join("\n");
  // 要注意リスト（期限切れ＋間近30日以内だけを残り日数が少ない順に並べたテキストコピー用。全件CSVとは別）
  const attentionText = enriched
    .filter((it) => it.remain !== null && it.remain <= 30)
    .sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity))
    .map((it) => `${it.name}：${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${it.remain !== null && it.remain < 0 ? `${t("期限切れ")} ${-it.remain}${t("日経過")}` : `${t("残り")} ${it.remain}${t("日")}`}）`)
    .join("\n");
  // 期限切れだけのリスト（期限切れ製品だけを経過日数が多い順に並べたテキストコピー用。要注意リストは間近も含むため、処分・買い替え検討用に期限切れだけを切り出せる）
  const expiredText = enriched
    .filter((it) => it.remain !== null && it.remain < 0)
    .sort((a, b) => (a.remain ?? 0) - (b.remain ?? 0))
    .map((it) => `${it.name}：${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${t("期限切れ")} ${it.remain !== null ? -it.remain : 0}${t("日経過")}）`)
    .join("\n");
  // 間近だけのリスト（残り0〜30日だけを期限が近い順に並べたテキストコピー用。要注意リストは期限切れも含むため、まだ切れていない間近分だけを買い替え準備用に切り出せる）
  const soonText = enriched
    .filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30)
    .sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity))
    .map((it) => `${it.name}：${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${t("残り")} ${it.remain}${t("日")}）`)
    .join("\n");
  // 有効な製品リスト（残り31日以上だけを期限が近い順に並べたテキストコピー用。要注意リスト・全件CSVとは別に、まだ余裕がある製品だけを共有できる）
  const validText = enriched
    .filter((it) => it.remain !== null && it.remain > 30)
    .sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity))
    .map((it) => `${it.name}：${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${t("残り")} ${it.remain}${t("日")}）`)
    .join("\n");
  // 絞り込みで今表示されている製品だけのテキストコピー用（全件CSV・要注意・有効リストとは別に、検索／ステータス／購入店で見えている分だけを共有できる）
  const shownText = shown
    .map((it) => `${it.name}：${t("購入")} ${it.buyDate.replaceAll("-", "/")} ／ ${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${it.remain === null ? "—" : it.remain < 0 ? `${t("期限切れ")} ${-it.remain}${t("日経過")}` : `${t("残り")} ${it.remain}${t("日")}`}）${it.store ? ` ／ ${it.store}` : ""}`)
    .join("\n");
  // 絞り込みで今表示されている製品だけのCSV（全件CSVとは別に、検索／ステータス／購入店で絞った分だけを表計算へ渡せる。表示中テキストコピーは文章形式のため、列形式で欲しい場合用）
  const shownCsv = [
    "name,buyDate,months,expiry,remainingDays,store,memo",
    ...shown.map((it) => [it.name, it.buyDate, it.months, it.exp ? fmtD(it.exp) : "", it.remain ?? "", it.store, it.memo].map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")),
  ].join("\n");
  // 次の期限（まだ切れていない製品の中で保証終了が最も近い1件）。一覧を並べ替えなくても最優先の1件がすぐ分かるようにする
  const nextExpiry = enriched
    .filter((it) => it.remain !== null && it.remain >= 0)
    .sort((a, b) => (a.remain ?? Infinity) - (b.remain ?? Infinity))[0] ?? null;
  const nextExpiryText = nextExpiry ? `${nextExpiry.name}：${t("保証終了")} ${nextExpiry.exp ? fmtD(nextExpiry.exp) : "—"}（${t("残り")} ${nextExpiry.remain}${t("日")}）` : "";
  // 最も遠い期限（まだ切れていない製品の中で保証終了が最も遠い1件）。「次の期限」が最優先の1件を示すのに対し、こちらは最も余裕がある1件を示す
  const farthestExpiry = enriched
    .filter((it) => it.remain !== null && it.remain >= 0)
    .sort((a, b) => (b.remain ?? -Infinity) - (a.remain ?? -Infinity))[0] ?? null;
  const farthestExpiryText = farthestExpiry ? `${farthestExpiry.name}：${t("保証終了")} ${farthestExpiry.exp ? fmtD(farthestExpiry.exp) : "—"}（${t("残り")} ${farthestExpiry.remain}${t("日")}）` : "";
  // 平均の保証期間と、まだ切れていない製品の平均残り日数。件数・期限切れ件数だけでは全体の長さや余裕の目安が読めないため平均も示す
  const avgMonths = items.length > 0 ? Math.round((items.reduce((s, it) => s + it.months, 0) / items.length) * 10) / 10 : 0;
  const validRemains = enriched.filter((it) => it.remain !== null && it.remain >= 0).map((it) => it.remain as number);
  const avgRemain = validRemains.length > 0 ? Math.round(validRemains.reduce((s, r) => s + r, 0) / validRemains.length) : null;
  const avgWarrantyText = `${t("平均の保証期間")}：${avgMonths}${t("か月")}${avgRemain !== null ? ` ／ ${t("平均の残り日数")}：${avgRemain}${t("日")}` : ""}`;
  // 保証内の割合（まだ切れていない製品の割合）。期限切れ・間近の件数だけでは全体のうちどれだけがまだ有効か一目で読めないため、割合とバーでも示す（割り勘の精算進捗バーと同型）
  const inWarrantyCount = enriched.filter((it) => it.remain !== null && it.remain >= 0).length;
  const inWarrantyPct = items.length > 0 ? Math.round((inWarrantyCount / items.length) * 100) : 0;
  // 月別の保証終了件数（今月から5か月先まで）。次の期限・平均だけでは「どの月に何件切れるか」の偏りが読めないため、月ごとに先読みできるようにする
  const expiryMonths = useMemo(() => {
    const buckets: { key: string; label: string; count: number }[] = [];
    for (let ix = 0; ix < 6; ix++) {
      const d = new Date(today.getFullYear(), today.getMonth() + ix, 1);
      buckets.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: `${d.getFullYear()}/${d.getMonth() + 1}`, count: 0 });
    }
    for (const it of enriched) {
      const exp = it.exp;
      if (!exp) continue;
      const b = buckets.find((x) => x.key === `${exp.getFullYear()}-${String(exp.getMonth() + 1).padStart(2, "0")}`);
      if (b) b.count += 1;
    }
    return buckets;
  }, [enriched, today]);
  const expiryMonthText = expiryMonths.filter((b) => b.count > 0).map((b) => `${b.label}：${b.count}${t("件")}`).join("\n");
  // 月別の保証終了件数のCSV（月・件数）。月別一覧はテキストコピーしか無く、全件CSV・表示中CSVとは別に、月ごとの終了件数そのものを列形式で表計算へ渡す手段は無かったため、月別集計もCSVで残せるようにする
  const expiryMonthCsv = [
    "month,count",
    ...expiryMonths.filter((b) => b.count > 0).map((b) => [b.label, b.count].join(",")),
  ].join("\n");
  // 保証期間が最長の製品（か月数が最大の1件）。平均の保証期間とは別に、最長の1件がすぐ分かり、タップでその製品名に絞り込める
  const longestWarranty = enriched.length > 0 ? enriched.reduce((mx, it) => (it.months > mx.months ? it : mx), enriched[0]) : null;
  const longestWarrantyText = longestWarranty ? `${longestWarranty.name}：${t("保証期間（か月）")}：${longestWarranty.months} ／ ${t("保証終了")} ${longestWarranty.exp ? fmtD(longestWarranty.exp) : "—"}（${longestWarranty.remain === null ? "—" : longestWarranty.remain < 0 ? `${t("期限切れ")} ${-longestWarranty.remain}${t("日経過")}` : `${t("残り")} ${longestWarranty.remain}${t("日")}`}）` : "";
  // 保証期間が最短の製品（か月数が最小の1件）。最長の製品とは別に、保証が一番短い＝切れやすい1件がすぐ分かり、タップでその製品名に絞り込める
  const shortestWarranty = enriched.length > 0 ? enriched.reduce((mn, it) => (it.months < mn.months ? it : mn), enriched[0]) : null;
  const shortestWarrantyText = shortestWarranty ? `${shortestWarranty.name}：${t("保証期間（か月）")}：${shortestWarranty.months} ／ ${t("保証終了")} ${shortestWarranty.exp ? fmtD(shortestWarranty.exp) : "—"}（${shortestWarranty.remain === null ? "—" : shortestWarranty.remain < 0 ? `${t("期限切れ")} ${-shortestWarranty.remain}${t("日経過")}` : `${t("残り")} ${shortestWarranty.remain}${t("日")}`}）` : "";
  // 最も新しく購入した製品（購入日が最大の1件）。保証期間の最長／最短とは別に、直近で買った1件がすぐ分かり、タップでその製品名に絞り込める
  const newestPurchase = enriched.length > 0 ? enriched.reduce((mx, it) => (it.buyDate > mx.buyDate ? it : mx), enriched[0]) : null;
  const newestPurchaseText = newestPurchase ? `${newestPurchase.name}：${t("購入")} ${newestPurchase.buyDate.replaceAll("-", "/")} ／ ${t("保証終了")} ${newestPurchase.exp ? fmtD(newestPurchase.exp) : "—"}（${newestPurchase.remain === null ? "—" : newestPurchase.remain < 0 ? `${t("期限切れ")} ${-newestPurchase.remain}${t("日経過")}` : `${t("残り")} ${newestPurchase.remain}${t("日")}`}）` : "";
  // 最も長く期限切れしている製品（期限切れの中で経過日数が最大の1件）。次の期限・最も遠い期限とは別に、処分・買い替えを最優先すべき1件がすぐ分かり、タップでその製品名に絞り込める
  const longestExpired = enriched.filter((it) => it.remain !== null && it.remain < 0).reduce<typeof enriched[number] | null>((mn, it) => (mn === null || (it.remain as number) < (mn.remain as number) ? it : mn), null);
  const longestExpiredText = longestExpired ? `${longestExpired.name}：${t("保証終了")} ${longestExpired.exp ? fmtD(longestExpired.exp) : "—"}（${t("期限切れ")} ${longestExpired.remain !== null ? -longestExpired.remain : 0}${t("日経過")}）` : "";
  // 最も最近期限切れした製品（期限切れの中で経過日数が最小の1件）。最も長く期限切れしている製品とは別に、切れたばかりで延長の余地を確認しやすい1件がすぐ分かり、タップでその製品名に絞り込める
  const recentExpired = enriched.filter((it) => it.remain !== null && it.remain < 0).reduce<typeof enriched[number] | null>((mx, it) => (mx === null || (it.remain as number) > (mx.remain as number) ? it : mx), null);
  const recentExpiredText = recentExpired ? `${recentExpired.name}：${t("保証終了")} ${recentExpired.exp ? fmtD(recentExpired.exp) : "—"}（${t("期限切れ")} ${recentExpired.remain !== null ? -recentExpired.remain : 0}${t("日経過")}）` : "";
  // 製品が最も多い購入店（店ごとの件数が最大の1店）。購入店別サマリーのコピーとは別に、最も買っている店とその要注意件数がすぐ分かり、タップでその店に絞り込める
  const topStoreName = stores.reduce<string | null>((mx, s) => (mx === null || items.filter((it) => it.store === s).length > items.filter((it) => it.store === mx).length ? s : mx), null);
  const topStoreList = topStoreName ? enriched.filter((it) => it.store === topStoreName) : [];
  const topStoreExpired = topStoreList.filter((it) => it.remain !== null && it.remain < 0).length;
  const topStoreSoon = topStoreList.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30).length;
  const topStoreText = topStoreName ? `${topStoreName}：${topStoreList.length}${t("件")}（${t("期限切れ")} ${topStoreExpired}${t("件")} ／ ${t("間近（30日以内）")} ${topStoreSoon}${t("件")}）` : "";
  // 最も古く購入した製品（購入日が最小の1件）。最も新しく購入した製品とは別に、長く使っている1件がすぐ分かり、タップでその製品名に絞り込める
  const oldestPurchase = enriched.length > 0 ? enriched.reduce((mn, it) => (it.buyDate < mn.buyDate ? it : mn), enriched[0]) : null;
  const oldestPurchaseText = oldestPurchase ? `${oldestPurchase.name}：${t("購入")} ${oldestPurchase.buyDate.replaceAll("-", "/")} ／ ${t("保証終了")} ${oldestPurchase.exp ? fmtD(oldestPurchase.exp) : "—"}（${oldestPurchase.remain === null ? "—" : oldestPurchase.remain < 0 ? `${t("期限切れ")} ${-oldestPurchase.remain}${t("日経過")}` : `${t("残り")} ${oldestPurchase.remain}${t("日")}`}）` : "";
  return (
    <div className={ROOT}>
      <Head icon="shield" title={t("保証書管理")} sub={t("購入日と保証期間から残り日数を自動判定")} acc="amber" />
      <p className="text-xs text-slate-400">{t("製品名・購入日・保証期間を登録すると、保証の終了日と残り日数を計算し、期限切れと間近（30日以内）を知らせます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("登録製品")} v={`${items.length}${t("件")}`} acc="amber" />
        <Kpi k={t("間近（30日以内）")} v={`${soonCount}${t("件")}`} acc="amber" />
        <Kpi k={t("期限切れ")} v={`${expiredCount}${t("件")}`} acc="amber" />
      </div>
      {items.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{t("保証内")}：<b className="font-mono text-slate-200">{inWarrantyCount}/{items.length}{t("件")}</b></span>
            <span className="font-mono">{inWarrantyPct}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-700/70" role="img" aria-label={`${t("保証内")} ${inWarrantyPct}%`}>
            <div className="h-full rounded-full bg-amber-400" style={{ width: `${inWarrantyPct}%` }} />
          </div>
        </div>
      )}
      {deletedBackup && deletedBackup.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{deletedBackup.length}{t("件")}を削除しました</span>
          <button className={BTN2} onClick={undoDelete}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button className={BTN2} aria-label="✕" onClick={() => setDeletedBackup(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {extendBackup && extendBackup.count > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{extendBackup.count}{t("件")}を延長しました</span>
          <button className={BTN2} onClick={undoExtend}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button className={BTN2} aria-label="✕" onClick={() => setExtendBackup(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {nextExpiry && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("次の期限")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${nextExpiry.name}：${t("保証終了")} ${nextExpiry.exp ? fmtD(nextExpiry.exp) : "—"}`} onClick={() => jumpToItem(nextExpiry.name)}>{nextExpiry.name}</button>
            {" ／ "}{t("保証終了")} {nextExpiry.exp ? fmtD(nextExpiry.exp) : "—"}（{t("残り")} {nextExpiry.remain}{t("日")}）
          </span>
          <span className="ml-auto"><CopyBtn text={nextExpiryText} label={t("コピー")} /></span>
        </div>
      )}
      {farthestExpiry && (!nextExpiry || farthestExpiry.id !== nextExpiry.id) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最も遠い期限")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${farthestExpiry.name}：${t("保証終了")} ${farthestExpiry.exp ? fmtD(farthestExpiry.exp) : "—"}`} onClick={() => jumpToItem(farthestExpiry.name)}>{farthestExpiry.name}</button>
            {" ／ "}{t("保証終了")} {farthestExpiry.exp ? fmtD(farthestExpiry.exp) : "—"}（{t("残り")} {farthestExpiry.remain}{t("日")}）
          </span>
          <span className="ml-auto"><CopyBtn text={farthestExpiryText} label={t("コピー")} /></span>
        </div>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("平均の保証期間")}：<b className="font-mono text-slate-200">{avgMonths}{t("か月")}</b>{avgRemain !== null && <>{" ／ "}{t("平均の残り日数")}：<b className="font-mono text-slate-200">{avgRemain}{t("日")}</b></>}</span>
          <span className="ml-auto"><CopyBtn text={avgWarrantyText} label={t("コピー")} /></span>
        </div>
      )}
      {expiryMonthText && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("保証終了")}：
            {expiryMonths.filter((b) => b.count > 0).map((b, ix) => (
              <span key={b.key}>{ix > 0 ? " ／ " : ""}<button className={`font-semibold underline decoration-dotted underline-offset-2 ${expiryMonthFilter === b.key ? "text-amber-300" : "text-slate-200"} rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20`} aria-pressed={expiryMonthFilter === b.key} aria-label={`${b.label}：${b.count}${t("件")}`} title={b.label} onClick={() => setExpiryMonthFilter((v) => (v === b.key ? "" : b.key))}>{b.label}</button>：<b className="font-mono text-slate-200">{b.count}{t("件")}</b></span>
            ))}
          </span>
          <span className="ml-auto"><CopyBtn text={expiryMonthText} label={t("コピー")} /></span>
          <span><DownloadBtn text={expiryMonthCsv} filename="warranty-expiry-months.csv" label={t("ダウンロード")} /></span>
        </div>
      )}
      {longestWarranty && items.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("保証期間が最長の製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${longestWarranty.name}：${t("保証期間（か月）")}：${longestWarranty.months}`} onClick={() => jumpToItem(longestWarranty.name)}>{longestWarranty.name}</button>
            {" ／ "}{t("保証期間（か月）")}：<b className="font-mono text-slate-200">{longestWarranty.months}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={longestWarrantyText} label={t("コピー")} /></span>
        </div>
      )}
      {shortestWarranty && longestWarranty && items.length > 1 && shortestWarranty.id !== longestWarranty.id && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("保証期間が最短の製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${shortestWarranty.name}：${t("保証期間（か月）")}：${shortestWarranty.months}`} onClick={() => jumpToItem(shortestWarranty.name)}>{shortestWarranty.name}</button>
            {" ／ "}{t("保証期間（か月）")}：<b className="font-mono text-slate-200">{shortestWarranty.months}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={shortestWarrantyText} label={t("コピー")} /></span>
        </div>
      )}
      {newestPurchase && items.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最も新しく購入した製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${newestPurchase.name}：${t("購入")} ${newestPurchase.buyDate.replaceAll("-", "/")}`} onClick={() => jumpToItem(newestPurchase.name)}>{newestPurchase.name}</button>
            {" ／ "}{t("購入")} <b className="font-mono text-slate-200">{newestPurchase.buyDate.replaceAll("-", "/")}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={newestPurchaseText} label={t("コピー")} /></span>
        </div>
      )}
      {longestExpired && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最も長く期限切れしている製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${longestExpired.name}：${t("保証終了")} ${longestExpired.exp ? fmtD(longestExpired.exp) : "—"}`} onClick={() => jumpToItem(longestExpired.name)}>{longestExpired.name}</button>
            {" ／ "}{t("保証終了")} {longestExpired.exp ? fmtD(longestExpired.exp) : "—"}（{t("期限切れ")} {longestExpired.remain !== null ? -longestExpired.remain : 0}{t("日経過")}）
          </span>
          <span className="ml-auto"><CopyBtn text={longestExpiredText} label={t("コピー")} /></span>
        </div>
      )}
      {recentExpired && longestExpired && recentExpired.id !== longestExpired.id && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最も最近期限切れした製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${recentExpired.name}：${t("保証終了")} ${recentExpired.exp ? fmtD(recentExpired.exp) : "—"}`} onClick={() => jumpToItem(recentExpired.name)}>{recentExpired.name}</button>
            {" ／ "}{t("保証終了")} {recentExpired.exp ? fmtD(recentExpired.exp) : "—"}（{t("期限切れ")} {recentExpired.remain !== null ? -recentExpired.remain : 0}{t("日経過")}）
          </span>
          <span className="ml-auto"><CopyBtn text={recentExpiredText} label={t("コピー")} /></span>
        </div>
      )}
      {oldestPurchase && newestPurchase && items.length > 1 && oldestPurchase.id !== newestPurchase.id && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("最も古く購入した製品")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${oldestPurchase.name}：${t("購入")} ${oldestPurchase.buyDate.replaceAll("-", "/")}`} onClick={() => jumpToItem(oldestPurchase.name)}>{oldestPurchase.name}</button>
            {" ／ "}{t("購入")} <b className="font-mono text-slate-200">{oldestPurchase.buyDate.replaceAll("-", "/")}</b>
          </span>
          <span className="ml-auto"><CopyBtn text={oldestPurchaseText} label={t("コピー")} /></span>
        </div>
      )}
      {topStoreName && stores.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{t("製品が最も多い購入店")}：
            <button className="font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${topStoreName}：${topStoreList.length}${t("件")}`} onClick={() => { setQuery(""); setStatus("all"); setStoreFilter(topStoreName); setExpiryMonthFilter(""); }}>{topStoreName}</button>
            {" ／ "}<b className="font-mono text-slate-200">{topStoreList.length}{t("件")}</b>（{t("期限切れ")} {topStoreExpired}{t("件")} ／ {t("間近（30日以内）")} {topStoreSoon}{t("件")}）
          </span>
          <span className="ml-auto"><CopyBtn text={topStoreText} label={t("コピー")} /></span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input className={`${IN} min-w-32 flex-1`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("製品名・購入店・メモで検索")} />
        <label className={LBL}>{t("並び順")}
          <select className={`${IN} w-36`} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="expiry">{t("期限が近い順")}</option>
            <option value="expiryFar">{t("期限が遠い順")}</option>
            <option value="months">{t("保証期間が長い順")}</option>
            <option value="monthsAsc">{t("保証期間が短い順")}</option>
            <option value="buy">{t("購入日が新しい順")}</option>
            <option value="buyOld">{t("購入日が古い順")}</option>
            <option value="name">{t("名前順")}</option>
            <option value="store">{t("購入店")}</option>
          </select>
        </label>
        {items.length > 0 && <span className="self-end"><CopyBtn text={csv} label={t("CSVでコピー")} /></span>}
        {items.length > 0 && <span className="self-end"><DownloadBtn text={csv} filename="warranty-items.csv" label={t("ダウンロード")} /></span>}
        {attentionText && <span className="self-end"><CopyBtn text={attentionText} label={t("要注意をコピー")} /></span>}
        {soonText && <span className="self-end"><CopyBtn text={soonText} label={`${t("間近（30日以内）")}をコピー`} /></span>}
        {validText && <span className="self-end"><CopyBtn text={validText} label={`${t("有効")}をコピー`} /></span>}
        {expiredText && <span className="self-end"><CopyBtn text={expiredText} label={`${t("期限切れ")}をコピー`} /></span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={status === "all" ? BTN : BTN2} onClick={() => setStatus("all")}>{t("すべて")} ({items.length})</button>
        <button className={status === "valid" ? BTN : BTN2} aria-pressed={status === "valid"} onClick={() => setStatus("valid")}>{t("有効")} ({validCount})</button>
        <button className={status === "soon" ? BTN : BTN2} onClick={() => setStatus("soon")}>{t("間近（30日以内）")} ({soonCount})</button>
        {weekCount > 0 && <button className={status === "week" ? BTN : BTN2} aria-pressed={status === "week"} onClick={() => setStatus("week")}>{t("残り")}7{t("日")} ({weekCount})</button>}
        <button className={status === "expired" ? BTN : BTN2} onClick={() => setStatus("expired")}>{t("期限切れ")} ({expiredCount})</button>
        {expiredCount > 0 && (
          <DangerBtn ariaLabel={`${t("期限切れ")}を削除`} label={`✕ ${t("期限切れ")} (${expiredCount})`} onAction={() => { const ids = new Set(enriched.filter((it) => it.remain !== null && it.remain < 0).map((it) => it.id)); setDeletedBackup(items.filter((x) => ids.has(x.id))); setItems((p) => p.filter((x) => !ids.has(x.id))); }} />
        )}
        {expiredCount > 0 && (
          <button className={BTN2} aria-label={`${t("期限切れ")}：${t("保証期間（か月）")} +12`} title={`${t("保証期間（か月）")} +12`} onClick={() => extendByIds(new Set(enriched.filter((it) => it.remain !== null && it.remain < 0).map((it) => it.id)))}><LucideGlyph name="rotate-cw" size={13} /> {t("期限切れ")} +12{t("か月")} ({expiredCount})</button>
        )}
        {soonCount > 0 && (
          <button className={BTN2} aria-label={`${t("間近（30日以内）")}：${t("保証期間（か月）")} +12`} title={`${t("保証期間（か月）")} +12`} onClick={() => extendByIds(new Set(enriched.filter((it) => it.remain !== null && it.remain >= 0 && it.remain <= 30).map((it) => it.id)))}><LucideGlyph name="rotate-cw" size={13} /> {t("間近（30日以内）")} +12{t("か月")} ({soonCount})</button>
        )}
        {items.length > 1 && (
          <span className="ml-auto"><DangerBtn ariaLabel={`${t("登録製品")}：${t("すべて")}を削除`} label={`✕ ${t("すべて")} (${items.length}${t("件")})`} onAction={() => { setDeletedBackup(items); setItems([]); }} /></span>
        )}
      </div>
      {stores.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-400">{t("購入店")}:</span>
          <button className={effStoreFilter === "" ? BTN : BTN2} aria-pressed={effStoreFilter === ""} onClick={() => setStoreFilter("")}>{t("すべて")} ({items.length})</button>
          {stores.map((s) => (
            <span key={s} className="inline-flex items-center gap-1">
              <button className={effStoreFilter === s ? BTN : BTN2} aria-pressed={effStoreFilter === s} onClick={() => setStoreFilter(s)}>{s} ({items.filter((it) => it.store === s).length})</button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${s}の名前を変更`} title={t("購入店")} onClick={() => { setRenameStoreFrom(s); setRenameStoreVal(s); }}><LucideGlyph name="pencil" size={13} /></button>
            </span>
          ))}
          {stores.length > 1 && <span className="ml-auto"><CopyBtn text={storeSummaryText} label={`${t("購入店")}をコピー`} /></span>}
        </div>
      )}
      {renameStoreFrom && stores.includes(renameStoreFrom) && (
        <div className="flex flex-wrap gap-2">
          <input autoFocus className={`${IN} min-w-32 flex-1`} value={renameStoreVal} onChange={(e) => setRenameStoreVal(e.target.value)} placeholder={t("購入店")} onKeyDown={(e) => { if (e.key === "Enter") renameStore(); if (e.key === "Escape") { setRenameStoreFrom(""); setRenameStoreVal(""); } }} />
          <button className={BTN} onClick={renameStore}>{t("保存")}</button>
          <button className={BTN2} onClick={() => { setRenameStoreFrom(""); setRenameStoreVal(""); }}>{t("キャンセル")}</button>
        </div>
      )}
      {(query.trim() || status !== "all" || effStoreFilter || expiryMonthFilter) && items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{shown.length}{t("件")} / {items.length}{t("件")}</span>
          <button className={BTN2} onClick={() => { setQuery(""); setStatus("all"); setStoreFilter(""); setExpiryMonthFilter(""); }}><LucideGlyph name="x" size={13} /> {t("フィルターをクリア")}</button>
          {shown.length > 0 && <CopyBtn text={shownText} label={t("表示中をコピー")} />}
          {shown.length > 0 && <DownloadBtn text={shownCsv} filename="warranty-items-filtered.csv" label={t("ダウンロード")} />}
          {shown.length > 0 && (
            <button className={BTN2} aria-label={`${t("表示中")}：${t("保証期間（か月）")} +12`} title={`${t("保証期間（か月）")} +12`} onClick={() => extendByIds(new Set(shown.map((it) => it.id)))}><LucideGlyph name="rotate-cw" size={13} /> {t("表示中")} +12{t("か月")} ({shown.length}{t("件")})</button>
          )}
          {/* 表示中（絞り込み済み）の製品だけの一括削除。全件削除・期限切れ一括削除とは別に、検索／ステータス／購入店で見えている分だけをまとめて消せる。削除の控えに残すため「元に戻す」で復元できる */}
          {shown.length > 0 && shown.length < items.length && (
            <DangerBtn ariaLabel={`${t("表示中")}：${t("登録製品")}を削除`} label={`✕ ${t("表示中")} (${shown.length}${t("件")})`} onAction={() => { const ids = new Set(shown.map((it) => it.id)); setDeletedBackup(items.filter((x) => ids.has(x.id))); setItems((p) => p.filter((x) => !ids.has(x.id))); }} />
          )}
        </div>
      )}
      <div className="flex flex-col gap-1">
        {shown.length === 0 && <p className="text-sm text-slate-400">{items.length === 0 ? t("まだ製品が登録されていません。") : t("見つかりませんでした")}</p>}
        {shown.map((it) => {
          const state = it.remain === null ? "" : it.remain < 0 ? "expired" : it.remain <= 30 ? "soon" : "ok";
          // 保証期間の経過率（購入日→保証終了日に対する今日の位置）
          const buyD = addMonths(it.buyDate, 0);
          // 購入から今日までの経過日数（保証期間の何日目かを行内でも読めるようにする）
          const elapsedDays = buyD ? Math.max(0, Math.round((today.getTime() - buyD.getTime()) / 86400000)) : null;
          const pct = buyD && it.exp && it.exp.getTime() > buyD.getTime()
            ? Math.min(100, Math.max(0, Math.round(((today.getTime() - buyD.getTime()) / (it.exp.getTime() - buyD.getTime())) * 100)))
            : it.remain !== null && it.remain < 0 ? 100 : null;
          // この製品の保証終了月キー（行の保証終了日タップで、その月に終わる製品だけへ絞るためのキー。月別チップと同じ形式）
          const expMonthKey = it.exp ? `${it.exp.getFullYear()}-${String(it.exp.getMonth() + 1).padStart(2, "0")}` : "";
          return (
            <div key={it.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2 ring-1 ${state === "expired" ? "bg-rose-500/10 ring-rose-500/50" : state === "soon" ? "bg-amber-500/10 ring-amber-500/50" : "bg-slate-800/60 ring-slate-700"}`}>
              <button type="button" className={`shrink-0 text-base ${it.pinned ? "" : "opacity-35 grayscale"} rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20`} aria-pressed={!!it.pinned} aria-label={`${it.name}：${t("ピン留め")}`} title={t("ピン留め")} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, pinned: !x.pinned } : x)))}><LucideGlyph name="map-pin" size={14} /></button>
              <span className="min-w-24 flex-1">{editNameId === it.id ? (<span className="inline-flex flex-wrap gap-1 align-middle"><input autoFocus className={`${IN} w-36`} value={editNameVal} onChange={(ev) => setEditNameVal(ev.target.value)} placeholder={t("製品名（例：冷蔵庫）")} onKeyDown={(ev) => { if (ev.key === "Enter") saveName(); if (ev.key === "Escape") { setEditNameId(null); setEditNameVal(""); } }} /><button className={BTN2} onClick={saveName}>{t("保存")}</button><button className={BTN2} onClick={() => { setEditNameId(null); setEditNameVal(""); }}>{t("キャンセル")}</button></span>) : it.name}
                <span className="block text-xs text-slate-400">{t("購入")} {it.buyDate.replaceAll("-", "/")} ／ {t("保証期間（か月）")}：{it.months}{elapsedDays !== null ? ` ／ ${elapsedDays}${t("日経過")}` : ""}{it.store ? <> ／ <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.store}：${t("購入店")}`} title={t("購入店")} onClick={() => setStoreFilter(it.store)}>{it.store}</button></> : ""}{it.memo ? ` ／ ${it.memo}` : ""}</span>
              </span>
              {/* 保証終了日タップでその製品の保証終了月フィルターへ絞り込む（月別の終了件数チップ経由でしか月フィルターに辿れず、行から直接その月の中身へ行けなかったため。検索・ステータス・購入店は解除して、この製品が必ず一覧に出る状態で月だけを掛ける） */}
              {it.exp ? (
                <button className={`text-sm underline decoration-dotted underline-offset-2 ${expiryMonthFilter === expMonthKey ? "font-semibold text-amber-300" : "text-slate-400"} rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20`} aria-pressed={expiryMonthFilter === expMonthKey} aria-label={`${it.name}：${t("保証終了")} ${fmtD(it.exp)}`} title={t("保証終了")} onClick={() => { setQuery(""); setStatus("all"); setStoreFilter(""); setExpiryMonthFilter(expMonthKey); }}>{t("保証終了")} {fmtD(it.exp)}</button>
              ) : (
                <span className="text-sm text-slate-400">{t("保証終了")} —</span>
              )}
              <span className={`font-mono text-sm font-semibold ${state === "expired" ? "text-rose-300" : state === "soon" ? "text-amber-300" : ""}`}>
                {/* 残り日数・経過日数が30日以上の時は「約◯か月」も併記する（365日のような大きい日数だけではあとどれくらい持つか規模感が読めないため、日数表示はそのままに月換算を添える。経過率バーや残り日数の計算自体は変えない） */}
                {it.remain === null ? "—" : it.remain < 0 ? `${t("期限切れ")}（${-it.remain}${t("日経過")}${-it.remain >= 30 ? `・約${Math.round(-it.remain / 30)}${t("か月")}` : ""}）` : `${t("残り")} ${it.remain}${t("日")}${it.remain >= 30 ? `（約${Math.round(it.remain / 30)}${t("か月")}）` : ""}`}
              </span>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${it.name}：${t("購入日")}→${todayStr().replaceAll("-", "/")}`} title={`${t("購入日")}：${todayStr().replaceAll("-", "/")}`} disabled={it.buyDate === todayStr()} style={it.buyDate === todayStr() ? { opacity: 0.4 } : undefined} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, buyDate: todayStr() } : x)))}><LucideGlyph name="rotate-cw" size={14} /></button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("購入日")}`} title={t("購入日")} onClick={() => { setEditBuyId(it.id); setEditBuyVal(it.buyDate); }}><LucideGlyph name="calendar-days" size={14} /></button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${it.name}：${t("購入日")} -1${t("か月")}`} title={`${t("購入日")} -1${t("か月")}`} disabled={!buyShiftStr(it.buyDate, -1)} style={!buyShiftStr(it.buyDate, -1) ? { opacity: 0.4 } : undefined} onClick={() => shiftBuyDate(it, -1)}>‹</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${it.name}：${t("購入日")} +1${t("か月")}`} title={`${t("購入日")} +1${t("か月")}`} disabled={!buyShiftStr(it.buyDate, 1)} style={!buyShiftStr(it.buyDate, 1) ? { opacity: 0.4 } : undefined} onClick={() => shiftBuyDate(it, 1)}>›</button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}の名前を変更`} title={t("製品名（例：冷蔵庫）")} onClick={() => { setEditNameId(it.id); setEditNameVal(it.name); }}><LucideGlyph name="pencil" size={13} /></button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("メモ")}`} title={t("メモ")} onClick={() => { setEditMemoId(it.id); setEditMemoVal(it.memo); }}><LucideGlyph name="pencil" size={13} /></button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("購入店")}`} title={t("購入店")} onClick={() => { setEditStoreId(it.id); setEditStoreVal(it.store); }}><LucideGlyph name="shopping-bag" size={14} /></button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("保証期間（か月）")}`} title={t("保証期間（か月）")} onClick={() => { setEditMonthsId(it.id); setEditMonthsVal(String(it.months)); }}><LucideGlyph name="hash" size={14} /></button>
              <span><CopyBtn text={`${it.name}：${t("購入")} ${it.buyDate.replaceAll("-", "/")} ／ ${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}（${it.remain === null ? "—" : it.remain < 0 ? `${t("期限切れ")} ${-it.remain}${t("日経過")}` : `${t("残り")} ${it.remain}${t("日")}`}）${it.store ? ` ／ ${it.store}` : ""}`} label={t("コピー")} /></span>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}を複製`} title={t("コピー")} onClick={() => setItems((p) => [...p, { id: Date.now() + Math.random(), name: it.name, buyDate: it.buyDate, months: it.months, store: it.store, memo: it.memo }])}><LucideGlyph name="copy" size={13} /></button>
              {/* 買い替え用の複製：通常の複製は購入日が古いままで、買い替えた新品を登録すると最初から期限切れになってしまうため、製品名・保証期間・購入店・メモは引き継ぎつつ購入日だけ今日にして複製する（保証終了日・残り日数は新しい購入日から自動で再計算される） */}
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}を複製（${t("購入日")}：${todayStr().replaceAll("-", "/")}）`} title={`${t("購入日")}：${todayStr().replaceAll("-", "/")}`} onClick={() => setItems((p) => [...p, { id: Date.now() + Math.random(), name: it.name, buyDate: todayStr(), months: it.months, store: it.store, memo: it.memo }])}>↻⧉</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${it.name}：${t("保証期間（か月）")} -1`} title={`${t("保証期間（か月）")} -1`} disabled={it.months === 0} style={it.months === 0 ? { opacity: 0.4 } : undefined} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, months: Math.max(0, x.months - 1) } : x)))}>-1</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("保証期間（か月）")} +1`} title={`${t("保証期間（か月）")} +1`} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, months: x.months + 1 } : x)))}>+1</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${it.name}：${t("保証期間（か月）")} -12`} title={`${t("保証期間（か月）")} -12`} disabled={it.months === 0} style={it.months === 0 ? { opacity: 0.4 } : undefined} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, months: Math.max(0, x.months - 12) } : x)))}>-12</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}：${t("保証期間（か月）")} +12`} title={`${t("保証期間（か月）")} +12`} onClick={() => setItems((p) => p.map((x) => (x.id === it.id ? { ...x, months: x.months + 12 } : x)))}>+12</button>
              <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${it.name}を削除`} onClick={() => { setDeletedBackup(items.filter((x) => x.id === it.id)); setItems((p) => p.filter((x) => x.id !== it.id)); }}><LucideGlyph name="x" size={13} /></button>
              {pct !== null && (
                <div className="flex w-full items-center gap-2" role="img" aria-label={`${t("保証終了")} ${it.exp ? fmtD(it.exp) : "—"}：${pct}%`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700/70">
                    <div className={`h-full rounded-full ${state === "expired" ? "bg-rose-400" : state === "soon" ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{pct}%</span>
                </div>
              )}
              {editMemoId === it.id && (
                <div className="flex w-full flex-wrap gap-2">
                  <input autoFocus className={`${IN} min-w-32 flex-1`} value={editMemoVal} onChange={(ev) => setEditMemoVal(ev.target.value)} placeholder={t("メモ")} onKeyDown={(ev) => { if (ev.key === "Enter") saveMemo(); if (ev.key === "Escape") { setEditMemoId(null); setEditMemoVal(""); } }} />
                  <button className={BTN} onClick={saveMemo}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditMemoId(null); setEditMemoVal(""); }}>{t("キャンセル")}</button>
                  {/* 既存のメモの再利用チップ（追加フォームと購入店の行内編集には履歴チップがあるが、メモの行内編集は自由入力だけで、型番や窓口などの定型メモを直す時に手打ちするしかなかったため、タップで編集欄へそのまま入れて保存できるようにする） */}
                  {memoHistory.length > 0 && (
                    <span className="flex w-full flex-wrap items-center gap-1">
                      <span className="text-xs text-slate-400">{t("メモ")}／{t("履歴")}:</span>
                      {memoHistory.map((mm) => (
                        <button key={mm} type="button" className={editMemoVal === mm ? BTN : BTN2} aria-pressed={editMemoVal === mm} onClick={() => setEditMemoVal(mm)}>{mm}</button>
                      ))}
                    </span>
                  )}
                </div>
              )}
              {editStoreId === it.id && (
                <div className="flex w-full flex-wrap gap-2">
                  <input autoFocus className={`${IN} min-w-32 flex-1`} value={editStoreVal} onChange={(ev) => setEditStoreVal(ev.target.value)} placeholder={t("購入店")} onKeyDown={(ev) => { if (ev.key === "Enter") saveStore(); if (ev.key === "Escape") { setEditStoreId(null); setEditStoreVal(""); } }} />
                  <button className={BTN} onClick={saveStore}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditStoreId(null); setEditStoreVal(""); }}>{t("キャンセル")}</button>
                  {/* 既存の購入店名の再利用チップ（追加フォームには購入店の履歴チップがあるが、行内編集は自由入力だけで、店名の表記ゆれを直す時に手打ちするしかなかったため、タップで編集欄へそのまま入れて保存できるようにする） */}
                  {stores.length > 0 && (
                    <span className="flex w-full flex-wrap items-center gap-1">
                      <span className="text-xs text-slate-400">{t("購入店")}／{t("履歴")}:</span>
                      {stores.map((s) => (
                        <button key={s} type="button" className={editStoreVal === s ? BTN : BTN2} aria-pressed={editStoreVal === s} onClick={() => setEditStoreVal(s)}>{s}</button>
                      ))}
                    </span>
                  )}
                </div>
              )}
              {editMonthsId === it.id && (
                <div className="flex w-full flex-wrap gap-2">
                  <input autoFocus className={`${IN} w-28 font-mono`} type="text" inputMode="numeric" value={editMonthsVal} onChange={(ev) => setEditMonthsVal(normNum(ev.target.value))} placeholder="12" onKeyDown={(ev) => { if (ev.key === "Enter") saveMonths(); if (ev.key === "Escape") { setEditMonthsId(null); setEditMonthsVal(""); } }} />
                  <button className={BTN} onClick={saveMonths}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditMonthsId(null); setEditMonthsVal(""); }}>{t("キャンセル")}</button>
                </div>
              )}
              {editBuyId === it.id && (
                <div className="flex w-full flex-wrap gap-2">
                  <input autoFocus className={`${IN} w-40 font-mono`} type="date" value={editBuyVal} max={todayStr()} onChange={(ev) => setEditBuyVal(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter") saveBuy(); if (ev.key === "Escape") { setEditBuyId(null); setEditBuyVal(""); } }} />
                  <button className={BTN} onClick={saveBuy}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditBuyId(null); setEditBuyVal(""); }}>{t("キャンセル")}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("製品を追加")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${IN} min-w-32 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("製品名（例：冷蔵庫）")} onKeyDown={(e) => e.key === "Enter" && add()} />
          <label className={LBL}>{t("購入日")}
            <input className={`${IN} w-40 font-mono`} type="date" value={buyDate} max={todayStr()} onChange={(e) => setBuyDate(e.target.value)} />
            <span className="mt-1 flex gap-1">
              {[0, 1, 12].map((mo) => {
                const v = monthsAgoStr(mo);
                return (
                  <button key={mo} type="button" className={buyDate === v ? BTN : BTN2} aria-pressed={buyDate === v} onClick={() => setBuyDate(v)}>{v.replaceAll("-", "/")}</button>
                );
              })}
            </span>
          </label>
          <label className={LBL}>{t("保証期間（か月）")}
            <input className={`${IN} w-28 font-mono`} type="text" inputMode="numeric" value={months} onChange={(e) => setMonths(normNum(e.target.value))} placeholder="12" />
            <span className="mt-1 flex gap-1">
              {[12, 24, 36, 60].map((mo) => (
                <button key={mo} type="button" className={months === String(mo) ? BTN : BTN2} aria-pressed={months === String(mo)} onClick={() => setMonths(String(mo))}>{mo}</button>
              ))}
            </span>
            {/* 入力中の保証期間そのものを±12か月で微調整する（登録済みの各製品行の±1／±12とは別に、追加前の入力欄にも効かせる） */}
            <span className="mt-1 flex gap-1">
              {/* 入力中の保証期間の±1か月調整（±12だけでは13か月等の端数に合わせられないため、入力欄にも±1を効かせる） */}
              <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("保証期間（か月）")} -1`} title={`${t("保証期間（か月）")} -1`} disabled={!(parseInt(months, 10) > 0)} style={!(parseInt(months, 10) > 0) ? { opacity: 0.4 } : undefined} onClick={() => setMonths(String(Math.max(0, (parseInt(months, 10) || 0) - 1)))}>-1</button>
              <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("保証期間（か月）")} +1`} title={`${t("保証期間（か月）")} +1`} onClick={() => setMonths(String((parseInt(months, 10) || 0) + 1))}>+1</button>
              <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("保証期間（か月）")} -12`} title={`${t("保証期間（か月）")} -12`} disabled={!(parseInt(months, 10) > 0)} style={!(parseInt(months, 10) > 0) ? { opacity: 0.4 } : undefined} onClick={() => setMonths(String(Math.max(0, (parseInt(months, 10) || 0) - 12)))}>-12</button>
              <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("保証期間（か月）")} +12`} title={`${t("保証期間（か月）")} +12`} onClick={() => setMonths(String((parseInt(months, 10) || 0) + 12))}>+12</button>
            </span>
          </label>
          <input className={`${IN} min-w-28 flex-1`} value={store} onChange={(e) => setStore(e.target.value)} placeholder={t("購入店")} />
          <input className={`${IN} min-w-28 flex-1`} value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("メモ")} />
          <button className={`${BTN} self-end`} onClick={add}>{t("追加")}</button>
        </div>
        {/* 追加前のライブプレビュー：入力中の購入日と保証期間から保証終了日と残り日数をその場で計算して見せる（登録してから行を見るのではなく、登録前に期限を確認できる） */}
        {(() => {
          const mo = parseInt(months, 10);
          if (!Number.isFinite(mo) || mo < 0) return null;
          const exp = addMonths(buyDate, mo);
          if (!exp) return null;
          const remain = Math.round((exp.getTime() - today.getTime()) / 86400000);
          return (
            <div className="mt-2 text-xs text-slate-400">{t("保証終了")}：<b className="font-mono text-slate-200">{fmtD(exp)}</b>（{remain < 0 ? <span className="text-rose-300">{t("期限切れ")} {-remain}{t("日経過")}</span> : <>{t("残り")} <b className="font-mono text-slate-200">{remain}{t("日")}</b></>}）</div>
          );
        })()}
        {/* 重複登録の警告：同じ製品名・購入日の製品がすでにある時は、追加する前に二重登録に気づけるようにする（追加自体は止めない） */}
        {name.trim() && items.some((it) => it.name === name.trim() && it.buyDate === buyDate) && (
          <div className="mt-2 text-xs font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ内容がすでに登録されています")}</div>
        )}
        {/* 入力不足の案内：製品名・購入日・保証期間が未入力／不正な間は「追加」を押しても無言で何も起きないため、不足している項目名をその場で示す（入力が揃うと消える。割り勘精算の同種の案内と揃える） */}
        {(!name.trim() || !addMonths(buyDate, 0) || !(Number.isFinite(parseInt(months, 10)) && parseInt(months, 10) >= 0)) && (
          <div className="mt-2 text-xs text-slate-400">未入力：{[!name.trim() ? t("製品名（例：冷蔵庫）") : "", !addMonths(buyDate, 0) ? t("購入日") : "", !(Number.isFinite(parseInt(months, 10)) && parseInt(months, 10) >= 0) ? t("保証期間（か月）") : ""].filter(Boolean).join(" ／ ")}</div>
        )}
        {/* 入力クリア：下書き保存された内容も含め、追加フォーム（製品名・購入日・保証期間・購入店・メモ）を初期状態に戻す */}
        {(name || store || memo || months !== "12" || buyDate !== todayStr()) && (
          <div className="mt-2">
            <button type="button" className={BTN2} onClick={() => { setName(""); setBuyDate(todayStr()); setMonths("12"); setStore(""); setMemo(""); }}><LucideGlyph name="x" size={13} /> {t("入力をクリア")}</button>
          </div>
        )}
        {nameHistory.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("履歴")}:</span>
            {nameHistory.map((nm) => (
              <button key={nm} type="button" className={name === nm ? BTN : BTN2} aria-pressed={name === nm} onClick={() => setName(nm)}>{nm}</button>
            ))}
          </div>
        )}
        {stores.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("購入店")}／{t("履歴")}:</span>
            {stores.map((s) => (
              <button key={s} type="button" className={store === s ? BTN : BTN2} aria-pressed={store === s} onClick={() => setStore(s)}>{s}</button>
            ))}
          </div>
        )}
        {memoHistory.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("メモ")}／{t("履歴")}:</span>
            {memoHistory.map((mm) => (
              <button key={mm} type="button" className={memo === mm ? BTN : BTN2} aria-pressed={memo === mm} onClick={() => setMemo(mm)}>{mm}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- スクリーンタイム記録 ---------------- */
export interface ScreenEntry { id: number; date: string; label: string; minutes: number }
const WEEKDAY_NAMES = ["日", "月", "火", "水", "木", "金", "土"];
function fmtMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}${t("時間")}${m > 0 ? ` ${m}${t("分")}` : ""}` : `${m}${t("分")}`;
}
export function ScreentimeApp() {
  const [entries, setEntries] = useLocal<ScreenEntry[]>("webos.screentime.entries.v1", []);
  const [limit, setLimit] = useLocal<number>("webos.screentime.limit.v1", 180);
  // 記録フォームの下書き保存（入力途中でアプリを閉じても、日付・用途・時間・分が端末に残り、次に開いた時に続きから入力できる。選択日の表示もこの日付と連動する）
  const [date, setDate] = useLocal<string>("webos.screentime.draftDate.v1", todayStr());
  const [label, setLabel] = useLocal<string>("webos.screentime.draftLabel.v1", "");
  const [hours, setHours] = useLocal<string>("webos.screentime.draftHours.v1", "");
  const [mins, setMins] = useLocal<string>("webos.screentime.draftMins.v1", "30");
  // 日別・用途別の短い順ソート設定は端末に保存する（保証書管理の並び順・割り勘の金額ソートは保存されるのに、こちらは開き直すたび戻っていたため揃える）
  const [daySortAsc, setDaySortAsc] = useLocal<boolean>("webos.screentime.daySortAsc.v1", false);
  // 選択日の記録を用途ごとに合算して表示する切替（同じ用途を1日に何回にも分けて記録すると行が並ぶだけでその用途のその日の合計が読めないため、表示だけを用途単位にまとめる。記録データ・並び順・合計には影響しない）
  const [dayAggregate, setDayAggregate] = useLocal<boolean>("webos.screentime.dayAggregate.v1", false);
  const [dayLabelFilter, setDayLabelFilter] = useState("");
  const [labelSortAsc, setLabelSortAsc] = useLocal<boolean>("webos.screentime.labelSortAsc.v1", false);
  // 用途別累計の全件表示切替（既定は上位8件までで、9種類以上の用途があると残りが見えなかったため、切替で全用途を表示できるようにする。表示だけの切替で、並び順・集計には影響しない）
  const [labelShowAll, setLabelShowAll] = useState(false);
  const [renameLabelFrom, setRenameLabelFrom] = useState("");
  const [renameLabelVal, setRenameLabelVal] = useState("");
  // 記録1件の用途名行内編集用（用途名の一括変更とは別に、付け間違えた1件だけをその場で直せる）
  const [editEntryId, setEditEntryId] = useState<number | null>(null);
  const [editEntryLabel, setEditEntryLabel] = useState("");
  const saveEntryLabel = () => {
    const name = editEntryLabel.trim();
    if (editEntryId === null) return;
    if (name) setEntries((p) => p.map((x) => (x.id === editEntryId ? { ...x, label: name } : x)));
    setEditEntryId(null);
    setEditEntryLabel("");
  };
  // 記録1件の時間（分）の行内直接編集用（±30の調整だけでは45分や95分などの端数に合わせられないため、合計分をその場で書き換えられるようにする。正規化 normNum 経由で全角・カンマ入りでも読める）
  const [editEntryMinId, setEditEntryMinId] = useState<number | null>(null);
  const [editEntryMinVal, setEditEntryMinVal] = useState("");
  const saveEntryMin = () => {
    if (editEntryMinId === null) return;
    const v = parseInt(editEntryMinVal, 10);
    if (Number.isFinite(v) && v > 0) setEntries((p) => p.map((x) => (x.id === editEntryMinId ? { ...x, minutes: v } : x)));
    setEditEntryMinId(null);
    setEditEntryMinVal("");
  };
  // 直前に削除した記録の控え（単品削除・選択日全削除・用途別全削除・全削除の取り消し用。保証書管理の取り消しと同型だが、このアプリには無かった）
  const [deletedScrBackup, setDeletedScrBackup] = useState<ScreenEntry[] | null>(null);
  const undoScrDelete = () => {
    if (!deletedScrBackup) return;
    setEntries((p) => [...p, ...deletedScrBackup.filter((b) => !p.some((x) => x.id === b.id))]);
    setDeletedScrBackup(null);
  };
  // 選択日の同じ用途を1件にまとめる操作の取り消し用控え（統合前の全記録のスナップショット。削除の取り消しとは別に、統合だけを戻せるようにする）
  const [mergeScrBackup, setMergeScrBackup] = useState<{ entries: ScreenEntry[]; removed: number } | null>(null);
  const undoScrMerge = () => {
    if (!mergeScrBackup) return;
    setEntries(mergeScrBackup.entries);
    setMergeScrBackup(null);
  };
  const dayTotal = (d: string) => entries.filter((e) => e.date === d).reduce((s, e) => s + e.minutes, 0);
  const todayTotal = dayTotal(todayStr());
  const week = useMemo(() => Array.from({ length: 7 }, (_, ix) => {
    const d = todayStr(ix - 6);
    return { date: d, total: dayTotal(d) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [entries]);
  const weekTotal = week.reduce((s, d) => s + d.total, 0);
  const weekAvg = Math.round(weekTotal / 7);
  const weekMaxDay = week.reduce((mx, d) => (d.total > mx.total ? d : mx), week[0] ?? { date: todayStr(), total: 0 });
  // 直近7日で最も使わなかった日（記録がある日の中での最小）。直近7日の最も使った日・直近30日の最も使わなかった日とは別に、週単位でも一番控えられた日を辿れるようにする
  const weekMinDay = week.filter((d) => d.total > 0).reduce<{ date: string; total: number } | null>((mn, d) => (mn === null || d.total < mn.total ? d : mn), null);
  const overDays = week.filter((d) => d.total > limit).length;
  // 前の7日（直近7日のさらに前の一週間）の合計。選択日の前日比とは別に、週単位で増減を比べられるようにする
  const prevWeekDates = Array.from({ length: 7 }, (_, ix) => todayStr(ix - 13));
  const prevWeekTotal = prevWeekDates.reduce((s, d) => s + dayTotal(d), 0);
  const hasPrevWeek = entries.some((e) => prevWeekDates.includes(e.date));
  const prevWeekDiff = weekTotal - prevWeekTotal;
  // 直近30日の合計・平均・記録日数（直近7日／前の7日の週単位とは別に、月単位でも振り返れるようにする）
  const last30Dates = Array.from({ length: 30 }, (_, ix) => todayStr(ix - 29));
  const last30Total = last30Dates.reduce((s, d) => s + dayTotal(d), 0);
  const last30Avg = Math.round(last30Total / 30);
  const last30RecordDays = last30Dates.filter((d) => dayTotal(d) > 0).length;
  // 前の30日（直近30日のさらに前の一か月）の合計。直近7日／前の7日の週単位比較とは別に、月単位でも増減を比べられるようにする
  const prev30Dates = Array.from({ length: 30 }, (_, ix) => todayStr(ix - 59));
  const prev30Total = prev30Dates.reduce((s, d) => s + dayTotal(d), 0);
  const hasPrev30 = entries.some((e) => prev30Dates.includes(e.date));
  const prev30Diff = last30Total - prev30Total;
  const last30Text = `${t("直近30日の合計")}：${fmtMin(last30Total)} ／ ${t("1日平均")}：${fmtMin(last30Avg)}${hasPrev30 ? ` ／ ${t("前の30日")}：${fmtMin(prev30Total)}` : ""}`;
  // 直近30日で上限を超えた日だけのリスト（超過分つき）のテキストコピー用。直近7日分の超過リストとは別に、月単位でも使いすぎた日だけを切り出せる
  // 直近30日で上限を超えた日の一覧（テキストコピー用リストと、タップでその日へジャンプできるチップ一覧で共用する）
  const over30Days = last30Dates
    .map((d) => ({ date: d, total: dayTotal(d) }))
    .filter((d) => d.total > limit);
  const over30Text = over30Days
    .map((d) => `${d.date.replaceAll("-", "/")}：${fmtMin(d.total)}（${t("超過")} ${fmtMin(d.total - limit)}）`)
    .join("\n");
  // 直近30日で最も使った日。直近7日の「最も使った日」とは別に、月単位でのピーク日も辿れるようにする
  const max30Day = last30Dates
    .map((d) => ({ date: d, total: dayTotal(d) }))
    .reduce((mx, d) => (d.total > mx.total ? d : mx), { date: todayStr(), total: 0 });
  // 直近30日で最も使わなかった日（記録がある日の中での最小）。最も使った日とは別に、一番控えられた日も辿れるようにする
  const min30Day = last30Dates
    .map((d) => ({ date: d, total: dayTotal(d) }))
    .filter((d) => d.total > 0)
    .reduce<{ date: string; total: number } | null>((mn, d) => (mn === null || d.total < mn.total ? d : mn), null);
  // 連続記録日数（今日に記録があれば今日から、無ければ昨日から遡って記録が続いている日数）。合計・平均とは別に、記録を続けられているかが分かる
  const streakStart = dayTotal(todayStr()) > 0 ? 0 : 1;
  let streakDays = 0;
  for (let ix = streakStart; ix < streakStart + 366; ix++) {
    if (dayTotal(todayStr(-ix)) > 0) streakDays++;
    else break;
  }
  const streakText = `${t("連続記録日数")}：${streakDays}${t("日")}`;
  // 全期間の合計・記録日数・記録日あたりの平均（直近7日／30日とは別に、これまでの累計でも振り返れるようにする）
  const allTotal = entries.reduce((s, e) => s + e.minutes, 0);
  const allRecordDays = new Set(entries.map((e) => e.date)).size;
  const allAvg = allRecordDays > 0 ? Math.round(allTotal / allRecordDays) : 0;
  const allTimeText = `${t("全期間の合計")}：${fmtMin(allTotal)} ／ ${t("1日平均")}：${fmtMin(allAvg)}（${allRecordDays}${t("日")}）`;
  // 全期間で最も使った日（日別合計が最大の日）。直近7日／30日のピークとは別に、30日より前のピーク日も辿れるようにする
  const allMaxDay = (() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.date, (map.get(e.date) ?? 0) + e.minutes);
    return [...map.entries()].reduce<{ date: string; total: number } | null>((mx, [d, total]) => (mx === null || total > mx.total ? { date: d, total } : mx), null);
  })();
  // 全期間で最も使わなかった日（記録がある日の中での日別合計の最小）。全期間で最も使った日・直近30日の最も使わなかった日とは別に、30日より前の一番控えた日も辿れるようにする
  const allMinDay = (() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.date, (map.get(e.date) ?? 0) + e.minutes);
    return [...map.entries()].filter(([, total]) => total > 0).reduce<{ date: string; total: number } | null>((mn, [d, total]) => (mn === null || total < mn.total ? { date: d, total } : mn), null);
  })();
  const maxBar = Math.max(limit, ...week.map((d) => d.total), 1);
  // 選択日の記録は既定で時間の長い順。切替で短い順にもできる（表示のみ。データの登録順は変えない）
  const dayEntries = entries.filter((e) => e.date === date).sort((a, b) => (daySortAsc ? a.minutes - b.minutes : b.minutes - a.minutes));
  // 選択日の記録の用途フィルター（その日に2種類以上の用途がある時だけ、用途ごとに表示を絞れる。合計・コピー・全削除はその日全体のまま変えない。用途が無くなったら全表示に戻す）
  // 前日の記録（今日がまだ未記録の時に、昨日の記録をそのまま今日へ複製するための元データ。昨日へ移動してから「今日へ複製」を押す手間を無くす）
  const yesterdayDate = todayStr(-1);
  const yesterdayEntries = entries.filter((e) => e.date === yesterdayDate);
  const dayLabels = [...new Set(dayEntries.map((e) => e.label))];
  const effDayLabelFilter = dayLabels.includes(dayLabelFilter) ? dayLabelFilter : "";
  const shownDayEntries = effDayLabelFilter ? dayEntries.filter((e) => e.label === effDayLabelFilter) : dayEntries;
  // 選択日の表示中記録を用途ごとに合算したリスト（合算ビュー用）。同じ用途が複数行ある時だけ意味があるため、その時だけ切替を出す
  const hasDupLabels = dayLabels.length < dayEntries.length;
  const effDayAggregate = dayAggregate && hasDupLabels;
  const dayAggTotal = shownDayEntries.reduce((s, e) => s + e.minutes, 0);
  const dayAggEntries = (() => {
    const map = new Map<string, { label: string; total: number; count: number }>();
    for (const e of shownDayEntries) {
      const cur = map.get(e.label) ?? { label: e.label, total: 0, count: 0 };
      cur.total += e.minutes;
      cur.count += 1;
      map.set(e.label, cur);
    }
    return [...map.values()].sort((a, b) => (daySortAsc ? a.total - b.total : b.total - a.total));
  })();
  // 選択日の同じ用途の記録を実データとして1件に統合する（合算ビューは表示だけの切替で、記録自体は分かれたままだったため、分けすぎた記録を合計1件にまとめ直せるようにする。統合前の全記録を控えに残し「元に戻す」で復元できる。対象は用途フィルターに関係なく選択日の全記録）
  const mergeDayDuplicates = () => {
    if (!hasDupLabels) return;
    const seen = new Set<string>();
    const merged: ScreenEntry[] = [];
    let removed = 0;
    for (const e of entries) {
      if (e.date !== date) { merged.push(e); continue; }
      if (seen.has(e.label)) {
        const ix = merged.findIndex((x) => x.date === date && x.label === e.label);
        if (ix >= 0) merged[ix] = { ...merged[ix], minutes: merged[ix].minutes + e.minutes };
        removed++;
      } else {
        seen.add(e.label);
        merged.push(e);
      }
    }
    if (removed === 0) return;
    setMergeScrBackup({ entries, removed });
    setEntries(merged);
  };
  const labelTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.label, (map.get(e.label) ?? 0) + e.minutes);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [entries]);
  // 用途別累計の表示用リスト（既定は合計の長い順。切替で短い順にもできる。全用途を保持し、表示側で既定は上位8件・全件表示切替時は全部を出す。履歴チップ・コピー用テキストは従来どおり長い順のまま）
  const labelTotalsDisplay = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) map.set(e.label, (map.get(e.label) ?? 0) + e.minutes);
    return [...map.entries()].sort((a, b) => (labelSortAsc ? a[1] - b[1] : b[1] - a[1]));
  }, [entries, labelSortAsc]);
  const shownLabelTotals = labelShowAll ? labelTotalsDisplay : labelTotalsDisplay.slice(0, 8);
  // 用途別の直近7日合計の起点日（用途別累計の各行で、その用途を直近1週間にどれだけ使ったかも切り出して示すため。日付はISO文字列なので文字列比較で範囲判定できる）
  const labelWeekStart = todayStr(-6);
  // 用途別の直近30日合計の起点日（直近7日合計とは別に、月単位でもその用途の最近の使い方を示すため）
  const label30Start = todayStr(-29);
  // 曜日別の累計（全期間）。用途別・日別（7日／30日／全期間）の集計はあるが曜日軸は無かったため、どの曜日に使いがちかも分かるようにする。latest はその曜日の最新の記録日で、チップのタップでその日へジャンプできる
  const weekdayTotals = useMemo(() => {
    const arr = Array.from({ length: 7 }, () => ({ total: 0, count: 0, latest: "" }));
    for (const e of entries) {
      const [y, mo, dd] = e.date.split("-").map(Number);
      if (!y || !mo || !dd) continue;
      const wd = new Date(y, mo - 1, dd).getDay();
      arr[wd].total += e.minutes;
      arr[wd].count += 1;
      if (e.date > arr[wd].latest) arr[wd].latest = e.date;
    }
    return arr;
  }, [entries]);
  const weekdayMaxTotal = Math.max(0, ...weekdayTotals.map((w) => w.total));
  const weekdayText = [1, 2, 3, 4, 5, 6, 0]
    .filter((wd) => weekdayTotals[wd].count > 0)
    .map((wd) => `${WEEKDAY_NAMES[wd]}：${fmtMin(weekdayTotals[wd].total)}（${weekdayTotals[wd].count}${t("件")}）`)
    .join("\n");
  // 曜日別累計のCSV（曜日・合計分・件数・最新の記録日）。曜日別はテキストコピーしか無く、日別CSV・用途別CSVとは別に、曜日ごとの集計そのものを列形式で表計算へ渡す手段は無かったため、曜日別集計もCSVで残せるようにする
  const weekdayCsv = [
    "weekday,totalMinutes,count,latestDate",
    ...[1, 2, 3, 4, 5, 6, 0]
      .filter((wd) => weekdayTotals[wd].count > 0)
      .map((wd) => [WEEKDAY_NAMES[wd], weekdayTotals[wd].total, weekdayTotals[wd].count, weekdayTotals[wd].latest].join(",")),
  ].join("\n");
  // 月別の累計（直近6か月、新しい月順）。7日／30日／全期間・曜日別とは別に、月ごとの増減も辿れるようにする。latest はその月の最新の記録日で、チップのタップでその日へジャンプできる
  const monthTotals = useMemo(() => {
    const map = new Map<string, { total: number; count: number; days: Set<string>; latest: string }>();
    for (const e of entries) {
      const key = e.date.slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) continue;
      const cur = map.get(key) ?? { total: 0, count: 0, days: new Set<string>(), latest: "" };
      cur.total += e.minutes;
      cur.count += 1;
      cur.days.add(e.date);
      if (e.date > cur.latest) cur.latest = e.date;
      map.set(key, cur);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
  }, [entries]);
  const monthMaxTotal = Math.max(0, ...monthTotals.map(([, v]) => v.total));
  const monthText = monthTotals.map(([key, v]) => `${key.replace("-", "/")}：${fmtMin(v.total)}（${v.days.size}${t("日")} ／ ${v.count}${t("件")}）`).join("\n");
  // 月別累計のCSV（月・合計分・件数・記録日数・最新の記録日）。月別一覧はテキストコピーしか無く、曜日別CSV・用途別CSVとは別に、月ごとの集計そのものを列形式で表計算へ渡す手段は無かったため、月別集計もCSVで残せるようにする
  const monthCsv = [
    "month,totalMinutes,count,days,latestDate",
    ...monthTotals.map(([key, v]) => [key, v.total, v.count, v.days.size, v.latest].join(",")),
  ].join("\n");
  // 用途名の一括変更（表記ゆれの統一用。その用途の全記録のラベルを付け替え、入力欄・用途フィルターで選択中の名前も追随させる。既にある別用途への統合はしない）
  const renameLabel = () => {
    const name = renameLabelVal.trim();
    if (!renameLabelFrom) return;
    if (!name || (name !== renameLabelFrom && entries.some((e) => e.label === name))) return;
    const from = renameLabelFrom;
    if (name !== from) {
      setEntries((p) => p.map((e) => (e.label === from ? { ...e, label: name } : e)));
      if (label === from) setLabel(name);
      if (dayLabelFilter === from) setDayLabelFilter(name);
    }
    setRenameLabelFrom("");
    setRenameLabelVal("");
  };
  const add = () => {
    const total = (parseInt(hours, 10) || 0) * 60 + (parseInt(mins, 10) || 0);
    if (!label.trim() || total <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    setEntries((p) => [...p, { id: Date.now(), date, label: label.trim(), minutes: total }]);
    setLabel("");
    setHours("");
    setMins("30");
  };
  const csv = [
    "date,label,minutes",
    ...[...entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, `"${e.label.replaceAll('"', '""')}"`, e.minutes].join(",")),
  ].join("\n");
  const selTotal = dayTotal(date);
  // 選択日のサマリー（日付・合計・各記録）のテキストコピー用。全期間CSVとは別に、その日だけを共有できる
  const dayText = [
    `${date.replaceAll("-", "/")} ${t("の合計")}：${fmtMin(selTotal)}`,
    ...dayEntries.map((e) => `${e.label}：${fmtMin(e.minutes)}`),
  ].join("\n");
  // 用途フィルターで絞り込み中の記録だけのテキストコピー用（選択日全体のコピーとは別に、見えている用途分だけを共有できる）
  const shownDayText = [
    `${date.replaceAll("-", "/")} ${t("の合計")}：${fmtMin(shownDayEntries.reduce((s, e) => s + e.minutes, 0))}`,
    ...shownDayEntries.map((e) => `${e.label}：${fmtMin(e.minutes)}`),
  ].join("\n");
  // 選択日の前日の合計（前日比の表示用。前日が存在しない日付形式なら null）
  const prevTotal = (() => {
    const [y, mo, dd] = date.split("-").map(Number);
    if (!y || !mo || !dd) return null;
    const d = new Date(y, mo - 1, dd - 1);
    return dayTotal(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  })();
  const prevDiff = prevTotal !== null ? selTotal - prevTotal : null;
  const selLimitPct = limit > 0 ? Math.min(100, Math.round((selTotal / limit) * 100)) : 0;
  // 直近7日のサマリー（日別合計＋合計・平均）のテキストコピー用。選択日コピー・全期間CSVとは別に、週単位の推移だけを共有できる
  const weekText = [
    `${t("直近7日の合計")}：${fmtMin(weekTotal)} ／ ${t("1日平均")}：${fmtMin(weekAvg)}`,
    ...(hasPrevWeek ? [`${t("前の7日")}：${fmtMin(prevWeekTotal)}`] : []),
    ...week.map((d) => `${d.date.replaceAll("-", "/")}：${fmtMin(d.total)}`),
  ].join("\n");
  // 直近7日の日別合計のCSV（全期間CSVは記録1件ごとの明細のため、日別合計だけを表計算でグラフ化したい場合用。上限超過フラグ列も含める）
  const weekCsv = [
    "date,totalMinutes,overLimit",
    ...week.map((d) => [d.date, d.total, d.total > limit ? 1 : 0].join(",")),
  ].join("\n");
  // 直近30日の日別合計のCSV（直近7日の日別合計CSVはあるが月単位の日別推移は無かったため、30日分も同じ列形式で表計算へ渡してグラフ化できるようにする）
  const last30Csv = [
    "date,totalMinutes,overLimit",
    ...last30Dates.map((d) => { const total = dayTotal(d); return [d, total, total > limit ? 1 : 0].join(","); }),
  ].join("\n");
  // 直近7日で上限を超えた日だけのリスト（超過分つき）のテキストコピー用。週サマリー・選択日コピーとは別に、使いすぎた日だけを振り返り用に切り出せる
  const overWeekText = week
    .filter((d) => d.total > limit)
    .map((d) => `${d.date.replaceAll("-", "/")}：${fmtMin(d.total)}（${t("超過")} ${fmtMin(d.total - limit)}）`)
    .join("\n");
  // 用途別累計のテキストコピー用（全期間CSVとは別に、用途ごとの合計・件数・割合だけを共有できる）
  const labelTotalsText = (() => {
    const allMinutes = entries.reduce((s, e) => s + e.minutes, 0);
    return labelTotals.map(([lb, total]) => { const cnt = entries.filter((e) => e.label === lb).length; return `${lb}：${fmtMin(total)}（${cnt}${t("件")} ／ ${allMinutes > 0 ? Math.round((total / allMinutes) * 100) : 0}% ／ ${t("1件あたりの平均")} ${fmtMin(cnt > 0 ? Math.round(total / cnt) : 0)}）`; }).join("\n");
  })();
  // 用途別累計のCSV（用途・合計分・件数・割合・1件あたり平均分）。全期間CSVは記録1件ごとの明細、週／30日のCSVは日別合計のため、用途ごとの集計そのものを列形式で表計算へ渡す手段は無かった。用途別テキストコピーは文章形式のため、集計もCSVで残せるようにする
  const labelTotalsCsv = (() => {
    const allMinutes = entries.reduce((s, e) => s + e.minutes, 0);
    return [
      "label,totalMinutes,count,sharePct,avgMinutes",
      ...labelTotals.map(([lb, total]) => { const cnt = entries.filter((e) => e.label === lb).length; return [`"${lb.replaceAll('"', '""')}"`, total, cnt, allMinutes > 0 ? Math.round((total / allMinutes) * 100) : 0, cnt > 0 ? Math.round(total / cnt) : 0].join(","); }),
    ].join("\n");
  })();
  // 選択日を前後に移動（未来日へは進めない）
  const shiftDate = (delta: number) => {
    const [y, mo, dd] = date.split("-").map(Number);
    if (!y || !mo || !dd) return;
    const d = new Date(y, mo - 1, dd + delta);
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (s <= todayStr()) setDate(s);
  };
  const isToday = date >= todayStr();
  // 記録1件の日付を前日／翌日へ1日ずらす（登録日の入力ミス訂正用。「今日へ移動」とは別に、任意の日からでも1日単位で直せる。未来日へは進めない）
  const shiftEntryDate = (entry: ScreenEntry, delta: number) => {
    const [y, mo, dd] = entry.date.split("-").map(Number);
    if (!y || !mo || !dd) return;
    const d = new Date(y, mo - 1, dd + delta);
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (s > todayStr()) return;
    setEntries((p) => p.map((x) => (x.id === entry.id ? { ...x, date: s } : x)));
  };
  // 入力中の時間＋分を合計分として扱う±30分クイック調整用（登録済み記録の±30・上限の±30とは別に、追加前の入力欄にも効かせる）
  const inputTotal = (parseInt(hours, 10) || 0) * 60 + (parseInt(mins, 10) || 0);
  const setInputTotal = (v: number) => { const nv = Math.max(0, v); setHours(nv >= 60 ? String(Math.floor(nv / 60)) : ""); setMins(String(nv % 60)); };
  return (
    <div className={ROOT}>
      <Head icon="smartphone" title={t("スクリーンタイム記録")} sub={t("用途別の利用時間を記録して使いすぎをチェック")} acc="sky" />
      <p className="text-xs text-slate-400">{t("日付ごとにアプリや用途別の利用時間を手入力で記録します。1日の上限を超えた日が分かり、直近7日の推移をグラフで確認できます。データはこの端末に保存されます。")}</p>
      <div className="grid grid-cols-3 gap-2">
        <Kpi k={t("今日の合計")} v={fmtMin(todayTotal)} acc="sky" />
        <Kpi k={t("直近7日の合計")} v={fmtMin(weekTotal)} acc="sky" />
        <Kpi k={t("上限を超えた日")} v={`${overDays}${t("日")}`} acc="sky" />
      </div>
      {deletedScrBackup && deletedScrBackup.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{deletedScrBackup.length}{t("件")}を削除しました</span>
          <button className={BTN2} onClick={undoScrDelete}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button className={BTN2} aria-label="✕" onClick={() => setDeletedScrBackup(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      {mergeScrBackup && mergeScrBackup.removed > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
          <span>{mergeScrBackup.removed}{t("件")}の重複をまとめました</span>
          <button className={BTN2} onClick={undoScrMerge}><LucideGlyph name="undo-2" size={13} /> {t("元に戻す")}</button>
          <button className={BTN2} aria-label="✕" onClick={() => setMergeScrBackup(null)}><LucideGlyph name="x" size={13} /></button>
        </div>
      )}
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className="flex flex-wrap items-center gap-2">
          <div className={SECT}>{t("直近7日の推移")}</div>
          <label className="ml-auto flex items-center gap-1 text-xs text-slate-400">{t("1日の上限（分）")}
            <input className={`${IN} w-24 font-mono`} type="text" inputMode="numeric" value={limit} onChange={(e) => setLimit(Math.max(0, parseInt(normNum(e.target.value), 10) || 0))} />
          </label>
          <span className="flex gap-1">
            {[60, 120, 180, 300].map((p) => (
              <button key={p} type="button" className={limit === p ? BTN : BTN2} aria-pressed={limit === p} onClick={() => setLimit(p)}>{fmtMin(p)}</button>
            ))}
          </span>
          <span className="flex gap-1">
            <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("1日の上限（分）")} -30`} title={`-30${t("分")}`} disabled={limit <= 0} style={limit <= 0 ? { opacity: 0.4 } : undefined} onClick={() => setLimit(Math.max(0, limit - 30))}>-30</button>
            <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("1日の上限（分）")} +30`} title={`+30${t("分")}`} onClick={() => setLimit(limit + 30)}>+30</button>
          </span>
        </div>
        <svg viewBox="0 0 280 100" className="mt-1 w-full" role="img" aria-label={t("直近7日の推移")}>
          {week.map((d, ix) => {
            const h = (d.total / maxBar) * 78;
            const x = 14 + ix * 38;
            const selected = d.date === date;
            return (
              <g key={d.date} onClick={() => setDate(d.date)} style={{ cursor: "pointer" }}>
                <title>{`${d.date.replaceAll("-", "/")}：${fmtMin(d.total)}`}</title>
                <rect x={x} y={88 - h} width="24" height={h} rx="3" fill={d.total > limit ? "#fb7185" : "#38bdf8"} stroke={selected ? "#e2e8f0" : "none"} strokeWidth={selected ? 1.5 : 0} opacity={selected ? 1 : 0.75} />
                <text x={x + 12} y="99" textAnchor="middle" fontSize="8" fill={selected ? "#e2e8f0" : "#94a3b8"} fontWeight={selected ? "bold" : "normal"}>{d.date.slice(5).replace("-", "/")}</text>
              </g>
            );
          })}
          <line x1="8" y1={88 - (limit / maxBar) * 78} x2="272" y2={88 - (limit / maxBar) * 78} stroke="#fbbf24" strokeWidth="1" strokeDasharray="4 3" />
        </svg>
        <div className="text-[11px] text-slate-500">{t("黄色い破線が1日の上限です。上限を超えた日は赤く表示されます。")}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-400">
          <span>{t("1日平均")}：<b className="font-mono text-slate-200">{fmtMin(weekAvg)}</b></span>
          {hasPrevWeek && (
            <span>{t("前の7日")}：<b className="font-mono text-slate-200">{fmtMin(prevWeekTotal)}</b>
              {prevWeekDiff !== 0
                ? <span className={`ml-1 font-mono ${prevWeekDiff > 0 ? "text-rose-300" : "text-emerald-300"}`}>({prevWeekDiff > 0 ? "+" : "-"}{fmtMin(Math.abs(prevWeekDiff))})</span>
                : <span className="ml-1 font-mono">(±0)</span>}
            </span>
          )}
          {last30Total > 0 && (
            <span>{t("直近30日の合計")}：<b className="font-mono text-slate-200">{fmtMin(last30Total)}</b>
              <span className="ml-1">({last30RecordDays}{t("日")})</span>
            </span>
          )}
          {hasPrev30 && (
            <span>{t("前の30日")}：<b className="font-mono text-slate-200">{fmtMin(prev30Total)}</b>
              {prev30Diff !== 0
                ? <span className={`ml-1 font-mono ${prev30Diff > 0 ? "text-rose-300" : "text-emerald-300"}`}>({prev30Diff > 0 ? "+" : "-"}{fmtMin(Math.abs(prev30Diff))})</span>
                : <span className="ml-1 font-mono">(±0)</span>}
            </span>
          )}
          {last30Total > 0 && <span><CopyBtn text={last30Text} label={t("直近30日をコピー")} /></span>}
          {last30Total > 0 && <span><DownloadBtn text={last30Csv} filename="screentime-last30.csv" label={t("直近30日の合計")} /></span>}
          {allTotal > 0 && (
            <span>{t("全期間の合計")}：<b className="font-mono text-slate-200">{fmtMin(allTotal)}</b>
              <span className="ml-1">({allRecordDays}{t("日")} ／ {t("1日平均")} {fmtMin(allAvg)})</span>
            </span>
          )}
          {allTotal > 0 && <span><CopyBtn text={allTimeText} label={t("コピー")} /></span>}
          {streakDays > 0 && (
            <span>{t("連続記録日数")}：<b className="font-mono text-slate-200">{streakDays}{t("日")}</b></span>
          )}
          {streakDays > 0 && <span><CopyBtn text={streakText} label={t("コピー")} /></span>}
          {over30Text && <span><CopyBtn text={over30Text} label={`${t("上限を超えた日")}（30${t("日")}）をコピー`} /></span>}
          {max30Day.total > 0 && max30Day.date !== weekMaxDay.date && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${max30Day.date.replaceAll("-", "/")}：${fmtMin(max30Day.total)}`} onClick={() => setDate(max30Day.date)}>
              {t("最も使った日")}（30{t("日")}） {max30Day.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(max30Day.total)}</b>
            </button>
          )}
          {min30Day && max30Day.total > 0 && min30Day.date !== max30Day.date && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${min30Day.date.replaceAll("-", "/")}：${fmtMin(min30Day.total)}`} onClick={() => setDate(min30Day.date)}>
              {t("最も使わなかった日")}（30{t("日")}） {min30Day.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(min30Day.total)}</b>
            </button>
          )}
          {weekTotal > 0 && <span className="ml-auto"><CopyBtn text={weekText} label={t("直近7日をコピー")} /></span>}
          {weekTotal > 0 && <span><DownloadBtn text={weekCsv} filename="screentime-week.csv" label={t("ダウンロード")} /></span>}
          {overWeekText && <span><CopyBtn text={overWeekText} label={`${t("上限を超えた日")}をコピー`} /></span>}
          {weekMaxDay.total > 0 && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${weekMaxDay.date.replaceAll("-", "/")}：${fmtMin(weekMaxDay.total)}`} onClick={() => setDate(weekMaxDay.date)}>
              {t("最も使った日")} {weekMaxDay.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(weekMaxDay.total)}</b>
            </button>
          )}
          {weekMinDay && weekMaxDay.total > 0 && weekMinDay.date !== weekMaxDay.date && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${weekMinDay.date.replaceAll("-", "/")}：${fmtMin(weekMinDay.total)}`} onClick={() => setDate(weekMinDay.date)}>
              {t("最も使わなかった日")} {weekMinDay.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(weekMinDay.total)}</b>
            </button>
          )}
          {allMaxDay && allMaxDay.total > 0 && allMaxDay.date !== max30Day.date && allMaxDay.date !== weekMaxDay.date && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${allMaxDay.date.replaceAll("-", "/")}：${fmtMin(allMaxDay.total)}`} onClick={() => setDate(allMaxDay.date)}>
              {t("最も使った日")}（{t("全期間")}） {allMaxDay.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(allMaxDay.total)}</b>
            </button>
          )}
          {allMinDay && allMaxDay && allMinDay.date !== allMaxDay.date && (!min30Day || allMinDay.date !== min30Day.date) && (!weekMinDay || allMinDay.date !== weekMinDay.date) && (
            <button className="underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${allMinDay.date.replaceAll("-", "/")}：${fmtMin(allMinDay.total)}`} onClick={() => setDate(allMinDay.date)}>
              {t("最も使わなかった日")}（{t("全期間")}） {allMinDay.date.replaceAll("-", "/")}：<b className="font-mono text-slate-200">{fmtMin(allMinDay.total)}</b>
            </button>
          )}
        </div>
        {entries.length > 0 && (
          <div className="mt-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">{t("直近30日")}:</span>
              <span className="text-[11px] text-slate-500">{t("色が濃い日ほど長く、上限を超えた日は赤くなります")}</span>
            </div>
            {/* 直近30日のヒートマップ：棒グラフは7日分しか無く、月単位の使い方は日別合計の文章でしか読めなかったため、30日分を色の濃淡で一覧できるようにする。セルを押すとその日が選択され、下の記録一覧で内訳を確認できる */}
            <div className="mt-1 grid grid-cols-10 gap-1 max-[560px]:grid-cols-6" role="group" aria-label={t("直近30日")}>
              {last30Dates.map((d) => {
                const total = dayTotal(d);
                const ratio = limit > 0 ? total / limit : 0;
                const cls = total === 0 ? "bg-slate-800 text-slate-500 ring-slate-700" : total > limit ? "bg-rose-500/70 text-white ring-rose-400/60" : ratio > 0.66 ? "bg-sky-500/70 text-white ring-sky-400/50" : ratio > 0.33 ? "bg-sky-500/40 text-slate-100 ring-sky-400/30" : "bg-sky-500/15 text-slate-300 ring-sky-400/20";
                const selected = d === date;
                return (
                  <button key={d} type="button" className={`rounded-lg px-1 py-1 text-center ring-1 ${cls} ${selected ? "outline outline-2 outline-slate-100" : ""} transition active:scale-[0.98]`} aria-pressed={selected} aria-label={`${d.replaceAll("-", "/")}：${fmtMin(total)}`} title={`${d.replaceAll("-", "/")}：${fmtMin(total)}`} onClick={() => setDate(d)}>
                    <span className="block font-mono text-[10px] leading-tight">{d.slice(5).replace("-", "/")}</span>
                    <span className="block font-mono text-[10px] font-semibold leading-tight">{total > 0 ? fmtMin(total) : "—"}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {entries.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">曜日別:</span>
            {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
              const w = weekdayTotals[wd];
              const isMax = w.total > 0 && w.total === weekdayMaxTotal;
              return (
                <button
                  key={wd}
                  type="button"
                  className={isMax ? BTN : BTN2}
                  aria-pressed={isMax}
                  aria-label={`${WEEKDAY_NAMES[wd]}：${fmtMin(w.total)}`}
                  disabled={w.count === 0}
                  style={w.count === 0 ? { opacity: 0.4 } : undefined}
                  onClick={() => w.latest && setDate(w.latest)}
                >{WEEKDAY_NAMES[wd]}：{fmtMin(w.total)}</button>
              );
            })}
            <span className="ml-auto"><CopyBtn text={weekdayText} label={t("コピー")} /></span>
            <span><DownloadBtn text={weekdayCsv} filename="screentime-weekday.csv" label={t("ダウンロード")} /></span>
          </div>
        )}
        {monthTotals.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">月別:</span>
            {monthTotals.map(([key, v]) => {
              const isMax = v.total > 0 && v.total === monthMaxTotal;
              return (
                <button
                  key={key}
                  type="button"
                  className={isMax ? BTN : BTN2}
                  aria-pressed={isMax}
                  aria-label={`${key.replace("-", "/")}：${fmtMin(v.total)}`}
                  onClick={() => v.latest && setDate(v.latest)}
                >{key.replace("-", "/")}：{fmtMin(v.total)}</button>
              );
            })}
            <span className="ml-auto"><CopyBtn text={monthText} label={t("コピー")} /></span>
            <span><DownloadBtn text={monthCsv} filename="screentime-months.csv" label={t("ダウンロード")} /></span>
          </div>
        )}
        {/* 直近30日で上限を超えた日のチップ一覧。超過リストはテキストコピーしか無く、その日の記録へ辿るには日付を手で移動するしかなかったため、チップのタップでその日を選択して内訳をすぐ確認できるようにする */}
        {over30Days.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("上限を超えた日")} (30{t("日")}):</span>
            {over30Days.map((d) => (
              <button
                key={d.date}
                type="button"
                className={date === d.date ? BTN : BTN2}
                aria-pressed={date === d.date}
                aria-label={`${d.date.replaceAll("-", "/")}：${fmtMin(d.total)}`}
                onClick={() => setDate(d.date)}
              >{d.date.replaceAll("-", "/")}：{fmtMin(d.total)}（{t("超過")} {fmtMin(d.total - limit)}）</button>
            ))}
          </div>
        )}
      </div>
      <div className="rounded-2xl bg-slate-800/60 p-3 ring-1 ring-slate-700">
        <div className={SECT}>{t("利用時間を記録")}</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className={LBL}>{t("日付")}
            <input className={`${IN} w-40 font-mono`} type="date" value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} />
            <span className="mt-1 flex gap-1">
              {[-1, -7].map((off) => {
                const v = todayStr(off);
                return (
                  <button key={off} type="button" className={date === v ? BTN : BTN2} aria-pressed={date === v} aria-label={`${t("日付")} ${v.replaceAll("-", "/")}`} onClick={() => setDate(v)}>{v.replaceAll("-", "/")}</button>
                );
              })}
            </span>
          </label>
          <input className={`${IN} min-w-32 flex-1`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("アプリ／用途（例：動画）")} onKeyDown={(e) => e.key === "Enter" && add()} />
          <label className={LBL}>{t("時間")}
            <input className={`${IN} w-20 font-mono`} type="text" inputMode="numeric" value={hours} onChange={(e) => setHours(normNum(e.target.value))} placeholder="1" />
          </label>
          <label className={LBL}>{t("分")}
            <input className={`${IN} w-20 font-mono`} type="text" inputMode="numeric" value={mins} onChange={(e) => setMins(normNum(e.target.value))} placeholder="30" />
          </label>
          <button className={`${BTN} self-end`} onClick={add}>{t("追加")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-xs text-slate-400">{t("時間")}／{t("分")}:</span>
          {[15, 30, 60, 120].map((p) => {
            const cur = (parseInt(hours, 10) || 0) * 60 + (parseInt(mins, 10) || 0);
            return (
              <button key={p} className={cur === p ? BTN : BTN2} aria-pressed={cur === p} onClick={() => { setHours(p >= 60 ? String(Math.floor(p / 60)) : ""); setMins(String(p % 60)); }}>{fmtMin(p)}</button>
            );
          })}
          <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("時間")}／${t("分")} -30`} title={`-30${t("分")}`} disabled={inputTotal <= 0} style={inputTotal <= 0 ? { opacity: 0.4 } : undefined} onClick={() => setInputTotal(inputTotal - 30)}>-30</button>
          <button type="button" className={`${BTN2} font-mono`} aria-label={`${t("時間")}／${t("分")} +30`} title={`+30${t("分")}`} onClick={() => setInputTotal(inputTotal + 30)}>+30</button>
        </div>
        {/* 追加前のライブプレビュー：入力中の時間を選んだ日に足すと合計がどうなるか、上限を超えるかも含めてその場で見せる（登録してからバーを確認するのではなく、登録前に使いすぎに気づける） */}
        {inputTotal > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (() => {
          const newTotal = selTotal + inputTotal;
          return (
            <div className="mt-2 text-xs text-slate-400">
              {date.replaceAll("-", "/")} {t("の合計")}：<b className="font-mono text-slate-200">{fmtMin(selTotal)}</b> → <b className="font-mono text-slate-200">{fmtMin(newTotal)}</b>
              {limit > 0 && (newTotal > limit
                ? <span className="ml-2 font-semibold text-rose-300"><LucideGlyph name="triangle-alert" size={13} /> {t("上限を")} {fmtMin(newTotal - limit)} {t("超過")}</span>
                : <span className="ml-2">{t("残り")} {fmtMin(limit - newTotal)}</span>)}
            </div>
          );
        })()}
        {/* 重複登録の警告：同じ日付・用途の記録がすでにある時は、追加する前に二重登録に気づけるようにする（追加自体は止めない。同じ用途を分けて記録したい場合もあるため） */}
        {label.trim() && entries.some((e) => e.date === date && e.label === label.trim()) && (
          <div className="mt-2 text-xs font-semibold text-amber-300"><LucideGlyph name="triangle-alert" size={13} /> {t("同じ内容がすでに登録されています")}</div>
        )}
        {/* 入力不足の案内：用途・時間が未入力／不正な間は「追加」を押しても無言で何も起きないため、不足している項目名をその場で示す（入力が揃うと消える。割り勘精算・保証書管理の同種の案内と揃える） */}
        {(!label.trim() || inputTotal <= 0) && (
          <div className="mt-2 text-xs text-slate-400">未入力：{[!label.trim() ? t("アプリ／用途（例：動画）") : "", inputTotal <= 0 ? `${t("時間")}／${t("分")}` : ""].filter(Boolean).join(" ／ ")}</div>
        )}
        {/* 入力クリア：下書き保存された内容も含め、記録フォーム（日付・用途・時間・分）を初期状態に戻す。日付は今日に戻るため選択日の表示も今日へ戻る */}
        {(label || hours || mins !== "30" || date !== todayStr()) && (
          <div className="mt-2">
            <button type="button" className={BTN2} onClick={() => { setDate(todayStr()); setLabel(""); setHours(""); setMins("30"); }}><LucideGlyph name="x" size={13} /> {t("入力をクリア")}</button>
          </div>
        )}
        {labelTotals.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("履歴")}:</span>
            {labelTotals.map(([lb]) => (
              <button key={lb} className={label === lb ? BTN : BTN2} onClick={() => setLabel(lb)}>{lb}</button>
            ))}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button className={BTN2} aria-label="前の日" onClick={() => shiftDate(-1)}>‹</button>
          <span>
            {date.replaceAll("-", "/")} {t("の合計")}：<b className="font-mono">{fmtMin(selTotal)}</b>
            {dayEntries.length > 0 && (
              <span className="ml-2 text-xs text-slate-400">({dayEntries.length}{t("件")} ／ {t("1件あたりの平均")} {fmtMin(Math.round(selTotal / dayEntries.length))})</span>
            )}
            {prevTotal !== null && (
              <span className="ml-2 text-xs text-slate-400">
                {t("前の日")}：{fmtMin(prevTotal)}
                {prevDiff !== null && prevDiff !== 0 && <span className={`ml-1 font-mono ${prevDiff > 0 ? "text-rose-300" : "text-emerald-300"}`}>({prevDiff > 0 ? "+" : "-"}{fmtMin(Math.abs(prevDiff))})</span>}
                {prevDiff === 0 && <span className="ml-1 font-mono">(±0)</span>}
              </span>
            )}
            {limit > 0 && selTotal > limit && <span className="ml-2 font-semibold text-rose-300"><LucideGlyph name="triangle-alert" size={13} /> {t("上限を")} {fmtMin(selTotal - limit)} {t("超過")}</span>}
          </span>
          <button className={BTN2} aria-label="次の日" disabled={isToday} style={isToday ? { opacity: 0.4 } : undefined} onClick={() => shiftDate(1)}>›</button>
          {!isToday && (
            <button className={BTN2} aria-label={`${t("日付")} ${todayStr().replaceAll("-", "/")}`} title={t("今日の合計")} onClick={() => setDate(todayStr())}><LucideGlyph name="calendar-days" size={13} /> {todayStr().replaceAll("-", "/")}</button>
          )}
          {isToday && dayEntries.length === 0 && yesterdayEntries.length > 0 && (
            <button
              className={BTN2}
              aria-label={`${yesterdayDate.replaceAll("-", "/")}の記録を${t("今日へ複製")}`}
              title={t("コピー")}
              onClick={() => {
                const td = todayStr();
                setEntries((p) => [...p, ...yesterdayEntries.map((e, ix) => ({ ...e, id: Date.now() + ix + Math.random(), date: td }))]);
              }}
            ><LucideGlyph name="copy" size={13} /> {t("前の日")}→{t("今日へ複製")} ({yesterdayEntries.length}{t("件")})</button>
          )}
          {!isToday && dayEntries.length > 0 && (
            <button
              className={BTN2}
              aria-label={`${date.replaceAll("-", "/")}の記録を${t("今日へ複製")}`}
              title={t("コピー")}
              onClick={() => {
                const td = todayStr();
                setEntries((p) => [...p, ...dayEntries.map((e, ix) => ({ ...e, id: Date.now() + ix + Math.random(), date: td }))]);
                setDate(td);
              }}
            ><LucideGlyph name="copy" size={13} /> {t("今日へ複製")} ({dayEntries.length}{t("件")})</button>
          )}
          {dayEntries.length > 1 && (
            <button className={daySortAsc ? BTN : BTN2} aria-pressed={daySortAsc} onClick={() => setDaySortAsc((v) => !v)}>{t("時間")} <LucideGlyph name="chevron-up" size={12} /></button>
          )}
          {hasDupLabels && (
            <button className={effDayAggregate ? BTN : BTN2} aria-pressed={effDayAggregate} onClick={() => setDayAggregate((v) => !v)}>{t("用途別に合算")}</button>
          )}
          {hasDupLabels && (
            <button className={BTN2} aria-label={`${date.replaceAll("-", "/")}：同じ用途を1件にまとめる`} onClick={mergeDayDuplicates}><LucideGlyph name="arrow-right-left" size={13} /> 1{t("件")}にまとめる ({dayEntries.length}→{dayLabels.length})</button>
          )}
          {dayEntries.length > 0 && <CopyBtn text={dayText} label={t("選択日をコピー")} />}
          {dayEntries.length > 1 && (
            <span className="ml-auto"><DangerBtn ariaLabel={`${date.replaceAll("-", "/")}の記録をすべて削除`} label={`✕ (${dayEntries.length}${t("件")})`} onAction={() => { setDeletedScrBackup(dayEntries); setEntries((p) => p.filter((e) => e.date !== date)); }} /></span>
          )}
        </div>
        {limit > 0 && (
          <div className="mt-2 flex items-center gap-2" role="img" aria-label={`${date.replaceAll("-", "/")}：${selLimitPct}%`}>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700/70">
              <div className={`h-full rounded-full ${selTotal > limit ? "bg-rose-400" : "bg-sky-500"}`} style={{ width: `${selLimitPct}%` }} />
            </div>
            <span className="font-mono text-[11px] text-slate-400">{selLimitPct}%</span>
            {selTotal <= limit
              ? <span className="text-xs text-slate-400">{t("残り")} {fmtMin(limit - selTotal)}</span>
              : <span className="text-xs font-semibold text-rose-300">{t("超過")} {fmtMin(selTotal - limit)}</span>}
          </div>
        )}
        {dayLabels.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-xs text-slate-400">{t("アプリ／用途（例：動画）")}:</span>
            <button className={effDayLabelFilter === "" ? BTN : BTN2} aria-pressed={effDayLabelFilter === ""} onClick={() => setDayLabelFilter("")}>{t("すべて")} ({dayEntries.length})</button>
            {dayLabels.map((lb) => (
              <button key={lb} className={effDayLabelFilter === lb ? BTN : BTN2} aria-pressed={effDayLabelFilter === lb} onClick={() => setDayLabelFilter(lb)}>{lb} ({dayEntries.filter((e) => e.label === lb).length})</button>
            ))}
            {effDayLabelFilter && <span className="text-xs text-slate-400">{fmtMin(shownDayEntries.reduce((s, e) => s + e.minutes, 0))}</span>}
            {effDayLabelFilter && shownDayEntries.length > 0 && <CopyBtn text={shownDayText} label={t("表示中をコピー")} />}
            {effDayLabelFilter && shownDayEntries.length > 0 && (
              <DangerBtn className={`${BTN2} text-rose-300`} ariaLabel={`${effDayLabelFilter}の記録をすべて削除`} label={`✕ (${shownDayEntries.length}${t("件")})`} onAction={() => { setDeletedScrBackup(shownDayEntries); const ids = new Set(shownDayEntries.map((e) => e.id)); setEntries((p) => p.filter((e) => !ids.has(e.id))); }} />
            )}
          </div>
        )}
        <div className="mt-1 flex flex-col gap-1">
          {dayEntries.length === 0 && <p className="text-sm text-slate-400">{t("この日の記録はまだありません。")}</p>}
          {effDayAggregate ? dayAggEntries.map((a) => (
            <div key={a.label} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/50 px-3 py-1.5 ring-1 ring-slate-700">
              <span className="flex-1 text-sm"><span className="font-semibold">{a.label}</span><span className="ml-1 text-xs text-slate-400">({a.count}{t("件")})</span></span>
              <span className="font-mono text-[11px] text-slate-400">{dayAggTotal > 0 ? Math.round((a.total / dayAggTotal) * 100) : 0}%</span>
              <span className="font-mono text-sm">{fmtMin(a.total)}</span>
            </div>
          )) : shownDayEntries.map((e) => (
            <div key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900/50 px-3 py-1.5 ring-1 ring-slate-700">
              {/* 用途名タップでその日の用途フィルターをトグルする（フィルターのチップ経由でしか絞れず、各行から直接その用途だけに切り替えられなかったため。割り勘の支払者名タップ・保証書の購入店名タップと同じ行内ジャンプ型。もう一度タップすると解除できる） */}
              <span className="flex-1 text-sm">{editEntryId === e.id ? (<span className="inline-flex flex-wrap gap-1 align-middle"><input autoFocus className={`${IN} w-32`} value={editEntryLabel} onChange={(ev) => setEditEntryLabel(ev.target.value)} placeholder={t("アプリ／用途（例：動画）")} onKeyDown={(ev) => { if (ev.key === "Enter") saveEntryLabel(); if (ev.key === "Escape") { setEditEntryId(null); setEditEntryLabel(""); } }} /><button className={BTN2} onClick={saveEntryLabel}>{t("保存")}</button><button className={BTN2} onClick={() => { setEditEntryId(null); setEditEntryLabel(""); }}>{t("キャンセル")}</button></span>) : (<button className="font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-pressed={effDayLabelFilter === e.label} aria-label={`${e.label}：${t("アプリ／用途（例：動画）")}`} title={t("アプリ／用途（例：動画）")} onClick={() => setDayLabelFilter((v) => (v === e.label ? "" : e.label))}>{e.label}</button>)}</span>
              <span className="font-mono text-[11px] text-slate-400" title={`${date.replaceAll("-", "/")} ${t("の合計")}`}>{selTotal > 0 ? Math.round((e.minutes / selTotal) * 100) : 0}%</span>
              {editEntryMinId === e.id ? (
                <span className="inline-flex flex-wrap gap-1 align-middle">
                  <input autoFocus className={`${IN} w-24 font-mono`} type="text" inputMode="numeric" value={editEntryMinVal} onChange={(ev) => setEditEntryMinVal(normNum(ev.target.value))} placeholder="30" onKeyDown={(ev) => { if (ev.key === "Enter") saveEntryMin(); if (ev.key === "Escape") { setEditEntryMinId(null); setEditEntryMinVal(""); } }} />
                  <button className={BTN2} onClick={saveEntryMin}>{t("保存")}</button>
                  <button className={BTN2} onClick={() => { setEditEntryMinId(null); setEditEntryMinVal(""); }}>{t("キャンセル")}</button>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono text-sm">{fmtMin(e.minutes)}</span>
                  <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}：${t("分")}`} title={t("分")} onClick={() => { setEditEntryMinId(e.id); setEditEntryMinVal(String(e.minutes)); }}><LucideGlyph name="pencil" size={13} /></button>
                </span>
              )}
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${e.label}：-30${t("分")}`} title={`-30${t("分")}`} disabled={e.minutes <= 30} style={e.minutes <= 30 ? { opacity: 0.4 } : undefined} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, minutes: Math.max(1, x.minutes - 30) } : x)))}>-30</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}：+30${t("分")}`} title={`+30${t("分")}`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, minutes: x.minutes + 30 } : x)))}>+30</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}：${t("日付")}→${t("前の日")}`} title={`${t("日付")}：${t("前の日")}`} onClick={() => shiftEntryDate(e, -1)}>‹</button>
              <button className="font-mono text-sm text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20 disabled:opacity-40 disabled:cursor-not-allowed" aria-label={`${e.label}：${t("日付")}→${t("次の日")}`} title={`${t("日付")}：${t("次の日")}`} disabled={e.date >= todayStr()} style={e.date >= todayStr() ? { opacity: 0.4 } : undefined} onClick={() => shiftEntryDate(e, 1)}>›</button>
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}の名前を変更`} title={t("アプリ／用途（例：動画）")} onClick={() => { setEditEntryId(e.id); setEditEntryLabel(e.label); }}><LucideGlyph name="pencil" size={13} /></button>
              <span><CopyBtn text={`${e.date.replaceAll("-", "/")}：${e.label} ${fmtMin(e.minutes)}`} label={t("コピー")} /></span>
              {e.date !== todayStr() && (
                <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}：${t("日付")}→${todayStr().replaceAll("-", "/")}`} title={`${t("日付")}：${todayStr().replaceAll("-", "/")}`} onClick={() => setEntries((p) => p.map((x) => (x.id === e.id ? { ...x, date: todayStr() } : x)))}><LucideGlyph name="calendar-days" size={14} /></button>
              )}
              <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}を複製`} title={t("コピー")} onClick={() => setEntries((p) => [...p, { ...e, id: Date.now() + Math.random() }])}><LucideGlyph name="copy" size={13} /></button>
              <button className="text-rose-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${e.label}を削除`} onClick={() => { setDeletedScrBackup([e]); setEntries((p) => p.filter((x) => x.id !== e.id)); }}><LucideGlyph name="x" size={13} /></button>
            </div>
          ))}
        </div>
      </div>
      {labelTotals.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className={SECT}>{t("用途別の累計")}</div>
            <span className="ml-auto flex flex-wrap gap-2">
              {labelTotals.length > 1 && (
                <button className={labelSortAsc ? BTN : BTN2} aria-pressed={labelSortAsc} onClick={() => setLabelSortAsc((v) => !v)}>{t("時間")} <LucideGlyph name="chevron-up" size={12} /></button>
              )}
              {labelTotalsDisplay.length > 8 && (
                <button className={labelShowAll ? BTN : BTN2} aria-pressed={labelShowAll} onClick={() => setLabelShowAll((v) => !v)}>{t("すべて")} ({labelTotalsDisplay.length})</button>
              )}
              <CopyBtn text={labelTotalsText} label={`${t("用途別の累計")}をコピー`} />
              <CopyBtn text={csv} label={t("CSVでコピー")} />
              <DownloadBtn text={csv} filename="screentime-entries.csv" label={t("ダウンロード")} />
              <DownloadBtn text={labelTotalsCsv} filename="screentime-labels.csv" label={`${t("用途別の累計")}：${t("ダウンロード")}`} />
              {entries.length > 1 && (
                <DangerBtn ariaLabel={`${t("用途別の累計")}：${t("すべて")}を削除`} label={`✕ ${t("すべて")} (${entries.length}${t("件")})`} onAction={() => { setDeletedScrBackup(entries); setEntries([]); }} />
              )}
            </span>
          </div>
          {renameLabelFrom && entries.some((e) => e.label === renameLabelFrom) && (
            <div className="mt-2 flex flex-wrap gap-2">
              <input autoFocus className={`${IN} min-w-32 flex-1`} value={renameLabelVal} onChange={(e) => setRenameLabelVal(e.target.value)} placeholder={t("アプリ／用途（例：動画）")} onKeyDown={(e) => { if (e.key === "Enter") renameLabel(); if (e.key === "Escape") { setRenameLabelFrom(""); setRenameLabelVal(""); } }} />
              <button className={BTN} onClick={renameLabel}>{t("保存")}</button>
              <button className={BTN2} onClick={() => { setRenameLabelFrom(""); setRenameLabelVal(""); }}>{t("キャンセル")}</button>
            </div>
          )}
          <div className="mt-1 flex flex-col gap-1">
            {shownLabelTotals.map(([lb, total]) => {
              const allMinutes = entries.reduce((s, e) => s + e.minutes, 0);
              const pct = allMinutes > 0 ? Math.round((total / allMinutes) * 100) : 0;
              const lbCount = entries.filter((e) => e.label === lb).length;
              // この用途を記録した日数（件数だけでは「何回かに分けただけか、何日も使ったか」が読めないため、その用途がある日の数も示す）
              const lbDays = new Set(entries.filter((e) => e.label === lb).map((e) => e.date)).size;
              // この用途の1件あたり平均（合計と件数だけでは1回あたりの長さが読めないため平均も示す）
              const lbAvg = lbCount > 0 ? Math.round(total / lbCount) : 0;
              // この用途の直近7日の合計（全期間の累計だけでは最近の使い方の偏りが読めないため、直近1週間分も切り出して示す）
              const lbWeek = entries.filter((e) => e.label === lb && e.date >= labelWeekStart).reduce((s, e) => s + e.minutes, 0);
              // この用途の直近30日の合計（直近7日合計だけでは月単位の偏りが読めないため、30日分も切り出して示す）
              const lb30 = entries.filter((e) => e.label === lb && e.date >= label30Start).reduce((s, e) => s + e.minutes, 0);
              // この用途の今日の合計（直近7日・30日の合計だけでは「今日その用途をどれだけ使ったか」が読めず、今日の合計KPIは全体分しか無かったため、用途ごとに今日分も切り出して示す）
              const lbToday = entries.filter((e) => e.label === lb && e.date === todayStr()).reduce((s, e) => s + e.minutes, 0);
              // この用途の最新の記録日（用途名タップでその日へジャンプし、直近いつ使ったかをその日の記録で確認できる）
              const lbLatest = entries.filter((e) => e.label === lb).reduce<string | null>((mx, e) => (mx === null || e.date > mx ? e.date : mx), null);
              // この用途の最大の1件（1回で最も長く使った記録）。累計・平均だけでは突出した1回が読めないため、その時間と日付を示し、タップでその日へジャンプできる
              const lbMax = entries.filter((e) => e.label === lb).reduce<ScreenEntry | null>((mx, e) => (mx === null || e.minutes > mx.minutes ? e : mx), null);
              // この用途の最小の1件（1回で最も短く使った記録）。「1件の最大」とは別に一番短い1回も示し、タップでその日へジャンプできる
              const lbMin = entries.filter((e) => e.label === lb).reduce<ScreenEntry | null>((mn, e) => (mn === null || e.minutes < mn.minutes ? e : mn), null);
              return (
              <div key={lb} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5 ring-1 ring-slate-700">
                <span className="flex-1 text-sm">{lbLatest ? <button className="font-semibold underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${lb}：${lbLatest.replaceAll("-", "/")}`} title={lbLatest.replaceAll("-", "/")} onClick={() => setDate(lbLatest)}>{lb}</button> : lb}<span className="ml-1 text-xs text-slate-400">({lbCount}{t("件")} ／ {lbDays}{t("日")} ／ {t("1件あたりの平均")} {fmtMin(lbAvg)}{lbLatest ? ` ／ ${lbLatest.replaceAll("-", "/")}` : ""}{lbWeek > 0 ? ` ／ ${t("直近7日の合計")} ${fmtMin(lbWeek)}` : ""}{lb30 > 0 ? ` ／ ${t("直近30日の合計")} ${fmtMin(lb30)}` : ""}{lbToday > 0 ? ` ／ ${t("今日の合計")} ${fmtMin(lbToday)}` : ""})</span>{lbMax && lbCount > 1 ? <span className="ml-1 text-xs text-slate-400">／ {t("1件の最大")} <button className="font-mono font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${lb}：${t("1件の最大")} ${fmtMin(lbMax.minutes)} ${lbMax.date.replaceAll("-", "/")}`} title={lbMax.date.replaceAll("-", "/")} onClick={() => setDate(lbMax.date)}>{fmtMin(lbMax.minutes)}</button>（{lbMax.date.replaceAll("-", "/")}）</span> : null}{lbMin && lbMax && lbCount > 1 && lbMin.id !== lbMax.id ? <span className="ml-1 text-xs text-slate-400">／ {t("1件の最小")} <button className="font-mono font-semibold text-slate-200 underline decoration-dotted underline-offset-2 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${lb}：${t("1件の最小")} ${fmtMin(lbMin.minutes)} ${lbMin.date.replaceAll("-", "/")}`} title={lbMin.date.replaceAll("-", "/")} onClick={() => setDate(lbMin.date)}>{fmtMin(lbMin.minutes)}</button>（{lbMin.date.replaceAll("-", "/")}）</span> : null}</span>
                <span className="h-2 w-24 overflow-hidden rounded-full bg-slate-700/70" role="img" aria-label={`${lb}：${pct}%`}>
                  <span className="block h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                </span>
                <span className="w-10 text-right font-mono text-xs text-slate-400">{pct}%</span>
                <span className="font-mono text-sm">{fmtMin(total)}</span>
                {/* 用途別累計1件だけの単品コピー（累計全体のテキストコピーとは別に、この用途だけを共有できる） */}
                <span><CopyBtn text={`${lb}：${fmtMin(total)}（${lbCount}${t("件")} ／ ${lbDays}${t("日")} ／ ${pct}% ／ ${t("1件あたりの平均")} ${fmtMin(lbAvg)}${lbToday > 0 ? ` ／ ${t("今日の合計")} ${fmtMin(lbToday)}` : ""}）`} label={t("コピー")} /></span>
                <button className="text-sky-400 rounded transition-colors hover:bg-slate-200/60 active:bg-slate-300/60 dark:hover:bg-white/10 dark:active:bg-white/20" aria-label={`${lb}の名前を変更`} title={t("アプリ／用途（例：動画）")} onClick={() => { setRenameLabelFrom(lb); setRenameLabelVal(lb); }}><LucideGlyph name="pencil" size={13} /></button>
                {/* 用途の全記録削除は一括削除なのに単タップ即実行だったため、他の一括削除と同じ DangerBtn の2段階確認を通して誤タップで用途ごと消える事故を防ぐ（削除自体は従来どおり控えに残り「元に戻す」で復元できる） */}
                {lbCount > 1 && (
                  <DangerBtn className="text-rose-400" ariaLabel={`${lb}の記録をすべて削除`} label="✕" onAction={() => { setDeletedScrBackup(entries.filter((e) => e.label === lb)); setEntries((p) => p.filter((e) => e.label !== lb)); }} />
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
