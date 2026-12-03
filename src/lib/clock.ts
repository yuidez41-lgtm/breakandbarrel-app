/** Server-synced clock so every device shows the same table time even if its own clock is off. */
let offset = 0;
export const setClockOffset = (ms: number) => { offset = Math.round(ms); };
export const nowMs = () => Date.now() + offset;
