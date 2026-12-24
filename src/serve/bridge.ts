/**
 * Injected into previewed HTML pages and rendered documents. Those run in an
 * opaque-origin sandbox, so they talk to the explorer only through postMessage.
 */
export const BRIDGE_SCRIPT = `(function(){
  // Storage APIs throw in a sandboxed document; give pages an in-memory stand-in.
  ['localStorage','sessionStorage'].forEach(function(name){
    try { window[name].length; } catch (e) {
      var data = new Map();
      Object.defineProperty(window, name, { configurable: true, value: {
        getItem: function(k){ return data.has(String(k)) ? data.get(String(k)) : null; },
        setItem: function(k,v){ data.set(String(k), String(v)); },
        removeItem: function(k){ data.delete(String(k)); },
        clear: function(){ data.clear(); },
        key: function(i){ return Array.from(data.keys())[i] || null; },
        get length(){ return data.size; }
      }});
    }
  });
  if (window.parent === window) return;
  function send(message){ message.inkblot = true; window.parent.postMessage(message, '*'); }
  var root = (location.pathname.match(/^\\/_inkblot\\/raw\\/[^/]+\\//) || [''])[0];
  function location_(){ send({ type: 'location', path: location.pathname, hash: location.hash }); }
  document.addEventListener('DOMContentLoaded', location_);
  window.addEventListener('hashchange', location_);
  // Report the files this page loads, so edits to plots and data also refresh it.
  try {
    new PerformanceObserver(function(list){
      var urls = list.getEntries().map(function(e){ return new URL(e.name); })
        .filter(function(u){ return u.host === location.host && root && u.pathname.indexOf(root) === 0; })
        .map(function(u){ return u.pathname; });
      if (urls.length) send({ type: 'resources', paths: urls });
    }).observe({ type: 'resource', buffered: true });
  } catch (e) {}
  // Links to other files in the served directory navigate the explorer, keeping URLs deep-linkable.
  window.addEventListener('click', function(event){
    if (event.defaultPrevented || event.button !== 0) return;
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || typeof link.href !== 'string') return;
    var url = new URL(link.href, location.href);
    if (url.host !== location.host || !root || url.pathname.indexOf(root) !== 0) {
      if (/^https?:$/.test(url.protocol) && !link.target) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      return;
    }
    if (url.pathname === location.pathname && url.hash) return;
    event.preventDefault();
    send({ type: 'open', path: url.pathname, hash: url.hash,
      newTab: event.metaKey || event.ctrlKey || link.target === '_blank' });
  });
  var queued = false;
  window.addEventListener('scroll', function(){
    if (queued) return;
    queued = true;
    setTimeout(function(){ queued = false; send({ type: 'scroll', y: window.scrollY }); }, 100);
  }, { passive: true });
  window.addEventListener('message', function(event){
    if (event.source !== window.parent || !event.data || event.data.inkblot !== true) return;
    if (event.data.type === 'restore') window.scrollTo({ top: event.data.y, behavior: 'instant' });
  });
})();`;

/** Put the bridge ahead of the page's own scripts without disturbing its doctype. */
export function injectBridge(html: string, nonce?: string): string {
  const tag = `<script${nonce ? ` nonce="${nonce}"` : ''}>${BRIDGE_SCRIPT}</script>`;
  const anchor = /<head(\s[^>]*)?>/i.exec(html) || /^\s*<!doctype[^>]*>/i.exec(html);
  if (!anchor) return tag + html;
  const at = anchor.index + anchor[0].length;
  return html.slice(0, at) + tag + html.slice(at);
}
