const CLIENT_ID = '202264815644.apps.googleusercontent.com';
const CLIENT_SECRET = 'X4Z3ca8xfWDb1Voo-F9a7ZxJ';
const REDIRECT_URI = 'http://localhost:59471';

async function parseRequestBody(request) {
  try {
    return await request.json();
  } catch {
    throw new Response('Invalid JSON body', { status: 400 });
  }
}

function extractCodeFromAuthUrl(authUrl) {
  const match = authUrl.match(/[?&]code=([^&]+)/);
  if (!match || !match[1]) {
    throw new Response('Invalid authUrl: missing "code" parameter', { status: 400 });
  }
  return match[1];
}

async function getRefreshToken(code) {
  const params = new URLSearchParams({
    code,
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code',
  });

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params,
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Response(`Google token exchange failed: ${error}`, { status: 502 });
  }

  const data = await response.json();

  if (!data.refresh_token) {
    throw new Response('Refresh token not returned by Google', { status: 500 });
  }

  return data.refresh_token;
}

async function getAndInjectScript(indexType, driveId, refreshToken) {
  const scriptUrl = `https://final-boss2.shlokdhakrey.workers.dev/indexes/${indexType}.js`;
  const res = await fetch(scriptUrl);

  if (!res.ok) {
    throw new Response(`Failed to fetch script for indexType "${indexType}"`, { status: 502 });
  }

  const script = await res.text();

  return script
    .replace(/"client_id":\s*""/, `"client_id": "${CLIENT_ID}"`)
    .replace(/"client_secret":\s*""/, `"client_secret": "${CLIENT_SECRET}"`)
    .replace(/"refresh_token":\s*""/, `"refresh_token": "${refreshToken}"`)
    .replace(/"id":\s*""/, `"id": "${driveId}"`);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/user-data') {
      try {
        const body = await parseRequestBody(request);
        const { indexType, authUrl, driveId } = body;

        if (!indexType || !authUrl || !driveId) {
          return new Response('Missing required fields: indexType, authUrl, or driveId', { status: 400 });
        }

        const code = extractCodeFromAuthUrl(authUrl);
        const refreshToken = await getRefreshToken(code);
        const finalScript = await getAndInjectScript(indexType, driveId, refreshToken);

        return new Response(finalScript, {
          headers: { 'Content-Type': 'text/plain' },
        });

      } catch (err) {
        if (err instanceof Response) return err;
        return new Response(`Internal Server Error\n${err.message}`, { status: 500 });
      }
    }

    return new Response('Endpoint not found', { status: 404 });
  },
};
