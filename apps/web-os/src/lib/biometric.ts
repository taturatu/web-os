/**
 * Biometric unlock via WebAuthn platform authenticators.
 *
 * "Face authentication" here is the device's own biometric system
 * (face / fingerprint / Windows Hello etc.), invoked through the
 * standard Web Authentication API with a platform authenticator and
 * userVerification=required. Web OS never sees or processes camera
 * images or biometric data — the authenticator only returns a signed
 * assertion, which is verified locally against the public key stored
 * at registration time (see lib/users.ts). The private key never
 * leaves the authenticator.
 *
 * Credentials are bound to the current origin's RP id (the hostname),
 * as WebAuthn requires: a credential registered on one Web OS
 * edition (hostname) does not work on another.
 */
import type { WebAuthnCredentialRecord } from "./users";

/* ---------- base64url helpers ---------- */
export function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function toBuf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/* ---------- support detection ---------- */
let supportPromise: Promise<boolean> | null = null;
/** True when a platform authenticator with user verification is usable. */
export function biometricSupport(): Promise<boolean> {
  if (!supportPromise) {
    supportPromise = (async () => {
      try {
        if (typeof window === "undefined" || !window.PublicKeyCredential) return false;
        if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function") {
          return false;
        }
        return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      } catch {
        return false;
      }
    })();
  }
  return supportPromise;
}

/* ---------- minimal CBOR decoder (attestation parsing only) ---------- */
type CborValue =
  | number
  | bigint
  | string
  | Uint8Array
  | boolean
  | null
  | CborValue[]
  | Map<CborValue, CborValue>;

function decodeCbor(bytes: Uint8Array, offset: number): { value: CborValue; next: number } {
  let pos = offset;
  const readByte = () => {
    if (pos >= bytes.length) throw new Error("cbor: out of range");
    return bytes[pos++];
  };
  const readArg = (ai: number): bigint => {
    if (ai < 24) return BigInt(ai);
    if (ai === 24) return BigInt(readByte());
    if (ai === 25) {
      const v = (readByte() << 8) | readByte();
      return BigInt(v);
    }
    if (ai === 26) {
      let v = 0n;
      for (let i = 0; i < 4; i++) v = (v << 8n) | BigInt(readByte());
      return v;
    }
    if (ai === 27) {
      let v = 0n;
      for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(readByte());
      return v;
    }
    throw new Error("cbor: indefinite length not supported");
  };
  const decodeAt = (): CborValue => {
    const ib = readByte();
    const major = ib >> 5;
    const ai = ib & 0x1f;
    switch (major) {
      case 0:
        return Number(readArg(ai));
      case 1:
        return Number(-1n - readArg(ai));
      case 2: {
        const len = Number(readArg(ai));
        const out = bytes.slice(pos, pos + len);
        pos += len;
        return out;
      }
      case 3: {
        const len = Number(readArg(ai));
        const out = new TextDecoder().decode(bytes.slice(pos, pos + len));
        pos += len;
        return out;
      }
      case 4: {
        const len = Number(readArg(ai));
        const arr: CborValue[] = [];
        for (let i = 0; i < len; i++) arr.push(decodeAt());
        return arr;
      }
      case 5: {
        const len = Number(readArg(ai));
        const map = new Map<CborValue, CborValue>();
        for (let i = 0; i < len; i++) {
          const k = decodeAt();
          const v = decodeAt();
          map.set(k, v);
        }
        return map;
      }
      case 7: {
        if (ai === 20) return false;
        if (ai === 21) return true;
        if (ai === 22) return null;
        throw new Error("cbor: unsupported simple value");
      }
      default:
        throw new Error("cbor: unsupported major type");
    }
  };
  const value = decodeAt();
  return { value, next: pos };
}

/* ---------- COSE public key → JWK ---------- */
function coseKeyToJwk(cose: Map<CborValue, CborValue>): { jwk: JsonWebKey; alg: number } {
  const get = (k: number) => cose.get(k);
  const kty = get(1);
  const alg = Number(get(3) ?? -7);
  if (kty === 2) {
    // EC2: -2 = x, -3 = y (P-256 for alg -7)
    const x = get(-2);
    const y = get(-3);
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array)) {
      throw new Error("cose: missing EC coordinates");
    }
    return {
      jwk: { kty: "EC", crv: "P-256", x: b64urlEncode(x), y: b64urlEncode(y), ext: true },
      alg,
    };
  }
  if (kty === 3) {
    // RSA: -2 = n, -3 = e
    const n = get(-2);
    const e = get(-3);
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array)) {
      throw new Error("cose: missing RSA parameters");
    }
    return {
      jwk: { kty: "RSA", n: b64urlEncode(n), e: b64urlEncode(e), alg: "RS256", ext: true },
      alg,
    };
  }
  throw new Error("cose: unsupported key type");
}

