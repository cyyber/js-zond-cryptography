'use strict';

/**
 * Checks if something is Uint8Array. Be careful: nodejs Buffer will return true.
 * @param a - value to test
 * @returns `true` when the value is a Uint8Array-compatible view.
 * @example
 * Check whether a value is a Uint8Array-compatible view.
 * ```ts
 * isBytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function isBytes(a) {
    // Plain `instanceof Uint8Array` is too strict for some Buffer / proxy / cross-realm cases.
    // The fallback still requires a real ArrayBuffer view, so plain
    // JSON-deserialized `{ constructor: ... }` spoofing is rejected, and
    // `BYTES_PER_ELEMENT === 1` keeps the fallback on byte-oriented views.
    return (a instanceof Uint8Array ||
        (ArrayBuffer.isView(a) &&
            a.constructor.name === 'Uint8Array' &&
            'BYTES_PER_ELEMENT' in a &&
            a.BYTES_PER_ELEMENT === 1));
}
// Shared error-message prefix builder. Only called on throw paths, so assert
// success paths never pay for the string concatenation.
const atitle = (title) => (title ? `"${title}" ` : '');
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/**
 * Asserts something is a non-negative integer.
 * @param n - number to validate
 * @param title - label included in thrown errors
 * @returns The validated number.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate a non-negative integer option.
 * ```ts
 * anumber(32, 'length');
 * ```
 */
function anumber(n, title = '') {
    if (typeof n !== 'number')
        throw new TypeError(atitle(title) + 'expected number, got ' + typeof n);
    if (!Number.isSafeInteger(n) || n < 0)
        throw new RangeError(atitle(title) + 'expected integer >= 0, got ' + n);
    return n;
}
/**
 * Validates an output length for APIs that allocate their own output.
 * @param length - Requested number of bytes.
 * @param title - Argument name used in errors.
 * @returns The validated length.
 * @throws If the length is not a number. {@link TypeError}
 * @throws If the length is invalid or reaches 512 MiB. {@link RangeError}
 * @example
 * ```ts
 * import { _checkOutputLength } from '@noble/hashes/utils.js';
 * const out = new Uint8Array(_checkOutputLength(32));
 * ```
 * @internal
 */
function _checkOutputLength(length, title = 'outputLen') {
    anumber(length, title);
    if (length >= 2 ** 29)
        throw new RangeError(atitle(title) + 'expected fewer than 2^29 bytes');
    return length;
}
/**
 * Asserts something is a boolean.
 * @param value - value to validate
 * @param title - label included in thrown errors
 * @returns The validated boolean.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Validate a boolean option.
 * ```ts
 * abool(true, 'enableXOF');
 * ```
 */
function abool(value, title = '') {
    if (typeof value !== 'boolean')
        throw new TypeError(atitle(title) + 'expected boolean, got type=' + typeof value);
    return value;
}
/**
 * Asserts something is Uint8Array.
 * @param value - value to validate
 * @param length - optional exact length constraint
 * @param title - label included in thrown errors
 * @returns The validated byte array.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate that a value is a byte array.
 * ```ts
 * abytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function abytes(value, length, title = '') {
    // Success path first: this runs at the start of every update() / digestInto(), and the
    // common `abytes(data)` form must not pay for length handling it does not use.
    if (isBytes(value) && (length === undefined || value.length === length))
        return value;
    // Error path: recompute freely to build the exact message.
    if (length !== undefined)
        anumber(length, 'length');
    const bytes = isBytes(value);
    const ofLen = length !== undefined ? ` of length ${length}` : '';
    const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
    const message = atitle(title) + 'expected Uint8Array' + ofLen + ', got ' + got;
    if (!bytes)
        throw new TypeError(message);
    throw new RangeError(message);
}
// Brand check via the built-in tag: plain, null-prototype, class-instance, cross-realm and Proxy
// objects all report "[object Object]"; exotic built-ins (Date, Map, RegExp, Error, Promise, boxed
// primitives, ArrayBuffer, typed arrays, arguments...) report their own tag and are rejected
// instead of being silently treated as an empty options object.
const aobject = (value, label) => {
    if (value === null ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        Object.prototype.toString.call(value) !== '[object Object]')
        throw new TypeError(atitle(label === 'object' ? '' : label) + 'expected object, got type=' + typeof value);
};
const aopts = (value, label) => {
    aobject(value, label);
    // Prototype does not matter (class instances, null-prototype and cross-realm objects are
    // fine); known keys are checked one by one in checkOpts() instead.
    if (ArrayBuffer.isView(value))
        throw new TypeError(`"${label}" expected object, got ArrayBuffer view`);
    // Object.assign() treats an own "__proto__" source key as a write to the target's legacy
    // prototype setter. Reject it before merging so inherited option values cannot be injected.
    if (hasOwn(value, '__proto__'))
        throw new TypeError(`"${label}.__proto__" is not allowed`);
};
/**
 * Asserts a hash instance has not been destroyed or finished.
 * @param instance - hash instance to validate
 * @param checkFinished - whether to reject finalized instances
 * @throws If `checkFinished` is not a boolean. {@link TypeError}
 * @throws If the hash instance has already been destroyed or finalized. {@link Error}
 * @example
 * Validate that a hash instance is still usable.
 * ```ts
 * import { aexists } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const hash = sha256.create();
 * aexists(hash);
 * ```
 */
function aexists(instance, checkFinished = true) {
    // Runs on every update()/digestInto(); the flags are library-owned booleans, so only their
    // truthiness is checked - re-validating their type per call was pure hot-path overhead.
    // `checkFinished` is caller-provided, so it must still be a real boolean.
    if (checkFinished !== true && checkFinished !== false)
        throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
    if (instance.destroyed)
        throw new Error('hash was destroyed');
    if (checkFinished && instance.finished)
        throw new Error('digest() was already called');
}
/**
 * Asserts output is a sufficiently-sized byte array.
 * @param out - destination buffer
 * @param instance - hash instance providing output length
 * Oversized buffers are allowed; downstream code only promises to fill the first `outputLen` bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Validate a caller-provided digest buffer.
 * ```ts
 * import { aoutput } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const hash = sha256.create();
 * aoutput(new Uint8Array(hash.outputLen), hash);
 * ```
 */
function aoutput(out, instance) {
    abytes(out, undefined, 'output');
    // `outputLen` is a library-owned readonly number; the negated comparison keeps failing fast
    // when it is missing/NaN (comparisons with undefined/NaN are false) without an anumber() call.
    const min = instance.outputLen;
    if (!(out.length >= min)) {
        throw new RangeError('"output" expected length >= ' + min);
    }
}
/**
 * Signed word view for SHA-3 and scrypt. Keep byte lengths full-width for large inputs.
 * @param arr - source view with a four-byte-aligned offset
 * @returns Signed view over the complete words in the source.
 * @internal
 */
