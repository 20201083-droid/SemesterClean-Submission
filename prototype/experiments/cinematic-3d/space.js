// Renderer contract; the shell and list remain usable before WebGL is ready.
export function createSpace(host, collections, callbacks) {
  callbacks.onFailure();
  return {
    navigate: async () => {},
    finish() {},
    setReduced() {},
    setQuality() {},
    metrics: () => ({ renderedDocuments: 0 }),
    dispose() {},
  };
}
