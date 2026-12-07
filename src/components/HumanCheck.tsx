"use client";
import { useEffect, useRef, useState } from "react";

type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void };
const api = () => (window as unknown as { turnstile?: Turnstile }).turnstile;
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Cloudflare's check, hidden unless it needs a tap. Draws nothing when the server has it switched off. */
export default function HumanCheck({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [siteKey, setSiteKey] = useState("");

  useEffect(() => {
    fetch("/api/human").then((r) => r.json()).then((x: { siteKey?: string }) => setSiteKey(x.siteKey ?? "")).catch(() => {});
  }, []);

  useEffect(() => {
    if (!siteKey) return;
    let id = "", dead = false;
    const mount = () => {
      if (dead || id || !box.current || !api()) return;
      id = api()!.render(box.current, { sitekey: siteKey, theme: "dark", appearance: "interaction-only", callback: onToken, "expired-callback": () => onToken("") });
    };
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SRC;
      document.head.appendChild(script);
    }
    script.addEventListener("load", mount);
    mount();
    return () => {
      dead = true;
      script.removeEventListener("load", mount);
      if (id) api()?.remove(id);
    };
  }, [siteKey, onToken]);

  return <div ref={box} />;
}