function _i32(arr) {
    return new Int32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
/**
 * Zeroizes typed arrays in place. Warning: JS provides no guarantees.
 * @param arrays - arrays to overwrite with zeros
 * @example
 * Zeroize sensitive buffers in place.
 * ```ts
 * clean(new Uint8Array([1, 2, 3]));
 * ```
 */
function clean(...arrays) {
    for (let i = 0; i < arrays.length; i++) {
        arrays[i].fill(0);
    }
}
/** Whether the current platform is little-endian. */
const isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44)();
/**
 * Byte-swap operation for uint32 values.
 * @param word - source word
 * @returns Word with reversed byte order.
 * @example
 * Reverse the byte order of a 32-bit word.
 * ```ts
 * byteSwap(0x11223344);
 * ```
 */
function byteSwap(word) {
    return (((word << 24) & 0xff000000) |
        ((word << 8) & 0xff0000) |
        ((word >>> 8) & 0xff00) |
        ((word >>> 24) & 0xff));
}
/**
 * Byte-swaps every word of a Uint32Array in place.
 * @param arr - array to mutate
 * @returns The same array after mutation; callers pass live state arrays here.
 * @example
 * Reverse the byte order of every word in place.
 * ```ts
 * byteSwap32(new Uint32Array([0x11223344]));
 * ```
 */
function byteSwap32(arr) {
    for (let i = 0; i < arr.length; i++) {
        arr[i] = byteSwap(arr[i]);
    }
    return arr;
}
/**
 * Conditionally byte-swaps a Uint32Array on big-endian platforms.
 * @param u - array to normalize for host endianness
 * @returns Original or byte-swapped array depending on platform endianness.
 *   On big-endian runtimes this mutates `u` in place via `byteSwap32(...)`.
 * @example
 * Normalize a word array for host endianness.
 * ```ts
 * swap32IfBE(new Uint32Array([0x11223344]));
 * ```
 */
const swap32IfBE = isLE
    ? (u) => u
    : byteSwap32;
/**
 * Merges default options and passed options.
 * @param defaults - base option object
 * @param opts - user overrides
 * @param title - label included in thrown override errors
 * @param keys - extra option keys the caller reads (besides `defaults` keys). Each must be an own
 *   property of `opts` if present; values inherited from `Object.prototype` are ignored and other
 *   inherited values throw.
 * @returns Fresh merged option object with a null prototype.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Merge user overrides onto default options.
 * ```ts
 * checkOpts({ dkLen: 32 }, { asyncTick: 10 });
 * ```
 */
function checkOpts(defaults, opts, title = 'opts', keys = []) {
    aopts(defaults, 'defaults');
    if (opts !== undefined)
        aopts(opts, title);
    // Callers read optional fields directly, so omitted values must not fall through to ambient
    // Object.prototype pollution (for example a forged `dkLen` changing SHAKE's default output).
    const merged = Object.assign(Object.create(null), defaults, opts);
    if (opts === undefined)
        return merged;
    // Fast path: a plain / null-prototype object can only inherit from Object.prototype, whose
    // values Object.assign() already skipped (pollution ignored). Only own non-enumerable keys remain.
    const proto = Object.getPrototypeOf(opts);
    if ((proto === Object.prototype || proto === null) &&
        Object.getOwnPropertyNames(opts).length === Object.keys(opts).length)
        return merged;
    for (const k of keys.concat(Object.keys(defaults))) {
        // Object.assign() only copies own enumerable keys: pick up own non-enumerable ones too.
        if (hasOwn(opts, k)) {
            if (!Object.prototype.propertyIsEnumerable.call(opts, k))
                merged[k] = opts[k];
        }
        else if (k in opts) {
            // Reject inherited option keys unless they come from polluted Object.prototype.
            for (let p = proto; p !== null; p = Object.getPrototypeOf(p)) {
                if (!hasOwn(p, k))
                    continue;
                if (p === Object.prototype)
                    break; // pollution: ignore
                throw new TypeError(`"${k}" option must be an own property`);
            }
        }
    }
    return merged;
}
/**
 * Absorbs a message and digests it, destroying the owned instance if either step throws.
 * @param hash - Owned hash instance.
 * @param message - Message to absorb.
 * @returns Digest bytes.
 * @example
 * ```ts
 * import { sha256 } from '@noble/hashes/sha2.js';
 * import { _hashOnce } from '@noble/hashes/utils.js';
 * const digest = _hashOnce(sha256.create(), Uint8Array.of(1));
 * ```
 * @internal
 */
function _hashOnce(hash, message) {
    try {
        // Fail on an unusable output length (e.g. a huge XOF dkLen) before absorbing a possibly
        // large message, instead of hashing it all and only then rejecting the allocation.
        _checkOutputLength(hash.outputLen);
        return hash.update(message).digest();
    }
    catch (error) {
        hash.destroy();
        throw error;
    }
}
/**
 * Allocates and fills an owned digest buffer, wiping it and the hash on failure.
 * @param hash - Hash instance to finalize.
 * @returns Digest bytes.
 * @throws If the digest size has the wrong type. {@link TypeError}
 * @throws If the digest size is out of range. {@link RangeError}
 * @example
 * ```ts
 * import { shake128 } from '@noble/hashes/sha3.js';
 * import { _digestOutput } from '@noble/hashes/utils.js';
 * const digest = _digestOutput(shake128.create().update(Uint8Array.of(1)));
 * ```
 * @internal
 */
function _digestOutput(hash) {
    let out;
    try {
        out = new Uint8Array(_checkOutputLength(hash.outputLen));
        hash.digestInto(out);
        return out;
    }
    catch (error) {
        if (out)
            clean(out);
        hash.destroy();
        throw error;
    }
}
/**
 * Wraps a stateful hash with a bounded direct path for ordinary byte arrays.
 * Algorithm-specific padding, scratch leasing, reentry, and cleanup remain inside `direct`.
 * @param stateful - Existing createHasher-compatible fallback.
 * @param maxLen - Largest input length accepted by the direct path, inclusive.
 * @param direct - Closed short-input implementation.
 * @param onlyDefaultOpts - Whether any supplied options object must use the stateful path.
 * @returns Frozen callable hash with the stateful wrapper's public metadata.
 * @example
 * Wrap a one-block implementation whose padding accepts at most 55 input bytes.
 * ```ts
 * const hash = _wrapShortHash(stateful, 55, direct);
 * ```
 */
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
    const U8_PROTOTYPE = Uint8Array.prototype;
    const GET_PROTOTYPE = Object.getPrototypeOf;
    const IS_VIEW = ArrayBuffer.isView;
    const HAS_OWN = Object.prototype.hasOwnProperty;
    const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
    const oneShot = (msg, opts) =>
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    (onlyDefaultOpts && opts !== undefined) ||
        !IS_VIEW(msg) ||
        GET_PROTOTYPE(msg) !== U8_PROTOTYPE ||
        GET_TAG.call(msg) !== 'Uint8Array' ||
        HAS_OWN.call(msg, 'length') ||
        HAS_OWN.call(msg, 'buffer') ||
        HAS_OWN.call(msg, 'byteOffset') ||
        HAS_OWN.call(msg, 'byteLength') ||
        msg.length > maxLen
        ? stateful(msg, opts)
        : direct(msg, msg.length);
    return Object.freeze(Object.assign(oneShot, stateful));
}
function _initHasher(hashC, hashCons, info) {
    const tmp = hashCons(undefined);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.canXOF = tmp.canXOF;
    hashC.create = (opts) => hashCons(opts);
    if (info)
        Object.assign(hashC, info);
    return Object.freeze(hashC);
}
/**
 * Internal factory for library-owned fixed-output hashes with static metadata and `outputLen`.
 * Avoids pulling `checkOpts` and `_checkOutputLength` into tree-shaken bundles.
 * @param hashCons - hash constructor or factory
 * @param info - library-owned metadata such as DER OID
 * @returns Frozen callable hash wrapper with `.create()`.
 * @example
 * ```ts
 * import { _createHasher } from '@noble/hashes/utils.js';
 * import { sha256 } from '@noble/hashes/sha2.js';
 * const wrapped = _createHasher(sha256.create);
 * wrapped(new Uint8Array([1]));
 * ```
 * @internal
 */