/** Extract the credential public key from an attestation object's authData. */
function publicKeyFromAttestation(attestationObject: ArrayBuffer): { jwk: JsonWebKey; alg: number } {
  const bytes = new Uint8Array(attestationObject);
  const { value } = decodeCbor(bytes, 0);
  if (!(value instanceof Map)) throw new Error("attestation: not a map");
  const authData = value.get("authData");
  if (!(authData instanceof Uint8Array)) throw new Error("attestation: no authData");
  // authData: rpIdHash(32) | flags(1) | signCount(4) | AAGUID(16) | credIdLen(2) | credId | COSE key
  const flags = authData[32];
  if (!(flags & 0x40)) throw new Error("attestation: no attested credential data");
  const credIdLen = (authData[53] << 8) | authData[54];
  const coseStart = 55 + credIdLen;
  const { value: cose } = decodeCbor(authData, coseStart);
  if (!(cose instanceof Map)) throw new Error("attestation: bad COSE key");
  return coseKeyToJwk(cose);
}

/* ---------- registration ---------- */
/**
 * Register a platform credential for the given user. Shows the
 * device's own biometric enrollment / confirmation prompt. Returns
 * the record to store (credential id + public key — both non-secret).
 */
export async function registerBiometric(
  userId: string,
  userName: string,
): Promise<WebAuthnCredentialRecord> {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: toBuf(challenge),
      rp: { name: "Web OS", id: window.location.hostname },
      user: {
        id: toBuf(new TextEncoder().encode(userId)),
        name: userName,
        displayName: userName,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
      attestation: "none",
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("webauthn: no credential");
  const response = cred.response as AuthenticatorAttestationResponse;
  const { jwk, alg } = publicKeyFromAttestation(response.attestationObject);
  return { credentialId: cred.id, publicKey: jwk, alg };
}

/* ---------- assertion verification ---------- */
/** Convert an ECDSA DER signature to the raw r||s form WebCrypto expects. */
function derToRaw(der: Uint8Array, size = 32): Uint8Array {
  let pos = 0;
  if (der[pos++] !== 0x30) throw new Error("der: not a sequence");
  // length (short or long form)
  let len = der[pos++];
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | der[pos++];
  }
  const readInt = (): Uint8Array => {
    if (der[pos++] !== 0x02) throw new Error("der: not an integer");
    const l = der[pos++];
    let v = der.slice(pos, pos + l);
    pos += l;
    while (v.length > 0 && v[0] === 0) v = v.slice(1);
    if (v.length > size) throw new Error("der: integer too large");
    const out = new Uint8Array(size);
    out.set(v, size - v.length);
    return out;
  };
  const r = readInt();
  const s = readInt();
  const raw = new Uint8Array(size * 2);
  raw.set(r, 0);
  raw.set(s, size);
  return raw;
}

async function importVerifyKey(record: WebAuthnCredentialRecord): Promise<CryptoKey> {
  if (record.alg === -257) {
    return crypto.subtle.importKey(
      "jwk",
      record.publicKey,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  }
  return crypto.subtle.importKey(
    "jwk",
    record.publicKey,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
}

/**
 * Ask the device authenticator for an assertion (this is where the
 * biometric prompt appears) and verify it against the stored public
 * key: challenge match, RP hash match, UV flag, and signature.
 */
export async function verifyBiometric(record: WebAuthnCredentialRecord): Promise<boolean> {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: toBuf(challenge),
      rpId: window.location.hostname,
      allowCredentials: [
        { type: "public-key", id: toBuf(b64urlDecode(record.credentialId)) },
      ],
      userVerification: "required",
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!assertion) return false;
  const response = assertion.response as AuthenticatorAssertionResponse;
  const authData = new Uint8Array(response.authenticatorData);
  const clientData = JSON.parse(
    new TextDecoder().decode(response.clientDataJSON),
  ) as { type?: string; challenge?: string };
  if (clientData.type !== "webauthn.get") return false;
  if (clientData.challenge !== b64urlEncode(challenge)) return false;
  // rpIdHash must match this origin's RP id.
  const rpHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(window.location.hostname)),
  );
  for (let i = 0; i < 32; i++) if (authData[i] !== rpHash[i]) return false;
  // User-verified flag (bit 2) must be set.
  if (!(authData[32] & 0x04)) return false;
  const clientHash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", response.clientDataJSON),
  );
  const signed = new Uint8Array(authData.length + clientHash.length);
  signed.set(authData, 0);
  signed.set(clientHash, authData.length);
  const key = await importVerifyKey(record);
  const signature = new Uint8Array(response.signature);
  if (record.alg === -257) {
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, toBuf(signature), toBuf(signed));
  }
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    toBuf(derToRaw(signature)),
    toBuf(signed),
  );
}
