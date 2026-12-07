"use client";
import { only, phoneOk } from "@/lib/input";
import { useState } from "react";
import { CalendarClock, Clock, Phone, Users, UserPlus, X, Armchair } from "lucide-react";
import { useDB, actions, activeSessionFor, dayKey } from "@/lib/store";
import { peso } from "@/lib/billing";
import type { Reservation } from "@/lib/types";
import { Btn, Card, Chip, cx, Empty, Field, inputCls, Modal, PageHeader, Segmented, Stat, useNow } from "./ui";
import TableSheet from "./TableSheet";
import { DatePicker, TimePicker, FieldError, fmt12 } from "./pickers";

const DAY = 86_400_000;
const TIMES = ["14:00", "16:00", "18:00", "19:00", "20:00", "21:00"];
const dayName = (key: string, now: number) =>
  key === dayKey(now) ? "Today" : key === dayKey(now + DAY) ? "Tomorrow" : new Date(key + "T00:00").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });

export default function Reservations() {
  const d = useDB();
  const now = useNow(30000);
  const [kind, setKind] = useState<"book" | "wait">("book");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [time, setTime] = useState("");
  const [date, setDate] = useState(""); // blank = today
  const [party, setParty] = useState(4);
  const [errors, setErrors] = useState<{ name?: string; time?: string; phone?: string }>({});
  const [tableId, setTableId] = useState("");
  const [seating, setSeating] = useState<Reservation | null>(null);
  const [sheet, setSheet] = useState<{ tableId: string; name: string } | null>(null);

  const today = dayKey(now);
  const dateOf = (r: Reservation) => r.date ?? dayKey(r.createdAt ?? now);
  const booked = d.reservations.filter((r) => r.status === "booked").sort((a, b) => (dateOf(a) + a.time).localeCompare(dateOf(b) + b.time));
  const days = Array.from(new Set(booked.map(dateOf)));
  const day = date || today;
  const waiting = d.reservations.filter((r) => r.status === "waitlist").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const freeTables = d.tables.filter((t) => !activeSessionFor(d, t.id) && !t.closed);
  const nowHHMM = new Date(now).toTimeString().slice(0, 5);

  const seat = (r: Reservation, tId: string) => {
    actions.setReservation(r.id, "seated");
    setSeating(null);
    setSheet({ tableId: tId, name: r.name });
  };

  const person = (r: Reservation) => (
    <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-surface2 font-display text-lg font-black">{r.name.slice(0, 1).toUpperCase()}</span>
      <div className="min-w-0">
        <div className="truncate font-semibold">{r.name}</div>
        <div className="flex flex-wrap items-center gap-x-3 text-xs text-mute">
          <span className="inline-flex items-center gap-1"><Users size={12} />{r.partySize} {r.partySize === 1 ? "guest" : "guests"}</span>
          {r.phone && <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 hover:text-amber"><Phone size={12} />{r.phone}</a>}
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader title="Bookings" sub="Reserve a table for later, or keep a queue for walk-ins when everything is busy.">
        <Chip tone="violet"><CalendarClock size={13} />{booked.length} booked</Chip>
        <Chip tone="amber"><Clock size={13} />{waiting.length} waiting</Chip>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <Card title="Add to the list">
          <form noValidate className="space-y-3" onSubmit={(e) => {
            e.preventDefault();
            const found = { name: name.trim() ? undefined : "Type the guest's name.", time: kind === "book" && !time ? "Choose what time they are coming." : undefined, phone: phoneOk(phone) ? undefined : "Type a full phone number, or leave it blank." };
            setErrors(found);
            if (found.name || found.time || found.phone) return;
            actions.addReservation(name.trim(), phone.trim(), time, party, kind === "wait" ? undefined : tableId || undefined, kind === "wait", kind === "wait" ? undefined : day);
            setName(""); setPhone(""); setTime(""); setTableId(""); setDate("");
          }}>
            <Segmented value={kind} onChange={setKind} options={[{ id: "book", label: "Reservation" }, { id: "wait", label: "Waitlist" }]} />
            <div>
              <Field label="Name"><input className={cx(inputCls, errors.name && "!border-danger")} value={name} onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: undefined })); }} placeholder="Guest name" maxLength={40} /></Field>
              <FieldError>{errors.name}</FieldError>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Phone"><input className={inputCls} inputMode="tel" onInput={only.phone} value={phone} onChange={(e) => { setPhone(e.target.value); setErrors((x) => ({ ...x, phone: undefined })); }} placeholder="09xx" /></Field>
              <Field label="Guests">
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Fewer" className="grid h-12 w-11 place-items-center rounded-xl bg-surface2 text-lg font-bold" onClick={() => setParty((p) => Math.max(1, p - 1))}>-</button>
                  <input className={cx(inputCls, "num px-1 text-center font-bold")} inputMode="numeric" onInput={only.whole} value={party} onChange={(e) => setParty(Math.max(1, parseInt(e.target.value) || 1))} />
                  <button type="button" aria-label="More" className="grid h-12 w-11 place-items-center rounded-xl bg-surface2 text-lg font-bold" onClick={() => setParty((p) => p + 1)}>+</button>
                </div>
              </Field>
            </div>
            <FieldError>{errors.phone}</FieldError>
            {kind === "book" && (
              <>
                <div>
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Day</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([[today, "Today"], [dayKey(now + DAY), "Tomorrow"]] as const).map(([k, label]) => (
                      <button key={label} type="button" onClick={() => setDate(k)} className={cx("min-h-12 rounded-xl border text-sm font-bold transition", day === k ? "border-amber bg-amber/10 text-amber" : "border-line text-mute hover:text-ink")}>{label}</button>
                    ))}
                  </div>
                  <div className="mt-1.5"><DatePicker value={day} min={today} onChange={setDate} /></div>
                </div>
                <div>
                  <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-mute">Time</span>
                  <TimePicker value={time} invalid={!!errors.time} onChange={(v) => { setTime(v); setErrors((x) => ({ ...x, time: undefined })); }} />
                  <FieldError>{errors.time}</FieldError>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TIMES.map((x) => <button key={x} type="button" onClick={() => { setTime(x); setErrors((v) => ({ ...v, time: undefined })); }} className={cx("num min-h-10 rounded-lg border text-sm font-bold transition", time === x ? "border-amber bg-amber text-night" : "border-line hover:border-mute")}>{fmt12(x)}</button>)}
                </div>
                <Field label="Table">
                  <div className="grid grid-cols-5 gap-1.5">
                    <button type="button" onClick={() => setTableId("")} className={cx("col-span-5 min-h-10 rounded-lg border text-sm font-semibold transition", !tableId ? "border-amber bg-amber/10 text-amber" : "border-line text-mute")}>Assign later</button>
                    {d.tables.map((t) => {
                      const busy = (day === today && !!activeSessionFor(d, t.id)) || !!t.closed;
                      return (
                        <button key={t.id} type="button" disabled={busy} onClick={() => setTableId(t.id)} className={cx("num min-h-10 rounded-lg border text-sm font-bold transition disabled:opacity-30", tableId === t.id ? "border-amber bg-amber text-night" : "border-line hover:border-mute")}>{t.number}</button>
                      );
                    })}
                  </div>
                </Field>
              </>
            )}
            <Btn v="primary" size="lg" type="submit" className="w-full"><UserPlus size={17} className="mr-2 inline -mt-0.5" />{kind === "book" ? "Save reservation" : "Add to waitlist"}</Btn>
          </form>
        </Card>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Booked today" value={String(booked.filter((r) => dateOf(r) === today).length)} Icon={CalendarClock} />
            <Stat label="Waiting now" value={String(waiting.length)} Icon={Clock} />
            <Stat label="Free tables" value={`${freeTables.length}/${d.tables.length}`} Icon={Armchair} accent />
          </div>

          <Card title="Reservations">
            {booked.length === 0 ? <Empty Icon={CalendarClock} title="No reservations" hint="Add one on the left. Reserved tables show up on the Floor." /> : (
              <div className="space-y-5">
                {days.map((k) => (
              <section key={k}>
              <h3 className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-amber">{dayName(k, now)}<span className="h-px flex-1 bg-line" /></h3>
              <ul className="space-y-2">
                {booked.filter((r) => dateOf(r) === k).map((r) => {
                  const late = k < today || (k === today && r.time < nowHHMM);
                  return (
                    <li key={r.id} className={cx("flex flex-wrap items-center gap-3 rounded-2xl border bg-night p-3", late ? "border-ember/60" : "border-line")}>
                      <div className="w-20 text-center"><div className={cx("num font-display text-lg font-black", late ? "text-ember" : "text-violet")}>{fmt12(r.time)}</div>{late && <div className="text-[10px] font-bold uppercase text-ember">Overdue</div>}</div>
                      <div className="min-w-0 flex-1 basis-44">{person(r)}</div>
                      <div className="ml-auto flex items-center gap-2">
                        {r.tableId ? <Chip tone="violet">{d.tables.find((t) => t.id === r.tableId)?.name}</Chip> : <Chip>No table yet</Chip>}
                        <Btn size="sm" v="primary" onClick={() => (r.tableId && !activeSessionFor(d, r.tableId) ? seat(r, r.tableId) : setSeating(r))}>Seat</Btn>
                        <button aria-label="Cancel reservation" className="grid h-10 w-10 place-items-center rounded-lg text-mute hover:bg-surface2 hover:text-danger" onClick={() => actions.setReservation(r.id, "cancelled")}><X size={18} /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              </section>
                ))}
              </div>
            )}
          </Card>

          <Card title="Waitlist" hint="First come, first served.">
            {waiting.length === 0 ? <Empty Icon={Users} title="Nobody waiting" hint="When all tables are busy, add walk-ins here and seat them in order." /> : (
              <ol className="space-y-2">
                {waiting.map((r, i) => {
                  const mins = Math.max(0, Math.floor((now - (r.createdAt ?? now)) / 60000));
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-night p-3">
                      <span className="num grid h-9 w-9 place-items-center rounded-full bg-amber/15 font-black text-amber">{i + 1}</span>
                      <div className="min-w-0 flex-1 basis-44">{person(r)}</div>
                      <div className="ml-auto flex items-center gap-2">
                        <Chip tone={mins >= 20 ? "danger" : mins >= 10 ? "amber" : "mute"}>{mins < 1 ? "Just added" : `${mins} min`}</Chip>
                        <Btn size="sm" v="primary" disabled={freeTables.length === 0} onClick={() => setSeating(r)}>Seat</Btn>
                        <button aria-label="Remove from waitlist" className="grid h-10 w-10 place-items-center rounded-lg text-mute hover:bg-surface2 hover:text-danger" onClick={() => actions.setReservation(r.id, "cancelled")}><X size={18} /></button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      </div>

      {seating && (
        <Modal title={`Seat ${seating.name}`} onClose={() => setSeating(null)}>
          <p className="mb-3 text-sm text-mute">Choose a free table for {seating.partySize} {seating.partySize === 1 ? "guest" : "guests"}.</p>
          {freeTables.length === 0 ? <p className="text-sm text-ember">All tables are busy right now.</p> : (
            <div className="grid grid-cols-2 gap-2">
              {freeTables.map((t) => (
                <button key={t.id} onClick={() => seat(seating, t.id)} className="rounded-xl border border-line bg-night p-3 text-left transition hover:border-amber">
                  <div className="font-display text-lg font-black">{t.name}</div>
                  <div className="text-xs text-mute">{t.group} · {peso(d.ratePlans.find((p) => p.id === t.ratePlanId)?.hourlyRate ?? 0).replace(".00", "")}/hr</div>
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
      {sheet && <TableSheet tableId={sheet.tableId} customerName={sheet.name} onClose={() => setSheet(null)} />}
    </div>
  );
}