function _createHasher(hashCons, info) {
    const hashC = (msg, opts) => {
        const h = hashCons(opts);
        try {
            return h.update(msg).digest();
        }
        catch (error) {
            h.destroy();
            throw error;
        }
    };
    return _initHasher(hashC, hashCons, info);
}
/**
 * Internal factory for library-owned XOF / variable-output hashes. Validates `outputLen` before
 * absorbing input via `_hashOnce`, without pulling public `createHasher`'s `info` checks.
 * @param hashCons - hash constructor or factory
 * @param info - library-owned metadata such as DER OID
 * @returns Frozen callable hash wrapper with `.create()`.
 * @example
 * ```ts
 * import { _createXOFHasher } from '@noble/hashes/utils.js';
 * import { shake128 } from '@noble/hashes/sha3.js';
 * const wrapped = _createXOFHasher(shake128.create);
 * wrapped(new Uint8Array([1]));
 * ```
 * @internal
 */
function _createXOFHasher(hashCons, info) {
    const hashC = (msg, opts) => _hashOnce(hashCons(opts), msg);
    return _initHasher(hashC, hashCons, info);
}
/**
 * Creates OID metadata for NIST hashes with prefix `06 09 60 86 48 01 65 03 04 02`.
 * @param suffix - final OID byte for the selected hash.
 *   The helper accepts any byte even though only the documented NIST hash
 *   suffixes are meaningful downstream.
 * @returns Object containing the DER-encoded OID.
 * @example
 * Build OID metadata for a NIST hash.
 * ```ts
 * oidNist(0x01);
 * ```
 */
const oidNist = (suffix) => ({
    // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
    // Larger suffix values would need base-128 OID encoding and a different length byte.
    oid: Uint8Array.from([0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, suffix]),
});

/**
 * SHA3 (keccak) hash function, based on a new "Sponge function" design.
 * Different from older hashes, the internal state is bigger than output size.
 *
 * Check out
 * {@link https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.202.pdf | FIPS-202},
 * {@link https://keccak.team/keccak.html | Website}, and
 * {@link https://crypto.stackexchange.com/q/15727 | the differences between
 * SHA-3 and Keccak}.
 *
 * Check out `sha3-addons` module for cSHAKE, k12, and others.
 * @module
 */
// prettier-ignore
// BEGIN generated SHA3 permutation
// Generated by test/misc/unrolled-sha3.js. Do not edit by hand.
// Every typed array read here is an Int32Array: JSC can speculate that Uint32Array loads fit
// in int32 and then keep deoptimizing on words with bit 31 set. XOR results are identical.
// FIPS 202 Algorithm 5 rc() directly in bit-interleaved form: bit 2^j - 1 is bit 0 of the
// even word for j = 0, and bit 2^(j-1) - 1 of the odd word for j = 1..6.
const SHA3_IOTA = /* @__PURE__ */ (() => {
    const t = new Int32Array(48);
    for (let round = 0, R = 1; round < 24; round++) {
        for (let j = 0; j < 7; j++) {
            R = ((R << 1) ^ ((R >> 7) * 0x71)) & 0xff;
            if (R & 2) {
                if (j === 0)
                    t[round] ^= 1;
                else
                    t[round + 24] ^= 1 << ((1 << (j - 1)) - 1);
            }
        }
    }
    return t;
})();
// Bit-interleaved, lane-complemented (lanes 1, 7, 8, 14, 17, 22) Keccak-p[1600].
// Caller converts state to/from bit-interleaved form, flips the 6 complemented lanes,
// and owns/wipes scratch `t`.
const rotl = (x, s) => (x << s) | (x >>> (32 - s));
/**
 * Bit-interleaved, lane-complemented Keccak-p[1600] permutation with caller-owned scratch.
 * Lanes 1, 7, 8, 14, 17, and 22 are stored complemented (bitmask 0x424182).
 * @param s - 50-int bit-interleaved, lane-complemented state (mutated in place)
 * @param t - 50-int caller-owned scratch buffer (overwritten; caller must wipe)
 * @param rounds - number of rounds to execute (1..24, default 24)
 * @internal
 */
