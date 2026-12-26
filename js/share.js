// Text sent from another app with the "Share" button of the phone. It arrives in the address (see manifest.json).

export function readShared(search) {
  const params = new URLSearchParams(search), get = k => (params.get(k) || '').trim();
  const title = get('title');
  let text = get('text'), url = get('url');
  // Many apps put the link at the end of the text, and Chrome puts the text between quotes
  const link = /(?:^|\s)(https?:\/\/\S+)$/.exec(text);
  if (link) { url ||= link[1]; text = text.slice(0, link.index).trim(); }
  text = text.replace(/^["“«]([\s\S]*)["”»]$/, '$1').trim();
  return title || text || url ? { title, text, url: url.replace(/#?:~:text=.*$/, '') } : null;
}
