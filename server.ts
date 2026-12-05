import express, { Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import authRouter from "./backend/routes/authRoutes.ts";
import domainRouter from "./backend/routes/domainRoutes.ts";
import { env, trustProxyEnabled } from "./backend/config/env.ts";
import { testDbConnection } from "./backend/config/db.ts";
import { getUploadsRootDir, isPrivateUploadPath } from "./backend/services/storageService.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const PORT = env.PORT || 3000;

  if (trustProxyEnabled) {
    app.set("trust proxy", 1);
  }

  const normalizeOriginValue = (raw: string | undefined): string | null => {
    if (!raw) return null;
    try {
      return new URL(raw).origin.toLowerCase();
    } catch {
      return null;
    }
  };

  const configuredOrigins = new Set<string>();
  let allowWildcardOrigin = false;

  if (env.CORS_ORIGIN) {
    for (const entry of env.CORS_ORIGIN.split(',')) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      if (trimmed === '*') {
        allowWildcardOrigin = true;
        continue;
      }
      const normalized = normalizeOriginValue(trimmed);
      if (normalized) configuredOrigins.add(normalized);
    }
  }

  const appOrigin = normalizeOriginValue(env.APP_URL);
  if (appOrigin) {
    configuredOrigins.add(appOrigin);
  }

  if (process.env.NODE_ENV !== 'production') {
    configuredOrigins.add('http://localhost:3000');
    configuredOrigins.add('http://127.0.0.1:3000');
    configuredOrigins.add(`http://localhost:${PORT}`);
    configuredOrigins.add(`http://127.0.0.1:${PORT}`);
  }

  // CORS Configuration (same-host, APP_URL, and explicit CORS_ORIGIN allowed; cross-origin rejections do not emit ACAO or 500 errors)
  app.use(
    cors((req, callback) => {
      const rawOrigin = req.header('origin');
      if (!rawOrigin) {
        return callback(null, { origin: true, credentials: true });
      }

      if (allowWildcardOrigin && process.env.NODE_ENV !== 'production') {
        return callback(null, { origin: true, credentials: true });
      }

      let parsedOriginUrl: URL | null = null;
      try {
        parsedOriginUrl = new URL(rawOrigin);
      } catch {
        return callback(null, { origin: false, credentials: true });
      }

      const normalizedOrigin = parsedOriginUrl.origin.toLowerCase();
      if (configuredOrigins.has(normalizedOrigin)) {
        return callback(null, { origin: true, credentials: true });
      }

      // Allow same-origin requests behind reverse proxies (e.g. Cloud Run / AI Studio preview)
      const originHost = parsedOriginUrl.host.toLowerCase();
      const requestHosts = new Set<string>();
      const forwardedHost = req.get('x-forwarded-host');
      if (forwardedHost) {
        for (const h of forwardedHost.split(',')) {
          const trimmed = h.trim().toLowerCase();
          if (trimmed) requestHosts.add(trimmed);
        }
      }
      const hostHeader = req.get('host');
      if (hostHeader) {
        requestHosts.add(hostHeader.trim().toLowerCase());
      }

      if (requestHosts.has(originHost)) {
        return callback(null, { origin: true, credentials: true });
      }

      return callback(null, { origin: false, credentials: true });
    })
  );

  // Helmet Security Headers & CSP (allow AI Studio preview iframe ancestors)
  const isProd = process.env.NODE_ENV === 'production';
  app.use(
    helmet({
      frameguard: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "data:", "blob:", "https:"],
          connectSrc: ["'self'", "https://res.cloudinary.com", ...(isProd ? [] : ["ws:", "wss:"])],
          frameAncestors: [
            "'self'",
            "https://aistudio.google.com",
            "https://*.google.com",
            "https://*.googleusercontent.com",
          ],
          ...(isProd ? {} : { upgradeInsecureRequests: null }),
        },
      },
    })
  );

  app.use(
    express.json({
      verify: (req: any, _res: Response, buf: Buffer) => {
        req.rawBody = buf;
      },
    })
  );
  
  // Malformed JSON handler
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({
        success: false,
        error: { code: 'MALFORMED_JSON', message: 'Malformed JSON payload in request body.' },
      });
    }
    next(err);
  });

  app.use(cookieParser());

  // Prevent browser/proxy caching of dynamic API, auth, cart, and checkout responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Health Check Endpoint
  app.get('/api/health', async (_req: Request, res: Response) => {
    try {
      const dbStatus = await testDbConnection();
      const connected = dbStatus.ok;
      if (!connected) {
        return res.status(503).json({
          status: 'error',
          database: 'disconnected',
          uptime: process.uptime(),
        });
      }
      return res.json({
        status: 'ok',
        database: 'connected',
        uptime: process.uptime(),
      });
    } catch {
      return res.status(503).json({
        status: 'error',
        database: 'disconnected',
        uptime: process.uptime(),
      });
    }
  });

  // Mount Authentication & RBAC Routes
  app.use("/api/auth", authRouter);

  // Mount All Domain REST APIs (Products, Orders, CMS, Inventory, Dashboard, etc.)
  app.use("/api", domainRouter);

  // Block public static access to private payment proof files and sensitive documents
  app.use("/uploads", (req: Request, res: Response, next: NextFunction) => {
    if (isPrivateUploadPath(req.path)) {
      res.setHeader("Cache-Control", "no-store, private");
      return res.status(404).json({
        success: false,
        error: {
          code: "NOT_FOUND",
          message: "Not found.",
        },
      });
    }
    return next();
  });

  // Serve locally stored uploaded images safely (fallback when Cloudinary is unconfigured)
  app.use(
    "/uploads",
    express.static(getUploadsRootDir(), {
      dotfiles: "deny",
      index: false,
      maxAge: "7d",
      setHeaders: (res) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
      },
    })
  );

  // JSON 404 handler for unknown /api/* routes
  app.use("/api/*", (_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    const distAssetsPath = path.join(distPath, "assets");
    app.use(
      "/assets",
      express.static(distAssetsPath, {
        maxAge: "1y",
        immutable: true,
        fallthrough: false,
      })
    );
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, "/");
          if (normalized.endsWith("/index.html") || normalized.endsWith("/sw.js")) {
            res.setHeader("Cache-Control", "no-cache, must-revalidate");
          } else if (normalized.includes("/banners/")) {
            res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
          }
        },
      })
    );
    app.get("*", (_req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global Express Error Handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err.status || err.statusCode || 500;
    const isProd = process.env.NODE_ENV === 'production';
    const message = statusCode === 500 && isProd ? 'Internal Server Error' : (err.message || 'An unexpected error occurred.');

    if (statusCode === 500) {
      console.error('[Global Error Handler]', err);
    }

    res.status(statusCode).json({
      success: false,
      error: {
        code: err.code || (statusCode === 400 ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR'),
        message,
        ...(!isProd && err.stack ? { stack: err.stack } : {}),
      },
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
