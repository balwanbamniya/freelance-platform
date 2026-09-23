const opaqueTokenBytes = 32;

function toBase64Url(bytes: Uint8Array) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function toHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateOpaqueToken() {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(opaqueTokenBytes)));
}

export async function hashAuthToken(token: string, secret: string | undefined) {
  if (!secret) throw new Error("AUTH_TOKEN_SECRET_MISSING");
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(token));

  return toHex(new Uint8Array(signature));
}