// prettier-ignore
function _keccakP1600BI(s, t, rounds = 24) {
    let v;
    let c0, c1, c2, c3, c4;
    let c5, c6, c7, c8, c9;
    let d0, d1, d2, d3, d4;
    let d5, d6, d7, d8, d9;
    let e0, e1, e2, e3, e4;
    c0 = s[0] ^ s[10] ^ s[20] ^ s[30] ^ s[40];
    c1 = s[1] ^ s[11] ^ s[21] ^ s[31] ^ s[41];
    c2 = s[2] ^ s[12] ^ s[22] ^ s[32] ^ s[42];
    c3 = s[3] ^ s[13] ^ s[23] ^ s[33] ^ s[43];
    c4 = s[4] ^ s[14] ^ s[24] ^ s[34] ^ s[44];
    c5 = s[5] ^ s[15] ^ s[25] ^ s[35] ^ s[45];
    c6 = s[6] ^ s[16] ^ s[26] ^ s[36] ^ s[46];
    c7 = s[7] ^ s[17] ^ s[27] ^ s[37] ^ s[47];
    c8 = s[8] ^ s[18] ^ s[28] ^ s[38] ^ s[48];
    c9 = s[9] ^ s[19] ^ s[29] ^ s[39] ^ s[49];
    // Rounds run in pairs s -> t -> s; an odd count replaces the first half with a copy.
    // Both halves read `a` and write `b`: identical text, so gzip stores the second half as a
    // back-reference. The aliases are block-scoped constants and cost nothing at run time.
    const start = 24 - rounds;
    for (let round = start & -2; round < 24; round++) {
        if (round < start)
            t.set(s);
        else {
            const a = s, b = t;
            // Theta θ column effects in bit-interleaved form (odd half needs no shift)
            d0 = rotl(c3, 1) ^ c8;
            d1 = c2 ^ c9;
            d2 = rotl(c5, 1) ^ c0;
            d3 = c4 ^ c1;
            d4 = rotl(c7, 1) ^ c2;
            d5 = c6 ^ c3;
            d6 = rotl(c9, 1) ^ c4;
            d7 = c8 ^ c5;
            d8 = rotl(c1, 1) ^ c6;
            d9 = c0 ^ c7;
            // Even-bit half of all 5 planes: Rho ρ, Pi π, Chi χ
            e0 = a[0] ^ d0;
            e1 = rotl(a[12] ^ d2, 22);
            e2 = rotl(a[25] ^ d5, 22);
            e3 = rotl(a[37] ^ d7, 11);
            e4 = rotl(a[48] ^ d8, 7);
            v = e0 ^ (e1 & e2) ^ SHA3_IOTA[round];
            b[0] = v;
            c0 = v;
            v = e1 ^ (~e2 & e3);
            b[2] = v;
            c2 = v;
            v = ~e2 ^ (e3 | e4);
            b[4] = v;
            c4 = v;
            v = e3 ^ (e4 & e0);
            b[6] = v;
            c6 = v;
            v = e4 ^ (e0 | e1);
            b[8] = v;
            c8 = v;
            e0 = rotl(a[6] ^ d6, 14);
            e1 = rotl(a[18] ^ d8, 10);
            e2 = rotl(a[21] ^ d1, 2);
            e3 = rotl(a[33] ^ d3, 23);
            e4 = rotl(a[45] ^ d5, 31);
            v = e0 ^ (e1 & e2);
            b[10] = v;
            c0 ^= v;
            v = e1 ^ (e2 | e3);
            b[12] = v;
            c2 ^= v;
            v = e2 ^ (~e3 | e4);
            b[14] = v;
            c4 ^= v;
            v = e3 ^ (e4 & e0);
            b[16] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[18] = v;
            c8 ^= v;
            e0 = rotl(a[3] ^ d3, 1);
            e1 = rotl(a[14] ^ d4, 3);
            e2 = rotl(a[27] ^ d7, 13);
            e3 = rotl(a[38] ^ d8, 4);
            e4 = rotl(a[40] ^ d0, 9);
            v = e0 ^ (e1 & e2);
            b[20] = v;
            c0 ^= v;
            v = e1 ^ (e2 | e3);
            b[22] = v;
            c2 ^= v;
            v = e2 ^ (e3 & e4);
            b[24] = v;
            c4 ^= v;
            v = e3 ^ (e4 | ~e0);
            b[26] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[28] = v;
            c8 ^= v;
            e0 = rotl(a[9] ^ d9, 14);
            e1 = rotl(a[10] ^ d0, 18);
            e2 = rotl(a[22] ^ d2, 5);
            e3 = rotl(a[35] ^ d5, 8);
            e4 = rotl(a[46] ^ d6, 28);
            v = e0 ^ (e1 | e2);
            b[30] = v;
            c0 ^= v;
            v = e1 ^ (e2 & ~e3);
            b[32] = v;
            c2 ^= v;
            v = e2 ^ (e3 & e4);
            b[34] = v;
            c4 ^= v;
            v = e3 ^ (e4 | e0);
            b[36] = v;
            c6 ^= v;
            v = e4 ^ (e0 & e1);
            b[38] = v;
            c8 ^= v;
            e0 = rotl(a[4] ^ d4, 31);
            e1 = rotl(a[17] ^ d7, 28);
            e2 = rotl(a[29] ^ d9, 20);
            e3 = rotl(a[31] ^ d1, 21);
            e4 = rotl(a[42] ^ d2, 1);
            v = e0 ^ (e1 & e2);
            b[40] = v;
            c0 ^= v;
            v = e1 ^ (e2 | ~e3);
            b[42] = v;
            c2 ^= v;
            v = e2 ^ (e3 | e4);
            b[44] = v;
            c4 ^= v;
            v = e3 ^ (e4 & e0);
            b[46] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[48] = v;
            c8 ^= v;
            // Odd-bit half of all 5 planes: Rho ρ, Pi π, Chi χ
            e0 = a[1] ^ d1;
            e1 = rotl(a[13] ^ d3, 22);
            e2 = rotl(a[24] ^ d4, 21);
            e3 = rotl(a[36] ^ d6, 10);
            e4 = rotl(a[49] ^ d9, 7);
            v = e0 ^ (e1 & e2) ^ SHA3_IOTA[round + 24];
            b[1] = v;
            c1 = v;
            v = e1 ^ (~e2 & e3);
            b[3] = v;
            c3 = v;
            v = ~e2 ^ (e3 | e4);
            b[5] = v;
            c5 = v;
            v = e3 ^ (e4 & e0);
            b[7] = v;
            c7 = v;
            v = e4 ^ (e0 | e1);
            b[9] = v;
            c9 = v;
            e0 = rotl(a[7] ^ d7, 14);
            e1 = rotl(a[19] ^ d9, 10);
            e2 = rotl(a[20] ^ d0, 1);
            e3 = rotl(a[32] ^ d2, 22);
            e4 = rotl(a[44] ^ d4, 30);
            v = e0 ^ (e1 & e2);
            b[11] = v;
            c1 ^= v;
            v = e1 ^ (e2 | e3);
            b[13] = v;
            c3 ^= v;
            v = e2 ^ (~e3 | e4);
            b[15] = v;
            c5 ^= v;
            v = e3 ^ (e4 & e0);
            b[17] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[19] = v;
            c9 ^= v;
            e0 = a[2] ^ d2;
            e1 = rotl(a[15] ^ d5, 3);
            e2 = rotl(a[26] ^ d6, 12);
            e3 = rotl(a[39] ^ d9, 4);
            e4 = rotl(a[41] ^ d1, 9);
            v = e0 ^ (e1 & e2);
            b[21] = v;
            c1 ^= v;
            v = e1 ^ (e2 | e3);
            b[23] = v;
            c3 ^= v;
            v = e2 ^ (e3 & e4);
            b[25] = v;
            c5 ^= v;
            v = e3 ^ (e4 | ~e0);
            b[27] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[29] = v;
            c9 ^= v;
            e0 = rotl(a[8] ^ d8, 13);
            e1 = rotl(a[11] ^ d1, 18);
            e2 = rotl(a[23] ^ d3, 5);
            e3 = rotl(a[34] ^ d4, 7);
            e4 = rotl(a[47] ^ d7, 28);
            v = e0 ^ (e1 | e2);
            b[31] = v;
            c1 ^= v;
            v = e1 ^ (e2 & ~e3);
            b[33] = v;
            c3 ^= v;
            v = e2 ^ (e3 & e4);
            b[35] = v;
            c5 ^= v;
            v = e3 ^ (e4 | e0);
            b[37] = v;
            c7 ^= v;
            v = e4 ^ (e0 & e1);
            b[39] = v;
            c9 ^= v;
            e0 = rotl(a[5] ^ d5, 31);
            e1 = rotl(a[16] ^ d6, 27);
            e2 = rotl(a[28] ^ d8, 19);
            e3 = rotl(a[30] ^ d0, 20);
            e4 = rotl(a[43] ^ d3, 1);
            v = e0 ^ (e1 & e2);
            b[41] = v;
            c1 ^= v;
            v = e1 ^ (e2 | ~e3);
            b[43] = v;
            c3 ^= v;
            v = e2 ^ (e3 | e4);
            b[45] = v;
            c5 ^= v;
            v = e3 ^ (e4 & e0);
            b[47] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[49] = v;
            c9 ^= v;
        }
        round++;
        {
            const a = t, b = s;
            // Theta θ column effects in bit-interleaved form (odd half needs no shift)
            d0 = rotl(c3, 1) ^ c8;
            d1 = c2 ^ c9;
            d2 = rotl(c5, 1) ^ c0;
            d3 = c4 ^ c1;
            d4 = rotl(c7, 1) ^ c2;
            d5 = c6 ^ c3;
            d6 = rotl(c9, 1) ^ c4;
            d7 = c8 ^ c5;
            d8 = rotl(c1, 1) ^ c6;
            d9 = c0 ^ c7;
            // Even-bit half of all 5 planes: Rho ρ, Pi π, Chi χ
            e0 = a[0] ^ d0;
            e1 = rotl(a[12] ^ d2, 22);
            e2 = rotl(a[25] ^ d5, 22);
            e3 = rotl(a[37] ^ d7, 11);
            e4 = rotl(a[48] ^ d8, 7);
            v = e0 ^ (e1 & e2) ^ SHA3_IOTA[round];
            b[0] = v;
            c0 = v;
            v = e1 ^ (~e2 & e3);
            b[2] = v;
            c2 = v;
            v = ~e2 ^ (e3 | e4);
            b[4] = v;
            c4 = v;
            v = e3 ^ (e4 & e0);
            b[6] = v;
            c6 = v;
            v = e4 ^ (e0 | e1);
            b[8] = v;
            c8 = v;
            e0 = rotl(a[6] ^ d6, 14);
            e1 = rotl(a[18] ^ d8, 10);
            e2 = rotl(a[21] ^ d1, 2);
            e3 = rotl(a[33] ^ d3, 23);
            e4 = rotl(a[45] ^ d5, 31);
            v = e0 ^ (e1 & e2);
            b[10] = v;
            c0 ^= v;
            v = e1 ^ (e2 | e3);
            b[12] = v;
            c2 ^= v;
            v = e2 ^ (~e3 | e4);
            b[14] = v;
            c4 ^= v;
            v = e3 ^ (e4 & e0);
            b[16] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[18] = v;
            c8 ^= v;
            e0 = rotl(a[3] ^ d3, 1);
            e1 = rotl(a[14] ^ d4, 3);
            e2 = rotl(a[27] ^ d7, 13);
            e3 = rotl(a[38] ^ d8, 4);
            e4 = rotl(a[40] ^ d0, 9);
            v = e0 ^ (e1 & e2);
            b[20] = v;
            c0 ^= v;
            v = e1 ^ (e2 | e3);
            b[22] = v;
            c2 ^= v;
            v = e2 ^ (e3 & e4);
            b[24] = v;
            c4 ^= v;
            v = e3 ^ (e4 | ~e0);
            b[26] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[28] = v;
            c8 ^= v;
            e0 = rotl(a[9] ^ d9, 14);
            e1 = rotl(a[10] ^ d0, 18);
            e2 = rotl(a[22] ^ d2, 5);
            e3 = rotl(a[35] ^ d5, 8);
            e4 = rotl(a[46] ^ d6, 28);
            v = e0 ^ (e1 | e2);
            b[30] = v;
            c0 ^= v;
            v = e1 ^ (e2 & ~e3);
            b[32] = v;
            c2 ^= v;
            v = e2 ^ (e3 & e4);
            b[34] = v;
            c4 ^= v;
            v = e3 ^ (e4 | e0);
            b[36] = v;
            c6 ^= v;
            v = e4 ^ (e0 & e1);
            b[38] = v;
            c8 ^= v;
            e0 = rotl(a[4] ^ d4, 31);
            e1 = rotl(a[17] ^ d7, 28);
            e2 = rotl(a[29] ^ d9, 20);
            e3 = rotl(a[31] ^ d1, 21);
            e4 = rotl(a[42] ^ d2, 1);
            v = e0 ^ (e1 & e2);
            b[40] = v;
            c0 ^= v;
            v = e1 ^ (e2 | ~e3);
            b[42] = v;
            c2 ^= v;
            v = e2 ^ (e3 | e4);
            b[44] = v;
            c4 ^= v;
            v = e3 ^ (e4 & e0);
            b[46] = v;
            c6 ^= v;
            v = e4 ^ (e0 | e1);
            b[48] = v;
            c8 ^= v;
            // Odd-bit half of all 5 planes: Rho ρ, Pi π, Chi χ
            e0 = a[1] ^ d1;
            e1 = rotl(a[13] ^ d3, 22);
            e2 = rotl(a[24] ^ d4, 21);
            e3 = rotl(a[36] ^ d6, 10);
            e4 = rotl(a[49] ^ d9, 7);
            v = e0 ^ (e1 & e2) ^ SHA3_IOTA[round + 24];
            b[1] = v;
            c1 = v;
            v = e1 ^ (~e2 & e3);
            b[3] = v;
            c3 = v;
            v = ~e2 ^ (e3 | e4);
            b[5] = v;
            c5 = v;
            v = e3 ^ (e4 & e0);
            b[7] = v;
            c7 = v;
            v = e4 ^ (e0 | e1);
            b[9] = v;
            c9 = v;
            e0 = rotl(a[7] ^ d7, 14);
            e1 = rotl(a[19] ^ d9, 10);
            e2 = rotl(a[20] ^ d0, 1);
            e3 = rotl(a[32] ^ d2, 22);
            e4 = rotl(a[44] ^ d4, 30);
            v = e0 ^ (e1 & e2);
            b[11] = v;
            c1 ^= v;
            v = e1 ^ (e2 | e3);
            b[13] = v;
            c3 ^= v;
            v = e2 ^ (~e3 | e4);
            b[15] = v;
            c5 ^= v;
            v = e3 ^ (e4 & e0);
            b[17] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[19] = v;
            c9 ^= v;
            e0 = a[2] ^ d2;
            e1 = rotl(a[15] ^ d5, 3);
            e2 = rotl(a[26] ^ d6, 12);
            e3 = rotl(a[39] ^ d9, 4);
            e4 = rotl(a[41] ^ d1, 9);
            v = e0 ^ (e1 & e2);
            b[21] = v;
            c1 ^= v;
            v = e1 ^ (e2 | e3);
            b[23] = v;
            c3 ^= v;
            v = e2 ^ (e3 & e4);
            b[25] = v;
            c5 ^= v;
            v = e3 ^ (e4 | ~e0);
            b[27] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[29] = v;
            c9 ^= v;
            e0 = rotl(a[8] ^ d8, 13);
            e1 = rotl(a[11] ^ d1, 18);
            e2 = rotl(a[23] ^ d3, 5);
            e3 = rotl(a[34] ^ d4, 7);
            e4 = rotl(a[47] ^ d7, 28);
            v = e0 ^ (e1 | e2);
            b[31] = v;
            c1 ^= v;
            v = e1 ^ (e2 & ~e3);
            b[33] = v;
            c3 ^= v;
            v = e2 ^ (e3 & e4);
            b[35] = v;
            c5 ^= v;
            v = e3 ^ (e4 | e0);
            b[37] = v;
            c7 ^= v;
            v = e4 ^ (e0 & e1);
            b[39] = v;
            c9 ^= v;
            e0 = rotl(a[5] ^ d5, 31);
            e1 = rotl(a[16] ^ d6, 27);
            e2 = rotl(a[28] ^ d8, 19);
            e3 = rotl(a[30] ^ d0, 20);
            e4 = rotl(a[43] ^ d3, 1);
            v = e0 ^ (e1 & e2);
            b[41] = v;
            c1 ^= v;
            v = e1 ^ (e2 | ~e3);
            b[43] = v;
            c3 ^= v;
            v = e2 ^ (e3 | e4);
            b[45] = v;
            c5 ^= v;
            v = e3 ^ (e4 & e0);
            b[47] = v;
            c7 ^= v;
            v = e4 ^ (e0 | e1);
            b[49] = v;
            c9 ^= v;
        }
    }
}
// END generated SHA3 permutation
// Constant-time SWAR conversion between standard split-32 (lo, hi) and bit-interleaved (even, odd)
// lane words. Converts `words` (even, 2 per lane) in place.
function unshuffle32(x) {
    let t = (x ^ (x >>> 1)) & 0x22222222;
    x ^= t ^ (t << 1);
    t = (x ^ (x >>> 2)) & 0x0c0c0c0c;
    x ^= t ^ (t << 2);
    t = (x ^ (x >>> 4)) & 0x00f000f0;
    x ^= t ^ (t << 4);
    t = (x ^ (x >>> 8)) & 0x0000ff00;
    return x ^ t ^ (t << 8);
}
function shuffle32(x) {
    let t = (x ^ (x >>> 8)) & 0x0000ff00;
    x ^= t ^ (t << 8);
    t = (x ^ (x >>> 4)) & 0x00f000f0;
    x ^= t ^ (t << 4);
    t = (x ^ (x >>> 2)) & 0x0c0c0c0c;
    x ^= t ^ (t << 2);
    t = (x ^ (x >>> 1)) & 0x22222222;
    return x ^ t ^ (t << 1);
}
function toBI(s, words) {
    for (let i = 0; i < words; i += 2) {
        const lo = unshuffle32(s[i]);
        const hi = unshuffle32(s[i + 1]);
        s[i] = (lo & 0xffff) | (hi << 16);
        s[i + 1] = (lo >>> 16) | (hi & 0xffff0000);
    }
}
function fromBI(s, words) {
    for (let i = 0; i < words; i += 2) {
        const ev = s[i];
        const od = s[i + 1];
        s[i] = shuffle32((ev & 0xffff) | (od << 16));
        s[i + 1] = shuffle32((ev >>> 16) | (od & 0xffff0000));
    }
}
// Toggle the 6 lane-complemented lanes (1, 7, 8, 14, 17, 22) around _keccakP1600BI.
function flipLC(s) {
    s[2] = ~s[2];
    s[3] = ~s[3];
    s[14] = ~s[14];
    s[15] = ~s[15];
    s[16] = ~s[16];
    s[17] = ~s[17];
    s[28] = ~s[28];
    s[29] = ~s[29];
    s[34] = ~s[34];
    s[35] = ~s[35];
    s[44] = ~s[44];
    s[45] = ~s[45];
}
// Rounds alternate between the caller state and this buffer. The permutation never runs
// caller code, so sharing it is reentrancy-safe; callers zero it before returning.
const SHA3_SCRATCH = /* @__PURE__ */ new Int32Array(50);
function wipeScratch() {
    for (let i = 0; i < 50; i++)
        SHA3_SCRATCH[i] = 0;
}
function keccakP1600(s, rounds) {
    toBI(s, 50);
    flipLC(s);
    _keccakP1600BI(s, SHA3_SCRATCH, rounds);
    flipLC(s);
    fromBI(s, 50);
    wipeScratch();
}
// Keep multi-block absorbs in bit-interleaved, lane-complemented form across blocks so the full
// 25-lane state converts only once per update() call and only rate lanes convert per block.
// XOR commutes with bitwise NOT, so lane complementation stays intact across XOR absorbs.
function absorbBlocksBI(s, data, offset, blocks, rateWords, rounds) {
    toBI(s, 50);
    flipLC(s);
    for (let b = 0; b < blocks; b++, offset += rateWords) {
        for (let i = 0; i < rateWords; i += 2) {
            const lo = unshuffle32(data[offset + i]);
            const hi = unshuffle32(data[offset + i + 1]);
            s[i] ^= (lo & 0xffff) | (hi << 16);
            s[i + 1] ^= (lo >>> 16) | (hi & 0xffff0000);
        }
        _keccakP1600BI(s, SHA3_SCRATCH, rounds);
    }
    flipLC(s);
    fromBI(s, 50);
    wipeScratch();
}
// Never pass a view of the sponge state to a destination-defined set method.
const setBytes = Uint8Array.prototype.set;
const checkRounds = (rounds) => {
    anumber(rounds, 'rounds');
    if (rounds < 1 || rounds > 24)
        throw new Error('"rounds" expected integer 1..24');
};
/**
 * Keccak sponge function.
 * @param blockLen - absorb/squeeze rate in bytes
 * @param suffix - domain separation suffix byte
 * @param outputLen - default digest length in bytes. This base sponge only
 *   requires a non-negative integer; wrappers that need positive output
 *   lengths must enforce that themselves.
 * @param enableXOF - whether XOF output is allowed
 * @param rounds - number of Keccak-f rounds
 * @example
 * Build a sponge state, absorb bytes, then finalize a digest.
 * ```ts
 * const hash = new Keccak(136, 0x06, 32);
 * hash.update(new Uint8Array([1, 2, 3]));
 * hash.digest();
 * ```
 */
