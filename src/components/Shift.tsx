"use client";
import { only } from "@/lib/input";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Banknote, ChevronDown, Lock, LockOpen, Minus, Plus, Receipt, Wallet } from "lucide-react";
import { useDB, actions, openShift, openBills, shiftReport } from "@/lib/store";
import { fmtDur, fmtTime, peso } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import { inUse, METHODS, statementTotal } from "@/lib/payments";
import type { PayMethod } from "@/lib/types";
import { Btn, Card, Chip, cx, Empty, Field, inputCls, Modal, PageHeader, Stat, useNow } from "./ui";

type Report = ReturnType<typeof shiftReport>;
const DENOMS = [1000, 500, 200, 100, 50, 20, 10, 5, 1];

function Row({ k, v, bold, tone }: { k: string; v: string; bold?: boolean; tone?: "ok" | "danger" }) {
  return (
    <div className={cx("flex items-baseline justify-between py-1.5 text-sm", bold && "mt-1 border-t border-line pt-2.5 text-base font-bold")}>
      <span className={bold ? "" : "text-mute"}>{k}</span>
      <span className={cx("num font-semibold", tone === "ok" && "text-ok", tone === "danger" && "text-danger", bold && "font-display text-lg font-black")}>{v}</span>
    </div>
  );
}

function ReportBody({ r }: { r: Report }) {
  const v = r.shift.variance;
  return (
    <div>
      <Row k="Bills" v={String(r.bills.length)} />
      <Row k="Table time sales" v={peso(r.timeSales)} />
      <Row k="Food and drink sales" v={peso(r.itemSales)} />
      <Row k="Discounts" v={"-" + peso(r.discounts)} />
      <Row k="Net sales" v={peso(r.sales)} bold />
      <div className="my-3 h-px bg-line" />
      {METHODS.filter((m) => m.id === "cash" || r.pay[m.id] > 0).map((m) => <Row key={m.id} k={`${m.label} payments`} v={peso(r.pay[m.id])} />)}
      <div className="my-3 h-px bg-line" />
      <Row k="Starting cash" v={peso(r.shift.startingCash)} />
      <Row k="Cash in and out" v={(r.moves >= 0 ? "+" : "-") + peso(Math.abs(r.moves))} />
      <Row k="Expected cash in drawer" v={peso(r.expectedCash)} bold />
      {r.shift.countedCash !== undefined && <Row k="Counted" v={peso(r.shift.countedCash)} />}
      {METHODS.filter((m) => m.statement).map((m) => {
        const seen = statementTotal(r.shift, m.id);
        if (seen === undefined) return null;
        const gap = Math.round((seen - r.pay[m.id]) * 100) / 100;
        return <Row key={m.id} k={`${m.label} on the statement`} v={`${peso(seen)}${gap ? ` (${gap > 0 ? "over" : "short"} ${peso(Math.abs(gap))})` : " (matches)"}`} tone={gap ? "danger" : "ok"} />;
      })}
      {v !== undefined && <Row k="Variance" v={v === 0 ? "Balanced" : (v > 0 ? "+" : "-") + peso(Math.abs(v))} tone={v === 0 ? "ok" : "danger"} />}
    </div>
  );
}

