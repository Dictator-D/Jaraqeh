import { memo, useEffect, useMemo, useRef } from 'react';

interface HybridSandboxFrameProps {
  title: string;
  html: string;
  paused: boolean;
  reloadKey?: number;
  className?: string;
  onRuntimeError?: (errorMessage: string) => void;
}

const SANDBOX_BRIDGE_SCRIPT = `<script>
(function(){
  try {
    var __t = '__jrq_t__';
    window.localStorage.setItem(__t, '1');
    window.localStorage.removeItem(__t);
  } catch (_) {
    try {
      var __mem = Object.create(null);
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        value: {
          getItem: function(k) { return Object.prototype.hasOwnProperty.call(__mem, k) ? __mem[k] : null; },
          setItem: function(k, v) { __mem[k] = String(v); },
          removeItem: function(k) { delete __mem[k]; },
          clear: function() { __mem = Object.create(null); }
        }
      });
    } catch (__) {}
  }
  var _paused = false;
  var _origRAF = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : null;
  var _pendingRAF = [];

  if (_origRAF) {
    window.requestAnimationFrame = function(cb) {
      if (_paused) {
        _pendingRAF.push(cb);
        return 0;
      }
      return _origRAF(cb);
    };
  }

  function flushRAF() {
    if (_paused || !_origRAF || _pendingRAF.length === 0) return;
    var batch = _pendingRAF.splice(0, _pendingRAF.length);
    for (var i = 0; i < batch.length; i++) {
      try { _origRAF(batch[i]); } catch (e) { reportError(e && e.message ? e.message : String(e)); }
    }
  }

  function reportError(msg) {
    try {
      window.parent.postMessage({ type: 'jaraqeh:error', message: String(msg || 'خطای اجرای بازی').slice(0, 260) }, '*');
    } catch (_) {}
  }

  window.addEventListener('error', function(e) {
    var txt = (e && e.message ? e.message : 'Runtime error') + (e && e.lineno ? ' (line ' + e.lineno + ')' : '');
    reportError(txt);
  });

  window.addEventListener('unhandledrejection', function(e) {
    var r = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
    reportError(r);
  });

  window.addEventListener('message', function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'jaraqeh:pause') {
      _paused = true;
    } else if (d.type === 'jaraqeh:resume') {
      _paused = false;
      flushRAF();
    }
  });
})();
</script>`;

function injectBridge(rawHtml: string): string {
  const html = rawHtml || '<!doctype html><html><body style="background:#09090b;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">آماده اجرا</body></html>';
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${SANDBOX_BRIDGE_SCRIPT}`);
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (match) => `${match}<head>${SANDBOX_BRIDGE_SCRIPT}</head>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>${SANDBOX_BRIDGE_SCRIPT}</head><body>${html}</body></html>`;
}

/**
 * Isolated Hybrid Engine Runner (V4.5)
 * - Runs ANY AI-generated game, interactive meme, widget, or mini-app safely
 *   inside `<iframe sandbox="allow-scripts">` (strictly NO allow-same-origin).
 * - postMessage bridge supports instant pause/resume on scroll/drawer/close
 *   and immediate runtime error reporting back to the Agentic Chat.
 */
export const HybridSandboxFrame = memo(function HybridSandboxFrame({
  title,
  html,
  paused,
  reloadKey = 0,
  className = '',
  onRuntimeError,
}: HybridSandboxFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const errorCbRef = useRef(onRuntimeError);
  errorCbRef.current = onRuntimeError;

  const srcDoc = useMemo(() => injectBridge(html), [html]);

  // Listen strictly to messages originating from this exact iframe instance
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || event.source !== win) return;
      const data = event.data as { type?: string; message?: string } | null;
      if (data && data.type === 'jaraqeh:error' && typeof data.message === 'string') {
        errorCbRef.current?.(data.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Forward pause/resume signals to sandbox so background loops never compete with scroll/drawers
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ type: paused ? 'jaraqeh:pause' : 'jaraqeh:resume' }, '*');
    } catch {
      // ignore if iframe not yet ready
    }
  }, [paused, reloadKey, srcDoc]);

  return (
    <iframe
      key={`${reloadKey}`}
      ref={iframeRef}
      title={title}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      onLoad={() => {
        if (paused) {
          try {
            iframeRef.current?.contentWindow?.postMessage({ type: 'jaraqeh:pause' }, '*');
          } catch {
            // ignore
          }
        }
      }}
      className={`block h-full w-full border-0 bg-[#09090B] ${className}`}
    />
  );
});
