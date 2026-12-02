// Reports a page's own uncaught errors to the server.
//
// Written for the television. A phone can be handed to somebody who opens
// devtools; a TV has no console, no inspector, and no way for the person in
// the room to capture a stack trace, so without this a TV-only fault arrives
// as "it didn't work" and stays unfixed. See the endpoint's header in
// apps/server/src/modules/diagnostics/routes.ts.
//
// Safe to load on any page. It never throws, never blocks, and does nothing
// at all if the endpoint is unreachable -- a diagnostic that can break the
// page it is diagnosing is worse than none.
//
// Configure by setting window.BAHJAH_CLIENT (one of the RoomClient values in
// packages/shared) and window.BAHJAH_APP_VERSION before loading this. Both
// are optional; the server records the user-agent either way.
(function () {
  'use strict';

  var ENDPOINT = '/api/diagnostics/client-error';
  // A crash loop can fire the same error thousands of times a second. The
  // first report says everything the thousandth would, and the server's own
  // limiter would drop the rest anyway -- better not to spend the page's
  // network on them at all.
  var MAX_REPORTS = 8;
  var sent = 0;
  var seen = Object.create(null);

  function screenName() {
    // The route, never the full URL: a query string can carry a room code,
    // and location.search is exactly where a token would end up if anyone
    // ever put one there.
    try {
      return location.pathname.slice(0, 120);
    } catch (e) {
      return undefined;
    }
  }

  function report(fields) {
    try {
      if (sent >= MAX_REPORTS) return;
      var key = String(fields.message) + '|' + String(fields.source) + '|' + String(fields.line);
      if (seen[key]) return;
      seen[key] = true;
      sent += 1;

      var body = {
        message: String(fields.message || 'unknown error').slice(0, 500),
        screen: screenName(),
      };
      if (fields.source) body.source = String(fields.source).slice(0, 300);
      if (typeof fields.line === 'number') body.line = fields.line;
      if (typeof fields.column === 'number') body.column = fields.column;
      if (fields.stack) body.stack = String(fields.stack).slice(0, 2000);
      if (window.BAHJAH_CLIENT) body.client = String(window.BAHJAH_CLIENT);
      if (window.BAHJAH_APP_VERSION) body.appVersion = String(window.BAHJAH_APP_VERSION).slice(0, 60);

      // keepalive so a report survives the page being closed or navigated
      // away from, which is when a fatal error most often happens.
      fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      }).catch(function () { /* the page is what matters, not the report */ });
    } catch (e) {
      /* never let reporting an error raise one */
    }
  }

  window.addEventListener('error', function (event) {
    // Ignore resource load failures (a missing image fires 'error' on the
    // element, not the window, and carries no message) -- they are noise
    // compared with a script that actually threw.
    if (!event || !event.message) return;
    report({
      message: event.message,
      source: event.filename,
      line: event.lineno,
      column: event.colno,
      stack: event.error && event.error.stack,
    });
  });

  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    report({
      message: 'Unhandled rejection: ' + (reason && reason.message ? reason.message : String(reason)),
      stack: reason && reason.stack,
    });
  });

  // Exposed so a page can report a fault it caught and handled but still
  // wants recorded -- a failed socket handshake, a bundle that fell back.
  window.BahjahReportError = function (message, extra) {
    report({
      message: message,
      source: extra && extra.source,
      line: extra && extra.line,
      stack: extra && extra.stack,
    });
  };
})();
