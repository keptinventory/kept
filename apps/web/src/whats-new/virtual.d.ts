/** The build's release, its slides and the releases before it (whats-new-plugin.ts). */
declare module 'virtual:kept-whats-new' {
  const release: {
    version: string;
    slides: import('./highlights').Slide[];
    earlier: import('./highlights').EarlierRelease[];
  };
  export default release;
}
