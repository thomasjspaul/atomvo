// The Worker runs with nodejs_compat; only these two calls are used (Wyze needs
// MD5 and HMAC-MD5, which Web Crypto doesn't offer), so @types/node isn't pulled in.
declare module "node:crypto" {
  interface Digest {
    update(data: string): Digest;
    digest(encoding: "hex"): string;
  }
  export function createHash(algorithm: string): Digest;
  export function createHmac(algorithm: string, key: string): Digest;
}
