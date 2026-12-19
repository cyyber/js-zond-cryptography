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
/**
 * Copies bytes into a fresh Uint8Array.
 * Buffer-style slices can alias the same backing store, so callers that need ownership should copy.
 * @param bytes - source bytes to clone
 * @returns Freshly allocated copy of `bytes`.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Clone a byte array before mutating it.
 * ```ts
 * const copy = copyBytes(new Uint8Array([1, 2, 3]));
 * ```
 */
function copyBytes(bytes) {
    // `Uint8Array.from(...)` would also accept arrays / other typed arrays. Keep this helper strict
    // because callers use it at byte-validation boundaries before mutating the detached copy.
    return Uint8Array.from(abytes(bytes));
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
 * Casts a typed array view to Uint8Array.
 * @param arr - source typed array
 * @returns Uint8Array view over the same buffer.
 * @example
 * Reinterpret a typed array as bytes.
 * ```ts
 * u8(new Uint32Array([1, 2]));
 * ```
 */
function u8(arr) {
    return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}
/**
 * Casts a typed array view to Uint32Array.
 * `arr.byteOffset` must already be 4-byte aligned or the platform
 * Uint32Array constructor will throw.
 * @param arr - source typed array
 * @returns Uint32Array view over the same buffer.
 * @example
 * Reinterpret a byte array as 32-bit words.
 * ```ts
 * u32(new Uint8Array(8));
 * ```
 */
function u32(arr) {
    return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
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
 * Conditionally byte-swaps one 32-bit word on big-endian platforms.
 * @param n - source word
 * @returns Original or byte-swapped word depending on platform endianness.
 * @example
 * Normalize a 32-bit word for host endianness.
 * ```ts
 * swap8IfBE(0x11223344);
 * ```
 */
const swap8IfBE = isLE
    ? (n) => n
    : (n) => byteSwap(n) >>> 0;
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
 * Yields to the host task scheduler so timers, I/O, and rendering can make progress.
 * Uses the Web Scheduling API when available or `setTimeout` as a cross-platform fallback.
 * Host-task yields are much slower than microtasks (roughly 1ms with the timer fallback), so
 * async loops should use `asyncTick >= 10` to amortize scheduling overhead to about 10% while
 * still allowing other event-loop work to proceed.
 * @param onReject - optional cleanup invoked only if the host yield fails
 * @example
 * Yield to the next scheduler tick.
 * ```ts
 * await nextTick();
 * ```
 */
function nextTick(onReject) {
    const host = globalThis;
    if (typeof host.scheduler?.yield === 'function') {
        const promise = host.scheduler.yield();
        return promise;
    }
    return new Promise((resolve) => host.setTimeout(resolve, 0));
}
/**
 * Converts string to bytes using UTF8 encoding.
 * Built-in doesn't validate input to be string: we do the check.
 * Non-ASCII details are delegated to the platform `TextEncoder`.
 * @param str - string to encode
 * @returns UTF-8 encoded bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Encode a string as UTF-8 bytes.
 * ```ts
 * utf8ToBytes('abc'); // Uint8Array.from([97, 98, 99])
 * ```
 */
function utf8ToBytes(str) {
    if (typeof str !== 'string')
        throw new TypeError('string expected');
    const encoded = new TextEncoder().encode(str);
    try {
        // Copy into the current realm for Firefox extension contexts. Callers that own the returned
        // buffer can then wipe it independently of TextEncoder's temporary result.
        return new Uint8Array(encoded); // https://bugzil.la/1681809
    }
    finally {
        clean(encoded);
    }
}
/**
 * Helper for KDFs: consumes Uint8Array or string.
 * String inputs are UTF-8 encoded; byte-array inputs stay aliased to the caller buffer.
 * @param data - user-provided KDF input
 * @param errorTitle - label included in thrown errors
 * @returns Byte representation of the input.
 * @throws On wrong argument types. {@link TypeError}
 * @example
 * Normalize KDF input to bytes.
 * ```ts
 * kdfInputToBytes('password');
 * ```
 */
function kdfInputToBytes(data, errorTitle = '') {
    if (typeof data === 'string')
        return utf8ToBytes(data);
    return abytes(data, undefined, errorTitle);
}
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
function _initHasher(hashC, hashCons, info) {
    const tmp = hashCons(undefined);
    hashC.outputLen = tmp.outputLen;
    hashC.blockLen = tmp.blockLen;
    hashC.canXOF = tmp.canXOF;
    hashC.create = (opts) => hashCons(opts);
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
    return _initHasher(hashC, hashCons);
}

/**
 * Internal helpers for blake hash.
 * @module
 */
// Unrealized speed-up: a file-local copy of rotr measured ~1-2% faster blake2s/blake256/blake3
// on Node 24 (V8 does not inline it into G1s/G2s across the module boundary). Reused from
// utils for deduplication.
/**
 * Internal blake permutation table.
 * Rows `0..9` serve BLAKE2s, rows `0..11` serve BLAKE2b with `10..11 = 0..1`, and Blake1 also
 * reuses the later rows shown below. Blake1 expands rounds `10..15` as `SIGMA[i % 10]`, so rows
 * `10..15` intentionally repeat rows `0..5` for the 14-round (256) and 16-round (512) variants.
 */
const BSIGMA = /* @__PURE__ */ (() => {
    // 10 unique RFC 7693 / BLAKE rows (160 nibbles); rows 10..15 repeat 0..5.
    const hex = '0123456789abcdef' +
        'ea489fd61c02b753' +
        'b8c052fdae367194' +
        '7931dcbe265a40f8' +
        '905724afe1bc683d' +
        '2c6a0b834d75fe19' +
        'c51fed4a0763928b' +
        'db7ec13950f4862a' +
        '6fe9b308c2d714a5' +
        'a2847615fb9e3cd0';
    const t = new Uint8Array(256);
    for (let i = 0; i < 256; i++)
        t[i] = parseInt(hex[i % 160], 16);
    return t;
})();

/**
 * blake2b (64-bit) & blake2s (8 to 32-bit) hash functions.
 * BLAKE2s is generally faster in JS because the language has no native u64 arithmetic.
 * @module
 */
// Option keys read by the BLAKE2 constructors.
const B2_KEYS = ['dkLen', 'key', 'salt', 'personalization'];
// Same IV words as `SHA512_IV`, stored as signed Int32Array LE low/high halves for int32 loads.
const B2B_IV = /* @__PURE__ */ Int32Array.from([
    0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a,
    0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19,
]);
// Pre-doubled BLAKE2b SIGMA schedule (`2 * BSIGMA[k]`) for direct split-u64 word indexing.
const BSIGMA2 = /* @__PURE__ */ (() => {
    const t = new Uint8Array(192);
    for (let i = 0; i < 192; i++)
        t[i] = BSIGMA[i] << 1;
    return t;
})();
// byteSwap32 swaps element-wise, so it is equally correct on Int32Array views.
const swapWordsIfBE = swap32IfBE;
function checkBlake2Opts(outputLen, opts = {}, keyLen, saltLen, persLen) {
    anumber(keyLen);
    // RFC 7693 §2.1 requires digest length nn in 1..keyLen (keyLen doubles as
    // the per-variant max for both key and digest lengths: 64 for b, 32 for s).
    if (outputLen <= 0 || outputLen > keyLen)
        throw new Error('"dkLen" must be 1..' + keyLen + ', got ' + outputLen);
    const { key, salt, personalization } = opts;
    // This API uses `undefined` for the RFC 7693 `kk = 0` case, so a provided key must be non-empty.
    if (key !== undefined) {
        // Validate the type before reading `.length`: null/number keys must get the abytes() error.
        abytes(key, undefined, 'key');
        if (key.length < 1 || key.length > keyLen)
            throw new Error('"key" expected to be undefined or of length=1..' + keyLen);
    }
    if (salt !== undefined)
        abytes(salt, saltLen, 'salt');
    if (personalization !== undefined)
        abytes(personalization, persLen, 'personalization');
}
/** Internal base class for BLAKE2. */
class _BLAKE2 {
    S;
    buffer;
    buffer32;
    words;
    finished = false;
    destroyed = false;
    length = 0;
    pos = 0;
    blockLen;
    outputLen;
    canXOF = false;
    constructor(blockLen, outputLen, words) {
        anumber(blockLen);
        anumber(outputLen);
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.buffer = new Uint8Array(blockLen);
        this.words = words || Uint32Array;
        this.buffer32 = new this.words(this.buffer.buffer, 0, blockLen >>> 2);
    }
    update(data) {
        aexists(this);
        abytes(data);
        // Main difference with other hashes: there is flag for last block,
        // so we cannot process current block before we know that there
        // is the next one. This significantly complicates logic and reduces ability
        // to do zero-copy processing
        const { blockLen, buffer, buffer32 } = this;
        const len = data.length;
        const offset = data.byteOffset;
        const buf = data.buffer;
        for (let pos = 0; pos < len;) {
            // If buffer is full and we still have input (don't process last block, same as blake2s)
            if (this.pos === blockLen) {
                swapWordsIfBE(buffer32);
                this.compress(buffer32, 0, false);
                swapWordsIfBE(buffer32);
                this.pos = 0;
            }
            const take = Math.min(blockLen - this.pos, len - pos);
            const dataOffset = offset + pos;
            // Zero-copy only on LE for full, 4-byte-aligned, non-final blocks:
            // on BE, byte-swapping a view over `data.buffer` would mutate caller/shared memory in place.
            if (isLE && take === blockLen && !(dataOffset % 4) && pos + take < len) {
                const data32 = new this.words(buf, dataOffset, Math.floor((len - pos) / 4));
                for (let pos32 = 0; pos + blockLen < len; pos32 += buffer32.length, pos += blockLen) {
                    this.length += blockLen;
                    this.compress(data32, pos32, false);
                }
                continue;
            }
            // When the whole input is buffered in one go (common for short messages), passing `data`
            // directly avoids allocating a subarray view.
            buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
            this.pos += take;
            this.length += take;
            pos += take;
        }
        return this;
    }
    digestInto(out) {
        aexists(this);
        aoutput(out, this);
        // Reject unaligned views explicitly instead of hiding them behind a full scratch copy.
        if (out.byteOffset & 3)
            throw new RangeError('"output" expected 4-byte aligned byteOffset, got ' + out.byteOffset);
        const { pos, buffer32 } = this;
        this.finished = true;
        // Padding
        this.buffer.fill(0, pos);
        swapWordsIfBE(buffer32);
        this.compress(buffer32, 0, true);
        swapWordsIfBE(buffer32);
        const state = this.get();
        // digest() passes our own `buffer` as `out`; reuse its cached u32 view instead of allocating.
        const out32 = out === this.buffer ? buffer32 : u32(out);
        const full = Math.floor(this.outputLen / 4);
        for (let i = 0; i < full; i++)
            out32[i] = swap8IfBE(state[i]);
        const tail = this.outputLen % 4;
        if (!tail)
            return;
        const off = full * 4;
        const word = state[full];
        for (let i = 0; i < tail; i++)
            out[off + i] = word >>> (8 * i);
    }
    digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        // Return a copy so callers do not alias the instance scratch buffer used during finalization.
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
    }
    _cloneInto(to) {
        const { buffer, length, finished, destroyed, outputLen, pos } = this;
        // Recreate only `dkLen`; key/salt/personalization are already absorbed into the copied state.
        to ||= new this.constructor({ dkLen: outputLen });
        if (this.S)
            to.S.set(this.S);
        // Last-block-aware lazy compression keeps the pending block live even when full.
        to.buffer.set(buffer);
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        // @ts-ignore
        to.outputLen = outputLen;
        return to;
    }
    clone() {
        return this._cloneInto();
    }
}
/** Internal blake2b hash class with state stored as LE u32 low/high halves. */
class _BLAKE2b extends _BLAKE2 {
    // Same IV words as SHA-512 / BLAKE2b, encoded as LE u32 low/high halves.
    S = B2B_IV.slice();
    constructor(opts = {}) {
        opts = checkOpts({}, opts, 'opts', B2_KEYS);
        const olen = opts.dkLen === undefined ? 64 : opts.dkLen;
        super(128, olen, Int32Array);
        checkBlake2Opts(olen, opts, 64, 16, 16);
        let { key, personalization, salt } = opts;
        let keyLength = 0;
        if (key !== undefined) {
            abytes(key, undefined, 'key');
            keyLength = key.length;
        }
        const H = this.S;
        // RFC 7693 §2.5: xor `p[0] = 0x0101kknn` into the low 32 bits of `h[0]`;
        // the high 32 bits stay at `IV[0]`.
        H[0] ^= this.outputLen | (keyLength << 8) | (0x01 << 16) | (0x01 << 24);
        if (salt !== undefined) {
            // Copy: u32() would throw on views with byteOffset not divisible by 4.
            const slt = u32(copyBytes(salt));
            for (let i = 0; i < 4; i++)
                H[8 + i] ^= swap8IfBE(slt[i]);
        }
        if (personalization !== undefined) {
            // Copy: u32() would throw on views with byteOffset not divisible by 4.
            const pers = u32(copyBytes(personalization));
            for (let i = 0; i < 4; i++)
                H[12 + i] ^= swap8IfBE(pers[i]);
        }
        if (key !== undefined) {
            // Pad to blockLen and update
            const tmp = new Uint8Array(this.blockLen);
            tmp.set(key);
            this.update(tmp);
            // The padded copy holds key material; buffer/state keep what they need.
            clean(tmp);
        }
    }
    get() {
        return this.S;
    }
    // BEGIN generated BLAKE2b compression
    // Generated by test/misc/unrolled-blake2.js from RFC 7693 SIGMA. Do not edit by hand.
    // Work vector in 32 scalar locals, one round body looped twelve times with pure int32
    // unsigned-compare carries and pre-doubled BSIGMA2 (avoids float64 carries and divisions).
    // prettier-ignore
    compress(msg, offset, isLast) {
        const length = this.length, H = this.S;
        let v0l = H[0], v0h = H[1];
        let v1l = H[2], v1h = H[3];
        let v2l = H[4], v2h = H[5];
        let v3l = H[6], v3h = H[7];
        let v4l = H[8], v4h = H[9];
        let v5l = H[10], v5h = H[11];
        let v6l = H[12], v6h = H[13];
        let v7l = H[14], v7h = H[15];
        let v8l = B2B_IV[0], v8h = B2B_IV[1];
        let v9l = B2B_IV[2], v9h = B2B_IV[3];
        let v10l = B2B_IV[4], v10h = B2B_IV[5];
        let v11l = B2B_IV[6], v11h = B2B_IV[7];
        let v12l = B2B_IV[8] ^ (length | 0), v12h = B2B_IV[9] ^ ((length / 4294967296) | 0);
        let v13l = B2B_IV[10], v13h = B2B_IV[11];
        let v14l = isLast ? ~B2B_IV[12] : B2B_IV[12], v14h = isLast ? ~B2B_IV[13] : B2B_IV[13];
        let v15l = B2B_IV[14], v15h = B2B_IV[15];
        let xh = 0, xl = 0, m = 0;
        const S = BSIGMA2;
        for (let j = 0; j < 192; j += 16) {
            m = S[j];
            xl = (v0l + v4l) | 0;
            xh = +((xl >>> 0) < (v0l >>> 0));
            v0l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v0l >>> 0) < (xl >>> 0))) | 0;
            v0h = (((((v0h + v4h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v12h ^ v0h;
            xl = v12l ^ v0l;
            v12h = xl;
            v12l = xh;
            xl = (v8l + v12l) | 0;
            v8h = (((v8h + v12h) | 0) + +((xl >>> 0) < (v8l >>> 0))) | 0;
            v8l = xl;
            xh = v4h ^ v8h;
            xl = v4l ^ v8l;
            v4h = (xh >>> 24) | (xl << 8);
            v4l = (xh << 8) | (xl >>> 24);
            m = S[j + 1];
            xl = (v0l + v4l) | 0;
            xh = +((xl >>> 0) < (v0l >>> 0));
            v0l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v0l >>> 0) < (xl >>> 0))) | 0;
            v0h = (((((v0h + v4h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v12h ^ v0h;
            xl = v12l ^ v0l;
            v12h = (xh >>> 16) | (xl << 16);
            v12l = (xh << 16) | (xl >>> 16);
            xl = (v8l + v12l) | 0;
            v8h = (((v8h + v12h) | 0) + +((xl >>> 0) < (v8l >>> 0))) | 0;
            v8l = xl;
            xh = v4h ^ v8h;
            xl = v4l ^ v8l;
            v4h = (xh << 1) | (xl >>> 31);
            v4l = (xh >>> 31) | (xl << 1);
            m = S[j + 2];
            xl = (v1l + v5l) | 0;
            xh = +((xl >>> 0) < (v1l >>> 0));
            v1l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v1l >>> 0) < (xl >>> 0))) | 0;
            v1h = (((((v1h + v5h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v13h ^ v1h;
            xl = v13l ^ v1l;
            v13h = xl;
            v13l = xh;
            xl = (v9l + v13l) | 0;
            v9h = (((v9h + v13h) | 0) + +((xl >>> 0) < (v9l >>> 0))) | 0;
            v9l = xl;
            xh = v5h ^ v9h;
            xl = v5l ^ v9l;
            v5h = (xh >>> 24) | (xl << 8);
            v5l = (xh << 8) | (xl >>> 24);
            m = S[j + 3];
            xl = (v1l + v5l) | 0;
            xh = +((xl >>> 0) < (v1l >>> 0));
            v1l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v1l >>> 0) < (xl >>> 0))) | 0;
            v1h = (((((v1h + v5h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v13h ^ v1h;
            xl = v13l ^ v1l;
            v13h = (xh >>> 16) | (xl << 16);
            v13l = (xh << 16) | (xl >>> 16);
            xl = (v9l + v13l) | 0;
            v9h = (((v9h + v13h) | 0) + +((xl >>> 0) < (v9l >>> 0))) | 0;
            v9l = xl;
            xh = v5h ^ v9h;
            xl = v5l ^ v9l;
            v5h = (xh << 1) | (xl >>> 31);
            v5l = (xh >>> 31) | (xl << 1);
            m = S[j + 4];
            xl = (v2l + v6l) | 0;
            xh = +((xl >>> 0) < (v2l >>> 0));
            v2l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v2l >>> 0) < (xl >>> 0))) | 0;
            v2h = (((((v2h + v6h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v14h ^ v2h;
            xl = v14l ^ v2l;
            v14h = xl;
            v14l = xh;
            xl = (v10l + v14l) | 0;
            v10h = (((v10h + v14h) | 0) + +((xl >>> 0) < (v10l >>> 0))) | 0;
            v10l = xl;
            xh = v6h ^ v10h;
            xl = v6l ^ v10l;
            v6h = (xh >>> 24) | (xl << 8);
            v6l = (xh << 8) | (xl >>> 24);
            m = S[j + 5];
            xl = (v2l + v6l) | 0;
            xh = +((xl >>> 0) < (v2l >>> 0));
            v2l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v2l >>> 0) < (xl >>> 0))) | 0;
            v2h = (((((v2h + v6h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v14h ^ v2h;
            xl = v14l ^ v2l;
            v14h = (xh >>> 16) | (xl << 16);
            v14l = (xh << 16) | (xl >>> 16);
            xl = (v10l + v14l) | 0;
            v10h = (((v10h + v14h) | 0) + +((xl >>> 0) < (v10l >>> 0))) | 0;
            v10l = xl;
            xh = v6h ^ v10h;
            xl = v6l ^ v10l;
            v6h = (xh << 1) | (xl >>> 31);
            v6l = (xh >>> 31) | (xl << 1);
            m = S[j + 6];
            xl = (v3l + v7l) | 0;
            xh = +((xl >>> 0) < (v3l >>> 0));
            v3l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v3l >>> 0) < (xl >>> 0))) | 0;
            v3h = (((((v3h + v7h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v15h ^ v3h;
            xl = v15l ^ v3l;
            v15h = xl;
            v15l = xh;
            xl = (v11l + v15l) | 0;
            v11h = (((v11h + v15h) | 0) + +((xl >>> 0) < (v11l >>> 0))) | 0;
            v11l = xl;
            xh = v7h ^ v11h;
            xl = v7l ^ v11l;
            v7h = (xh >>> 24) | (xl << 8);
            v7l = (xh << 8) | (xl >>> 24);
            m = S[j + 7];
            xl = (v3l + v7l) | 0;
            xh = +((xl >>> 0) < (v3l >>> 0));
            v3l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v3l >>> 0) < (xl >>> 0))) | 0;
            v3h = (((((v3h + v7h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v15h ^ v3h;
            xl = v15l ^ v3l;
            v15h = (xh >>> 16) | (xl << 16);
            v15l = (xh << 16) | (xl >>> 16);
            xl = (v11l + v15l) | 0;
            v11h = (((v11h + v15h) | 0) + +((xl >>> 0) < (v11l >>> 0))) | 0;
            v11l = xl;
            xh = v7h ^ v11h;
            xl = v7l ^ v11l;
            v7h = (xh << 1) | (xl >>> 31);
            v7l = (xh >>> 31) | (xl << 1);
            m = S[j + 8];
            xl = (v0l + v5l) | 0;
            xh = +((xl >>> 0) < (v0l >>> 0));
            v0l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v0l >>> 0) < (xl >>> 0))) | 0;
            v0h = (((((v0h + v5h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v15h ^ v0h;
            xl = v15l ^ v0l;
            v15h = xl;
            v15l = xh;
            xl = (v10l + v15l) | 0;
            v10h = (((v10h + v15h) | 0) + +((xl >>> 0) < (v10l >>> 0))) | 0;
            v10l = xl;
            xh = v5h ^ v10h;
            xl = v5l ^ v10l;
            v5h = (xh >>> 24) | (xl << 8);
            v5l = (xh << 8) | (xl >>> 24);
            m = S[j + 9];
            xl = (v0l + v5l) | 0;
            xh = +((xl >>> 0) < (v0l >>> 0));
            v0l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v0l >>> 0) < (xl >>> 0))) | 0;
            v0h = (((((v0h + v5h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v15h ^ v0h;
            xl = v15l ^ v0l;
            v15h = (xh >>> 16) | (xl << 16);
            v15l = (xh << 16) | (xl >>> 16);
            xl = (v10l + v15l) | 0;
            v10h = (((v10h + v15h) | 0) + +((xl >>> 0) < (v10l >>> 0))) | 0;
            v10l = xl;
            xh = v5h ^ v10h;
            xl = v5l ^ v10l;
            v5h = (xh << 1) | (xl >>> 31);
            v5l = (xh >>> 31) | (xl << 1);
            m = S[j + 10];
            xl = (v1l + v6l) | 0;
            xh = +((xl >>> 0) < (v1l >>> 0));
            v1l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v1l >>> 0) < (xl >>> 0))) | 0;
            v1h = (((((v1h + v6h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v12h ^ v1h;
            xl = v12l ^ v1l;
            v12h = xl;
            v12l = xh;
            xl = (v11l + v12l) | 0;
            v11h = (((v11h + v12h) | 0) + +((xl >>> 0) < (v11l >>> 0))) | 0;
            v11l = xl;
            xh = v6h ^ v11h;
            xl = v6l ^ v11l;
            v6h = (xh >>> 24) | (xl << 8);
            v6l = (xh << 8) | (xl >>> 24);
            m = S[j + 11];
            xl = (v1l + v6l) | 0;
            xh = +((xl >>> 0) < (v1l >>> 0));
            v1l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v1l >>> 0) < (xl >>> 0))) | 0;
            v1h = (((((v1h + v6h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v12h ^ v1h;
            xl = v12l ^ v1l;
            v12h = (xh >>> 16) | (xl << 16);
            v12l = (xh << 16) | (xl >>> 16);
            xl = (v11l + v12l) | 0;
            v11h = (((v11h + v12h) | 0) + +((xl >>> 0) < (v11l >>> 0))) | 0;
            v11l = xl;
            xh = v6h ^ v11h;
            xl = v6l ^ v11l;
            v6h = (xh << 1) | (xl >>> 31);
            v6l = (xh >>> 31) | (xl << 1);
            m = S[j + 12];
            xl = (v2l + v7l) | 0;
            xh = +((xl >>> 0) < (v2l >>> 0));
            v2l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v2l >>> 0) < (xl >>> 0))) | 0;
            v2h = (((((v2h + v7h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v13h ^ v2h;
            xl = v13l ^ v2l;
            v13h = xl;
            v13l = xh;
            xl = (v8l + v13l) | 0;
            v8h = (((v8h + v13h) | 0) + +((xl >>> 0) < (v8l >>> 0))) | 0;
            v8l = xl;
            xh = v7h ^ v8h;
            xl = v7l ^ v8l;
            v7h = (xh >>> 24) | (xl << 8);
            v7l = (xh << 8) | (xl >>> 24);
            m = S[j + 13];
            xl = (v2l + v7l) | 0;
            xh = +((xl >>> 0) < (v2l >>> 0));
            v2l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v2l >>> 0) < (xl >>> 0))) | 0;
            v2h = (((((v2h + v7h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v13h ^ v2h;
            xl = v13l ^ v2l;
            v13h = (xh >>> 16) | (xl << 16);
            v13l = (xh << 16) | (xl >>> 16);
            xl = (v8l + v13l) | 0;
            v8h = (((v8h + v13h) | 0) + +((xl >>> 0) < (v8l >>> 0))) | 0;
            v8l = xl;
            xh = v7h ^ v8h;
            xl = v7l ^ v8l;
            v7h = (xh << 1) | (xl >>> 31);
            v7l = (xh >>> 31) | (xl << 1);
            m = S[j + 14];
            xl = (v3l + v4l) | 0;
            xh = +((xl >>> 0) < (v3l >>> 0));
            v3l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v3l >>> 0) < (xl >>> 0))) | 0;
            v3h = (((((v3h + v4h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v14h ^ v3h;
            xl = v14l ^ v3l;
            v14h = xl;
            v14l = xh;
            xl = (v9l + v14l) | 0;
            v9h = (((v9h + v14h) | 0) + +((xl >>> 0) < (v9l >>> 0))) | 0;
            v9l = xl;
            xh = v4h ^ v9h;
            xl = v4l ^ v9l;
            v4h = (xh >>> 24) | (xl << 8);
            v4l = (xh << 8) | (xl >>> 24);
            m = S[j + 15];
            xl = (v3l + v4l) | 0;
            xh = +((xl >>> 0) < (v3l >>> 0));
            v3l = (xl + msg[offset + m]) | 0;
            xh = (xh + +((v3l >>> 0) < (xl >>> 0))) | 0;
            v3h = (((((v3h + v4h) | 0) + msg[offset + m + 1]) | 0) + xh) | 0;
            xh = v14h ^ v3h;
            xl = v14l ^ v3l;
            v14h = (xh >>> 16) | (xl << 16);
            v14l = (xh << 16) | (xl >>> 16);
            xl = (v9l + v14l) | 0;
            v9h = (((v9h + v14h) | 0) + +((xl >>> 0) < (v9l >>> 0))) | 0;
            v9l = xl;
            xh = v4h ^ v9h;
            xl = v4l ^ v9l;
            v4h = (xh << 1) | (xl >>> 31);
            v4l = (xh >>> 31) | (xl << 1);
        }
        H[0] ^= v0l ^ v8l;
        H[1] ^= v0h ^ v8h;
        H[2] ^= v1l ^ v9l;
        H[3] ^= v1h ^ v9h;
        H[4] ^= v2l ^ v10l;
        H[5] ^= v2h ^ v10h;
        H[6] ^= v3l ^ v11l;
        H[7] ^= v3h ^ v11h;
        H[8] ^= v4l ^ v12l;
        H[9] ^= v4h ^ v12h;
        H[10] ^= v5l ^ v13l;
        H[11] ^= v5h ^ v13h;
        H[12] ^= v6l ^ v14l;
        H[13] ^= v6h ^ v14h;
        H[14] ^= v7l ^ v15l;
        H[15] ^= v7h ^ v15h;
    }
    // END generated BLAKE2b compression
    destroy() {
        this.destroyed = true;
        clean(this.buffer32, this.S);
    }
}
/**
 * Blake2b hash function. 64-bit.
 * @param msg - message that would be hashed
 * @param opts - Optional output, MAC, salt, and personalization settings.
 *   `dkLen` must be 1..64 bytes; `salt` and `personalization`, if present,
 *   must be 16 bytes each. See {@link Blake2Opts}.
 * @returns Digest bytes.
 * @example
 * Hash a message with Blake2b.
 * ```ts
 * blake2b(new Uint8Array([97, 98, 99]));
 * ```
 * @example
 * Hash a message with Blake2b while selecting output, MAC, salt, and personalization settings.
 * ```ts
 * blake2b(new Uint8Array([97, 98, 99]), {
 *   dkLen: 32,
 *   key: new Uint8Array(32),
 *   salt: new Uint8Array(16),
 *   personalization: new Uint8Array(16),
 * });
 * ```
 */
const blake2b = /* @__PURE__ */ _createHasher((opts) => new _BLAKE2b(opts));

/**
 * Argon2 KDF from RFC 9106. Can be used to create a key from password and salt.
 * We suggest to use Scrypt. JS Argon is 3-4x slower than native code because of 64-bitness:
 * * argon uses uint64, but JS doesn't have fast uint64array: each u64 lives as two u32 halves
 * * u64 multiply-high is emulated; the exact high half is recovered from a f64 product (see `P`)
 * * the permutation `P` keeps its whole 16-word state in 32 u32 locals per register group,
 *   with the four independent G chains interleaved so the CPU can overlap their latency chains;
 *   one half-round of code runs twice, with the diagonal step reached by renaming locals
 * @module
 */
// RFC 9106 §3.1 type `y`: 0 = Argon2d, 1 = Argon2i, 2 = Argon2id. The numeric values are the
// spec-bound part here; the object keys are internal labels.
const AT = { Argon2d: 0, Argon2i: 1, Argon2id: 2 };
// RFC 9106 sync points constant `SL = 4`, fixed by the design rather than exposed as a tuning knob.
const ARGON2_SYNC_POINTS = 4;
// Preserve Argon2's `LE32(len(X)) || X` encoding for omitted
// optional fields by emitting empty bytes.
const abytesOrZero = (buf, errorTitle = '') => {
    if (buf === undefined)
        return Uint8Array.of();
    return kdfInputToBytes(buf, errorTitle);
};
// Scratch buffer holding three 1 KiB blocks: `[R(0..255), Q^T(256..511), Z(512..767)]`.
// Each block is 256 i32 = 128 interleaved low/high halves = RFC's 8x8 matrix of 16-byte registers.
// Only live inside a single synchronous `block()` call; wiped in `finally` and before any callback
// or `nextTick()` yield so concurrent async runs and aborted tasks never share or leak state.
const A2_BUF = /* @__PURE__ */ new Int32Array(768);
// Permutation P from RFC 9106 §3.6 over 8 16-byte registers (16 u64 words, each a pair of
// adjacent low/high i32s). The whole state is loaded into 32 i32 locals up front and stored
// once at the end, instead of paying per-quarter-round memory traffic.
//
// `P(s, d)` reads a contiguous 32-word row at `A2_BUF[s..s+31]` and writes its output transposed
// into column `d` (`A2_BUF[d + 32j + {0..3}]`). Running `P` on the 8 rows of R into `Q^T` and
// then on the 8 rows of `Q^T` into Z performs both row and column passes with one branchless
// function and leaves Z back in row-major order for sequential reads/writes on memory `B`.
//
// Each BlaMka step `A = A + B + 2 * trunc(A) * trunc(B)` (trunc = low 32 bits) computes the exact
// low word `rl` in int32, then recovers the exact high word (including the low-sum carry) in one
// float64 expression using `2ab + a + b = 2(a + 0.5)(b + 0.5) - 0.5` and `(rl ^ -2^31) =
// (rl >>> 0) - 2^31` (exact powers of two `2^-31` and `2^-32` avoid float64 division and bundler
// `var` lowering). RFC 9106 Figure 19 GB then rotates by 32, 24, 16, and 63 bits after each XOR.
//
// RFC 9106 Figure 18 runs G(0,4,8,12)..G(3,7,11,15), then G(0,5,10,15)..G(3,4,9,14). Only the
// column half is emitted, with four interleaved chains; a two-iteration loop rotates rows 1..3
// left by 1..3 slots between halves so the same code computes the diagonals, and the transposed
// stores undo that single rotation directly.
// BEGIN generated Argon2 permutation
// Generated by test/misc/unrolled-argon2.js. Do not edit by hand.
// prettier-ignore
const fHi = (a, b, rl) => ((((a >>> 0) + 0.5) * 4.6566128730773926e-10) * ((b >>> 0) + 0.5) - (rl ^ -2147483648) * 2.3283064365386963e-10) | 0;
// prettier-ignore
function P(s, d) {
    // No-op for valid offsets (s <= 480, d <= 540), lets the JIT drop overflow/bounds checks.
    s &= 0x1ff;
    d &= 0x3ff;
    let rl = 0, xl = 0, xh = 0;
    let V00l = A2_BUF[s], V00h = A2_BUF[s + 1];
    let V01l = A2_BUF[s + 2], V01h = A2_BUF[s + 3];
    let V02l = A2_BUF[s + 4], V02h = A2_BUF[s + 5];
    let V03l = A2_BUF[s + 6], V03h = A2_BUF[s + 7];
    let V04l = A2_BUF[s + 8], V04h = A2_BUF[s + 9];
    let V05l = A2_BUF[s + 10], V05h = A2_BUF[s + 11];
    let V06l = A2_BUF[s + 12], V06h = A2_BUF[s + 13];
    let V07l = A2_BUF[s + 14], V07h = A2_BUF[s + 15];
    let V08l = A2_BUF[s + 16], V08h = A2_BUF[s + 17];
    let V09l = A2_BUF[s + 18], V09h = A2_BUF[s + 19];
    let V10l = A2_BUF[s + 20], V10h = A2_BUF[s + 21];
    let V11l = A2_BUF[s + 22], V11h = A2_BUF[s + 23];
    let V12l = A2_BUF[s + 24], V12h = A2_BUF[s + 25];
    let V13l = A2_BUF[s + 26], V13h = A2_BUF[s + 27];
    let V14l = A2_BUF[s + 28], V14h = A2_BUF[s + 29];
    let V15l = A2_BUF[s + 30], V15h = A2_BUF[s + 31];
    // r = 0: G(0, 4, 8, 12), G(1, 5, 9, 13), G(2, 6, 10, 14), G(3, 7, 11, 15), four chains
    // interleaved; rows 1..3 then rotate left by 1..3 so r = 1 computes the diagonals.
    for (let r = 0;; r++) {
        // step 1: A += B + 2*AlBl; D = rotr64(D^A, 32) - all 4 chains
        rl = (((V00l + V04l) | 0) + (Math.imul(V00l, V04l) << 1)) | 0;
        V00h = (((V00h + V04h) | 0) + fHi(V00l, V04l, rl)) | 0;
        V00l = rl;
        xh = V12h ^ V00h;
        V12h = V12l ^ V00l;
        V12l = xh;
        rl = (((V01l + V05l) | 0) + (Math.imul(V01l, V05l) << 1)) | 0;
        V01h = (((V01h + V05h) | 0) + fHi(V01l, V05l, rl)) | 0;
        V01l = rl;
        xh = V13h ^ V01h;
        V13h = V13l ^ V01l;
        V13l = xh;
        rl = (((V02l + V06l) | 0) + (Math.imul(V02l, V06l) << 1)) | 0;
        V02h = (((V02h + V06h) | 0) + fHi(V02l, V06l, rl)) | 0;
        V02l = rl;
        xh = V14h ^ V02h;
        V14h = V14l ^ V02l;
        V14l = xh;
        rl = (((V03l + V07l) | 0) + (Math.imul(V03l, V07l) << 1)) | 0;
        V03h = (((V03h + V07h) | 0) + fHi(V03l, V07l, rl)) | 0;
        V03l = rl;
        xh = V15h ^ V03h;
        V15h = V15l ^ V03l;
        V15l = xh;
        // step 2: C += D + 2*ClDl; B = rotr64(B^C, 24) - all 4 chains
        rl = (((V08l + V12l) | 0) + (Math.imul(V08l, V12l) << 1)) | 0;
        V08h = (((V08h + V12h) | 0) + fHi(V08l, V12l, rl)) | 0;
        V08l = rl;
        xh = V04h ^ V08h;
        xl = V04l ^ V08l;
        V04h = (xh >>> 24) | (xl << 8);
        V04l = (xh << 8) | (xl >>> 24);
        rl = (((V09l + V13l) | 0) + (Math.imul(V09l, V13l) << 1)) | 0;
        V09h = (((V09h + V13h) | 0) + fHi(V09l, V13l, rl)) | 0;
        V09l = rl;
        xh = V05h ^ V09h;
        xl = V05l ^ V09l;
        V05h = (xh >>> 24) | (xl << 8);
        V05l = (xh << 8) | (xl >>> 24);
        rl = (((V10l + V14l) | 0) + (Math.imul(V10l, V14l) << 1)) | 0;
        V10h = (((V10h + V14h) | 0) + fHi(V10l, V14l, rl)) | 0;
        V10l = rl;
        xh = V06h ^ V10h;
        xl = V06l ^ V10l;
        V06h = (xh >>> 24) | (xl << 8);
        V06l = (xh << 8) | (xl >>> 24);
        rl = (((V11l + V15l) | 0) + (Math.imul(V11l, V15l) << 1)) | 0;
        V11h = (((V11h + V15h) | 0) + fHi(V11l, V15l, rl)) | 0;
        V11l = rl;
        xh = V07h ^ V11h;
        xl = V07l ^ V11l;
        V07h = (xh >>> 24) | (xl << 8);
        V07l = (xh << 8) | (xl >>> 24);
        // step 3: A += B + 2*AlBl; D = rotr64(D^A, 16) - all 4 chains
        rl = (((V00l + V04l) | 0) + (Math.imul(V00l, V04l) << 1)) | 0;
        V00h = (((V00h + V04h) | 0) + fHi(V00l, V04l, rl)) | 0;
        V00l = rl;
        xh = V12h ^ V00h;
        xl = V12l ^ V00l;
        V12h = (xh >>> 16) | (xl << 16);
        V12l = (xh << 16) | (xl >>> 16);
        rl = (((V01l + V05l) | 0) + (Math.imul(V01l, V05l) << 1)) | 0;
        V01h = (((V01h + V05h) | 0) + fHi(V01l, V05l, rl)) | 0;
        V01l = rl;
        xh = V13h ^ V01h;
        xl = V13l ^ V01l;
        V13h = (xh >>> 16) | (xl << 16);
        V13l = (xh << 16) | (xl >>> 16);
        rl = (((V02l + V06l) | 0) + (Math.imul(V02l, V06l) << 1)) | 0;
        V02h = (((V02h + V06h) | 0) + fHi(V02l, V06l, rl)) | 0;
        V02l = rl;
        xh = V14h ^ V02h;
        xl = V14l ^ V02l;
        V14h = (xh >>> 16) | (xl << 16);
        V14l = (xh << 16) | (xl >>> 16);
        rl = (((V03l + V07l) | 0) + (Math.imul(V03l, V07l) << 1)) | 0;
        V03h = (((V03h + V07h) | 0) + fHi(V03l, V07l, rl)) | 0;
        V03l = rl;
        xh = V15h ^ V03h;
        xl = V15l ^ V03l;
        V15h = (xh >>> 16) | (xl << 16);
        V15l = (xh << 16) | (xl >>> 16);
        // step 4: C += D + 2*ClDl; B = rotr64(B^C, 63) - all 4 chains
        rl = (((V08l + V12l) | 0) + (Math.imul(V08l, V12l) << 1)) | 0;
        V08h = (((V08h + V12h) | 0) + fHi(V08l, V12l, rl)) | 0;
        V08l = rl;
        xh = V04h ^ V08h;
        xl = V04l ^ V08l;
        V04h = (xh << 1) | (xl >>> 31);
        V04l = (xh >>> 31) | (xl << 1);
        rl = (((V09l + V13l) | 0) + (Math.imul(V09l, V13l) << 1)) | 0;
        V09h = (((V09h + V13h) | 0) + fHi(V09l, V13l, rl)) | 0;
        V09l = rl;
        xh = V05h ^ V09h;
        xl = V05l ^ V09l;
        V05h = (xh << 1) | (xl >>> 31);
        V05l = (xh >>> 31) | (xl << 1);
        rl = (((V10l + V14l) | 0) + (Math.imul(V10l, V14l) << 1)) | 0;
        V10h = (((V10h + V14h) | 0) + fHi(V10l, V14l, rl)) | 0;
        V10l = rl;
        xh = V06h ^ V10h;
        xl = V06l ^ V10l;
        V06h = (xh << 1) | (xl >>> 31);
        V06l = (xh >>> 31) | (xl << 1);
        rl = (((V11l + V15l) | 0) + (Math.imul(V11l, V15l) << 1)) | 0;
        V11h = (((V11h + V15h) | 0) + fHi(V11l, V15l, rl)) | 0;
        V11l = rl;
        xh = V07h ^ V11h;
        xl = V07l ^ V11l;
        V07h = (xh << 1) | (xl >>> 31);
        V07l = (xh >>> 31) | (xl << 1);
        if (r)
            break;
        // rows 1..3: rotate left by 1, 2, 3 slots
        xl = V04l;
        V04l = V05l;
        V05l = V06l;
        V06l = V07l;
        V07l = xl;
        xh = V04h;
        V04h = V05h;
        V05h = V06h;
        V06h = V07h;
        V07h = xh;
        xl = V08l;
        V08l = V10l;
        V10l = xl;
        xl = V09l;
        V09l = V11l;
        V11l = xl;
        xh = V08h;
        V08h = V10h;
        V10h = xh;
        xh = V09h;
        V09h = V11h;
        V11h = xh;
        xl = V15l;
        V15l = V14l;
        V14l = V13l;
        V13l = V12l;
        V12l = xl;
        xh = V15h;
        V15h = V14h;
        V14h = V13h;
        V13h = V12h;
        V12h = xh;
    }
    // Row r sits rotated left by r slots; transposed column stores undo that and transpose the
    // 8x8 matrix of 16-byte registers in one pass.
    A2_BUF[d] = V00l;
    A2_BUF[d + 1] = V00h;
    A2_BUF[d + 2] = V01l;
    A2_BUF[d + 3] = V01h;
    A2_BUF[d + 32] = V02l;
    A2_BUF[d + 33] = V02h;
    A2_BUF[d + 34] = V03l;
    A2_BUF[d + 35] = V03h;
    A2_BUF[d + 64] = V07l;
    A2_BUF[d + 65] = V07h;
    A2_BUF[d + 66] = V04l;
    A2_BUF[d + 67] = V04h;
    A2_BUF[d + 96] = V05l;
    A2_BUF[d + 97] = V05h;
    A2_BUF[d + 98] = V06l;
    A2_BUF[d + 99] = V06h;
    A2_BUF[d + 128] = V10l;
    A2_BUF[d + 129] = V10h;
    A2_BUF[d + 130] = V11l;
    A2_BUF[d + 131] = V11h;
    A2_BUF[d + 160] = V08l;
    A2_BUF[d + 161] = V08h;
    A2_BUF[d + 162] = V09l;
    A2_BUF[d + 163] = V09h;
    A2_BUF[d + 192] = V13l;
    A2_BUF[d + 193] = V13h;
    A2_BUF[d + 194] = V14l;
    A2_BUF[d + 195] = V14h;
    A2_BUF[d + 224] = V15l;
    A2_BUF[d + 225] = V15h;
    A2_BUF[d + 226] = V12l;
    A2_BUF[d + 227] = V12h;
}
// END generated Argon2 permutation
// Computes `out ^= G(X, Y)` (`xorOut`) or `out = G(X, Y)`. All reads and writes on `x` are
// sequential 1 KiB sweeps; `A2_BUF` holds `[R, Q^T, Z]` so outputs never collide with inputs.
function block(x, xPos, yPos, outPos, xorOut) {
    xPos &= 0x3fffffff;
    yPos &= 0x3fffffff;
    outPos &= 0x3fffffff;
    for (let i = 0; i < 256; i += 4) {
        A2_BUF[i] = x[xPos + i] ^ x[yPos + i];
        A2_BUF[i + 1] = x[xPos + i + 1] ^ x[yPos + i + 1];
        A2_BUF[i + 2] = x[xPos + i + 2] ^ x[yPos + i + 2];
        A2_BUF[i + 3] = x[xPos + i + 3] ^ x[yPos + i + 3];
    }
    // Row pass: R -> Q^T (transposed), then column pass: Q^T -> Z (transposed back to row-major).
    P(0, 256);
    P(32, 260);
    P(64, 264);
    P(96, 268);
    P(128, 272);
    P(160, 276);
    P(192, 280);
    P(224, 284);
    P(256, 512);
    P(288, 516);
    P(320, 520);
    P(352, 524);
    P(384, 528);
    P(416, 532);
    P(448, 536);
    P(480, 540);
    if (xorOut) {
        for (let i = 0; i < 256; i += 4) {
            x[outPos + i] ^= A2_BUF[i] ^ A2_BUF[512 + i];
            x[outPos + i + 1] ^= A2_BUF[i + 1] ^ A2_BUF[513 + i];
            x[outPos + i + 2] ^= A2_BUF[i + 2] ^ A2_BUF[514 + i];
            x[outPos + i + 3] ^= A2_BUF[i + 3] ^ A2_BUF[515 + i];
        }
    }
    else {
        for (let i = 0; i < 256; i += 4) {
            x[outPos + i] = A2_BUF[i] ^ A2_BUF[512 + i];
            x[outPos + i + 1] = A2_BUF[i + 1] ^ A2_BUF[513 + i];
            x[outPos + i + 2] = A2_BUF[i + 2] ^ A2_BUF[514 + i];
            x[outPos + i + 3] = A2_BUF[i + 3] ^ A2_BUF[515 + i];
        }
    }
}
// Variable-Length Hash Function H'
// Returns bytes, not words; 1024-byte block callers explicitly reinterpret with `u32(...)`.
function Hp(A, dkLen) {
    const A8 = u8(A);
    const T = new Uint32Array(1);
    const T8 = u8(T);
    // Argon2 H' prefixes dkLen as LE32; native Uint32Array writes would serialize as BE on s390x.
    T[0] = swap8IfBE(dkLen);
    const first = blake2b.create({ dkLen: Math.min(dkLen, 64) });
    let V;
    try {
        // Fast path
        V = first.update(T8).update(A8).digest();
    }
    catch (error) {
        first.destroy();
        throw error;
    }
    if (dkLen <= 64)
        return V;
    let out;
    try {
        out = new Uint8Array(dkLen);
        // RFC 9106 Figure 8: each intermediate `V_i` contributes only `W_i`, its first 32 bytes; only
        // `V_{r+1}` is emitted in full at the remaining length.
        out.set(V.subarray(0, 32));
        let pos = 32;
        // Rest blocks. Each V_i is a fresh unkeyed BLAKE2b-512; restoring one hasher from a pristine
        // template skips per-block construction and option validation.
        const init = blake2b.create();
        const Vh = blake2b.create();
        try {
            for (; dkLen - pos > 64; pos += 32) {
                init._cloneInto(Vh).update(V).digestInto(V);
                out.set(V.subarray(0, 32), pos);
            }
        }
        finally {
            Vh.destroy();
            init.destroy();
        }
        // Last block
        const last = blake2b.create({ dkLen: dkLen - pos });
        try {
            last.update(V).digestInto(out.subarray(pos));
        }
        finally {
            last.destroy();
        }
        // H' is byte-oriented; returning `u32(out)` would silently drop dkLen % 4 tail bytes.
        return out;
    }
    catch (error) {
        if (out)
            clean(out);
        throw error;
    }
    finally {
        clean(V, T);
    }
}
// Used only inside argon2 / argon2Async!
function indexAlpha(r, s, laneLen, segmentLen, index, randL, sameLane = false) {
    // RFC 9106 §3.4.2 Figures 12-13: map `J1` / `J2` into the current lane's reference area `W`.
    let area;
    if (r === 0) {
        if (s === 0)
            area = index - 1;
        else if (sameLane)
            area = s * segmentLen + index - 1;
        else
            area = s * segmentLen + (index == 0 ? -1 : 0);
    }
    else if (sameLane)
        area = laneLen - segmentLen + index - 1;
    else
        area = laneLen - segmentLen + (index == 0 ? -1 : 0);
    const startPos = r !== 0 && s !== ARGON2_SYNC_POINTS - 1 ? (s + 1) * segmentLen : 0;
    // Exact floor(|W| * floor(J1^2 / 2^32) / 2^32) via exact low product and `* 2^-32`.
    const randLow = Math.imul(randL, randL);
    const randHigh = ((randL * randL - (randLow >>> 0)) * 2.3283064365386963e-10 + 0.5) >>> 0;
    const areaLow = Math.imul(area, randHigh);
    const areaHigh = ((area * randHigh - (areaLow >>> 0)) * 2.3283064365386963e-10 + 0.5) | 0;
    const pos = startPos + (area - 1 - areaHigh);
    return pos >= laneLen ? pos - laneLen : pos;
}
// Exclusive `2^32` sentinel used by `isU32(...)`, not the inclusive maximum u32 value.
const maxUint32 = 0x100000000;
const ARGON2_DEFAULT_MEMORY = 0x100000; // 1024 ** 2 KiB (1 GiB)
const ARGON2_DEFAULT_MAXMEM = 0x40000000; // 1024 ** 3 B (1 GiB)
// Validate safe JS integers in `[0, 2^32 - 1]`.
function isU32(num) {
    return Number.isSafeInteger(num) && num >= 0 && num < maxUint32;
}
// prettier-ignore
const ARGON2_KEYS = [
    't', 'm', 'p', 'version', 'key', 'personalization', 'dkLen', 'asyncTick', 'maxmem', 'onProgress',
];
function argon2Opts(opts = {}) {
    opts = checkOpts({}, opts, 'opts', ARGON2_KEYS);
    // Null-prototype copy: omitted `key` / `personalization` / `onProgress` are read directly
    // from `merged` later, so they must not fall through to Object.prototype pollution.
    const merged = Object.assign(Object.create(null), {
        t: 3,
        m: ARGON2_DEFAULT_MEMORY,
        p: 1,
        version: 0x13,
        dkLen: 32,
        maxmem: ARGON2_DEFAULT_MAXMEM,
        asyncTick: 10,
    });
    // Unknown keys are copied through unchanged here and later ignored unless
    // destructuring consumes them.
    for (let [k, v] of Object.entries(opts))
        if (v !== undefined)
            merged[k] = v;
    const { dkLen, p, m, t, version, onProgress, asyncTick } = merged;
    anumber(dkLen, 'dkLen');
    anumber(p, 'p');
    anumber(m, 'm');
    anumber(t, 't');
    // RFC 9106 §3.1: tag length `T` MUST be an integer number of bytes from 4 to 2^32-1.
    if (!isU32(dkLen) || dkLen < 4)
        throw new RangeError('"dkLen" must be 4..');
    _checkOutputLength(dkLen, 'dkLen');
    if (!isU32(p) || p < 1 || p >= Math.pow(2, 24))
        throw new RangeError('"p" must be 1..2^24');
    if (!isU32(m))
        throw new RangeError('"m" must be 0..2^32');
    if (!isU32(t) || t < 1)
        throw new RangeError('"t" (iterations) must be 1..2^32');
    if (onProgress !== undefined && typeof onProgress !== 'function')
        throw new TypeError('"onProgress" must be a function');
    anumber(asyncTick, 'asyncTick');
    /*
    Memory size m MUST be an integer number of kibibytes from 8*p
    to 2^(32)-1. The actual number of blocks is m', which is m
    rounded down to the nearest multiple of 4*p.
    */
    if (!isU32(m) || m < 8 * p)
        throw new RangeError('"m" (memory) must be at least 8*p bytes');
    anumber(version, 'version');
    // Accept legacy `0x10` for compatibility even though RFC 9106 profiles standardize `0x13`.
    if (version !== 0x10 && version !== 0x13)
        throw new RangeError('"version" must be 0x10 or 0x13, got ' + version);
    return merged;
}
function argon2InitialHash(password, salt, type, opts) {
    const ownedInputs = [];
    const BUF = new Uint32Array(1);
    const BUF8 = u8(BUF);
    let h;
    let H0;
    let succeeded = false;
    const rememberOwned = (input, bytes) => {
        if (typeof input === 'string')
            ownedInputs.push(bytes);
        return bytes;
    };
    try {
        const passwordBytes = rememberOwned(password, kdfInputToBytes(password, 'password'));
        const saltBytes = rememberOwned(salt, kdfInputToBytes(salt, 'salt'));
        if (!isU32(passwordBytes.length))
            throw new RangeError('"password" must be less of length 1..4Gb');
        // RFC 9106 §3.1 only requires S <= 2^32-1 bytes and says 16 bytes is RECOMMENDED for password
        // hashing; this library intentionally takes the stricter common >=8-byte salt path.
        if (!isU32(saltBytes.length) || saltBytes.length < 8)
            throw new RangeError('"salt" must be of length 8..4Gb');
        if (!Object.values(AT).includes(type))
            throw new Error('"type" was invalid');
        let { p, dkLen, m, t, version, key, personalization, maxmem, onProgress, asyncTick } = argon2Opts(opts);
        // Validation
        const keyInput = key;
        key = rememberOwned(keyInput, abytesOrZero(keyInput, 'key'));
        const personalizationInput = personalization;
        personalization = rememberOwned(personalizationInput, abytesOrZero(personalizationInput, 'personalization'));
        // RFC 9106 §3.1: K and X are 0..2^32-1 bytes; longer values would wrap LE32(length) below.
        if (!isU32(key.length))
            throw new RangeError('"key" must be of length 0..4Gb');
        if (!isU32(personalization.length))
            throw new RangeError('"personalization" must be of length 0..4Gb');
        // H_0 = H^(64)(LE32(p) || LE32(T) || LE32(m) || LE32(t) ||
        //       LE32(v) || LE32(y) || LE32(length(P)) || P ||
        //       LE32(length(S)) || S ||  LE32(length(K)) || K ||
        //       LE32(length(X)) || X)
        h = blake2b.create();
        for (let item of [p, dkLen, m, t, version, type]) {
            // RFC 9106 H0 encodes these scalars as LE32, so normalize the host word before
            // exposing bytes.
            BUF[0] = swap8IfBE(item);
            h.update(BUF8);
        }
        for (let i of [passwordBytes, saltBytes, key, personalization]) {
            BUF[0] = swap8IfBE(i.length); // BUF is u32 array, this is valid once normalized to LE bytes
            h.update(BUF8).update(i);
        }
        // Reserve two extra LE32 words after the 64-byte `H_0` so Figures 3-4 can append
        // `LE32(0 or 1) || LE32(i)` in place for the lane-starting blocks.
        H0 = new Uint32Array(18);
        h.digestInto(u8(H0));
        succeeded = true;
        return { H0, p, dkLen, m, t, version, maxmem, onProgress, asyncTick };
    }
    finally {
        // digestInto() does not destroy BLAKE2 state. It and all string-derived inputs contain secrets.
        if (h)
            h.destroy();
        clean(BUF, ...ownedInputs);
        if (!succeeded && H0)
            clean(H0);
    }
}
function argon2Init(password, salt, type, opts) {
    const { H0, p, dkLen, m, t, version, maxmem, onProgress, asyncTick } = argon2InitialHash(password, salt, type, opts);
    // 256 i32 = 1024 (BLOCK_SIZE), fills A2_BUF on processing
    let B;
    try {
        // Params
        const lanes = p;
        // m' = 4 * p * floor (m / 4p)
        const mP = 4 * p * Math.floor(m / (ARGON2_SYNC_POINTS * p));
        //q = m' / p columns
        const laneLen = Math.floor(mP / p);
        const segmentLen = Math.floor(laneLen / ARGON2_SYNC_POINTS);
        const memUsed = mP * 1024;
        anumber(maxmem, 'maxmem');
        if (!isU32(maxmem))
            throw new RangeError('"maxmem" expected <2**32, got ' + maxmem);
        if (memUsed > maxmem)
            throw new RangeError('"maxmem" limit was hit: memUsed(mP*1024)=' + memUsed + ', maxmem=' + maxmem);
        if (dkLen > maxmem)
            throw new RangeError('"maxmem" limit was hit: dkLen=' + dkLen + ', maxmem=' + maxmem);
        B = new Int32Array(memUsed / 4);
        // Fill first blocks
        for (let l = 0; l < p; l++) {
            const i = 256 * laneLen * l;
            H0[17] = swap8IfBE(l);
            for (let j = 0; j < 2; j++) {
                H0[16] = swap8IfBE(j);
                const block = Hp(H0, 1024);
                try {
                    B.set(swap32IfBE(u32(block)), i + j * 256);
                }
                finally {
                    clean(block);
                }
            }
        }
        let perBlock;
        if (onProgress) {
            // The first segment of the first pass skips two preinitialized blocks per lane.
            const totalBlock = t * ARGON2_SYNC_POINTS * p * segmentLen - 2 * p;
            // Invoke callback if progress changes from 10.01 to 10.02
            // Allows to draw smooth progress bar on up to 8K screen
            const callbackPer = Math.max(Math.floor(totalBlock / 10000), 1);
            let blockCnt = 0;
            perBlock = () => {
                blockCnt++;
                if (onProgress && (!(blockCnt % callbackPer) || blockCnt === totalBlock))
                    onProgress(blockCnt / totalBlock);
            };
        }
        return { type, mP, p, t, version, B, laneLen, lanes, segmentLen, dkLen, perBlock, asyncTick };
    }
    catch (error) {
        if (B)
            clean(B);
        throw error;
    }
    finally {
        clean(H0);
    }
}
function argon2Output(B, p, laneLen, dkLen) {
    const B_final = new Uint32Array(256);
    try {
        for (let l = 0; l < p; l++)
            for (let j = 0; j < 256; j++)
                B_final[j] ^= B[256 * (laneLen * l + laneLen - 1) + j];
        // RFC 9106 feeds the final XOR block into H' in little-endian byte order.
        return Hp(swap32IfBE(B_final), dkLen);
    }
    finally {
        clean(B_final);
    }
}
function argon2(type, password, salt, opts) {
    // [address, input, zero_block, tmp] format so a single Int32Array feeds `block()`.
    const address = new Int32Array(4 * 256);
    const ctx = argon2Init(password, salt, type, opts);
    const { mP, p, t, version, B, laneLen, lanes, segmentLen, perBlock } = ctx;
    try {
        address[256 + 6] = mP;
        address[256 + 8] = t;
        address[256 + 10] = type;
        for (let r = 0; r < t; r++) {
            // RFC 9106 step 6 XORs onto prior passes only for version `0x13`; pass 0 and `0x10` write.
            const xorOut = r > 0 && version === 0x13;
            address[256 + 0] = r;
            for (let s = 0; s < ARGON2_SYNC_POINTS; s++) {
                address[256 + 4] = s;
                // RFC 9106 §3.4.1.3: Argon2id uses data-independent addressing only in pass 0, slices 0-1.
                const dataIndependent = type == AT.Argon2i || (type == AT.Argon2id && r === 0 && s < 2);
                for (let l = 0; l < p; l++) {
                    address[256 + 2] = l;
                    address[256 + 12] = 0;
                    let startPos = 0;
                    if (r === 0 && s === 0) {
                        startPos = 2;
                        if (dataIndependent) {
                            address[256 + 12]++;
                            block(address, 256, 2 * 256, 3 * 256, false);
                            block(address, 3 * 256, 2 * 256, 0, false);
                        }
                    }
                    const laneStart = l * laneLen;
                    const laneEnd = laneStart + laneLen - 1;
                    let offset = laneStart + s * segmentLen + startPos;
                    let prev = offset === laneStart ? laneEnd : offset - 1;
                    for (let index = startPos; index < segmentLen; index++, offset++) {
                        if (perBlock) {
                            clean(A2_BUF);
                            perBlock();
                        }
                        let randL, randH;
                        if (dataIndependent) {
                            const i128 = index & 127;
                            // RFC 9106 §3.4.1.2: regenerate the 128-(J1, J2) address block every 128 blocks.
                            if (i128 === 0) {
                                address[256 + 12]++;
                                block(address, 256, 2 * 256, 3 * 256, false);
                                block(address, 3 * 256, 2 * 256, 0, false);
                            }
                            randL = address[2 * i128] >>> 0;
                            randH = address[2 * i128 + 1] >>> 0;
                        }
                        else {
                            const T = 256 * prev;
                            randL = B[T] >>> 0;
                            randH = B[T + 1] >>> 0;
                        }
                        const refLane = r === 0 && s === 0 ? l : lanes === 1 ? 0 : randH % lanes;
                        const refPos = indexAlpha(r, s, laneLen, segmentLen, index, randL, refLane === l);
                        const refBlock = laneLen * refLane + refPos;
                        block(B, 256 * prev, 256 * refBlock, offset * 256, xorOut);
                        prev = offset;
                    }
                }
            }
        }
        return argon2Output(B, p, laneLen, ctx.dkLen);
    }
    finally {
        clean(A2_BUF, address, B);
    }
}
/**
 * Argon2id, combining i+d, the most popular version from RFC 9106.
 * @param password - password or input key material
 * @param salt - unique salt value
 * @param opts - Argon2 cost and optional tuning parameters. See {@link ArgonOpts}.
 * @returns Derived key bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Derive a key with Argon2id.
 * ```ts
 * argon2id('password', 'salt1234', { t: 1, m: 8, p: 1, dkLen: 32 });
 * ```
 */
const argon2id$1 = (password, salt, opts = {}) => argon2(AT.Argon2id, password, salt, opts);
async function argon2Async(type, password, salt, opts) {
    const address = new Int32Array(4 * 256);
    const ctx = argon2Init(password, salt, type, opts);
    const { mP, p, t, version, B, laneLen, lanes, segmentLen, perBlock, asyncTick } = ctx;
    try {
        address[256 + 6] = mP;
        address[256 + 8] = t;
        address[256 + 10] = type;
        let ts = Date.now();
        for (let r = 0; r < t; r++) {
            const xorOut = r > 0 && version === 0x13;
            address[256 + 0] = r;
            for (let s = 0; s < ARGON2_SYNC_POINTS; s++) {
                address[256 + 4] = s;
                const dataIndependent = type == AT.Argon2i || (type == AT.Argon2id && r === 0 && s < 2);
                for (let l = 0; l < p; l++) {
                    address[256 + 2] = l;
                    address[256 + 12] = 0;
                    let startPos = 0;
                    if (r === 0 && s === 0) {
                        startPos = 2;
                        if (dataIndependent) {
                            address[256 + 12]++;
                            block(address, 256, 2 * 256, 3 * 256, false);
                            block(address, 3 * 256, 2 * 256, 0, false);
                        }
                    }
                    const laneStart = l * laneLen;
                    const laneEnd = laneStart + laneLen - 1;
                    let offset = laneStart + s * segmentLen + startPos;
                    let prev = offset === laneStart ? laneEnd : offset - 1;
                    for (let index = startPos; index < segmentLen; index++, offset++) {
                        if (perBlock) {
                            clean(A2_BUF);
                            perBlock();
                        }
                        let randL, randH;
                        if (dataIndependent) {
                            const i128 = index & 127;
                            if (i128 === 0) {
                                address[256 + 12]++;
                                block(address, 256, 2 * 256, 3 * 256, false);
                                block(address, 3 * 256, 2 * 256, 0, false);
                            }
                            randL = address[2 * i128] >>> 0;
                            randH = address[2 * i128 + 1] >>> 0;
                        }
                        else {
                            const T = 256 * prev;
                            randL = B[T] >>> 0;
                            randH = B[T + 1] >>> 0;
                        }
                        const refLane = r === 0 && s === 0 ? l : lanes === 1 ? 0 : randH % lanes;
                        const refPos = indexAlpha(r, s, laneLen, segmentLen, index, randL, refLane === l);
                        const refBlock = laneLen * refLane + refPos;
                        block(B, 256 * prev, 256 * refBlock, offset * 256, xorOut);
                        prev = offset;
                        // Yield if the clock goes backwards or the work budget has elapsed.
                        const diff = Date.now() - ts;
                        if (diff >= 0 && diff < asyncTick)
                            continue;
                        clean(A2_BUF);
                        await nextTick();
                        // Scheduler delay is outside the synchronous work budget.
                        ts = Date.now();
                    }
                }
            }
        }
        return argon2Output(B, p, laneLen, ctx.dkLen);
    }
    finally {
        clean(A2_BUF, address, B);
    }
}
/**
 * Argon2id async, combining i+d, the most popular version from RFC 9106.
 * @param password - password or input key material
 * @param salt - unique salt value
 * @param opts - Argon2 cost and optional tuning parameters. See {@link ArgonOpts}.
 * @returns Promise resolving to derived key bytes.
 * @throws On wrong argument types. {@link TypeError}
 * @throws On wrong argument ranges or values. {@link RangeError}
 * @example
 * Derive a key with Argon2id asynchronously.
 * ```ts
 * await argon2idAsync('password', 'salt1234', { t: 1, m: 8, p: 1, dkLen: 32 });
 * ```
 */
const argon2idAsync = (password, salt, opts = {}) => argon2Async(AT.Argon2id, password, salt, opts);

const assertBytes = abytes;

async function argon2id(password, salt, t, m, p, dkLen, onProgress) {
    assertBytes(password);
    assertBytes(salt);
    return argon2idAsync(password, salt, { t, m, p, dkLen, onProgress });
}
function argon2idSync(password, salt, t, m, p, dkLen, onProgress) {
    assertBytes(password);
    assertBytes(salt);
    return argon2id$1(password, salt, { t, m, p, dkLen, onProgress });
}

exports.argon2id = argon2id;
exports.argon2idSync = argon2idSync;
