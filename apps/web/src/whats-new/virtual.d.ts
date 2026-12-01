/** The host's facts about this build (whats-new-plugin.ts): loaded on every start, a few bytes. */
declare module 'virtual:kept-whats-new' {
  const release: { version: string; listed: boolean; fixesOnly: boolean };
  export default release;
}

/** The card's slides, the releases before it and the one beyond them (whats-new-plugin.ts). */
declare module 'virtual:kept-whats-new/card' {
  const card: {
    slides: import('./highlights').Slide[];
    earlier: import('./highlights').EarlierRelease[];
    beyond: string | null;
  };
  export default card;
}