export default function Shift() {
  const d = useDB();
  const user = useUser();
  const now = useNow(30000);
  const shift = openShift(d);
  const by = user?.name ?? "?";
  const [cash, setCash] = useState("");
  const [moveAmt, setMoveAmt] = useState("");
  const [moveWhy, setMoveWhy] = useState("");
  const [moveDir, setMoveDir] = useState<1 | -1>(1);
  const [closing, setClosing] = useState(false);
  const unpaid = openBills(d);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [seen, setSeen] = useState<Partial<Record<PayMethod, string>>>({});

  const history = d.shifts.filter((s) => s.closedAt);
  const counted = DENOMS.reduce((a, n) => a + n * (counts[n] ?? 0), 0);

  return (
    <div>
      <PageHeader title="Shift" sub={shift ? `Open since ${fmtTime(shift.openedAt)}, opened by ${shift.openedBy}` : "Open a shift to start taking payments."}>
        {shift ? <Chip tone="ok"><LockOpen size={13} />Shift open, {fmtDur(Math.max(0, now - shift.openedAt)).slice(0, 5)}</Chip> : <Chip><Lock size={13} />No shift open</Chip>}
      </PageHeader>

      {!shift && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <Card title="Open a shift" hint="Count the cash in the drawer before you start.">
            <Field label="Starting cash (peso)">
              <input autoFocus className={cx(inputCls, "num text-2xl font-bold")} inputMode="decimal" onInput={only.money} value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0.00" />
            </Field>
            <div className="mt-2 flex flex-wrap gap-2">
              {[500, 1000, 2000, 3000, 5000].map((n) => <Btn key={n} size="sm" onClick={() => setCash(String(n))}>{peso(n).replace(".00", "")}</Btn>)}
            </div>
            <Btn v="primary" size="lg" className="mt-5 w-full" onClick={() => actions.openShift(by, parseFloat(cash) || 0)}><LockOpen size={18} className="mr-2 inline -mt-0.5" />Open shift</Btn>
          </Card>
          <Card title="Last closed shift">
            {history[0] ? <ReportBody r={shiftReport(d, history[0].id)} /> : <Empty Icon={Wallet} title="No shifts yet" hint="Closed shifts keep a full report here so the owner can check the cash." />}
          </Card>
        </div>
      )}

      {shift && (() => {
        const r = shiftReport(d, shift.id);
        return (
          <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Stat label="Net sales" value={peso(r.sales)} accent Icon={Receipt} hint={`${r.bills.length} bills`} />
              <Stat label="Cash sales" value={peso(r.pay.cash)} Icon={Banknote} hint={inUse(d.settings, r.pay).filter((m) => m.id !== "cash").map((m) => `${m.label} ${peso(r.pay[m.id])}`).join(" · ")} />
              <Stat label="Cash in and out" value={(r.moves >= 0 ? "+" : "-") + peso(Math.abs(r.moves))} Icon={ArrowDownToLine} hint={`${shift.cashMoves.length} movements`} />
              <Stat label="Expected in drawer" value={peso(r.expectedCash)} Icon={Wallet} hint={`Started with ${peso(shift.startingCash)}`} />
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Card title="X report" hint="Live totals for this shift. Nothing is closed.">
                <ReportBody r={r} />
              </Card>
              <div className="space-y-4">
                <Card title="Cash in and out" hint="Record money added to or taken out of the drawer.">
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    <button onClick={() => setMoveDir(1)} className={cx("flex min-h-12 items-center justify-center gap-2 rounded-xl border font-semibold transition", moveDir === 1 ? "border-ok bg-ok/10 text-ok" : "border-line text-mute")}><ArrowDownToLine size={17} />Cash in</button>
                    <button onClick={() => setMoveDir(-1)} className={cx("flex min-h-12 items-center justify-center gap-2 rounded-xl border font-semibold transition", moveDir === -1 ? "border-danger bg-danger/10 text-danger" : "border-line text-mute")}><ArrowUpFromLine size={17} />Cash out</button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[9rem_1fr]">
                    <input className={inputCls} inputMode="decimal" onInput={only.money} placeholder="Amount" value={moveAmt} onChange={(e) => setMoveAmt(e.target.value)} />
                    <input className={inputCls} placeholder="Reason, e.g. ice, change fund" value={moveWhy} onChange={(e) => setMoveWhy(e.target.value)} />
                  </div>
                  <Btn className="mt-2 w-full" disabled={!parseFloat(moveAmt) || !moveWhy.trim()} onClick={() => { actions.cashMove(by, moveDir * parseFloat(moveAmt), moveWhy.trim()); setMoveAmt(""); setMoveWhy(""); }}>Record movement</Btn>
                  {shift.cashMoves.length > 0 && (
                    <ul className="mt-4 divide-y divide-line/70 text-sm">
                      {shift.cashMoves.map((m) => (
                        <li key={m.id} className="flex items-center justify-between py-2">
                          <span><span className="num text-mute">{fmtTime(m.at)}</span> · {m.reason} <span className="text-xs text-mute">by {m.by}</span></span>
                          <span className={cx("num font-semibold", m.amount >= 0 ? "text-ok" : "text-danger")}>{m.amount >= 0 ? "+" : "-"}{peso(Math.abs(m.amount))}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card title="End of shift" hint="Count the drawer, compare with the expected cash, then close.">
                  {unpaid.length > 0 && <p className="mb-3 rounded-xl bg-ember/10 p-3 text-sm text-ember">Take payment first. Still open: <b>{unpaid.join(", ")}</b></p>}
                  <Btn v="danger" size="lg" className="w-full" disabled={unpaid.length > 0} onClick={() => { setCounts({}); setSeen({}); setClosing(true); }}><Lock size={18} className="mr-2 inline -mt-0.5" />Count cash and close shift</Btn>
                </Card>
              </div>
            </div>
          </>
        );
      })()}

      {history.length > 0 && (
        <Card className="mt-4" title="Shift history" hint="Tap a shift to see its Z report.">
          <ul className="divide-y divide-line/70">
            {history.slice(0, 30).map((s) => {
              const r = shiftReport(d, s.id);
              const isOpen = openId === s.id;
              return (
                <li key={s.id}>
                  <button onClick={() => setOpenId(isOpen ? null : s.id)} className="flex w-full items-center gap-3 py-3 text-left transition hover:bg-surface2/40">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{new Date(s.openedAt).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}</div>
                      <div className="text-xs text-mute">{fmtTime(s.openedAt)} to {fmtTime(s.closedAt!)} · {s.openedBy}{s.closedBy && s.closedBy !== s.openedBy ? ` to ${s.closedBy}` : ""}</div>
                    </div>
                    <span className="num font-display text-lg font-black text-amber">{peso(r.sales)}</span>
                    {s.variance === 0 ? <Chip tone="ok">Balanced</Chip> : <Chip tone="danger">{(s.variance ?? 0) > 0 ? "Over " : "Short "}{peso(Math.abs(s.variance ?? 0))}</Chip>}
                    <ChevronDown size={18} className={cx("text-mute transition", isOpen && "rotate-180")} />
                  </button>
                  {isOpen && <div className="mb-3 max-w-lg rounded-2xl bg-night p-4"><ReportBody r={r} /></div>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {closing && shift && unpaid.length === 0 && (() => {
        const r = shiftReport(d, shift.id);
        const diff = Math.round((counted - r.expectedCash) * 100) / 100;
        return (
          <Modal title="Count the drawer" onClose={() => setClosing(false)} wide>
            <div className="grid gap-5 md:grid-cols-[1fr_16rem]">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DENOMS.map((n) => (
                  <div key={n} className="flex items-center justify-between rounded-xl bg-night px-3 py-2">
                    <span className="num w-16 font-bold">{peso(n).replace(".00", "")}</span>
                    <div className="flex items-center gap-1">
                      <button aria-label="Less" className="grid h-10 w-10 place-items-center rounded-lg bg-surface2" onClick={() => setCounts((c) => ({ ...c, [n]: Math.max(0, (c[n] ?? 0) - 1) }))}><Minus size={16} /></button>
                      <input aria-label={`Count of ${n}`} className="num h-10 w-14 rounded-lg border border-line bg-surface text-center font-bold outline-none focus:border-amber" inputMode="numeric" onInput={only.whole} value={counts[n] ?? 0} onChange={(e) => setCounts((c) => ({ ...c, [n]: Math.max(0, parseInt(e.target.value) || 0) }))} />
                      <button aria-label="More" className="grid h-10 w-10 place-items-center rounded-lg bg-surface2" onClick={() => setCounts((c) => ({ ...c, [n]: (c[n] ?? 0) + 1 }))}><Plus size={16} /></button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-line bg-night p-4">
                <Row k="Expected" v={peso(r.expectedCash)} />
                <Row k="Counted" v={peso(counted)} />
                <Row k={diff === 0 ? "Balanced" : diff > 0 ? "Over by" : "Short by"} v={peso(Math.abs(diff))} bold tone={diff === 0 ? "ok" : "danger"} />
                <div className="mt-3 space-y-2 border-t border-line pt-3">
                  {inUse(d.settings, r.pay).filter((m) => m.statement).map((m) => (
                    <Field key={m.id} label={`${m.label} total (app shows ${peso(r.pay[m.id])})`}><input className={inputCls} inputMode="decimal" onInput={only.money} placeholder={m.statement} value={seen[m.id] ?? ""} onChange={(e) => setSeen({ ...seen, [m.id]: e.target.value })} /></Field>
                  ))}
                </div>
                <Btn v="danger" size="lg" className="mt-4 w-full" onClick={() => { actions.closeShift(by, counted, Object.fromEntries(Object.entries(seen).filter(([, v]) => v.trim()).map(([k, v]) => [k, parseFloat(v) || 0]))); setClosing(false); }}>Close shift</Btn>
                <p className="mt-2 text-center text-xs text-mute">A variance is saved in the shift report.</p>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
}
