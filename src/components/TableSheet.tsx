"use client";
import { only } from "@/lib/input";
import { FEATURES } from "@/lib/features";
import { useState } from "react";
import { Play, Pause, Plus, ArrowLeftRight, Wine, RotateCcw, Square, CalendarClock, Ban, ChevronLeft, Receipt, Infinity as Inf, Hourglass, Check } from "lucide-react";
import { useDB, actions, ordersFor, activeSessionFor, isManager, canTakePayment, computeCharges } from "@/lib/store";
import { minsForAmount, fmtDur, fmtMins, fmtTime, peso, playedMs, prepaidLeftMs, sessionState, isPaused, overtime } from "@/lib/billing";
import { useUser } from "@/lib/useUser";
import type { OrderItem } from "@/lib/types";
import { Btn, cx, Field, inputCls, ManagerGate, Modal, useNow } from "./ui";
import { STATE_META } from "./Floor";
import OrderPanel from "./OrderPanel";
import { TimePicker } from "./pickers";
import { CALL_LABEL, openCalls } from "@/lib/calls";
import Checkout from "./Checkout";

const START_BLOCKS = [60, 120, 180, 240]; // a table opens for at least 1 hour
const EXT_BLOCKS = [30, 60, 90, 120]; // 30 minutes can only be added once the first hour is done
type View = "main" | "order" | "checkout" | "transfer" | "pause" | "extend" | "void" | "close" | "reserve" | "end";
const EARLY_MINS = 5; // a session this new is not offered "Finish and bill" up front

