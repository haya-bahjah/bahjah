import { Router } from 'express';
import { z } from 'zod';
import { ROOM_CLIENTS } from '@bahjah/shared';
import { clientErrorRateLimit } from '../../middleware/rateLimit';

// Where a television says that something broke.
//
// A phone that hits a JavaScript error can be handed to somebody who opens
// devtools. A television cannot: there is no console, no inspector, and no
// practical way for the person in the room to screenshot a stack trace. The
// whole diagnostic channel is a person saying "it didn't work". That is not
// enough to fix anything, and it is the reason a TV-only rendering bug can
// sit in a store build for weeks.
//
// So the client reports its own errors and the server writes them to the log,
// where whoever is fixing it will look.
//
// DELIBERATELY UNAUTHENTICATED. The errors most worth hearing about are the
// ones that happen before a set is signed in -- a bundle that will not boot,
// a handshake that will not complete. Requiring a token would silence exactly
// the failures that matter most. The cost is that this is a public endpoint
// which writes to the log, so it is rate limited per address and every field
// is length-bounded: an unbounded one would let anybody fill the log, which
// costs money and buries real reports.

const clientErrorSchema = z.object({
  // What went wrong. The only required field, because a report with no
  // message tells nobody anything.
  message: z.string().trim().min(1).max(500),
  // Where, as the browser reported it.
  source: z.string().trim().max(300).optional(),
  line: z.number().int().min(0).max(10_000_000).optional(),
  column: z.number().int().min(0).max(10_000_000).optional(),
  // Trimmed hard: enough frames to locate the fault, not enough to be a
  // cheap way of writing a novel into our logs.
  stack: z.string().trim().max(2000).optional(),
  // Which build, so a Samsung-only fault is visibly Samsung-only rather
  // than something that has to be inferred from the volume of reports.
  client: z.enum(ROOM_CLIENTS as [string, ...string[]]).optional(),
  // The app's own version, so a report can be tied to a store release.
  appVersion: z.string().trim().max(60).optional(),
  // The screen it happened on. Not a full URL from the page itself, which
  // could carry a room code or a token in a query string -- the client is
  // expected to send a route name.
  screen: z.string().trim().max(120).optional(),
});

export const diagnosticsRouter = Router();

diagnosticsRouter.post('/client-error', clientErrorRateLimit, (req, res) => {
  const parsed = clientErrorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid input.' },
    });
    return;
  }
  const { message, source, line, column, stack, client, appVersion, screen } = parsed.data;

  // One line per report, prefixed so it can be grepped out of a busy log,
  // with the stack on following lines where a stack belongs.
  //
  // The user-agent is read from the request rather than taken from the body:
  // a client cannot be trusted to describe itself, and on a television it is
  // the single most useful field -- it names the engine.
  console.error(
    `client-error: ${client ?? 'unknown'}${appVersion ? ` v${appVersion}` : ''}` +
      `${screen ? ` on ${screen}` : ''}: ${message}` +
      `${source ? ` (${source}${line !== undefined ? `:${line}` : ''}${column !== undefined ? `:${column}` : ''})` : ''}` +
      ` [ua: ${req.get('user-agent') ?? 'none'}]` +
      `${stack ? `\n${stack}` : ''}`
  );

  // 204 rather than a body: the client has nothing to do with a reply, and a
  // report must never become a round trip the page waits on.
  res.status(204).end();
});
