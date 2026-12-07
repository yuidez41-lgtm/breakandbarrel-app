/**
 * Cloudflare Turnstile: keeps bots off the "connect this device" door. Invisible unless Cloudflare is unsure.
 * Off until both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set, so nobody is locked out by default.
 */
export const humanSiteKey = () => (process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY?.trim() || "" : "");

export async function isHuman(token: string, address: string): Promise<boolean> {
  if (!humanSiteKey()) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token });
    if (address !== "local") body.set("remoteip", address);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    return ((await r.json()) as { success?: boolean }).success === true;
  } catch {
    return false;
  }
}

/** The visitor's own address, also when Cloudflare stands in front of the server. */
export const addressOf = (req: Request) => req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