export default function TableSheet({ tableId, onClose, startView = "main", customerName = "" }: { tableId: string; onClose: () => void; startView?: View; customerName?: string }) {
  const d = useDB();
  const user = useUser();
  const now = useNow(1000);
  const t = d.tables.find((x) => x.id === tableId)!;
  const s = activeSessionFor(d, tableId);
  const [mode, setMode] = useState<"open" | "prepaid">("open");
  const [mins, setMins] = useState(60);
  const [payAmt, setPayAmt] = useState("");
  const [planId, setPlanId] = useState(t?.ratePlanId);
  const [customer, setCustomer] = useState(customerName);
  const [view, setView] = useState<View>(startView);
  const [reason, setReason] = useState("");
  const [gate, setGate] = useState<null | "void">(null);
  const [coId, setCoId] = useState<string | null>(null);
  const [rName, setRName] = useState("");
  const [rTime, setRTime] = useState("");
  if (!t) return null;
  const by = user?.name ?? "?";
  const canPay = canTakePayment(user);
  const state = s ? sessionState(s, now) : t.closed ? "closed" : t.reservedFor ? "reserved" : "available";
  const meta = STATE_META[state];

  const waiting = !s ? d.tabs.find((x) => x.tableId === tableId && x.status === "open") : undefined;
  const waitingItems = waiting ? ordersFor(d, { tabId: waiting.id }).flatMap((o) => o.items).filter((i) => !i.voided) : [];
  if (view === "checkout" && coId) return <Checkout target={coId === waiting?.id ? { tabId: coId } : { sessionId: coId }} onClose={() => setView("main")} onDone={onClose} />;
  if (gate === "void" && s)
    return <ManagerGate user={user} title="Void session" onClose={() => setGate(null)} onOk={() => { setGate(null); setView("void"); setReason(""); }} />;

  const charges = s ? computeCharges(d, { sessionId: s.id }, now) : null;
  const ot = s ? overtime(s, now) : null;
  const free = d.tables.filter((x) => x.id !== tableId && !activeSessionFor(d, x.id) && !x.closed);
  const plan = d.ratePlans.find((p) => p.id === planId) ?? d.ratePlans[0];
  const playedMin = s ? playedMs(s, now) / 60000 : 0;
  const canHalf = !!s && (s.mode === "prepaid" ? s.prepaidMins >= 60 : playedMin >= 60);
  const prepaidLeft = s && s.mode === "prepaid" ? prepaidLeftMs(s, now) : 0;
  const timer = s ? (s.mode === "prepaid" && s.status === "active" && prepaidLeft >= 0 ? fmtDur(prepaidLeft) : ot ? "+" + fmtDur(ot.ms) : fmtDur(playedMs(s, now))) : "";
  const timerLabel = !s ? "" : s.status === "ended" ? "Total played" : s.mode === "prepaid" ? (prepaidLeft >= 0 ? "Time left" : "Overtime") : "Time played";
  const items = s ? ordersFor(d, { sessionId: s.id }).flatMap((o) => o.items).filter((i) => !i.voided && !i.billId) : [];
  const due = charges?.subtotal ?? 0;
  const early = !!s && s.mode === "open" && playedMin < EARLY_MINS;
  const wrappingUp = !!s && s.mode === "prepaid" && prepaidLeft <= 10 * 60000; // last 10 minutes or overtime
  const collect = () => { if (!s) return; setCoId(s.id); setView("checkout"); };

  return (
    <Modal title={t.name} onClose={onClose} side>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold", meta.chip)}><meta.Icon size={15} />{meta.label}</span>
        <span className="text-sm text-mute">{t.group}</span>
      </div>

      {openCalls([t]).map((c) => (
        <div key={c.kind} className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-ember bg-ember/15 p-3">
          <span className="font-bold text-ember">{CALL_LABEL[c.kind]} · {fmtTime(c.at)}{c.by ? ` · ${c.by} is on it` : ""}</span>
          <Btn size="sm" onClick={() => actions.endCall(tableId, c.kind)}>Done</Btn>
        </div>
      ))}

      {waiting && view === "main" && (
        <div className="mb-5 rounded-2xl border border-amber/60 bg-amber/10 p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-amber">Ordered from the table tablet</div>
          {waitingItems.map((i) => <OrderRow key={i.id} i={i} />)}
          <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2"><span className="font-semibold">To pay</span><span className="num font-display text-2xl font-black text-amber">{peso(computeCharges(d, { tabId: waiting.id }, now).subtotal)}</span></div>
          <p className="mt-1 text-xs text-mute">Starting the clock moves this onto the table&apos;s bill.</p>
          {canPay && <Btn className="mt-3 w-full" onClick={() => { setCoId(waiting.id); setView("checkout"); }}><Receipt size={16} className="mr-1.5 inline -mt-0.5" />Take payment for the order only</Btn>}
        </div>
      )}

      {/* ---------------- no session: start ---------------- */}
      {!s && view === "main" && !t.closed && (
        <div className="space-y-5">
          {t.reservedFor && <div className="rounded-xl border border-violet bg-violet/10 p-3 text-sm">Reserved for <b>{t.reservedFor.name}</b> at {t.reservedFor.time}</div>}

          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-mute">How will they play?</div>
            <div className="grid grid-cols-2 gap-2">
              {([["open", "Open time", "Pay for the minutes played. The bill is worked out when they finish.", Inf], ["prepaid", "Prepaid block", "A fixed length of time with a countdown. Going past it adds overtime.", Hourglass]] as const).map(([id, name, hint, Ic]) => (
                <button key={id} onClick={() => setMode(id)} className={cx("rounded-2xl border p-3 text-left transition", mode === id ? "border-amber bg-amber/10" : "border-line bg-night hover:border-mute")}>
                  <div className="flex items-center justify-between"><Ic size={20} className={mode === id ? "text-amber" : "text-mute"} />{mode === id && <Check size={16} className="text-amber" />}</div>
                  <div className="mt-2 font-bold">{name}</div>
                  <div className="mt-0.5 text-xs leading-snug text-mute">{hint}</div>
                </button>
              ))}
            </div>
          </div>

          {mode === "prepaid" && (
            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-mute">How long?</div>
              <div className="grid grid-cols-4 gap-2">
                {START_BLOCKS.map((b) => (
                  <button key={b} onClick={() => { setMins(b); setPayAmt(""); }} className={cx("rounded-xl border px-2 py-2.5 text-center transition", mins === b ? "border-amber bg-amber/10" : "border-line bg-night hover:border-mute")}>
                    <div className="font-bold">{fmtMins(b)}</div>
                    <div className="num text-xs text-mute">{peso((b / 60) * plan.hourlyRate).replace(".00", "")}</div>
                  </button>
                ))}
              </div>
              <div className="mt-3 rounded-2xl border border-line bg-night p-3">
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-[.14em] text-mute">Or enter what they are paying</label>
                <div className="flex items-center gap-3">
                  <input className={cx(inputCls, "num max-w-36 text-lg font-bold")} inputMode="decimal" onInput={only.money} placeholder="e.g. 225" value={payAmt}
                    onChange={(e) => { setPayAmt(e.target.value); const m = minsForAmount(parseFloat(e.target.value) || 0, plan); if (m >= plan.minimumMins) setMins(m); }} />
                  <span className="text-sm">
                    {!payAmt ? <span className="text-mute">The time is worked out from the price.</span>
                      : minsForAmount(parseFloat(payAmt) || 0, plan) >= plan.minimumMins
                        ? <>buys <b className="text-amber">{fmtMins(minsForAmount(parseFloat(payAmt) || 0, plan))}</b> at {peso(plan.hourlyRate).replace(".00", "")}/hr</>
                        : <span className="text-ember">Minimum is {fmtMins(plan.minimumMins)} ({peso((plan.minimumMins / 60) * plan.hourlyRate).replace(".00", "")})</span>}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-mute">Rate</div>
            <div className="grid gap-2 sm:grid-cols-3">
              {d.ratePlans.map((p) => (
                <button key={p.id} onClick={() => setPlanId(p.id)} className={cx("rounded-xl border p-3 text-left transition", planId === p.id ? "border-amber bg-amber/10" : "border-line bg-night hover:border-mute")}>
                  <div className="text-sm font-semibold">{p.name}</div>
                  <div className="num text-lg font-black text-amber">{peso(p.hourlyRate).replace(".00", "")}<span className="text-xs font-semibold text-mute">/hr</span></div>
                  <div className="text-[11px] text-mute">Min {p.minimumMins} min</div>
                </button>
              ))}
            </div>
          </div>

          <Field label="Customer name (optional)">
            <input className={inputCls} value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="e.g. Kuya Mark" />
          </Field>

          <div className="rounded-2xl border border-line bg-night p-3 text-sm">
            <div className="flex justify-between"><span className="text-mute">Starts</span><b className="num">Now, {fmtTime(now)}</b></div>
            {mode === "prepaid"
              ? <>
                <div className="mt-1 flex justify-between"><span className="text-mute">Ends</span><b className="num">{fmtTime(now + mins * 60000)}</b></div>
                <div className="mt-1 flex justify-between"><span className="text-mute">Block price</span><b className="num text-amber">{peso((mins / 60) * plan.hourlyRate)}</b></div>
              </>
              : <div className="mt-1 flex justify-between"><span className="text-mute">First {fmtMins(plan.minimumMins)} (minimum)</span><b className="num">{peso((plan.minimumMins / 60) * plan.hourlyRate)}</b></div>}
            {mode === "open" && <div className="mt-1 text-xs text-mute">{plan.roundingMins <= 1 ? `After that, ${peso(plan.hourlyRate / 60)} per minute.` : `After that, billed in ${plan.roundingMins}-minute steps.`}</div>}
          </div>

          <Btn v="primary" size="lg" className="w-full" onClick={() => { actions.startSession(by, tableId, planId, mode, mins, customer.trim()); setCustomer(""); }}>
            <Play size={18} className="mr-2 inline -mt-0.5" />Start {mode === "prepaid" ? fmtMins(mins) + " block" : "open time"}
          </Btn>
          <div className={cx("grid gap-2", FEATURES.bookings && "grid-cols-2")}>
            {FEATURES.bookings && <Btn v="ghost" onClick={() => setView("reserve")}><CalendarClock size={16} className="mr-1.5 inline -mt-0.5" />Reserve</Btn>}
            <Btn v="ghost" onClick={() => setView("close")}><Ban size={16} className="mr-1.5 inline -mt-0.5" />Close table</Btn>
          </div>
        </div>
      )}
      {!s && t.closed && view === "main" && (
        <div>
          <p className="mb-3 text-mute">{t.closedNote || "Closed / needs cleaning"}</p>
          <Btn v="primary" className="w-full" onClick={() => actions.setTableStatus(by, tableId, false)}>Reopen table</Btn>
        </div>
      )}
      {view === "reserve" && !s && (
        <div className="space-y-3">
          <Field label="Name"><input className={inputCls} value={rName} onChange={(e) => setRName(e.target.value)} /></Field>
          <div><span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Time</span><TimePicker value={rTime} onChange={setRTime} /></div>
          <div className="flex gap-2">
            <Btn className="flex-1" onClick={() => setView("main")}>Back</Btn>
            {t.reservedFor && <Btn v="danger" onClick={() => { actions.reserveTable(tableId, "", ""); setView("main"); }}>Clear</Btn>}
            <Btn v="primary" className="flex-1" disabled={!rName} onClick={() => { actions.reserveTable(tableId, rName, rTime); setView("main"); }}>Save</Btn>
          </div>
        </div>
      )}
      {view === "close" && !s && (
        <div className="space-y-3">
          <Field label="Note"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Needs cleaning, torn cloth..." /></Field>
          <div className="flex gap-2">
            <Btn className="flex-1" onClick={() => setView("main")}>Back</Btn>
            <Btn v="primary" className="flex-1" onClick={() => { actions.setTableStatus(by, tableId, true, reason); setView("main"); onClose(); }}>Close table</Btn>
          </div>
        </div>
      )}

      {/* ---------------- running session ---------------- */}
      {s && view === "main" && (
        <div className="space-y-4">
          <div className={cx("rounded-3xl border bg-night p-5 text-center", state === "overtime" ? "border-danger/60" : state === "ending" ? "border-ember/60" : "border-line")}>
            <div className="text-xs font-bold uppercase tracking-[.16em] text-mute">{timerLabel}{s.customer ? ` · ${s.customer}` : ""}</div>
            <div className={cx("num font-display text-6xl font-black tracking-tight", state === "overtime" && "text-danger", state === "ending" && "text-ember", state === "paused" && "text-slate")}>{timer}</div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-left text-xs">
              <div className="rounded-xl bg-surface p-2"><div className="text-mute">Started</div><div className="num text-sm font-bold">{fmtTime(s.startedAt)}</div></div>
              <div className="rounded-xl bg-surface p-2"><div className="text-mute">{s.mode === "prepaid" ? "Prepaid" : "Mode"}</div><div className="text-sm font-bold">{s.mode === "prepaid" ? fmtMins(s.prepaidMins) : "Open time"}</div></div>
              <div className="rounded-xl bg-surface p-2"><div className="text-mute">Rate</div><div className="num text-sm font-bold">{peso(s.plan.hourlyRate).replace(".00", "")}/hr</div></div>
            </div>
          </div>

          {ot && (
            <div className="rounded-2xl border border-danger/40 bg-danger/10 p-3 text-sm">
              <div className="font-bold text-danger">Over the prepaid time by {fmtMins(Math.round(ot.ms / 60000))}</div>
              <div className="mt-0.5 text-danger/80">{ot.charge > 0 ? `${peso(ot.charge)} will be added to the bill (${ot.mins} min at ${peso(s.plan.hourlyRate)}/hr).` : `Still inside the ${s.plan.graceMins}-minute grace period, no charge yet.`}</div>
              {s.status === "active" && <button className="mt-2 font-semibold text-amber underline" onClick={() => setView("extend")}>Extend the block instead</button>}
            </div>
          )}

          {s.status === "active" && (
            <div className={cx("grid gap-2", FEATURES.orders ? "grid-cols-2" : "grid-cols-3")}>
              {isPaused(s)
                ? <Btn v="primary" onClick={() => actions.resume(by, s.id)}><Play size={16} className="mr-1.5 inline -mt-0.5" />Resume</Btn>
                : <Btn onClick={() => { setReason(""); setView("pause"); }}><Pause size={16} className="mr-1.5 inline -mt-0.5" />Pause</Btn>}
              <Btn onClick={() => setView("extend")}><Plus size={16} className="mr-1.5 inline -mt-0.5" />Add time</Btn>
              <Btn onClick={() => setView("transfer")}><ArrowLeftRight size={16} className="mr-1.5 inline -mt-0.5" />Move table</Btn>
              {FEATURES.orders && <Btn onClick={() => setView("order")}><Wine size={16} className="mr-1.5 inline -mt-0.5" />Add order</Btn>}
            </div>
          )}
          {s.status === "ended" && (
            <div className={cx("grid gap-2", FEATURES.orders && "grid-cols-2")}>
              {FEATURES.orders && <Btn onClick={() => setView("order")}><Wine size={16} className="mr-1.5 inline -mt-0.5" />Add order</Btn>}
              <Btn onClick={() => actions.reopen(by, s.id)}><RotateCcw size={16} className="mr-1.5 inline -mt-0.5" />Resume playing</Btn>
            </div>
          )}

          <div className="rounded-2xl border border-line bg-night p-4">
            <div className="mb-2 text-xs font-bold uppercase tracking-[.14em] text-mute">Bill so far</div>
            <Row k={`Table time (${fmtMins(charges?.minutes ?? 0)})`} v={peso(charges?.timeAmount ?? 0)} />
            {s.prepaidPaid > 0 && <div className="py-0.5 text-sm text-ok">{peso(s.prepaidPaid)} of table time already paid</div>}
            {ot && ot.charge > 0 && <Row k={`includes overtime (${ot.mins} min)`} v={peso(ot.charge)} sub />}
            {items.map((i) => <OrderRow key={i.id} i={i} />)}
            {FEATURES.orders && items.length === 0 && <div className="py-1 text-sm text-mute">No food or drinks ordered.</div>}
            <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2">
              <span className="font-semibold">Total</span>
              <span className="num font-display text-2xl font-black text-amber">{peso(charges?.subtotal ?? 0)}</span>
            </div>
          </div>

          {s.pauses.length > 0 && (
            <div className="text-xs text-mute">Pauses: {s.pauses.map((p) => `${fmtTime(p.from)} to ${p.to ? fmtTime(p.to) : "now"} (${p.reason || "no reason"})`).join(", ")}</div>
          )}

          {!canPay && (s.status === "ended" || (s.mode === "prepaid" && due > 0)) && (
            <p className="rounded-xl bg-night px-3 py-2.5 text-center text-sm text-mute">The cashier takes payment, {peso(due)}.</p>
          )}
          {canPay && s.status === "ended" && (
            <Btn v="primary" size="lg" className="w-full" onClick={collect}><Receipt size={18} className="mr-2 inline -mt-0.5" />Take payment, {peso(due)}</Btn>
          )}
          {s.status === "active" && s.mode === "open" && !early && (
            <Btn v="primary" size="lg" className="w-full" onClick={() => actions.end(by, s.id)}><Square size={16} className="mr-2 inline -mt-0.5" />Finish and bill</Btn>
          )}
          {s.status === "active" && s.mode === "prepaid" && wrappingUp && (
            <Btn v="primary" size="lg" className="w-full" onClick={() => actions.end(by, s.id)}><Square size={16} className="mr-2 inline -mt-0.5" />{due > 0 ? "Finish and bill" : "Finish session"}</Btn>
          )}
          {canPay && s.status === "active" && s.mode === "prepaid" && due > 0 && (
            <Btn v={wrappingUp ? "soft" : "primary"} size="lg" className="w-full" onClick={collect}><Receipt size={18} className="mr-2 inline -mt-0.5" />Collect {peso(due)}, keep playing</Btn>
          )}
          {s.status === "active" && ((s.mode === "prepaid" && !wrappingUp) || early) && (
            <Btn v="ghost" size="sm" className="w-full" onClick={() => setView("end")}>End session early</Btn>
          )}
          <Btn v="ghost" size="sm" className="w-full text-danger" onClick={() => (isManager(user) ? (setReason(""), setView("void")) : setGate("void"))}>Void this session (mistake)</Btn>
        </div>
      )}

      {s && view === "end" && (
        <div className="space-y-3">
          <p className="rounded-2xl border border-ember/40 bg-ember/10 p-4 text-sm">
            Only <b>{fmtMins(Math.round(playedMin))}</b> played{s.mode === "prepaid" ? ` of ${fmtMins(s.prepaidMins)}` : ""}. Ending now stops the clock and the bill will be <b className="text-amber">{peso(due)}</b>. If this table was started by mistake, void it instead.
          </p>
          <div className="flex gap-2">
            <Btn className="flex-1" onClick={() => setView("main")}>Keep playing</Btn>
            <Btn v="primary" className="flex-1" onClick={() => { actions.end(by, s.id); setView("main"); }}>End now</Btn>
          </div>
        </div>
      )}
      {s && view === "pause" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {["Power cut", "Break", "Waiting for friend", "Table problem"].map((r) => <Btn key={r} size="sm" v={reason === r ? "primary" : "soft"} onClick={() => setReason(r)}>{r}</Btn>)}
          </div>
          <input className={inputCls} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2"><Btn className="flex-1" onClick={() => setView("main")}>Back</Btn><Btn v="primary" className="flex-1" onClick={() => { actions.pause(by, s.id, reason); setView("main"); }}>Pause clock</Btn></div>
        </div>
      )}
      {s && view === "extend" && (
        <div className="space-y-3">
          <p className="text-sm text-mute">Add a prepaid block. {s.mode === "open" ? "This switches the session to prepaid with a countdown." : "It is added to the time already prepaid."}</p>
          {!canHalf && <p className="rounded-xl bg-night px-3 py-2 text-xs text-mute">30 minutes can be added once the first hour is played.</p>}
          <div className="grid grid-cols-2 gap-2">
            {EXT_BLOCKS.map((b) => (
              <Btn key={b} size="lg" disabled={b % 60 !== 0 && !canHalf} onClick={() => { actions.extend(by, s.id, b); setView("main"); }}>
                + {fmtMins(b)}<span className="block text-xs font-normal text-mute">{peso((b / 60) * s.plan.hourlyRate)}</span>
              </Btn>
            ))}
          </div>
          <Btn className="w-full" onClick={() => setView("main")}>Back</Btn>
        </div>
      )}
      {s && view === "transfer" && (
        <div className="space-y-3">
          <p className="text-sm text-mute">Move this session to another table. Time keeps running.</p>
          <div className="grid grid-cols-3 gap-2">
            {free.map((x) => <Btn key={x.id} size="lg" onClick={() => { actions.transfer(by, s.id, x.id); onClose(); }}>{x.number}</Btn>)}
            {free.length === 0 && <p className="col-span-3 text-mute">No free tables.</p>}
          </div>
          <Btn className="w-full" onClick={() => setView("main")}>Back</Btn>
        </div>
      )}
      {s && view === "void" && (
        <div className="space-y-3">
          <p className="text-sm text-ember">This removes the session without charging. It is logged.</p>
          <input className={inputCls} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2"><Btn className="flex-1" onClick={() => setView("main")}>Back</Btn><Btn v="danger" className="flex-1" disabled={!reason.trim()} onClick={() => { actions.voidSession(by, s.id, reason); onClose(); }}>Void session</Btn></div>
        </div>
      )}
      {s && view === "order" && (
        <div>
          <button className="mb-3 inline-flex items-center text-sm font-semibold text-amber" onClick={() => setView("main")}><ChevronLeft size={16} className="mr-1" />Back to table</button>
          <OrderPanel compact target={{ sessionId: s.id }} />
        </div>
      )}
    </Modal>
  );
}

function OrderRow({ i }: { i: OrderItem }) {
  const tone = { new: "bg-surface2 text-mute", preparing: "bg-amber/15 text-amber", ready: "bg-ok text-night", served: "bg-surface2 text-mute" }[i.status];
  const label = { new: "Not sent", preparing: "Preparing", ready: "Ready", served: "Served" }[i.status];
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="min-w-0 flex-1 text-ink/90">{i.qty} x {i.name}{i.service === "takeout" ? " (take out)" : ""}{i.note && <span className="block text-xs text-ember">{i.note}</span>}</span>
      {i.station !== "none" && <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold", tone)}>{label}</span>}
      <span className="num w-20 text-right font-semibold">{peso(i.qty * i.price)}</span>
    </div>
  );
}

function Row({ k, v, sub }: { k: string; v: string; sub?: boolean }) {
  return (
    <div className={cx("flex justify-between gap-3 py-0.5 text-sm", sub && "pl-3 text-xs text-danger")}>
      <span className={sub ? "" : "text-ink/90"}>{k}</span><span className="num font-semibold">{v}</span>
    </div>
  );
}