class Keccak {
    state;
    pos = 0;
    posOut = 0;
    finished = false;
    state32;
    // Int32Array view of `stateI32Src` (normally `state32`) that the permutation runs on.
    stateI32;
    stateI32Src;
    destroyed = false;
    blockLen;
    suffix;
    outputLen;
    canXOF;
    enableXOF = false;
    rounds;
    // NOTE: we accept arguments in bytes instead of bits here.
    constructor(blockLen, suffix, outputLen, enableXOF = false, rounds = 24) {
        anumber(blockLen, 'blockLen');
        anumber(suffix, 'suffix');
        anumber(rounds, 'rounds');
        abool(enableXOF, 'enableXOF');
        this.blockLen = blockLen;
        this.suffix = suffix;
        this.outputLen = outputLen;
        this.enableXOF = enableXOF;
        this.canXOF = enableXOF;
        this.rounds = rounds;
        // Can be passed from user as dkLen
        anumber(outputLen, 'outputLen');
        // Only keccak-f1600 is supported: 1600 bits (5x5 matrix of 64bit) === 200 bytes of state.
        if (!(0 < blockLen && blockLen < 200))
            throw new Error('"blockLen" must be 1..199');
        // One buffer with three views is cheaper than deriving views from a Uint8Array.
        const buffer = new ArrayBuffer(200);
        this.state = new Uint8Array(buffer);
        this.state32 = this.stateI32Src = new Uint32Array(buffer);
        this.stateI32 = new Int32Array(buffer);
    }
    clone() {
        return this._cloneInto();
    }
    keccak() {
        const { state32, rounds } = this;
        // Subclasses can replace `state` / `state32` (as `_KMAC` clone does); follow them.
        if (this.stateI32Src !== state32) {
            this.stateI32 = _i32(state32);
            this.stateI32Src = state32;
        }
        checkRounds(rounds);
        swap32IfBE(state32);
        keccakP1600(this.stateI32, rounds);
        swap32IfBE(state32);
        this.posOut = 0;
        this.pos = 0;
    }
    update(data) {
        aexists(this);
        abytes(data);
        const { blockLen, state, state32 } = this;
        const len = data.length;
        // Absorb full blocks with Int32Array views when both sides are 4-byte aligned.
        // XOR of same-position words equals XOR of same-position bytes, so this is endianness-safe.
        const canUseI32 = blockLen % 4 === 0 && data.byteOffset % 4 === 0;
        const blockLen32 = blockLen >>> 2;
        const dataI32 = canUseI32 && len >= blockLen ? _i32(data) : undefined;
        const canBatchBI = isLE && blockLen % 8 === 0 && this.keccak === Keccak.prototype.keccak;
        for (let pos = 0; pos < len;) {
            if (dataI32 !== undefined && this.pos === 0 && pos % 4 === 0 && len - pos >= blockLen) {
                if (this.stateI32Src !== state32) {
                    this.stateI32 = _i32(state32);
                    this.stateI32Src = state32;
                }
                const stateI32 = this.stateI32;
                const blocks = Math.floor((len - pos) / blockLen);
                if (canBatchBI && blocks >= 2) {
                    checkRounds(this.rounds);
                    absorbBlocksBI(stateI32, dataI32, pos / 4, blocks, blockLen32, this.rounds);
                    pos += blocks * blockLen;
                    this.posOut = 0;
                    continue;
                }
                for (let i = 0, o = pos / 4; i < blockLen32; i++)
                    stateI32[i] ^= dataI32[o + i];
                pos += blockLen;
                // Subclasses (_KeccakPRG) read `this.pos` inside their `keccak()` override,
                // so it must reflect the fully-absorbed block before the permutation fires.
                this.pos = blockLen;
                this.keccak();
                continue;
            }
            const take = Math.min(blockLen - this.pos, len - pos);
            for (let i = 0; i < take; i++)
                state[this.pos++] ^= data[pos++];
            if (this.pos === blockLen)
                this.keccak();
        }
        return this;
    }
    finish() {
        if (this.finished)
            return;
        this.finished = true;
        const { state, suffix, pos, blockLen } = this;
        // FIPS 202 appends the SHA3/SHAKE domain-separation suffix before pad10*1.
        // These byte values already include the first padding bit, while the
        // final `0x80` below supplies the closing `1` bit in the last rate byte.
        state[pos] ^= suffix;
        // If that combined suffix lands in the last rate byte and already sets
        // bit 7, absorb it first so the final pad10*1 bit can be xored into a
        // fresh block.
        if ((suffix & 0x80) !== 0 && pos === blockLen - 1)
            this.keccak();
        state[blockLen - 1] ^= 0x80;
        this.keccak();
    }
    writeInto(out, length) {
        aexists(this, false);
        abytes(out);
        this.finish();
        const bufferOut = this.state;
        const { blockLen } = this;
        for (let pos = 0, len = length ?? out.length; pos < len;) {
            if (this.posOut >= blockLen)
                this.keccak();
            const take = Math.min(blockLen - this.posOut, len - pos);
            setBytes.call(out, bufferOut.subarray(this.posOut, this.posOut + take), pos);
            this.posOut += take;
            pos += take;
        }
        return out;
    }
    xofInto(out) {
        // Plain SHA3/Keccak usage with XOF is probably a mistake, but this base
        // class is also reused by SHAKE/cSHAKE/KMAC/TupleHash/ParallelHash/
        // TurboSHAKE/KangarooTwelve wrappers that intentionally enable XOF.
        if (!this.enableXOF)
            throw new Error('XOF is not enabled');
        return this.writeInto(out);
    }
    xof(bytes) {
        return this.xofInto(new Uint8Array(_checkOutputLength(bytes, 'bytes')));
    }
    digestInto(out) {
        aoutput(out, this);
        if (this.finished)
            throw new Error('digest() was already called');
        // `aoutput(...)` allows oversized buffers; digestInto() must fill only the advertised digest.
        this.writeInto(out, this.outputLen);
        this.destroy();
    }
    digest() {
        aexists(this);
        return _digestOutput(this);
    }
    destroy() {
        this.destroyed = true;
        this.state.fill(0);
    }
    _cloneInto(to) {
        const { blockLen, suffix, outputLen, rounds, enableXOF } = this;
        to ||= new Keccak(blockLen, suffix, outputLen, enableXOF, rounds);
        // Reused destinations can come from a different rate/capacity variant, so clone must rewrite
        // the sponge geometry as well as the state words.
        to.blockLen = blockLen;
        to.state32.set(this.state32);
        // Sponge padding and XOF output are positional, so both offsets are part of the clone state.
        to.pos = this.pos;
        to.posOut = this.posOut;
        to.finished = this.finished;
        to.rounds = rounds;
        // Suffix can change in cSHAKE
        to.suffix = suffix;
        to.outputLen = outputLen;
        to.enableXOF = enableXOF;
        // Clones must preserve the public capability bit too; `_KMAC` reuses this path and deep clone
        // tests compare instance fields directly, so leaving `canXOF` behind makes the clone lie.
        to.canXOF = this.canXOF;
        to.destroyed = this.destroyed;
        return to;
    }
}
function keccakOneShotCore(input, len, suffix, blockLen, outputLen, state, state32, stateI32) {
    for (let i = 0; i < len; i++)
        state[i] = input[i];
    state[len] ^= suffix;
    // Only lanes covering 0..len (plus the closing 0x80 at bit 63 of the last rate lane) are
    // non-zero. Bit 63 maps to bit 31 of the odd BI word, so when len < blockLen - 8 we inject
    // it directly in BI space without converting the last rate lane.
    const inWords = ((len >>> 3) + 1) << 1;
    const lastInTail = len >= blockLen - 8;
    if (lastInTail)
        state[blockLen - 1] ^= 0x80;
    swap32IfBE(state32);
    toBI(stateI32, inWords);
    if (!lastInTail)
        stateI32[(blockLen >>> 2) - 1] = -2147483648;
    flipLC(stateI32);
    _keccakP1600BI(stateI32, SHA3_SCRATCH, 24);
    flipLC(stateI32);
    fromBI(stateI32, ((outputLen + 7) >>> 3) << 1);
    swap32IfBE(state32);
    wipeScratch();
    const out = new Uint8Array(outputLen);
    for (let i = 0; i < outputLen; i++)
        out[i] = state[i];
    return out;
}
// Fixed-output 24-round sponge for built-in SHA3 / Keccak hashes. Keeps XOF, custom round counts,
// and public constructor validation on `Keccak` so tree-shaken SHA3 bundles skip them.
class KeccakFixed {
    state;
    pos = 0;
    posOut = 0;
    finished = false;
    state32;
    stateI32;
    destroyed = false;
    blockLen;
    suffix;
    outputLen;
    canXOF = false;
    constructor(blockLen, suffix, outputLen) {
        this.blockLen = blockLen;
        this.suffix = suffix;
        this.outputLen = outputLen;
        const buffer = new ArrayBuffer(200);
        this.state = new Uint8Array(buffer);
        this.state32 = new Uint32Array(buffer);
        this.stateI32 = new Int32Array(buffer);
    }
    clone() {
        return this._cloneInto();
    }
    keccak() {
        const { state32 } = this;
        swap32IfBE(state32);
        keccakP1600(this.stateI32, 24);
        swap32IfBE(state32);
        this.posOut = 0;
        this.pos = 0;
    }
    update(data) {
        aexists(this);
        abytes(data);
        const { blockLen, state, stateI32 } = this;
        const len = data.length;
        const blockLen32 = blockLen >>> 2;
        const dataI32 = data.byteOffset % 4 === 0 && len >= blockLen ? _i32(data) : undefined;
        for (let pos = 0; pos < len;) {
            if (dataI32 !== undefined && this.pos === 0 && pos % 4 === 0 && len - pos >= blockLen) {
                const blocks = Math.floor((len - pos) / blockLen);
                if (isLE && blocks >= 2) {
                    absorbBlocksBI(stateI32, dataI32, pos / 4, blocks, blockLen32, 24);
                    pos += blocks * blockLen;
                    this.posOut = 0;
                    continue;
                }
                for (let i = 0, o = pos / 4; i < blockLen32; i++)
                    stateI32[i] ^= dataI32[o + i];
                pos += blockLen;
                this.keccak();
                continue;
            }
            const take = Math.min(blockLen - this.pos, len - pos);
            for (let i = 0; i < take; i++)
                state[this.pos++] ^= data[pos++];
            if (this.pos === blockLen)
                this.keccak();
        }
        return this;
    }
    digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        const { state, suffix, pos, blockLen, outputLen } = this;
        state[pos] ^= suffix;
        state[blockLen - 1] ^= 0x80;
        this.keccak();
        for (let i = 0; i < outputLen; i++)
            out[i] = state[i];
        this.destroy();
    }
    digest() {
        aexists(this);
        const out = new Uint8Array(this.outputLen);
        this.digestInto(out);
        return out;
    }
    destroy() {
        this.destroyed = true;
        this.state.fill(0);
    }
    _cloneInto(to) {
        const { blockLen, suffix, outputLen } = this;
        to ||= new KeccakFixed(blockLen, suffix, outputLen);
        to.blockLen = blockLen;
        to.state32.set(this.state32);
        to.pos = this.pos;
        to.posOut = this.posOut;
        to.finished = this.finished;
        to.suffix = suffix;
        to.outputLen = outputLen;
        to.destroyed = this.destroyed;
        return to;
    }
}
const genKeccak = (suffix, blockLen, outputLen, info) => {
    const stateful = _createHasher(() => new KeccakFixed(blockLen, suffix, outputLen), info);
    // Fixed-output calls that fit in one rate block skip stateful sponge setup. Keep all scratch
    // inside this factory so SHAKE-only and raw-permutation bundles do not retain the path.
    const buf = new ArrayBuffer(200);
    const sharedState = new Uint8Array(buf);
    const sharedState32 = new Uint32Array(buf);
    const sharedStateI32 = new Int32Array(buf);
    let busy = false;
    const hashOneShot = (input, len) => {
        const shared = !busy;
        const b = shared ? buf : new ArrayBuffer(200);
        const state = shared ? sharedState : new Uint8Array(b);
        const state32 = shared ? sharedState32 : new Uint32Array(b);
        const stateI32 = shared ? sharedStateI32 : new Int32Array(b);
        if (shared)
            busy = true;
        try {
            return keccakOneShotCore(input, len, suffix, blockLen, outputLen, state, state32, stateI32);
        }
        finally {
            for (let i = 0; i < 50; i++)
                stateI32[i] = 0;
            if (shared)
                busy = false;
        }
    };
    return _wrapShortHash(stateful, blockLen - 1, hashOneShot);
};
/**
 * Keccak-224 hash function.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with Keccak-224.
 * ```ts
 * keccak_224(new Uint8Array([97, 98, 99]));
 * ```
 */
