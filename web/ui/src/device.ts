/** iPhone or iPad. Recent iPads claim to be Macs, but no Mac has a touch screen. */
export const isIPhone = () =>
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

/** Opened from its Home Screen icon rather than in a browser tab. */
export const isInstalledApp = () => window.matchMedia("(display-mode: standalone)").matches;

/** Phones and tablets save files through the share menu; computers simply download them. */
export const canShareFiles = () =>
    navigator.maxTouchPoints > 0 &&
    window.matchMedia("(pointer: coarse)").matches &&
    !!navigator.canShare?.({ files: [new File(["x"], "x.txt", { type: "text/plain" })] });
