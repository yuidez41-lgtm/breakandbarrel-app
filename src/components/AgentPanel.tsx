"use client";
import { useEffect, useState } from "react";
import { Lightbulb, Plug, Printer, Vault, CircleCheck, CircleAlert } from "lucide-react";
import { agentCall, refreshAgent, setAgentLocal, setTableLight, useAgent } from "@/lib/agent";
import { useDB } from "@/lib/store";
import { logoRaster, receiptBytes, toBase64 } from "@/lib/escpos";
import type { Bill } from "@/lib/types";
import { Btn, cx, Field, inputCls } from "./ui";

interface Relay { kind: string; host: string; channel: number; on_url: string; off_url: string }
const blank: Relay = { kind: "", host: "", channel: 1, on_url: "", off_url: "" };

export default function AgentPanel() {
  const d = useDB();
  const { state, local, ready } = useAgent();
  const [printers, setPrinters] = useState<string[]>([]);
  const [relays, setRelays] = useState<Record<string, Relay>>({});
  const [printer, setPrinter] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      const p = await agentCall<{ printers: string[] }>("/printers");
      if (p.ok) setPrinters(p.printers);
      const c = await agentCall<{ config: { printer: string; relays: Record<string, Relay> } }>("/config");
      if (c.ok) { setPrinter(c.config.printer); setRelays(c.config.relays ?? {}); }
    })();
  }, [ready]);

  const say = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 5000); };
  const save = async (patch: Record<string, unknown>) => {
    setBusy(true);
    const r = await agentCall("/config", { method: "PUT", body: JSON.stringify(patch) });
    setBusy(false);
    say(r.ok, r.ok ? "Saved to the agent." : r.error ?? "Could not save");
    void refreshAgent();
  };

  const testBill: Bill = {
    id: "t", no: 0, at: Date.now(), tableLabel: "Test print", lines: [{ label: "Table time (1h 0m)", qty: 1, amount: 150 }, { label: "San Miguel Pale Pilsen", qty: 2, amount: 140 }],
    timeCharge: 150, itemsTotal: 140, discountLabel: "", discount: 0, total: 290, payments: [{ method: "cash", amount: 300 }], change: 10, cashier: "Setup",
  };

  const pill = !local.enabled ? ["bg-surface2 text-mute", "Off"] : ready ? ["bg-ok/20 text-ok", "Connected"] : state.reachable ? ["bg-ember/20 text-ember", "Wrong token"] : ["bg-danger/20 text-danger", "Not found"];

  return (
    <div className="max-w-3xl space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber/15 text-amber"><Plug size={20} /></span>
            <div>
              <h3 className="font-display font-extrabold">Barrel Agent</h3>
              <p className="text-sm text-mute">Windows helper for receipt printing, the cash drawer and table lights. Use this on the cashier PC only.</p>
            </div>
          </div>
          <span className={cx("rounded-full px-3 py-1 text-xs font-bold", pill[0])}>{pill[1]}{ready && state.version ? ` v${state.version}` : ""}</span>
        </div>
        <label className="mt-4 flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#f5a524]" checked={local.enabled} onChange={(e) => setAgentLocal({ enabled: e.target.checked })} /> Use the agent on this device</label>
        {local.enabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Agent address"><input className={inputCls} value={local.url} onChange={(e) => setAgentLocal({ url: e.target.value })} /></Field>
            <Field label="Pairing token"><input className={inputCls} type="password" value={local.token} onChange={(e) => setAgentLocal({ token: e.target.value.trim() })} placeholder="Paste from the installer" /></Field>
          </div>
        )}
        {local.enabled && !state.reachable && (
          <p className="mt-3 flex items-start gap-2 text-sm text-danger"><CircleAlert size={16} className="mt-0.5 shrink-0" />The agent is not running on this PC. Run install.ps1 from the Barrel Agent folder, then come back.</p>
        )}
        {local.enabled && state.reachable && !state.paired && (
          <p className="mt-3 flex items-start gap-2 text-sm text-ember"><CircleAlert size={16} className="mt-0.5 shrink-0" />Agent found. Paste its pairing token above (the installer copied it to your clipboard).</p>
        )}
      </div>

      {ready && (
        <>
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="mb-3 flex items-center gap-2 font-display font-extrabold"><Printer size={18} className="text-amber" />Receipt printer</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Printer">
                <select className={inputCls} value={printer} onChange={(e) => setPrinter(e.target.value)}>
                  <option value="">Choose a printer</option>
                  {printers.map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
              <Field label="Paper width">
                <select className={inputCls} value={local.cols} onChange={(e) => { setAgentLocal({ cols: +e.target.value }); void save({ paper_cols: +e.target.value }); }}>
                  <option value={32}>58 mm (32 columns)</option>
                  <option value={42}>80 mm (42 columns)</option>
                  <option value={48}>80 mm small font (48 columns)</option>
                </select>
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-[#f5a524]" checked={local.autoPrint} onChange={(e) => setAgentLocal({ autoPrint: e.target.checked })} />Print automatically after payment</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-[#f5a524]" checked={local.drawerOnCash} onChange={(e) => setAgentLocal({ drawerOnCash: e.target.checked })} />Open cash drawer on cash payments</label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Btn v="primary" disabled={busy || !printer} onClick={() => void save({ printer })}>Save printer</Btn>
              <Btn disabled={!state.printer} onClick={async () => { const r = await agentCall("/print", { method: "POST", body: JSON.stringify({ data: toBase64(receiptBytes(testBill, d.settings, local.cols, false, await logoRaster(local.cols))) }) }); say(r.ok, r.ok ? "Test receipt sent." : r.error ?? "Print failed"); }}>Print test receipt</Btn>
              <Btn disabled={!state.printer} onClick={async () => { const r = await agentCall("/drawer", { method: "POST", body: "{}" }); say(r.ok, r.ok ? "Drawer pulse sent." : r.error ?? "Failed"); }}><Vault size={16} className="mr-1.5 inline" />Open drawer</Btn>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="mb-1 flex items-center gap-2 font-display font-extrabold"><Lightbulb size={18} className="text-amber" />Table lights</h3>
            <p className="mb-3 text-sm text-mute">Each table light turns on when its timer runs and off when the table is paused, ended or free. Works with Wi-Fi relays on the same network.</p>
            <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#f5a524]" checked={local.lights} onChange={(e) => setAgentLocal({ lights: e.target.checked })} />Switch lights automatically</label>
            <div className="space-y-2">
              {d.tables.map((t) => {
                const r = relays[String(t.number)] ?? blank;
                const set = (p: Partial<Relay>) => setRelays((m) => ({ ...m, [String(t.number)]: { ...r, ...p } }));
                return (
                  <div key={t.id} className="grid items-center gap-2 rounded-xl bg-night p-2 sm:grid-cols-[5rem_9rem_1fr_4.5rem_auto]">
                    <b className="px-2">{t.name}</b>
                    <select className={cx(inputCls, "min-h-10 py-1")} value={r.kind} onChange={(e) => set({ kind: e.target.value })}>
                      <option value="">No relay</option><option value="tasmota">Tasmota / Sonoff</option><option value="shelly">Shelly</option><option value="custom">Custom URL</option>
                    </select>
                    {r.kind === "custom" ? (
                      <div className="grid grid-cols-2 gap-2"><input className={cx(inputCls, "min-h-10 py-1")} placeholder="Turn-on URL" value={r.on_url} onChange={(e) => set({ on_url: e.target.value })} /><input className={cx(inputCls, "min-h-10 py-1")} placeholder="Turn-off URL" value={r.off_url} onChange={(e) => set({ off_url: e.target.value })} /></div>
                    ) : r.kind ? (
                      <input className={cx(inputCls, "min-h-10 py-1")} placeholder="Relay IP, e.g. 192.168.1.50" value={r.host} onChange={(e) => set({ host: e.target.value })} />
                    ) : <span />}
                    {r.kind && r.kind !== "custom" ? <input className={cx(inputCls, "min-h-10 py-1")} type="number" min={1} title="Channel" value={r.channel} onChange={(e) => set({ channel: +e.target.value || 1 })} /> : <span />}
                    {r.kind ? (
                      <div className="flex gap-1">
                        <Btn size="sm" onClick={async () => { const ok = await setTableLight(t.number, true); say(ok, ok ? `${t.name} light on` : "Relay did not answer. Save first, then check the IP."); }}>On</Btn>
                        <Btn size="sm" onClick={async () => { const ok = await setTableLight(t.number, false); say(ok, ok ? `${t.name} light off` : "Relay did not answer."); }}>Off</Btn>
                      </div>
                    ) : <span />}
                  </div>
                );
              })}
            </div>
            <Btn v="primary" className="mt-3" disabled={busy} onClick={() => void save({ relays: Object.fromEntries(Object.entries(relays).filter(([, v]) => v.kind)) })}>Save lights</Btn>
          </div>
        </>
      )}
      {msg && (
        <div className={cx("flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold", msg.ok ? "bg-ok/15 text-ok" : "bg-danger/15 text-danger")}>
          {msg.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}{msg.text}
        </div>
      )}
    </div>
  );
}
