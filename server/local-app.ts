import { randomBytes } from 'node:crypto';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { compare } from 'bcryptjs';
import { z } from 'zod';
import type { Database } from './database/types.js';
import { BandService } from './service.js';
import { handleApi } from './api.js';
import { AppError, errorResponse } from './errors.js';

declare module 'express-session' {
  interface SessionData {
    authUserId?: string;
  }
}

export function createLocalApp(
  database: Database,
  options: { origin?: string; now?: () => Date; staticDirectory?: string } = {},
) {
  if (process.env.NODE_ENV === 'production') throw new Error('本地登录服务禁止在生产环境启动。');
  const app = express();
  const service = new BandService(database, options.now);
  const allowedOrigin = options.origin || `http://127.0.0.1:${process.env.WEB_PORT || 5173}`;
  app.disable('x-powered-by');
  app.use(helmet());
  // 容纳30首歌曲与2000码点内容同时填写时的 UTF-8 / JSON 编码体积。
  app.use(express.json({ limit: '32kb' }));
  app.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(
    session({
      name: 'band.local.sid',
      secret: randomBytes(32).toString('hex'),
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'strict', secure: false, maxAge: 7 * 86400000 },
    }),
  );
  app.use((request, response, next) => {
    if (
      request.method === 'POST' &&
      (request.headers.origin !== allowedOrigin || !request.is('application/json'))
    ) {
      response
        .status(403)
        .json(errorResponse(new AppError('FORBIDDEN', '请求来源不正确，请从应用页面操作。')));
      return;
    }
    next();
  });
  app.get('/api/health', (_request, response) => response.json({ ok: true, mode: 'local' }));
  app.get('/api/session', async (request, response) => {
    if (!request.session.authUserId) {
      response.json({ data: null, error: null });
      return;
    }
    try {
      response.json({ data: await service.member(request.session.authUserId), error: null });
    } catch (error) {
      response.status(401).json(errorResponse(error));
    }
  });
  app.post(
    '/api/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 30,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_request, response) =>
        response
          .status(429)
          .json(errorResponse(new AppError('FORBIDDEN', '尝试次数较多，请稍后再试。'))),
    }),
    async (request, response, next) => {
      try {
        const parsed = z
          .object({
            username: z.string().trim().min(1).max(80),
            password: z.string().min(1).max(200),
          })
          .strict()
          .safeParse(request.body);
        if (!parsed.success) throw new AppError('INVALID_INPUT', '请填写账号和密码。');
        const credential = (
          await database.query<{ authUserId: string; hash: string }>(
            `SELECT m.auth_user_id AS "authUserId", c.password_hash AS hash FROM app.local_credentials c
        JOIN app.members m ON m.id = c.member_id WHERE c.username = $1`,
            [parsed.data.username],
          )
        ).rows[0];
        if (!credential || !(await compare(parsed.data.password, credential.hash))) {
          response
            .status(401)
            .json(errorResponse(new AppError('UNAUTHENTICATED', '账号或密码不正确。')));
          return;
        }
        const member = await service.member(credential.authUserId);
        await new Promise<void>((resolve, reject) =>
          request.session.regenerate((error) => (error ? reject(error) : resolve())),
        );
        request.session.authUserId = credential.authUserId;
        await new Promise<void>((resolve, reject) =>
          request.session.save((error) => (error ? reject(error) : resolve())),
        );
        response.json({ data: member, error: null });
      } catch (error) {
        next(error);
      }
    },
  );
  app.post('/api/logout', (request, response, next) =>
    request.session.destroy((error) => {
      if (error) {
        next(error);
        return;
      }
      response.clearCookie('band.local.sid');
      response.json({ data: null, error: null });
    }),
  );
  app.post('/api', async (request, response) => {
    const result = await handleApi(service, request.session.authUserId, request.body);
    const statuses = {
      UNAUTHENTICATED: 401,
      FORBIDDEN: 403,
      INVALID_INPUT: 400,
      NOT_FOUND: 404,
      CONFLICT: 409,
      INTERNAL: 500,
    };
    response.status(result.error ? statuses[result.error.code] : 200).json(result);
  });
  if (options.staticDirectory) {
    const directory = options.staticDirectory;
    app.use(express.static(directory));
    app.use((request, response, next) => {
      if (request.method === 'GET' && !request.path.startsWith('/api')) {
        response.sendFile('index.html', { root: directory });
      } else next();
    });
  }
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => {
      const tooLarge =
        typeof error === 'object' &&
        error !== null &&
        'type' in error &&
        error.type === 'entity.too.large';
      const failure = tooLarge
        ? new AppError('INVALID_INPUT', '提交内容过大，请缩短后重试。')
        : error instanceof SyntaxError
          ? new AppError('INVALID_INPUT', '请求内容不正确。')
          : error;
      response.status(failure instanceof AppError ? 400 : 500).json(errorResponse(failure));
    },
  );
  return app;
}