const keccak_224 = /* @__PURE__ */ genKeccak(0x01, 144, 28);
/**
 * Keccak-256 hash function. Different from SHA3-256.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with Keccak-256.
 * ```ts
 * keccak_256(new Uint8Array([97, 98, 99]));
 * ```
 */
const keccak_256 = /* @__PURE__ */ genKeccak(0x01, 136, 32);
/**
 * Keccak-384 hash function.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with Keccak-384.
 * ```ts
 * keccak_384(new Uint8Array([97, 98, 99]));
 * ```
 */
const keccak_384 = /* @__PURE__ */ genKeccak(0x01, 104, 48);
/**
 * Keccak-512 hash function.
 * @param msg - message bytes to hash
 * @param opts - Reserved hash options.
 * @returns Digest bytes.
 * @example
 * Hash a message with Keccak-512.
 * ```ts
 * keccak_512(new Uint8Array([97, 98, 99]));
 * ```
 */
const keccak_512 = /* @__PURE__ */ genKeccak(0x01, 72, 64);
const genShake = (suffix, blockLen, outputLen, info = {}) => _createXOFHasher((opts = {}) => {
    opts = checkOpts({}, opts, 'opts', ['dkLen']);
    return new Keccak(blockLen, suffix, opts.dkLen === undefined ? outputLen : opts.dkLen, true);
}, info);
/**
 * SHAKE256 XOF with 256-bit security and a 32-byte default output.
 * @param msg - message bytes to hash
 * @param opts - Optional output-length override. See {@link ShakeOpts}.
 * @returns Digest bytes.
 * @example
 * Hash a message with SHAKE256.
 * ```ts
 * shake256(new Uint8Array([97, 98, 99]), { dkLen: 64 });
 * ```
 */
const shake256$1 =
/* @__PURE__ */
genShake(0x1f, 136, 32, /* @__PURE__ */ oidNist(0x0c));

// Internal utils
function wrapHash(hash) {
    return (msg) => {
        abytes(msg);
        return hash(msg);
    };
}

const keccak224 = wrapHash(keccak_224);
const keccak256 = Object.assign(wrapHash(keccak_256), {
    create: () => keccak_256.create(),
});
const keccak384 = wrapHash(keccak_384);
const keccak512 = wrapHash(keccak_512);
const shake256 = shake256$1;

exports.keccak224 = keccak224;
exports.keccak256 = keccak256;
exports.keccak384 = keccak384;
exports.keccak512 = keccak512;
exports.shake256 = shake256;
