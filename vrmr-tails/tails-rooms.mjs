// 동물 꼬리잡기의 방 서버. 저절로 만들어진 파일: tail-table 폴더에서 고치고 npm run rooms로 다시 묶는다.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
// \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod, mod.exports), cb = null), mod.exports);
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") {
		for (let key of __getOwnPropNames(from)) if (!__hasOwnProp.call(to, key) && key !== except) {
			desc = __getOwnPropDesc(from, key);
			__defProp(to, key, {
				get: desc && desc.get && !desc.configurable ? desc.get : () => from[key],
				enumerable: !desc || desc.enumerable
			});
		}
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
var __require = /* #__PURE__ */ (() => createRequire(import.meta.url))();
// node_modules/ws/lib/constants.js
var require_constants = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var BINARY_TYPES = [
		"nodebuffer",
		"arraybuffer",
		"fragments"
	];
	var hasBlob = typeof Blob !== "undefined";
	if (hasBlob) BINARY_TYPES.push("blob");
	module.exports = {
		BINARY_TYPES,
		CLOSE_TIMEOUT: 3e4,
		EMPTY_BUFFER: Buffer.alloc(0),
		GUID: "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
		hasBlob,
		kForOnEventAttribute: Symbol("kIsForOnEventAttribute"),
		kListener: Symbol("kListener"),
		kStatusCode: Symbol("status-code"),
		kWebSocket: Symbol("websocket"),
		NOOP: () => {}
	};
}));
// node_modules/ws/lib/buffer-util.js
var require_buffer_util = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { websocketMask, websocketUnmask } = __require("http");
	var { types: { isAnyArrayBuffer } } = __require("util");
	var { EMPTY_BUFFER } = require_constants();
	var FastBuffer = Buffer[Symbol.species];
	/**
	* Merges an array of buffers into a new buffer.
	*
	* @param {Buffer[]} list The array of buffers to concat
	* @param {Number} totalLength The total length of buffers in the list
	* @return {Buffer} The resulting buffer
	* @public
	*/
	function concat(list, totalLength) {
		if (list.length === 0) return EMPTY_BUFFER;
		if (list.length === 1) return list[0];
		const target = Buffer.allocUnsafe(totalLength);
		let offset = 0;
		for (let i = 0; i < list.length; i++) {
			const buf = list[i];
			target.set(buf, offset);
			offset += buf.length;
		}
		if (offset < totalLength) return new FastBuffer(target.buffer, target.byteOffset, offset);
		return target;
	}
	/**
	* Merges an array of buffers into a new unpooled buffer.
	*
	* @param {Buffer[]} list The array of buffers to concat
	* @param {Number} totalLength The total length of buffers in the list
	* @return {Buffer} The resulting buffer
	* @public
	*/
	function concatSlow(list, totalLength) {
		if (list.length === 0) return EMPTY_BUFFER;
		if (list.length === 1) {
			const buf = list[0];
			if (buf.length === buf.buffer.byteLength) return buf;
			const target = Buffer.allocUnsafeSlow(buf.length);
			target.set(buf);
			return target;
		}
		const target = Buffer.allocUnsafeSlow(totalLength);
		let offset = 0;
		for (let i = 0; i < list.length; i++) {
			const buf = list[i];
			target.set(buf, offset);
			offset += buf.length;
		}
		if (offset < totalLength) return new FastBuffer(target.buffer, target.byteOffset, offset);
		return target;
	}
	/**
	* Masks a buffer using the given mask.
	*
	* @param {Buffer} source The buffer to mask
	* @param {Buffer} mask The mask to use
	* @param {Buffer} output The buffer where to store the result
	* @param {Number} offset The offset at which to start writing
	* @param {Number} length The number of bytes to mask.
	* @public
	*/
	function _mask(source, mask, output, offset, length) {
		for (let i = 0; i < length; i++) output[offset + i] = source[i] ^ mask[i & 3];
	}
	/**
	* Unmasks a buffer using the given mask.
	*
	* @param {Buffer} buffer The buffer to unmask
	* @param {Buffer} mask The mask to use
	* @public
	*/
	function _unmask(buffer, mask) {
		for (let i = 0; i < buffer.length; i++) buffer[i] ^= mask[i & 3];
	}
	/**
	* Converts a buffer to an `ArrayBuffer`.
	*
	* @param {Buffer} buf The buffer to convert
	* @return {ArrayBuffer} Converted buffer
	* @public
	*/
	function toArrayBuffer(buf) {
		if (buf.length === buf.buffer.byteLength) return buf.buffer;
		return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
	}
	/**
	* Converts `data` to a `Buffer`.
	*
	* @param {*} data The data to convert
	* @return {Buffer} The buffer
	* @throws {TypeError}
	* @public
	*/
	function toBuffer(data) {
		toBuffer.readOnly = true;
		if (Buffer.isBuffer(data)) return data;
		let buf;
		if (isAnyArrayBuffer(data)) buf = new FastBuffer(data);
		else if (ArrayBuffer.isView(data)) buf = new FastBuffer(data.buffer, data.byteOffset, data.byteLength);
		else {
			buf = Buffer.from(data);
			toBuffer.readOnly = false;
		}
		return buf;
	}
	module.exports = {
		concat,
		concatSlow,
		mask: _mask,
		toArrayBuffer,
		toBuffer,
		unmask: _unmask
	};
	/* istanbul ignore else */
	if (websocketMask) {
		module.exports.mask = function(source, mask, output, offset, length) {
			if (length < 24) _mask(source, mask, output, offset, length);
			else websocketMask(source, mask, output, offset, length);
		};
		module.exports.unmask = function(buffer, mask) {
			if (buffer.length < 24) _unmask(buffer, mask);
			else websocketUnmask(buffer, mask);
		};
	} else if (!process.env.WS_NO_BUFFER_UTIL) try {
		const bufferUtil = __require("bufferutil");
		module.exports.mask = function(source, mask, output, offset, length) {
			if (length < 48) _mask(source, mask, output, offset, length);
			else bufferUtil.mask(source, mask, output, offset, length);
		};
		module.exports.unmask = function(buffer, mask) {
			if (buffer.length < 32) _unmask(buffer, mask);
			else bufferUtil.unmask(buffer, mask);
		};
	} catch (e) {}
}));
// node_modules/ws/lib/limiter.js
var require_limiter = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var kDone = Symbol("kDone");
	var kRun = Symbol("kRun");
	/**
	* A very simple job queue with adjustable concurrency. Adapted from
	* https://github.com/STRML/async-limiter
	*/
	var Limiter = class {
		/**
		* Creates a new `Limiter`.
		*
		* @param {Number} [concurrency=Infinity] The maximum number of jobs allowed
		*     to run concurrently
		*/
		constructor(concurrency) {
			this[kDone] = () => {
				this.pending--;
				this[kRun]();
			};
			this.concurrency = concurrency || 1e400;
			this.jobs = [];
			this.pending = 0;
		}
		/**
		* Adds a job to the queue.
		*
		* @param {Function} job The job to run
		* @public
		*/
		add(job) {
			this.jobs.push(job);
			this[kRun]();
		}
		/**
		* Removes a job from the queue and runs it if possible.
		*
		* @private
		*/
		[kRun]() {
			if (this.pending === this.concurrency) return;
			if (this.jobs.length) {
				const job = this.jobs.shift();
				this.pending++;
				job(this[kDone]);
			}
		}
	};
	module.exports = Limiter;
}));
// node_modules/ws/lib/permessage-deflate.js
var require_permessage_deflate = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var zlib = __require("zlib");
	var bufferUtil = require_buffer_util();
	var Limiter = require_limiter();
	var { kStatusCode, NOOP } = require_constants();
	var FastBuffer = Buffer[Symbol.species];
	var TRAILER = Buffer.from([
		0,
		0,
		255,
		255
	]);
	var kPerMessageDeflate = Symbol("permessage-deflate");
	var kTotalLength = Symbol("total-length");
	var kCallback = Symbol("callback");
	var kBuffers = Symbol("buffers");
	var windowBitsRegex = /^(?:[89]|1[0-5])$/;
	var zlibLimiter;
	/**
	* permessage-deflate implementation.
	*/
	var PerMessageDeflate = class {
		/**
		* Creates a PerMessageDeflate instance.
		*
		* @param {Object} [options] Configuration options
		* @param {(Boolean|Number)} [options.clientMaxWindowBits] Advertise support
		*     for, or request, a custom client window size
		* @param {Boolean} [options.clientNoContextTakeover=false] Advertise/
		*     acknowledge disabling of client context takeover
		* @param {Number} [options.concurrencyLimit=10] The number of concurrent
		*     calls to zlib
		* @param {Boolean} [options.isServer=false] Create the instance in either
		*     server or client mode
		* @param {Number} [options.maxPayload=0] The maximum allowed message length
		* @param {(Boolean|Number)} [options.serverMaxWindowBits] Request/confirm the
		*     use of a custom server window size
		* @param {Boolean} [options.serverNoContextTakeover=false] Request/accept
		*     disabling of server context takeover
		* @param {Number} [options.threshold=1024] Size (in bytes) below which
		*     messages should not be compressed if context takeover is disabled
		* @param {Object} [options.zlibDeflateOptions] Options to pass to zlib on
		*     deflate
		* @param {Object} [options.zlibInflateOptions] Options to pass to zlib on
		*     inflate
		*/
		constructor(options) {
			this._options = options || {};
			this._threshold = this._options.threshold !== void 0 ? this._options.threshold : 1024;
			this._maxPayload = this._options.maxPayload | 0;
			this._isServer = !!this._options.isServer;
			this._deflate = null;
			this._inflate = null;
			this.params = null;
			if (!zlibLimiter) zlibLimiter = new Limiter(this._options.concurrencyLimit !== void 0 ? this._options.concurrencyLimit : 10);
		}
		/**
		* @type {String}
		*/
		static get extensionName() {
			return "permessage-deflate";
		}
		/**
		* Create an extension negotiation offer.
		*
		* @return {Object} Extension parameters
		* @public
		*/
		offer() {
			const params = {};
			if (this._options.serverNoContextTakeover) params.server_no_context_takeover = true;
			if (this._options.clientNoContextTakeover) params.client_no_context_takeover = true;
			if (this._options.serverMaxWindowBits) params.server_max_window_bits = this._options.serverMaxWindowBits;
			if (this._options.clientMaxWindowBits) params.client_max_window_bits = this._options.clientMaxWindowBits;
			else if (this._options.clientMaxWindowBits == null) params.client_max_window_bits = true;
			return params;
		}
		/**
		* Accept an extension negotiation offer/response.
		*
		* @param {Array} configurations The extension negotiation offers/response
		* @return {Object} Accepted configuration
		* @public
		*/
		accept(configurations) {
			configurations = this.normalizeParams(configurations);
			this.params = this._isServer ? this.acceptAsServer(configurations) : this.acceptAsClient(configurations);
			return this.params;
		}
		/**
		* Releases all resources used by the extension.
		*
		* @public
		*/
		cleanup() {
			if (this._inflate) {
				this._inflate.close();
				this._inflate = null;
			}
			if (this._deflate) {
				const callback = this._deflate[kCallback];
				this._deflate.close();
				this._deflate = null;
				if (callback) callback(/* @__PURE__ */ new Error("The deflate stream was closed while data was being processed"));
			}
		}
		/**
		*  Accept an extension negotiation offer.
		*
		* @param {Array} offers The extension negotiation offers
		* @return {Object} Accepted configuration
		* @private
		*/
		acceptAsServer(offers) {
			const opts = this._options;
			const accepted = offers.find((params) => {
				if (opts.serverNoContextTakeover === false && params.server_no_context_takeover || params.server_max_window_bits && (opts.serverMaxWindowBits === false || typeof opts.serverMaxWindowBits === "number" && opts.serverMaxWindowBits > params.server_max_window_bits) || typeof opts.clientMaxWindowBits === "number" && (typeof params.client_max_window_bits === "number" ? opts.clientMaxWindowBits > params.client_max_window_bits : !params.client_max_window_bits)) return false;
				return true;
			});
			if (!accepted) throw new Error("None of the extension offers can be accepted");
			if (opts.serverNoContextTakeover) accepted.server_no_context_takeover = true;
			if (opts.clientNoContextTakeover) accepted.client_no_context_takeover = true;
			if (typeof opts.serverMaxWindowBits === "number") accepted.server_max_window_bits = opts.serverMaxWindowBits;
			if (typeof opts.clientMaxWindowBits === "number") accepted.client_max_window_bits = opts.clientMaxWindowBits;
			else if (accepted.client_max_window_bits === true || opts.clientMaxWindowBits === false) delete accepted.client_max_window_bits;
			return accepted;
		}
		/**
		* Accept the extension negotiation response.
		*
		* @param {Array} response The extension negotiation response
		* @return {Object} Accepted configuration
		* @private
		*/
		acceptAsClient(response) {
			if (response.length > 1) throw new Error("Multiple extension negotiation responses");
			const params = response[0];
			if (!params.client_no_context_takeover) {
				if (this._options.clientNoContextTakeover) params.client_no_context_takeover = true;
			} else if (this._options.clientNoContextTakeover === false) throw new Error("Unexpected parameter \"client_no_context_takeover\"");
			if (this._options.serverNoContextTakeover && !params.server_no_context_takeover) throw new Error("Missing parameter \"server_no_context_takeover\"");
			if (!params.client_max_window_bits) {
				if (typeof this._options.clientMaxWindowBits === "number") params.client_max_window_bits = this._options.clientMaxWindowBits;
			} else if (this._options.clientMaxWindowBits === false || typeof this._options.clientMaxWindowBits === "number" && params.client_max_window_bits > this._options.clientMaxWindowBits) throw new Error("Unexpected or invalid parameter \"client_max_window_bits\"");
			if (typeof this._options.serverMaxWindowBits === "number" && (!params.server_max_window_bits || params.server_max_window_bits > this._options.serverMaxWindowBits)) throw new Error("Missing or invalid parameter \"server_max_window_bits\"");
			return params;
		}
		/**
		* Normalize parameters.
		*
		* @param {Array} configurations The extension negotiation offers/response
		* @return {Array} The offers/response with normalized parameters
		* @private
		*/
		normalizeParams(configurations) {
			configurations.forEach((params) => {
				Object.keys(params).forEach((key) => {
					let value = params[key];
					if (value.length > 1) throw new Error(`Parameter "${key}" must have only a single value`);
					value = value[0];
					if (key === "client_max_window_bits") {
						if (value !== true) {
							if (!windowBitsRegex.test(value)) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
							value = +value;
						} else if (!this._isServer) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
					} else if (key === "server_max_window_bits") {
						if (!windowBitsRegex.test(value)) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
						value = +value;
					} else if (key === "client_no_context_takeover" || key === "server_no_context_takeover") {
						if (value !== true) throw new TypeError(`Invalid value for parameter "${key}": ${value}`);
					} else throw new Error(`Unknown parameter "${key}"`);
					params[key] = value;
				});
			});
			return configurations;
		}
		/**
		* Decompress data. Concurrency limited.
		*
		* @param {Buffer} data Compressed data
		* @param {Boolean} fin Specifies whether or not this is the last fragment
		* @param {Function} callback Callback
		* @public
		*/
		decompress(data, fin, callback) {
			zlibLimiter.add((done) => {
				this._decompress(data, fin, (err, result) => {
					done();
					callback(err, result);
				});
			});
		}
		/**
		* Compress data. Concurrency limited.
		*
		* @param {(Buffer|String)} data Data to compress
		* @param {Boolean} fin Specifies whether or not this is the last fragment
		* @param {Function} callback Callback
		* @public
		*/
		compress(data, fin, callback) {
			zlibLimiter.add((done) => {
				this._compress(data, fin, (err, result) => {
					done();
					callback(err, result);
				});
			});
		}
		/**
		* Decompress data.
		*
		* @param {Buffer} data Compressed data
		* @param {Boolean} fin Specifies whether or not this is the last fragment
		* @param {Function} callback Callback
		* @private
		*/
		_decompress(data, fin, callback) {
			const endpoint = this._isServer ? "client" : "server";
			if (!this._inflate) {
				const key = `${endpoint}_max_window_bits`;
				const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
				this._inflate = zlib.createInflateRaw({
					...this._options.zlibInflateOptions,
					windowBits
				});
				this._inflate[kPerMessageDeflate] = this;
				this._inflate[kTotalLength] = 0;
				this._inflate[kBuffers] = [];
				this._inflate.on("error", inflateOnError);
				this._inflate.on("data", inflateOnData);
			}
			this._inflate[kCallback] = callback;
			this._inflate.write(data);
			if (fin) this._inflate.write(TRAILER);
			this._inflate.flush(() => {
				if (!this._inflate) return;
				const data = (fin ? bufferUtil.concat : bufferUtil.concatSlow)(this._inflate[kBuffers], this._inflate[kTotalLength]);
				if (this._inflate._readableState.endEmitted) {
					this._inflate.close();
					this._inflate = null;
				} else {
					this._inflate[kTotalLength] = 0;
					this._inflate[kBuffers] = [];
					if (fin && this.params[`${endpoint}_no_context_takeover`]) this._inflate.reset();
				}
				callback(null, data);
			});
		}
		/**
		* Compress data.
		*
		* @param {(Buffer|String)} data Data to compress
		* @param {Boolean} fin Specifies whether or not this is the last fragment
		* @param {Function} callback Callback
		* @private
		*/
		_compress(data, fin, callback) {
			const endpoint = this._isServer ? "server" : "client";
			if (!this._deflate) {
				const key = `${endpoint}_max_window_bits`;
				const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
				this._deflate = zlib.createDeflateRaw({
					...this._options.zlibDeflateOptions,
					windowBits
				});
				this._deflate[kTotalLength] = 0;
				this._deflate[kBuffers] = [];
				this._deflate.on("data", deflateOnData);
			}
			this._deflate[kCallback] = callback;
			this._deflate.write(data);
			this._deflate.flush(zlib.Z_SYNC_FLUSH, () => {
				if (!this._deflate) return;
				let data = bufferUtil.concat(this._deflate[kBuffers], this._deflate[kTotalLength]);
				if (fin) data = new FastBuffer(data.buffer, data.byteOffset, data.length - 4);
				this._deflate[kCallback] = null;
				this._deflate[kTotalLength] = 0;
				this._deflate[kBuffers] = [];
				if (fin && this.params[`${endpoint}_no_context_takeover`]) this._deflate.reset();
				callback(null, data);
			});
		}
	};
	module.exports = PerMessageDeflate;
	/**
	* The listener of the `zlib.DeflateRaw` stream `'data'` event.
	*
	* @param {Buffer} chunk A chunk of data
	* @private
	*/
	function deflateOnData(chunk) {
		this[kBuffers].push(chunk);
		this[kTotalLength] += chunk.length;
	}
	/**
	* The listener of the `zlib.InflateRaw` stream `'data'` event.
	*
	* @param {Buffer} chunk A chunk of data
	* @private
	*/
	function inflateOnData(chunk) {
		this[kTotalLength] += chunk.length;
		if (this[kPerMessageDeflate]._maxPayload < 1 || this[kTotalLength] <= this[kPerMessageDeflate]._maxPayload) {
			this[kBuffers].push(chunk);
			return;
		}
		this.removeListener("data", inflateOnData);
		this.removeListener("error", inflateOnError);
		this.on("error", NOOP);
		this.close();
		this[kPerMessageDeflate]._inflate = null;
		const err = /* @__PURE__ */ new RangeError("Max payload size exceeded");
		err.code = "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH";
		err[kStatusCode] = 1009;
		this[kCallback](err);
	}
	/**
	* The listener of the `zlib.InflateRaw` stream `'error'` event.
	*
	* @param {Error} err The emitted error
	* @private
	*/
	function inflateOnError(err) {
		this[kPerMessageDeflate]._inflate = null;
		err[kStatusCode] = 1007;
		this[kCallback](err);
	}
}));
// node_modules/ws/lib/validation.js
var require_validation = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { isUtf8 } = __require("buffer");
	var { hasBlob } = require_constants();
	/**
	* Checks if a status code is allowed in a close frame.
	*
	* @param {Number} code The status code
	* @return {Boolean} `true` if the status code is valid, else `false`
	* @public
	*/
	function isValidStatusCode(code) {
		return code >= 1e3 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006 || code >= 3e3 && code <= 4999;
	}
	/**
	* Checks if a given buffer contains only correct UTF-8.
	* Ported from https://www.cl.cam.ac.uk/%7Emgk25/ucs/utf8_check.c by
	* Markus Kuhn.
	*
	* @param {Buffer} buf The buffer to check
	* @return {Boolean} `true` if `buf` contains only correct UTF-8, else `false`
	* @public
	*/
	function _isValidUTF8(buf) {
		const len = buf.length;
		let i = 0;
		while (i < len) if ((buf[i] & 128) === 0) i++;
		else if ((buf[i] & 224) === 192) {
			if (i + 1 === len || (buf[i + 1] & 192) !== 128 || (buf[i] & 254) === 192) return false;
			i += 2;
		} else if ((buf[i] & 240) === 224) {
			if (i + 2 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || buf[i] === 224 && (buf[i + 1] & 224) === 128 || buf[i] === 237 && (buf[i + 1] & 224) === 160) return false;
			i += 3;
		} else if ((buf[i] & 248) === 240) {
			if (i + 3 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || (buf[i + 3] & 192) !== 128 || buf[i] === 240 && (buf[i + 1] & 240) === 128 || buf[i] === 244 && buf[i + 1] > 143 || buf[i] > 244) return false;
			i += 4;
		} else return false;
		return true;
	}
	/**
	* Determines whether a value is a `Blob`.
	*
	* @param {*} value The value to be tested
	* @return {Boolean} `true` if `value` is a `Blob`, else `false`
	* @private
	*/
	function isBlob(value) {
		return hasBlob && typeof value === "object" && typeof value.arrayBuffer === "function" && typeof value.type === "string" && typeof value.stream === "function" && (value[Symbol.toStringTag] === "Blob" || value[Symbol.toStringTag] === "File");
	}
	module.exports = {
		isBlob,
		isValidStatusCode,
		isValidUTF8: _isValidUTF8,
		tokenChars: [
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			1,
			0,
			1,
			1,
			1,
			1,
			1,
			0,
			0,
			1,
			1,
			0,
			1,
			1,
			0,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			0,
			0,
			0,
			0,
			0,
			0,
			0,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			0,
			0,
			0,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			1,
			0,
			1,
			0,
			1,
			0
		]
	};
	/* istanbul ignore else */
	if (isUtf8) module.exports.isValidUTF8 = function(buf) {
		return buf.length < 24 ? _isValidUTF8(buf) : isUtf8(buf);
	};
	else if (!process.env.WS_NO_UTF_8_VALIDATE) try {
		const isValidUTF8 = __require("utf-8-validate");
		module.exports.isValidUTF8 = function(buf) {
			return buf.length < 32 ? _isValidUTF8(buf) : isValidUTF8(buf);
		};
	} catch (e) {}
}));
// node_modules/ws/lib/receiver.js
var require_receiver = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { Writable } = __require("stream");
	var PerMessageDeflate = require_permessage_deflate();
	var { BINARY_TYPES, EMPTY_BUFFER, kStatusCode, kWebSocket } = require_constants();
	var { concat, toArrayBuffer, unmask } = require_buffer_util();
	var { isValidStatusCode, isValidUTF8 } = require_validation();
	var FastBuffer = Buffer[Symbol.species];
	var GET_INFO = 0;
	var GET_PAYLOAD_LENGTH_16 = 1;
	var GET_PAYLOAD_LENGTH_64 = 2;
	var GET_MASK = 3;
	var GET_DATA = 4;
	var INFLATING = 5;
	var DEFER_EVENT = 6;
	/**
	* HyBi Receiver implementation.
	*
	* @extends Writable
	*/
	var Receiver = class extends Writable {
		/**
		* Creates a Receiver instance.
		*
		* @param {Object} [options] Options object
		* @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
		*     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
		*     multiple times in the same tick
		* @param {String} [options.binaryType=nodebuffer] The type for binary data
		* @param {Object} [options.extensions] An object containing the negotiated
		*     extensions
		* @param {Boolean} [options.isServer=false] Specifies whether to operate in
		*     client or server mode
		* @param {Number} [options.maxBufferedChunks=0] The maximum number of
		*     buffered data chunks
		* @param {Number} [options.maxFragments=0] The maximum number of message
		*     fragments
		* @param {Number} [options.maxPayload=0] The maximum allowed message length
		* @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
		*     not to skip UTF-8 validation for text and close messages
		*/
		constructor(options = {}) {
			super();
			this._allowSynchronousEvents = options.allowSynchronousEvents !== void 0 ? options.allowSynchronousEvents : true;
			this._binaryType = options.binaryType || BINARY_TYPES[0];
			this._extensions = options.extensions || {};
			this._isServer = !!options.isServer;
			this._maxBufferedChunks = options.maxBufferedChunks | 0;
			this._maxFragments = options.maxFragments | 0;
			this._maxPayload = options.maxPayload | 0;
			this._skipUTF8Validation = !!options.skipUTF8Validation;
			this[kWebSocket] = void 0;
			this._bufferedBytes = 0;
			this._buffers = [];
			this._headIndex = 0;
			this._compressed = false;
			this._payloadLength = 0;
			this._mask = void 0;
			this._fragmented = 0;
			this._masked = false;
			this._fin = false;
			this._opcode = 0;
			this._totalPayloadLength = 0;
			this._messageLength = 0;
			this._numFragments = 0;
			this._fragments = [];
			this._errored = false;
			this._loop = false;
			this._state = GET_INFO;
		}
		/**
		* Implements `Writable.prototype._write()`.
		*
		* @param {Buffer} chunk The chunk of data to write
		* @param {String} encoding The character encoding of `chunk`
		* @param {Function} cb Callback
		* @private
		*/
		_write(chunk, encoding, cb) {
			if (this._errored || this._opcode === 8 && this._state === GET_INFO) {
				cb();
				return;
			}
			if (this._maxBufferedChunks > 0 && this._buffers.length >= this._maxBufferedChunks) {
				cb(this.createError(RangeError, "Too many buffered chunks", false, 1008, "WS_ERR_TOO_MANY_BUFFERED_PARTS"));
				return;
			}
			this._bufferedBytes += chunk.length;
			this._buffers.push(chunk);
			this.startLoop(cb);
		}
		/**
		* Consumes `n` bytes from the buffered data.
		*
		* @param {Number} n The number of bytes to consume
		* @return {Buffer} The consumed bytes
		* @private
		*/
		consume(n) {
			this._bufferedBytes -= n;
			const head = this._buffers[this._headIndex];
			if (n === head.length) {
				this._headIndex++;
				if (!this._fin && !this._compressed && this._state === GET_DATA && head.length !== head.buffer.byteLength) {
					const dst = Buffer.allocUnsafeSlow(n);
					dst.set(head);
					return dst;
				}
				return head;
			}
			if (n < head.length) {
				this._buffers[this._headIndex] = new FastBuffer(head.buffer, head.byteOffset + n, head.length - n);
				if (!this._fin && !this._compressed && this._state === GET_DATA) {
					const dst = Buffer.allocUnsafeSlow(n);
					dst.set(new Uint8Array(head.buffer, head.byteOffset, n));
					return dst;
				}
				return new FastBuffer(head.buffer, head.byteOffset, n);
			}
			let dst;
			if (!this._fin && !this._compressed && this._state === GET_DATA) dst = Buffer.allocUnsafeSlow(n);
			else dst = Buffer.allocUnsafe(n);
			do {
				const buf = this._buffers[this._headIndex];
				const offset = dst.length - n;
				if (n >= buf.length) {
					dst.set(buf, offset);
					this._headIndex++;
				} else {
					dst.set(new Uint8Array(buf.buffer, buf.byteOffset, n), offset);
					this._buffers[this._headIndex] = new FastBuffer(buf.buffer, buf.byteOffset + n, buf.length - n);
				}
				n -= buf.length;
			} while (n > 0);
			return dst;
		}
		/**
		* Flushes already consumed buffers.
		*
		* @private
		*/
		flushConsumedBuffers() {
			if (this._headIndex === 0) return;
			this._buffers.splice(0, this._headIndex);
			this._headIndex = 0;
		}
		/**
		* Starts the parsing loop.
		*
		* @param {Function} cb Callback
		* @private
		*/
		startLoop(cb) {
			this._loop = true;
			do
				switch (this._state) {
					case GET_INFO:
						this.getInfo(cb);
						break;
					case GET_PAYLOAD_LENGTH_16:
						this.getPayloadLength16(cb);
						break;
					case GET_PAYLOAD_LENGTH_64:
						this.getPayloadLength64(cb);
						break;
					case GET_MASK:
						this.getMask();
						break;
					case GET_DATA:
						this.getData(cb);
						break;
					case INFLATING:
					case DEFER_EVENT:
						this.flushConsumedBuffers();
						this._loop = false;
						return;
				}
			while (this._loop);
			this.flushConsumedBuffers();
			if (!this._errored) cb();
		}
		/**
		* Reads the first two bytes of a frame.
		*
		* @param {Function} cb Callback
		* @private
		*/
		getInfo(cb) {
			if (this._bufferedBytes < 2) {
				this._loop = false;
				return;
			}
			let buf = this._buffers[this._headIndex];
			if (buf.length > 2) {
				this._bufferedBytes -= 2;
				this._buffers[this._headIndex] = new FastBuffer(buf.buffer, buf.byteOffset + 2, buf.length - 2);
			} else buf = this.consume(2);
			if ((buf[0] & 48) !== 0) {
				cb(this.createError(RangeError, "RSV2 and RSV3 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_2_3"));
				return;
			}
			const compressed = (buf[0] & 64) === 64;
			if (compressed && !this._extensions[PerMessageDeflate.extensionName]) {
				cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
				return;
			}
			this._fin = (buf[0] & 128) === 128;
			this._opcode = buf[0] & 15;
			this._payloadLength = buf[1] & 127;
			if (this._opcode === 0) {
				if (compressed) {
					cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
					return;
				}
				if (!this._fragmented) {
					cb(this.createError(RangeError, "invalid opcode 0", true, 1002, "WS_ERR_INVALID_OPCODE"));
					return;
				}
				this._opcode = this._fragmented;
			} else if (this._opcode === 1 || this._opcode === 2) {
				if (this._fragmented) {
					cb(this.createError(RangeError, `invalid opcode ${this._opcode}`, true, 1002, "WS_ERR_INVALID_OPCODE"));
					return;
				}
				this._compressed = compressed;
			} else if (this._opcode > 7 && this._opcode < 11) {
				if (!this._fin) {
					cb(this.createError(RangeError, "FIN must be set", true, 1002, "WS_ERR_EXPECTED_FIN"));
					return;
				}
				if (compressed) {
					cb(this.createError(RangeError, "RSV1 must be clear", true, 1002, "WS_ERR_UNEXPECTED_RSV_1"));
					return;
				}
				if (this._payloadLength > 125 || this._opcode === 8 && this._payloadLength === 1) {
					cb(this.createError(RangeError, `invalid payload length ${this._payloadLength}`, true, 1002, "WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH"));
					return;
				}
			} else {
				cb(this.createError(RangeError, `invalid opcode ${this._opcode}`, true, 1002, "WS_ERR_INVALID_OPCODE"));
				return;
			}
			if (!this._fin && !this._fragmented) this._fragmented = this._opcode;
			this._masked = (buf[1] & 128) === 128;
			if (this._isServer) {
				if (!this._masked) {
					cb(this.createError(RangeError, "MASK must be set", true, 1002, "WS_ERR_EXPECTED_MASK"));
					return;
				}
			} else if (this._masked) {
				cb(this.createError(RangeError, "MASK must be clear", true, 1002, "WS_ERR_UNEXPECTED_MASK"));
				return;
			}
			if (this._payloadLength === 126) this._state = GET_PAYLOAD_LENGTH_16;
			else if (this._payloadLength === 127) this._state = GET_PAYLOAD_LENGTH_64;
			else this.haveLength(cb);
		}
		/**
		* Gets extended payload length (7+16).
		*
		* @param {Function} cb Callback
		* @private
		*/
		getPayloadLength16(cb) {
			if (this._bufferedBytes < 2) {
				this._loop = false;
				return;
			}
			this._payloadLength = this.consume(2).readUInt16BE(0);
			this.haveLength(cb);
		}
		/**
		* Gets extended payload length (7+64).
		*
		* @param {Function} cb Callback
		* @private
		*/
		getPayloadLength64(cb) {
			if (this._bufferedBytes < 8) {
				this._loop = false;
				return;
			}
			const buf = this.consume(8);
			const num = buf.readUInt32BE(0);
			if (num > Math.pow(2, 21) - 1) {
				cb(this.createError(RangeError, "Unsupported WebSocket frame: payload length > 2^53 - 1", false, 1009, "WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH"));
				return;
			}
			this._payloadLength = num * Math.pow(2, 32) + buf.readUInt32BE(4);
			this.haveLength(cb);
		}
		/**
		* Payload length has been read.
		*
		* @param {Function} cb Callback
		* @private
		*/
		haveLength(cb) {
			if (this._payloadLength && this._opcode < 8) {
				this._totalPayloadLength += this._payloadLength;
				if (this._totalPayloadLength > this._maxPayload && this._maxPayload > 0) {
					cb(this.createError(RangeError, "Max payload size exceeded", false, 1009, "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"));
					return;
				}
			}
			if (this._masked) this._state = GET_MASK;
			else this._state = GET_DATA;
		}
		/**
		* Reads mask bytes.
		*
		* @private
		*/
		getMask() {
			if (this._bufferedBytes < 4) {
				this._loop = false;
				return;
			}
			this._mask = this.consume(4);
			this._state = GET_DATA;
		}
		/**
		* Reads data bytes.
		*
		* @param {Function} cb Callback
		* @private
		*/
		getData(cb) {
			let data = EMPTY_BUFFER;
			if (this._payloadLength) {
				if (this._bufferedBytes < this._payloadLength) {
					this._loop = false;
					return;
				}
				data = this.consume(this._payloadLength);
				if (this._masked && (this._mask[0] | this._mask[1] | this._mask[2] | this._mask[3]) !== 0) unmask(data, this._mask);
			}
			this._mask = void 0;
			if (this._opcode > 7) {
				this.controlMessage(data, cb);
				return;
			}
			if (this._maxFragments > 0 && ++this._numFragments > this._maxFragments) {
				cb(this.createError(RangeError, "Too many message fragments", false, 1008, "WS_ERR_TOO_MANY_BUFFERED_PARTS"));
				return;
			}
			if (this._compressed) {
				this._state = INFLATING;
				this.decompress(data, cb);
				return;
			}
			if (data.length) {
				this._messageLength = this._totalPayloadLength;
				this._fragments.push(data);
			}
			this.dataMessage(cb);
		}
		/**
		* Decompresses data.
		*
		* @param {Buffer} data Compressed data
		* @param {Function} cb Callback
		* @private
		*/
		decompress(data, cb) {
			this._extensions[PerMessageDeflate.extensionName].decompress(data, this._fin, (err, buf) => {
				if (err) return cb(err);
				if (buf.length) {
					this._messageLength += buf.length;
					if (this._messageLength > this._maxPayload && this._maxPayload > 0) {
						cb(this.createError(RangeError, "Max payload size exceeded", false, 1009, "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"));
						return;
					}
					this._fragments.push(buf);
				}
				this.dataMessage(cb);
				if (this._state === GET_INFO) this.startLoop(cb);
			});
		}
		/**
		* Handles a data message.
		*
		* @param {Function} cb Callback
		* @private
		*/
		dataMessage(cb) {
			if (!this._fin) {
				this._state = GET_INFO;
				return;
			}
			const messageLength = this._messageLength;
			const fragments = this._fragments;
			this._totalPayloadLength = 0;
			this._messageLength = 0;
			this._fragmented = 0;
			this._numFragments = 0;
			this._fragments = [];
			if (this._opcode === 2) {
				let data;
				if (this._binaryType === "nodebuffer") data = concat(fragments, messageLength);
				else if (this._binaryType === "arraybuffer") data = toArrayBuffer(concat(fragments, messageLength));
				else if (this._binaryType === "blob") data = new Blob(fragments);
				else data = fragments;
				if (this._allowSynchronousEvents) {
					this.emit("message", data, true);
					this._state = GET_INFO;
				} else {
					this._state = DEFER_EVENT;
					setImmediate(() => {
						this.emit("message", data, true);
						this._state = GET_INFO;
						this.startLoop(cb);
					});
				}
			} else {
				const buf = concat(fragments, messageLength);
				if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
					cb(this.createError(Error, "invalid UTF-8 sequence", true, 1007, "WS_ERR_INVALID_UTF8"));
					return;
				}
				if (this._state === INFLATING || this._allowSynchronousEvents) {
					this.emit("message", buf, false);
					this._state = GET_INFO;
				} else {
					this._state = DEFER_EVENT;
					setImmediate(() => {
						this.emit("message", buf, false);
						this._state = GET_INFO;
						this.startLoop(cb);
					});
				}
			}
		}
		/**
		* Handles a control message.
		*
		* @param {Buffer} data Data to handle
		* @return {(Error|RangeError|undefined)} A possible error
		* @private
		*/
		controlMessage(data, cb) {
			if (this._opcode === 8) {
				if (data.length === 0) {
					this._loop = false;
					this.emit("conclude", 1005, EMPTY_BUFFER);
					this.end();
				} else {
					const code = data.readUInt16BE(0);
					if (!isValidStatusCode(code)) {
						cb(this.createError(RangeError, `invalid status code ${code}`, true, 1002, "WS_ERR_INVALID_CLOSE_CODE"));
						return;
					}
					const buf = new FastBuffer(data.buffer, data.byteOffset + 2, data.length - 2);
					if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
						cb(this.createError(Error, "invalid UTF-8 sequence", true, 1007, "WS_ERR_INVALID_UTF8"));
						return;
					}
					this._loop = false;
					this.emit("conclude", code, buf);
					this.end();
				}
				this._state = GET_INFO;
				return;
			}
			if (this._allowSynchronousEvents) {
				this.emit(this._opcode === 9 ? "ping" : "pong", data);
				this._state = GET_INFO;
			} else {
				this._state = DEFER_EVENT;
				setImmediate(() => {
					this.emit(this._opcode === 9 ? "ping" : "pong", data);
					this._state = GET_INFO;
					this.startLoop(cb);
				});
			}
		}
		/**
		* Builds an error object.
		*
		* @param {function(new:Error|RangeError)} ErrorCtor The error constructor
		* @param {String} message The error message
		* @param {Boolean} prefix Specifies whether or not to add a default prefix to
		*     `message`
		* @param {Number} statusCode The status code
		* @param {String} errorCode The exposed error code
		* @return {(Error|RangeError)} The error
		* @private
		*/
		createError(ErrorCtor, message, prefix, statusCode, errorCode) {
			this._loop = false;
			this._errored = true;
			const err = new ErrorCtor(prefix ? `Invalid WebSocket frame: ${message}` : message);
			Error.captureStackTrace(err, this.createError);
			err.code = errorCode;
			err[kStatusCode] = statusCode;
			return err;
		}
	};
	module.exports = Receiver;
}));
// node_modules/ws/lib/sender.js
var require_sender = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { Duplex } = __require("stream");
	var { randomFillSync } = __require("crypto");
	var { types: { isUint8Array } } = __require("util");
	var PerMessageDeflate = require_permessage_deflate();
	var { EMPTY_BUFFER, kWebSocket, NOOP } = require_constants();
	var { isBlob, isValidStatusCode } = require_validation();
	var { mask: applyMask, toBuffer } = require_buffer_util();
	var kByteLength = Symbol("kByteLength");
	var maskBuffer = Buffer.alloc(4);
	var RANDOM_POOL_SIZE = 8192;
	var randomPool;
	var randomPoolPointer = RANDOM_POOL_SIZE;
	var DEFAULT = 0;
	var DEFLATING = 1;
	var GET_BLOB_DATA = 2;
	module.exports = class Sender {
		/**
		* Creates a Sender instance.
		*
		* @param {Duplex} socket The connection socket
		* @param {Object} [extensions] An object containing the negotiated extensions
		* @param {Function} [generateMask] The function used to generate the masking
		*     key
		*/
		constructor(socket, extensions, generateMask) {
			this._extensions = extensions || {};
			if (generateMask) {
				this._generateMask = generateMask;
				this._maskBuffer = Buffer.alloc(4);
			}
			this._socket = socket;
			this._firstFragment = true;
			this._compress = false;
			this._bufferedBytes = 0;
			this._queue = [];
			this._state = DEFAULT;
			this.onerror = NOOP;
			this[kWebSocket] = void 0;
		}
		/**
		* Frames a piece of data according to the HyBi WebSocket protocol.
		*
		* @param {(Buffer|String)} data The data to frame
		* @param {Object} options Options object
		* @param {Boolean} [options.fin=false] Specifies whether or not to set the
		*     FIN bit
		* @param {Function} [options.generateMask] The function used to generate the
		*     masking key
		* @param {Boolean} [options.mask=false] Specifies whether or not to mask
		*     `data`
		* @param {Buffer} [options.maskBuffer] The buffer used to store the masking
		*     key
		* @param {Number} options.opcode The opcode
		* @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
		*     modified
		* @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
		*     RSV1 bit
		* @return {(Buffer|String)[]} The framed data
		* @public
		*/
		static frame(data, options) {
			let mask;
			let merge = false;
			let offset = 2;
			let skipMasking = false;
			if (options.mask) {
				mask = options.maskBuffer || maskBuffer;
				if (options.generateMask) options.generateMask(mask);
				else {
					if (randomPoolPointer === RANDOM_POOL_SIZE) {
						/* istanbul ignore else  */
						if (randomPool === void 0) randomPool = Buffer.alloc(RANDOM_POOL_SIZE);
						randomFillSync(randomPool, 0, RANDOM_POOL_SIZE);
						randomPoolPointer = 0;
					}
					mask[0] = randomPool[randomPoolPointer++];
					mask[1] = randomPool[randomPoolPointer++];
					mask[2] = randomPool[randomPoolPointer++];
					mask[3] = randomPool[randomPoolPointer++];
				}
				skipMasking = (mask[0] | mask[1] | mask[2] | mask[3]) === 0;
				offset = 6;
			}
			let dataLength;
			if (typeof data === "string") {
				if ((!options.mask || skipMasking) && options[kByteLength] !== void 0) dataLength = options[kByteLength];
				else {
					data = Buffer.from(data);
					dataLength = data.length;
				}
			} else {
				dataLength = data.length;
				merge = options.mask && options.readOnly && !skipMasking;
			}
			let payloadLength = dataLength;
			if (dataLength >= 65536) {
				offset += 8;
				payloadLength = 127;
			} else if (dataLength > 125) {
				offset += 2;
				payloadLength = 126;
			}
			const target = Buffer.allocUnsafe(merge ? dataLength + offset : offset);
			target[0] = options.fin ? options.opcode | 128 : options.opcode;
			if (options.rsv1) target[0] |= 64;
			target[1] = payloadLength;
			if (payloadLength === 126) target.writeUInt16BE(dataLength, 2);
			else if (payloadLength === 127) {
				target[2] = target[3] = 0;
				target.writeUIntBE(dataLength, 4, 6);
			}
			if (!options.mask) return dataLength ? [target, data] : [target];
			target[1] |= 128;
			target[offset - 4] = mask[0];
			target[offset - 3] = mask[1];
			target[offset - 2] = mask[2];
			target[offset - 1] = mask[3];
			if (!dataLength) return [target];
			if (skipMasking) return [target, data];
			if (merge) {
				applyMask(data, mask, target, offset, dataLength);
				return [target];
			}
			applyMask(data, mask, data, 0, dataLength);
			return [target, data];
		}
		/**
		* Sends a close message to the other peer.
		*
		* @param {Number} [code] The status code component of the body
		* @param {(String|Buffer)} [data] The message component of the body
		* @param {Boolean} [mask=false] Specifies whether or not to mask the message
		* @param {Function} [cb] Callback
		* @public
		*/
		close(code, data, mask, cb) {
			let buf;
			if (code === void 0) buf = EMPTY_BUFFER;
			else if (typeof code !== "number" || !isValidStatusCode(code)) throw new TypeError("First argument must be a valid error code number");
			else if (data === void 0 || !data.length) {
				buf = Buffer.allocUnsafe(2);
				buf.writeUInt16BE(code, 0);
			} else {
				const length = Buffer.byteLength(data);
				if (length > 123) throw new RangeError("The message must not be greater than 123 bytes");
				buf = Buffer.allocUnsafe(2 + length);
				buf.writeUInt16BE(code, 0);
				if (typeof data === "string") buf.write(data, 2);
				else if (isUint8Array(data)) buf.set(data, 2);
				else throw new TypeError("Second argument must be a string or a Uint8Array");
			}
			const options = {
				[kByteLength]: buf.length,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 8,
				readOnly: false,
				rsv1: false
			};
			if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				buf,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(buf, options), cb);
		}
		/**
		* Sends a ping message to the other peer.
		*
		* @param {*} data The message to send
		* @param {Boolean} [mask=false] Specifies whether or not to mask `data`
		* @param {Function} [cb] Callback
		* @public
		*/
		ping(data, mask, cb) {
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (byteLength > 125) throw new RangeError("The data size must not be greater than 125 bytes");
			const options = {
				[kByteLength]: byteLength,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 9,
				readOnly,
				rsv1: false
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					false,
					options,
					cb
				]);
				else this.getBlobData(data, false, options, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(data, options), cb);
		}
		/**
		* Sends a pong message to the other peer.
		*
		* @param {*} data The message to send
		* @param {Boolean} [mask=false] Specifies whether or not to mask `data`
		* @param {Function} [cb] Callback
		* @public
		*/
		pong(data, mask, cb) {
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (byteLength > 125) throw new RangeError("The data size must not be greater than 125 bytes");
			const options = {
				[kByteLength]: byteLength,
				fin: true,
				generateMask: this._generateMask,
				mask,
				maskBuffer: this._maskBuffer,
				opcode: 10,
				readOnly,
				rsv1: false
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					false,
					options,
					cb
				]);
				else this.getBlobData(data, false, options, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				false,
				options,
				cb
			]);
			else this.sendFrame(Sender.frame(data, options), cb);
		}
		/**
		* Sends a data message to the other peer.
		*
		* @param {*} data The message to send
		* @param {Object} options Options object
		* @param {Boolean} [options.binary=false] Specifies whether `data` is binary
		*     or text
		* @param {Boolean} [options.compress=false] Specifies whether or not to
		*     compress `data`
		* @param {Boolean} [options.fin=false] Specifies whether the fragment is the
		*     last one
		* @param {Boolean} [options.mask=false] Specifies whether or not to mask
		*     `data`
		* @param {Function} [cb] Callback
		* @public
		*/
		send(data, options, cb) {
			const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
			let opcode = options.binary ? 2 : 1;
			let rsv1 = options.compress;
			let byteLength;
			let readOnly;
			if (typeof data === "string") {
				byteLength = Buffer.byteLength(data);
				readOnly = false;
			} else if (isBlob(data)) {
				byteLength = data.size;
				readOnly = false;
			} else {
				data = toBuffer(data);
				byteLength = data.length;
				readOnly = toBuffer.readOnly;
			}
			if (this._firstFragment) {
				this._firstFragment = false;
				if (rsv1 && perMessageDeflate && perMessageDeflate.params[perMessageDeflate._isServer ? "server_no_context_takeover" : "client_no_context_takeover"]) rsv1 = byteLength >= perMessageDeflate._threshold;
				this._compress = rsv1;
			} else {
				rsv1 = false;
				opcode = 0;
			}
			if (options.fin) this._firstFragment = true;
			const opts = {
				[kByteLength]: byteLength,
				fin: options.fin,
				generateMask: this._generateMask,
				mask: options.mask,
				maskBuffer: this._maskBuffer,
				opcode,
				readOnly,
				rsv1
			};
			if (isBlob(data)) {
				if (this._state !== DEFAULT) this.enqueue([
					this.getBlobData,
					data,
					this._compress,
					opts,
					cb
				]);
				else this.getBlobData(data, this._compress, opts, cb);
			} else if (this._state !== DEFAULT) this.enqueue([
				this.dispatch,
				data,
				this._compress,
				opts,
				cb
			]);
			else this.dispatch(data, this._compress, opts, cb);
		}
		/**
		* Gets the contents of a blob as binary data.
		*
		* @param {Blob} blob The blob
		* @param {Boolean} [compress=false] Specifies whether or not to compress
		*     the data
		* @param {Object} options Options object
		* @param {Boolean} [options.fin=false] Specifies whether or not to set the
		*     FIN bit
		* @param {Function} [options.generateMask] The function used to generate the
		*     masking key
		* @param {Boolean} [options.mask=false] Specifies whether or not to mask
		*     `data`
		* @param {Buffer} [options.maskBuffer] The buffer used to store the masking
		*     key
		* @param {Number} options.opcode The opcode
		* @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
		*     modified
		* @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
		*     RSV1 bit
		* @param {Function} [cb] Callback
		* @private
		*/
		getBlobData(blob, compress, options, cb) {
			this._bufferedBytes += options[kByteLength];
			this._state = GET_BLOB_DATA;
			blob.arrayBuffer().then((arrayBuffer) => {
				if (this._socket.destroyed) {
					const err = /* @__PURE__ */ new Error("The socket was closed while the blob was being read");
					process.nextTick(callCallbacks, this, err, cb);
					return;
				}
				this._bufferedBytes -= options[kByteLength];
				const data = toBuffer(arrayBuffer);
				if (!compress) {
					this._state = DEFAULT;
					this.sendFrame(Sender.frame(data, options), cb);
					this.dequeue();
				} else this.dispatch(data, compress, options, cb);
			}).catch((err) => {
				process.nextTick(onError, this, err, cb);
			});
		}
		/**
		* Dispatches a message.
		*
		* @param {(Buffer|String)} data The message to send
		* @param {Boolean} [compress=false] Specifies whether or not to compress
		*     `data`
		* @param {Object} options Options object
		* @param {Boolean} [options.fin=false] Specifies whether or not to set the
		*     FIN bit
		* @param {Function} [options.generateMask] The function used to generate the
		*     masking key
		* @param {Boolean} [options.mask=false] Specifies whether or not to mask
		*     `data`
		* @param {Buffer} [options.maskBuffer] The buffer used to store the masking
		*     key
		* @param {Number} options.opcode The opcode
		* @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
		*     modified
		* @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
		*     RSV1 bit
		* @param {Function} [cb] Callback
		* @private
		*/
		dispatch(data, compress, options, cb) {
			if (!compress) {
				this.sendFrame(Sender.frame(data, options), cb);
				return;
			}
			const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
			this._bufferedBytes += options[kByteLength];
			this._state = DEFLATING;
			perMessageDeflate.compress(data, options.fin, (_, buf) => {
				if (this._socket.destroyed) {
					const err = /* @__PURE__ */ new Error("The socket was closed while data was being compressed");
					callCallbacks(this, err, cb);
					return;
				}
				this._bufferedBytes -= options[kByteLength];
				this._state = DEFAULT;
				options.readOnly = false;
				this.sendFrame(Sender.frame(buf, options), cb);
				this.dequeue();
			});
		}
		/**
		* Executes queued send operations.
		*
		* @private
		*/
		dequeue() {
			while (this._state === DEFAULT && this._queue.length) {
				const params = this._queue.shift();
				this._bufferedBytes -= params[3][kByteLength];
				Reflect.apply(params[0], this, params.slice(1));
			}
		}
		/**
		* Enqueues a send operation.
		*
		* @param {Array} params Send operation parameters.
		* @private
		*/
		enqueue(params) {
			this._bufferedBytes += params[3][kByteLength];
			this._queue.push(params);
		}
		/**
		* Sends a frame.
		*
		* @param {(Buffer | String)[]} list The frame to send
		* @param {Function} [cb] Callback
		* @private
		*/
		sendFrame(list, cb) {
			if (list.length === 2) {
				this._socket.cork();
				this._socket.write(list[0]);
				this._socket.write(list[1], cb);
				this._socket.uncork();
			} else this._socket.write(list[0], cb);
		}
	};
	/**
	* Calls queued callbacks with an error.
	*
	* @param {Sender} sender The `Sender` instance
	* @param {Error} err The error to call the callbacks with
	* @param {Function} [cb] The first callback
	* @private
	*/
	function callCallbacks(sender, err, cb) {
		if (typeof cb === "function") cb(err);
		for (let i = 0; i < sender._queue.length; i++) {
			const params = sender._queue[i];
			const callback = params[params.length - 1];
			if (typeof callback === "function") callback(err);
		}
	}
	/**
	* Handles a `Sender` error.
	*
	* @param {Sender} sender The `Sender` instance
	* @param {Error} err The error
	* @param {Function} [cb] The first pending callback
	* @private
	*/
	function onError(sender, err, cb) {
		callCallbacks(sender, err, cb);
		sender.onerror(err);
	}
}));
// node_modules/ws/lib/event-target.js
var require_event_target = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { kForOnEventAttribute, kListener } = require_constants();
	var kCode = Symbol("kCode");
	var kData = Symbol("kData");
	var kError = Symbol("kError");
	var kMessage = Symbol("kMessage");
	var kReason = Symbol("kReason");
	var kTarget = Symbol("kTarget");
	var kType = Symbol("kType");
	var kWasClean = Symbol("kWasClean");
	/**
	* Class representing an event.
	*/
	var Event = class {
		/**
		* Create a new `Event`.
		*
		* @param {String} type The name of the event
		* @throws {TypeError} If the `type` argument is not specified
		*/
		constructor(type) {
			this[kTarget] = null;
			this[kType] = type;
		}
		/**
		* @type {*}
		*/
		get target() {
			return this[kTarget];
		}
		/**
		* @type {String}
		*/
		get type() {
			return this[kType];
		}
	};
	Object.defineProperty(Event.prototype, "target", { enumerable: true });
	Object.defineProperty(Event.prototype, "type", { enumerable: true });
	/**
	* Class representing a close event.
	*
	* @extends Event
	*/
	var CloseEvent = class extends Event {
		/**
		* Create a new `CloseEvent`.
		*
		* @param {String} type The name of the event
		* @param {Object} [options] A dictionary object that allows for setting
		*     attributes via object members of the same name
		* @param {Number} [options.code=0] The status code explaining why the
		*     connection was closed
		* @param {String} [options.reason=''] A human-readable string explaining why
		*     the connection was closed
		* @param {Boolean} [options.wasClean=false] Indicates whether or not the
		*     connection was cleanly closed
		*/
		constructor(type, options = {}) {
			super(type);
			this[kCode] = options.code === void 0 ? 0 : options.code;
			this[kReason] = options.reason === void 0 ? "" : options.reason;
			this[kWasClean] = options.wasClean === void 0 ? false : options.wasClean;
		}
		/**
		* @type {Number}
		*/
		get code() {
			return this[kCode];
		}
		/**
		* @type {String}
		*/
		get reason() {
			return this[kReason];
		}
		/**
		* @type {Boolean}
		*/
		get wasClean() {
			return this[kWasClean];
		}
	};
	Object.defineProperty(CloseEvent.prototype, "code", { enumerable: true });
	Object.defineProperty(CloseEvent.prototype, "reason", { enumerable: true });
	Object.defineProperty(CloseEvent.prototype, "wasClean", { enumerable: true });
	/**
	* Class representing an error event.
	*
	* @extends Event
	*/
	var ErrorEvent = class extends Event {
		/**
		* Create a new `ErrorEvent`.
		*
		* @param {String} type The name of the event
		* @param {Object} [options] A dictionary object that allows for setting
		*     attributes via object members of the same name
		* @param {*} [options.error=null] The error that generated this event
		* @param {String} [options.message=''] The error message
		*/
		constructor(type, options = {}) {
			super(type);
			this[kError] = options.error === void 0 ? null : options.error;
			this[kMessage] = options.message === void 0 ? "" : options.message;
		}
		/**
		* @type {*}
		*/
		get error() {
			return this[kError];
		}
		/**
		* @type {String}
		*/
		get message() {
			return this[kMessage];
		}
	};
	Object.defineProperty(ErrorEvent.prototype, "error", { enumerable: true });
	Object.defineProperty(ErrorEvent.prototype, "message", { enumerable: true });
	/**
	* Class representing a message event.
	*
	* @extends Event
	*/
	var MessageEvent = class extends Event {
		/**
		* Create a new `MessageEvent`.
		*
		* @param {String} type The name of the event
		* @param {Object} [options] A dictionary object that allows for setting
		*     attributes via object members of the same name
		* @param {*} [options.data=null] The message content
		*/
		constructor(type, options = {}) {
			super(type);
			this[kData] = options.data === void 0 ? null : options.data;
		}
		/**
		* @type {*}
		*/
		get data() {
			return this[kData];
		}
	};
	Object.defineProperty(MessageEvent.prototype, "data", { enumerable: true });
	module.exports = {
		CloseEvent,
		ErrorEvent,
		Event,
		EventTarget: {
			/**
			* Register an event listener.
			*
			* @param {String} type A string representing the event type to listen for
			* @param {(Function|Object)} handler The listener to add
			* @param {Object} [options] An options object specifies characteristics about
			*     the event listener
			* @param {Boolean} [options.once=false] A `Boolean` indicating that the
			*     listener should be invoked at most once after being added. If `true`,
			*     the listener would be automatically removed when invoked.
			* @public
			*/
			addEventListener(type, handler, options = {}) {
				for (const listener of this.listeners(type)) if (!options[kForOnEventAttribute] && listener[kListener] === handler && !listener[kForOnEventAttribute]) return;
				let wrapper;
				if (type === "message") wrapper = function onMessage(data, isBinary) {
					const event = new MessageEvent("message", { data: isBinary ? data : data.toString() });
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "close") wrapper = function onClose(code, message) {
					const event = new CloseEvent("close", {
						code,
						reason: message.toString(),
						wasClean: this._closeFrameReceived && this._closeFrameSent
					});
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "error") wrapper = function onError(error) {
					const event = new ErrorEvent("error", {
						error,
						message: error.message
					});
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else if (type === "open") wrapper = function onOpen() {
					const event = new Event("open");
					event[kTarget] = this;
					callListener(handler, this, event);
				};
				else return;
				wrapper[kForOnEventAttribute] = !!options[kForOnEventAttribute];
				wrapper[kListener] = handler;
				if (options.once) this.once(type, wrapper);
				else this.on(type, wrapper);
			},
			/**
			* Remove an event listener.
			*
			* @param {String} type A string representing the event type to remove
			* @param {(Function|Object)} handler The listener to remove
			* @public
			*/
			removeEventListener(type, handler) {
				for (const listener of this.listeners(type)) if (listener[kListener] === handler && !listener[kForOnEventAttribute]) {
					this.removeListener(type, listener);
					break;
				}
			}
		},
		MessageEvent
	};
	/**
	* Call an event listener
	*
	* @param {(Function|Object)} listener The listener to call
	* @param {*} thisArg The value to use as `this`` when calling the listener
	* @param {Event} event The event to pass to the listener
	* @private
	*/
	function callListener(listener, thisArg, event) {
		if (typeof listener === "object" && listener.handleEvent) listener.handleEvent.call(listener, event);
		else listener.call(thisArg, event);
	}
}));
// node_modules/ws/lib/extension.js
var require_extension = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { tokenChars } = require_validation();
	/**
	* Adds an offer to the map of extension offers or a parameter to the map of
	* parameters.
	*
	* @param {Object} dest The map of extension offers or parameters
	* @param {String} name The extension or parameter name
	* @param {(Object|Boolean|String)} elem The extension parameters or the
	*     parameter value
	* @private
	*/
	function push(dest, name, elem) {
		if (dest[name] === void 0) dest[name] = [elem];
		else dest[name].push(elem);
	}
	/**
	* Parses the `Sec-WebSocket-Extensions` header into an object.
	*
	* @param {String} header The field value of the header
	* @return {Object} The parsed object
	* @public
	*/
	function parse(header) {
		const offers = Object.create(null);
		let params = Object.create(null);
		let mustUnescape = false;
		let isEscaping = false;
		let inQuotes = false;
		let extensionName;
		let paramName;
		let start = -1;
		let code = -1;
		let end = -1;
		let i = 0;
		for (; i < header.length; i++) {
			code = header.charCodeAt(i);
			if (extensionName === void 0) {
				if (end === -1 && tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (i !== 0 && (code === 32 || code === 9)) {
					if (end === -1 && start !== -1) end = i;
				} else if (code === 59 || code === 44) {
					if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
					if (end === -1) end = i;
					const name = header.slice(start, end);
					if (code === 44) {
						push(offers, name, params);
						params = Object.create(null);
					} else extensionName = name;
					start = end = -1;
				} else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (paramName === void 0) {
				if (end === -1 && tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (code === 32 || code === 9) {
					if (end === -1 && start !== -1) end = i;
				} else if (code === 59 || code === 44) {
					if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
					if (end === -1) end = i;
					push(params, header.slice(start, end), true);
					if (code === 44) {
						push(offers, extensionName, params);
						params = Object.create(null);
						extensionName = void 0;
					}
					start = end = -1;
				} else if (code === 61 && start !== -1 && end === -1) {
					paramName = header.slice(start, i);
					start = end = -1;
				} else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (isEscaping) {
				if (tokenChars[code] !== 1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (start === -1) start = i;
				else if (!mustUnescape) mustUnescape = true;
				isEscaping = false;
			} else if (inQuotes) {
				if (tokenChars[code] === 1) {
					if (start === -1) start = i;
				} else if (code === 34 && start !== -1) {
					inQuotes = false;
					end = i;
				} else if (code === 92) isEscaping = true;
				else throw new SyntaxError(`Unexpected character at index ${i}`);
			} else if (code === 34 && header.charCodeAt(i - 1) === 61) inQuotes = true;
			else if (end === -1 && tokenChars[code] === 1) {
				if (start === -1) start = i;
			} else if (start !== -1 && (code === 32 || code === 9)) {
				if (end === -1) end = i;
			} else if (code === 59 || code === 44) {
				if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (end === -1) end = i;
				let value = header.slice(start, end);
				if (mustUnescape) {
					value = value.replace(/\\/g, "");
					mustUnescape = false;
				}
				push(params, paramName, value);
				if (code === 44) {
					push(offers, extensionName, params);
					params = Object.create(null);
					extensionName = void 0;
				}
				paramName = void 0;
				start = end = -1;
			} else throw new SyntaxError(`Unexpected character at index ${i}`);
		}
		if (start === -1 || inQuotes || code === 32 || code === 9) throw new SyntaxError("Unexpected end of input");
		if (end === -1) end = i;
		const token = header.slice(start, end);
		if (extensionName === void 0) push(offers, token, params);
		else {
			if (paramName === void 0) push(params, token, true);
			else if (mustUnescape) push(params, paramName, token.replace(/\\/g, ""));
			else push(params, paramName, token);
			push(offers, extensionName, params);
		}
		return offers;
	}
	/**
	* Builds the `Sec-WebSocket-Extensions` header field value.
	*
	* @param {Object} extensions The map of extensions and parameters to format
	* @return {String} A string representing the given object
	* @public
	*/
	function format(extensions) {
		return Object.keys(extensions).map((extension) => {
			let configurations = extensions[extension];
			if (!Array.isArray(configurations)) configurations = [configurations];
			return configurations.map((params) => {
				return [extension].concat(Object.keys(params).map((k) => {
					let values = params[k];
					if (!Array.isArray(values)) values = [values];
					return values.map((v) => v === true ? k : `${k}=${v}`).join("; ");
				})).join("; ");
			}).join(", ");
		}).join(", ");
	}
	module.exports = {
		format,
		parse
	};
}));
// node_modules/ws/lib/websocket.js
var require_websocket = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var EventEmitter = __require("events");
	var https = __require("https");
	var http = __require("http");
	var net = __require("net");
	var querystring = __require("querystring");
	var tls = __require("tls");
	var { randomBytes, createHash } = __require("crypto");
	var { Duplex, Readable } = __require("stream");
	var { URL } = __require("url");
	var PerMessageDeflate = require_permessage_deflate();
	var Receiver = require_receiver();
	var Sender = require_sender();
	var { isBlob } = require_validation();
	var { BINARY_TYPES, CLOSE_TIMEOUT, EMPTY_BUFFER, GUID, kForOnEventAttribute, kListener, kStatusCode, kWebSocket, NOOP } = require_constants();
	var { EventTarget: { addEventListener, removeEventListener } } = require_event_target();
	var { format, parse } = require_extension();
	var { toBuffer } = require_buffer_util();
	var kAborted = Symbol("kAborted");
	var protocolVersions = [8, 13];
	var readyStates = [
		"CONNECTING",
		"OPEN",
		"CLOSING",
		"CLOSED"
	];
	var subprotocolRegex = /^[!#$%&'*+\-.0-9A-Z^_`|a-z~]+$/;
	/**
	* Class representing a WebSocket.
	*
	* @extends EventEmitter
	*/
	var WebSocket = class WebSocket extends EventEmitter {
		/**
		* Create a new `WebSocket`.
		*
		* @param {(String|URL)} address The URL to which to connect
		* @param {(String|String[])} [protocols] The subprotocols
		* @param {Object} [options] Connection options
		*/
		constructor(address, protocols, options) {
			super();
			this._binaryType = BINARY_TYPES[0];
			this._closeCode = 1006;
			this._closeFrameReceived = false;
			this._closeFrameSent = false;
			this._closeMessage = EMPTY_BUFFER;
			this._closeTimer = null;
			this._errorEmitted = false;
			this._extensions = {};
			this._paused = false;
			this._protocol = "";
			this._readyState = WebSocket.CONNECTING;
			this._receiver = null;
			this._sender = null;
			this._socket = null;
			if (address !== null) {
				this._bufferedAmount = 0;
				this._isServer = false;
				this._redirects = 0;
				if (protocols === void 0) {
					if (!options || options.protocols === void 0) protocols = [];
					else if (Array.isArray(options.protocols)) protocols = options.protocols;
					else protocols = [options.protocols];
				} else if (!Array.isArray(protocols)) {
					if (typeof protocols === "object" && protocols !== null) {
						options = protocols;
						if (options.protocols === void 0) protocols = [];
						else if (Array.isArray(options.protocols)) protocols = options.protocols;
						else protocols = [options.protocols];
					} else protocols = [protocols];
				}
				options = initAsClient(this, address, protocols, options);
			} else this._isServer = true;
			if (options.autoPong) {
				this._autoPong = true;
				this._autoPongComplete = () => autoPongComplete(this);
				this._pendingAutoPongs = 0;
				this._maxPendingAutoPongs = options.maxPendingAutoPongs | 0;
			}
			this._closeTimeout = options.closeTimeout;
		}
		/**
		* For historical reasons, the custom "nodebuffer" type is used by the default
		* instead of "blob".
		*
		* @type {String}
		*/
		get binaryType() {
			return this._binaryType;
		}
		set binaryType(type) {
			if (!BINARY_TYPES.includes(type)) return;
			this._binaryType = type;
			if (this._receiver) this._receiver._binaryType = type;
		}
		/**
		* @type {Number}
		*/
		get bufferedAmount() {
			if (!this._socket) return this._bufferedAmount;
			return this._socket._writableState.length + this._sender._bufferedBytes;
		}
		/**
		* @type {String}
		*/
		get extensions() {
			return Object.keys(this._extensions).join();
		}
		/**
		* @type {Boolean}
		*/
		get isPaused() {
			return this._paused;
		}
		/**
		* @type {Function}
		*/
		/* istanbul ignore next */
		get onclose() {
			return null;
		}
		/**
		* @type {Function}
		*/
		/* istanbul ignore next */
		get onerror() {
			return null;
		}
		/**
		* @type {Function}
		*/
		/* istanbul ignore next */
		get onopen() {
			return null;
		}
		/**
		* @type {Function}
		*/
		/* istanbul ignore next */
		get onmessage() {
			return null;
		}
		/**
		* @type {String}
		*/
		get protocol() {
			return this._protocol;
		}
		/**
		* @type {Number}
		*/
		get readyState() {
			return this._readyState;
		}
		/**
		* @type {String}
		*/
		get url() {
			return this._url;
		}
		/**
		* Set up the socket and the internal resources.
		*
		* @param {Duplex} socket The network socket between the server and client
		* @param {Buffer} head The first packet of the upgraded stream
		* @param {Object} options Options object
		* @param {Boolean} [options.allowSynchronousEvents=false] Specifies whether
		*     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
		*     multiple times in the same tick
		* @param {Function} [options.generateMask] The function used to generate the
		*     masking key
		* @param {Number} [options.maxBufferedChunks=0] The maximum number of
		*     buffered data chunks
		* @param {Number} [options.maxFragments=0] The maximum number of message
		*     fragments
		* @param {Number} [options.maxPayload=0] The maximum allowed message size
		* @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
		*     not to skip UTF-8 validation for text and close messages
		* @private
		*/
		setSocket(socket, head, options) {
			const receiver = new Receiver({
				allowSynchronousEvents: options.allowSynchronousEvents,
				binaryType: this.binaryType,
				extensions: this._extensions,
				isServer: this._isServer,
				maxBufferedChunks: options.maxBufferedChunks,
				maxFragments: options.maxFragments,
				maxPayload: options.maxPayload,
				skipUTF8Validation: options.skipUTF8Validation
			});
			const sender = new Sender(socket, this._extensions, options.generateMask);
			this._receiver = receiver;
			this._sender = sender;
			this._socket = socket;
			receiver[kWebSocket] = this;
			sender[kWebSocket] = this;
			socket[kWebSocket] = this;
			receiver.on("conclude", receiverOnConclude);
			receiver.on("drain", receiverOnDrain);
			receiver.on("error", receiverOnError);
			receiver.on("message", receiverOnMessage);
			receiver.on("ping", receiverOnPing);
			receiver.on("pong", receiverOnPong);
			sender.onerror = senderOnError;
			if (socket.setTimeout) socket.setTimeout(0);
			if (socket.setNoDelay) socket.setNoDelay();
			if (head.length > 0) socket.unshift(head);
			socket.on("close", socketOnClose);
			socket.on("data", socketOnData);
			socket.on("end", socketOnEnd);
			socket.on("error", socketOnError);
			this._readyState = WebSocket.OPEN;
			this.emit("open");
		}
		/**
		* Emit the `'close'` event.
		*
		* @private
		*/
		emitClose() {
			if (!this._socket) {
				this._readyState = WebSocket.CLOSED;
				this.emit("close", this._closeCode, this._closeMessage);
				return;
			}
			if (this._extensions[PerMessageDeflate.extensionName]) this._extensions[PerMessageDeflate.extensionName].cleanup();
			this._receiver.removeAllListeners();
			this._readyState = WebSocket.CLOSED;
			this.emit("close", this._closeCode, this._closeMessage);
		}
		/**
		* Start a closing handshake.
		*
		*          +----------+   +-----------+   +----------+
		*     - - -|ws.close()|-->|close frame|-->|ws.close()|- - -
		*    |     +----------+   +-----------+   +----------+     |
		*          +----------+   +-----------+         |
		* CLOSING  |ws.close()|<--|close frame|<--+-----+       CLOSING
		*          +----------+   +-----------+   |
		*    |           |                        |   +---+        |
		*                +------------------------+-->|fin| - - - -
		*    |         +---+                      |   +---+
		*     - - - - -|fin|<---------------------+
		*              +---+
		*
		* @param {Number} [code] Status code explaining why the connection is closing
		* @param {(String|Buffer)} [data] The reason why the connection is
		*     closing
		* @public
		*/
		close(code, data) {
			if (this.readyState === WebSocket.CLOSED) return;
			if (this.readyState === WebSocket.CONNECTING) {
				abortHandshake(this, this._req, "WebSocket was closed before the connection was established");
				return;
			}
			if (this.readyState === WebSocket.CLOSING) {
				if (this._closeFrameSent && (this._closeFrameReceived || this._receiver._writableState.errorEmitted)) this._socket.end();
				return;
			}
			this._sender.close(code, data, !this._isServer, (err) => {
				if (err) return;
				this._closeFrameSent = true;
				if (this._closeFrameReceived || this._receiver._writableState.errorEmitted) this._socket.end();
			});
			this._readyState = WebSocket.CLOSING;
			setCloseTimer(this);
		}
		/**
		* Pause the socket.
		*
		* @public
		*/
		pause() {
			if (this.readyState === WebSocket.CONNECTING || this.readyState === WebSocket.CLOSED) return;
			this._paused = true;
			this._socket.pause();
		}
		/**
		* Send a ping.
		*
		* @param {*} [data] The data to send
		* @param {Boolean} [mask] Indicates whether or not to mask `data`
		* @param {Function} [cb] Callback which is executed when the ping is sent
		* @public
		*/
		ping(data, mask, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof data === "function") {
				cb = data;
				data = mask = void 0;
			} else if (typeof mask === "function") {
				cb = mask;
				mask = void 0;
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			if (mask === void 0) mask = !this._isServer;
			this._sender.ping(data || EMPTY_BUFFER, mask, cb);
		}
		/**
		* Send a pong.
		*
		* @param {*} [data] The data to send
		* @param {Boolean} [mask] Indicates whether or not to mask `data`
		* @param {Function} [cb] Callback which is executed when the pong is sent
		* @public
		*/
		pong(data, mask, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof data === "function") {
				cb = data;
				data = mask = void 0;
			} else if (typeof mask === "function") {
				cb = mask;
				mask = void 0;
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			if (mask === void 0) mask = !this._isServer;
			this._sender.pong(data || EMPTY_BUFFER, mask, cb);
		}
		/**
		* Resume the socket.
		*
		* @public
		*/
		resume() {
			if (this.readyState === WebSocket.CONNECTING || this.readyState === WebSocket.CLOSED) return;
			this._paused = false;
			if (!this._receiver._writableState.needDrain) this._socket.resume();
		}
		/**
		* Send a data message.
		*
		* @param {*} data The message to send
		* @param {Object} [options] Options object
		* @param {Boolean} [options.binary] Specifies whether `data` is binary or
		*     text
		* @param {Boolean} [options.compress] Specifies whether or not to compress
		*     `data`
		* @param {Boolean} [options.fin=true] Specifies whether the fragment is the
		*     last one
		* @param {Boolean} [options.mask] Specifies whether or not to mask `data`
		* @param {Function} [cb] Callback which is executed when data is written out
		* @public
		*/
		send(data, options, cb) {
			if (this.readyState === WebSocket.CONNECTING) throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
			if (typeof options === "function") {
				cb = options;
				options = {};
			}
			if (typeof data === "number") data = data.toString();
			if (this.readyState !== WebSocket.OPEN) {
				sendAfterClose(this, data, cb);
				return;
			}
			const opts = {
				binary: typeof data !== "string",
				mask: !this._isServer,
				compress: true,
				fin: true,
				...options
			};
			if (!this._extensions[PerMessageDeflate.extensionName]) opts.compress = false;
			this._sender.send(data || EMPTY_BUFFER, opts, cb);
		}
		/**
		* Forcibly close the connection.
		*
		* @public
		*/
		terminate() {
			if (this.readyState === WebSocket.CLOSED) return;
			if (this.readyState === WebSocket.CONNECTING) {
				abortHandshake(this, this._req, "WebSocket was closed before the connection was established");
				return;
			}
			if (this._socket) {
				this._readyState = WebSocket.CLOSING;
				this._socket.destroy();
			}
		}
	};
	/**
	* @constant {Number} CONNECTING
	* @memberof WebSocket
	*/
	Object.defineProperty(WebSocket, "CONNECTING", {
		enumerable: true,
		value: readyStates.indexOf("CONNECTING")
	});
	/**
	* @constant {Number} CONNECTING
	* @memberof WebSocket.prototype
	*/
	Object.defineProperty(WebSocket.prototype, "CONNECTING", {
		enumerable: true,
		value: readyStates.indexOf("CONNECTING")
	});
	/**
	* @constant {Number} OPEN
	* @memberof WebSocket
	*/
	Object.defineProperty(WebSocket, "OPEN", {
		enumerable: true,
		value: readyStates.indexOf("OPEN")
	});
	/**
	* @constant {Number} OPEN
	* @memberof WebSocket.prototype
	*/
	Object.defineProperty(WebSocket.prototype, "OPEN", {
		enumerable: true,
		value: readyStates.indexOf("OPEN")
	});
	/**
	* @constant {Number} CLOSING
	* @memberof WebSocket
	*/
	Object.defineProperty(WebSocket, "CLOSING", {
		enumerable: true,
		value: readyStates.indexOf("CLOSING")
	});
	/**
	* @constant {Number} CLOSING
	* @memberof WebSocket.prototype
	*/
	Object.defineProperty(WebSocket.prototype, "CLOSING", {
		enumerable: true,
		value: readyStates.indexOf("CLOSING")
	});
	/**
	* @constant {Number} CLOSED
	* @memberof WebSocket
	*/
	Object.defineProperty(WebSocket, "CLOSED", {
		enumerable: true,
		value: readyStates.indexOf("CLOSED")
	});
	/**
	* @constant {Number} CLOSED
	* @memberof WebSocket.prototype
	*/
	Object.defineProperty(WebSocket.prototype, "CLOSED", {
		enumerable: true,
		value: readyStates.indexOf("CLOSED")
	});
	[
		"binaryType",
		"bufferedAmount",
		"extensions",
		"isPaused",
		"protocol",
		"readyState",
		"url"
	].forEach((property) => {
		Object.defineProperty(WebSocket.prototype, property, { enumerable: true });
	});
	[
		"open",
		"error",
		"close",
		"message"
	].forEach((method) => {
		Object.defineProperty(WebSocket.prototype, `on${method}`, {
			enumerable: true,
			get() {
				for (const listener of this.listeners(method)) if (listener[kForOnEventAttribute]) return listener[kListener];
				return null;
			},
			set(handler) {
				for (const listener of this.listeners(method)) if (listener[kForOnEventAttribute]) {
					this.removeListener(method, listener);
					break;
				}
				if (typeof handler !== "function") return;
				this.addEventListener(method, handler, { [kForOnEventAttribute]: true });
			}
		});
	});
	WebSocket.prototype.addEventListener = addEventListener;
	WebSocket.prototype.removeEventListener = removeEventListener;
	module.exports = WebSocket;
	/**
	* Initialize a WebSocket client.
	*
	* @param {WebSocket} websocket The client to initialize
	* @param {(String|URL)} address The URL to which to connect
	* @param {Array} protocols The subprotocols
	* @param {Object} [options] Connection options
	* @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether any
	*     of the `'message'`, `'ping'`, and `'pong'` events can be emitted multiple
	*     times in the same tick
	* @param {Boolean} [options.autoPong=true] Specifies whether or not to
	*     automatically send a pong in response to a ping
	* @param {Number} [options.closeTimeout=30000] Duration in milliseconds to wait
	*     for the closing handshake to finish after `websocket.close()` is called
	* @param {Function} [options.finishRequest] A function which can be used to
	*     customize the headers of each http request before it is sent
	* @param {Boolean} [options.followRedirects=false] Whether or not to follow
	*     redirects
	* @param {Function} [options.generateMask] The function used to generate the
	*     masking key
	* @param {Number} [options.handshakeTimeout] Timeout in milliseconds for the
	*     handshake request
	* @param {Number} [options.maxBufferedChunks=262144] The maximum number of
	*     buffered data chunks
	* @param {Number} [options.maxFragments=16384] The maximum number of message
	*     fragments
	* @param {Number} [options.maxPayload=104857600] The maximum allowed message
	*     size
	* @param {Number} [options.maxPendingAutoPongs=60] The maximum number of
	*     pending automatic pongs
	* @param {Number} [options.maxRedirects=10] The maximum number of redirects
	*     allowed
	* @param {String} [options.origin] Value of the `Origin` or
	*     `Sec-WebSocket-Origin` header
	* @param {(Boolean|Object)} [options.perMessageDeflate=true] Enable/disable
	*     permessage-deflate
	* @param {Number} [options.protocolVersion=13] Value of the
	*     `Sec-WebSocket-Version` header
	* @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
	*     not to skip UTF-8 validation for text and close messages
	* @return {Object} The resolved options object used for initialization
	* @private
	*/
	function initAsClient(websocket, address, protocols, options) {
		const opts = {
			allowSynchronousEvents: true,
			autoPong: true,
			closeTimeout: CLOSE_TIMEOUT,
			protocolVersion: protocolVersions[1],
			maxBufferedChunks: 262144,
			maxFragments: 16384,
			maxPayload: 0x6400000,
			maxPendingAutoPongs: 60,
			skipUTF8Validation: false,
			perMessageDeflate: true,
			followRedirects: false,
			maxRedirects: 10,
			...options,
			socketPath: void 0,
			hostname: void 0,
			protocol: void 0,
			protocols: void 0,
			timeout: void 0,
			method: "GET",
			host: void 0,
			path: void 0,
			port: void 0
		};
		if (!protocolVersions.includes(opts.protocolVersion)) throw new RangeError(`Unsupported protocol version: ${opts.protocolVersion} (supported versions: ${protocolVersions.join(", ")})`);
		let parsedUrl;
		if (address instanceof URL) parsedUrl = address;
		else try {
			parsedUrl = new URL(address);
		} catch {
			throw new SyntaxError(`Invalid URL: ${address}`);
		}
		if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
			parsedUrl = new URL(parsedUrl);
			parsedUrl.protocol = parsedUrl.protocol === "http:" ? "ws:" : "wss:";
		}
		websocket._url = parsedUrl.href;
		const isSecure = parsedUrl.protocol === "wss:";
		const isIpcUrl = parsedUrl.protocol === "ws+unix:";
		let invalidUrlMessage;
		if (parsedUrl.protocol !== "ws:" && !isSecure && !isIpcUrl) invalidUrlMessage = "The URL's protocol must be one of \"ws:\", \"wss:\", \"http:\", \"https:\", or \"ws+unix:\"";
		else if (isIpcUrl && !parsedUrl.pathname) invalidUrlMessage = "The URL's pathname is empty";
		else if (parsedUrl.hash) invalidUrlMessage = "The URL contains a fragment identifier";
		if (invalidUrlMessage) {
			const err = new SyntaxError(invalidUrlMessage);
			if (websocket._redirects === 0) throw err;
			else {
				emitErrorAndClose(websocket, err);
				return;
			}
		}
		const defaultPort = isSecure ? 443 : 80;
		const key = randomBytes(16).toString("base64");
		const request = isSecure ? https.request : http.request;
		const protocolSet = /* @__PURE__ */ new Set();
		let perMessageDeflate;
		opts.createConnection = opts.createConnection || (isSecure ? tlsConnect : netConnect);
		opts.defaultPort = opts.defaultPort || defaultPort;
		opts.port = parsedUrl.port || defaultPort;
		opts.host = parsedUrl.hostname.startsWith("[") ? parsedUrl.hostname.slice(1, -1) : parsedUrl.hostname;
		opts.headers = {
			...opts.headers,
			"Sec-WebSocket-Version": opts.protocolVersion,
			"Sec-WebSocket-Key": key,
			Connection: "Upgrade",
			Upgrade: "websocket"
		};
		opts.path = parsedUrl.pathname + parsedUrl.search;
		opts.timeout = opts.handshakeTimeout;
		if (opts.perMessageDeflate) {
			perMessageDeflate = new PerMessageDeflate({
				...opts.perMessageDeflate,
				isServer: false,
				maxPayload: opts.maxPayload
			});
			opts.headers["Sec-WebSocket-Extensions"] = format({ [PerMessageDeflate.extensionName]: perMessageDeflate.offer() });
		}
		if (protocols.length) {
			for (const protocol of protocols) {
				if (typeof protocol !== "string" || !subprotocolRegex.test(protocol) || protocolSet.has(protocol)) throw new SyntaxError("An invalid or duplicated subprotocol was specified");
				protocolSet.add(protocol);
			}
			opts.headers["Sec-WebSocket-Protocol"] = protocols.join(",");
		}
		if (opts.origin) {
			if (opts.protocolVersion < 13) opts.headers["Sec-WebSocket-Origin"] = opts.origin;
			else opts.headers.Origin = opts.origin;
		}
		if (parsedUrl.username || parsedUrl.password) opts.auth = `${querystring.unescape(parsedUrl.username)}:${querystring.unescape(parsedUrl.password)}`;
		if (isIpcUrl) {
			const i = opts.path.indexOf(":");
			if (i === -1) {
				opts.socketPath = opts.path;
				opts.path = "";
			} else {
				opts.socketPath = opts.path.slice(0, i);
				opts.path = opts.path.slice(i + 1);
			}
		}
		let req;
		if (opts.followRedirects) {
			if (websocket._redirects === 0) {
				websocket._originalIpc = isIpcUrl;
				websocket._originalSecure = isSecure;
				websocket._originalHostOrSocketPath = isIpcUrl ? opts.socketPath : parsedUrl.host;
				const headers = options && options.headers;
				options = {
					...options,
					headers: {}
				};
				if (headers) for (const [key, value] of Object.entries(headers)) options.headers[key.toLowerCase()] = value;
			} else if (websocket.listenerCount("redirect") === 0) {
				const isSameHost = isIpcUrl ? websocket._originalIpc ? opts.socketPath === websocket._originalHostOrSocketPath : false : websocket._originalIpc ? false : parsedUrl.host === websocket._originalHostOrSocketPath;
				if (!isSameHost || websocket._originalSecure && !isSecure) {
					delete opts.headers.authorization;
					delete opts.headers.cookie;
					if (!isSameHost) delete opts.headers.host;
					opts.auth = void 0;
				}
			}
			if (opts.auth && !options.headers.authorization) options.headers.authorization = "Basic " + Buffer.from(opts.auth).toString("base64");
			try {
				req = websocket._req = request(opts);
			} catch (err) {
				if (websocket._redirects === 0) throw err;
				emitErrorAndClose(websocket, err);
				return;
			}
			if (websocket._redirects) websocket.emit("redirect", websocket.url, req);
		} else req = websocket._req = request(opts);
		if (opts.timeout) req.on("timeout", () => {
			abortHandshake(websocket, req, "Opening handshake has timed out");
		});
		req.on("error", (err) => {
			if (req === null || req[kAborted]) return;
			req = websocket._req = null;
			emitErrorAndClose(websocket, err);
		});
		req.on("information", (info) => {
			if (req[kAborted]) return;
			abortHandshake(websocket, req, `Unexpected server response: ${info.statusCode}`);
		});
		req.on("response", (res) => {
			if (req[kAborted]) return;
			const location = res.headers.location;
			const statusCode = res.statusCode;
			if (location && opts.followRedirects && statusCode >= 300 && statusCode < 400) {
				if (++websocket._redirects > opts.maxRedirects) {
					abortHandshake(websocket, req, "Maximum redirects exceeded");
					return;
				}
				req.abort();
				let addr;
				try {
					addr = new URL(location, address);
				} catch (e) {
					emitErrorAndClose(websocket, /* @__PURE__ */ new SyntaxError(`Invalid URL: ${location}`));
					return;
				}
				initAsClient(websocket, addr, protocols, options);
			} else if (!websocket.emit("unexpected-response", req, res)) abortHandshake(websocket, req, `Unexpected server response: ${res.statusCode}`);
		});
		req.on("upgrade", (res, socket, head) => {
			if (req[kAborted]) return;
			websocket.emit("upgrade", res);
			if (websocket.readyState !== WebSocket.CONNECTING) return;
			req = websocket._req = null;
			const upgrade = res.headers.upgrade;
			if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
				abortHandshake(websocket, socket, "Invalid Upgrade header");
				return;
			}
			const digest = createHash("sha1").update(key + GUID).digest("base64");
			if (res.headers["sec-websocket-accept"] !== digest) {
				abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Accept header");
				return;
			}
			const serverProt = res.headers["sec-websocket-protocol"];
			let protError;
			if (serverProt !== void 0) {
				if (!protocolSet.size) protError = "Server sent a subprotocol but none was requested";
				else if (!protocolSet.has(serverProt)) protError = "Server sent an invalid subprotocol";
			} else if (protocolSet.size) protError = "Server sent no subprotocol";
			if (protError) {
				abortHandshake(websocket, socket, protError);
				return;
			}
			if (serverProt) websocket._protocol = serverProt;
			const secWebSocketExtensions = res.headers["sec-websocket-extensions"];
			if (secWebSocketExtensions !== void 0) {
				if (!perMessageDeflate) {
					abortHandshake(websocket, socket, "Server sent a Sec-WebSocket-Extensions header but no extension was requested");
					return;
				}
				let extensions;
				try {
					extensions = parse(secWebSocketExtensions);
				} catch (err) {
					abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Extensions header");
					return;
				}
				const extensionNames = Object.keys(extensions);
				if (extensionNames.length !== 1 || extensionNames[0] !== PerMessageDeflate.extensionName) {
					abortHandshake(websocket, socket, "Server indicated an extension that was not requested");
					return;
				}
				try {
					perMessageDeflate.accept(extensions[PerMessageDeflate.extensionName]);
				} catch (err) {
					abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Extensions header");
					return;
				}
				websocket._extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
			}
			websocket.setSocket(socket, head, {
				allowSynchronousEvents: opts.allowSynchronousEvents,
				generateMask: opts.generateMask,
				maxBufferedChunks: opts.maxBufferedChunks,
				maxFragments: opts.maxFragments,
				maxPayload: opts.maxPayload,
				skipUTF8Validation: opts.skipUTF8Validation
			});
		});
		if (opts.finishRequest) opts.finishRequest(req, websocket);
		else req.end();
		return opts;
	}
	/**
	* Emit the `'error'` and `'close'` events.
	*
	* @param {WebSocket} websocket The WebSocket instance
	* @param {Error} err The error to emit
	* @private
	*/
	function emitErrorAndClose(websocket, err) {
		websocket._readyState = WebSocket.CLOSING;
		websocket._errorEmitted = true;
		websocket.emit("error", err);
		websocket.emitClose();
	}
	/**
	* Create a `net.Socket` and initiate a connection.
	*
	* @param {Object} options Connection options
	* @return {net.Socket} The newly created socket used to start the connection
	* @private
	*/
	function netConnect(options) {
		options.path = options.socketPath;
		return net.connect(options);
	}
	/**
	* Create a `tls.TLSSocket` and initiate a connection.
	*
	* @param {Object} options Connection options
	* @return {tls.TLSSocket} The newly created socket used to start the connection
	* @private
	*/
	function tlsConnect(options) {
		options.path = void 0;
		if (!options.servername && options.servername !== "") options.servername = net.isIP(options.host) ? "" : options.host;
		return tls.connect(options);
	}
	/**
	* Abort the handshake and emit an error.
	*
	* @param {WebSocket} websocket The WebSocket instance
	* @param {(http.ClientRequest|net.Socket|tls.Socket)} stream The request to
	*     abort or the socket to destroy
	* @param {String} message The error message
	* @private
	*/
	function abortHandshake(websocket, stream, message) {
		websocket._readyState = WebSocket.CLOSING;
		const err = new Error(message);
		Error.captureStackTrace(err, abortHandshake);
		if (stream.setHeader) {
			stream[kAborted] = true;
			stream.abort();
			if (stream.socket && !stream.socket.destroyed) stream.socket.destroy();
			process.nextTick(emitErrorAndClose, websocket, err);
		} else {
			stream.destroy(err);
			stream.once("error", websocket.emit.bind(websocket, "error"));
			stream.once("close", websocket.emitClose.bind(websocket));
		}
	}
	/**
	* Handle cases where the `ping()`, `pong()`, or `send()` methods are called
	* when the `readyState` attribute is `CLOSING` or `CLOSED`.
	*
	* @param {WebSocket} websocket The WebSocket instance
	* @param {*} [data] The data to send
	* @param {Function} [cb] Callback
	* @private
	*/
	function sendAfterClose(websocket, data, cb) {
		if (data) {
			const length = isBlob(data) ? data.size : toBuffer(data).length;
			if (websocket._socket) websocket._sender._bufferedBytes += length;
			else websocket._bufferedAmount += length;
		}
		if (cb) {
			const err = /* @__PURE__ */ new Error(`WebSocket is not open: readyState ${websocket.readyState} (${readyStates[websocket.readyState]})`);
			process.nextTick(cb, err);
		}
	}
	/**
	* The listener of the `Receiver` `'conclude'` event.
	*
	* @param {Number} code The status code
	* @param {Buffer} reason The reason for closing
	* @private
	*/
	function receiverOnConclude(code, reason) {
		const websocket = this[kWebSocket];
		websocket._closeFrameReceived = true;
		websocket._closeCode = code;
		if (reason.length === 0) websocket._closeMessage = EMPTY_BUFFER;
		else {
			websocket._closeMessage = Buffer.allocUnsafeSlow(reason.length);
			websocket._closeMessage.set(reason);
		}
		if (websocket._socket[kWebSocket] === void 0) return;
		websocket._socket.removeListener("data", socketOnData);
		process.nextTick(resume, websocket._socket);
		if (code === 1005) websocket.close();
		else websocket.close(code, reason);
	}
	/**
	* The listener of the `Receiver` `'drain'` event.
	*
	* @private
	*/
	function receiverOnDrain() {
		const websocket = this[kWebSocket];
		if (!websocket.isPaused) websocket._socket.resume();
	}
	/**
	* The listener of the `Receiver` `'error'` event.
	*
	* @param {(RangeError|Error)} err The emitted error
	* @private
	*/
	function receiverOnError(err) {
		const websocket = this[kWebSocket];
		if (websocket._socket[kWebSocket] !== void 0) {
			websocket._socket.removeListener("data", socketOnData);
			process.nextTick(resume, websocket._socket);
			websocket.close(err[kStatusCode]);
		}
		if (!websocket._errorEmitted) {
			websocket._errorEmitted = true;
			websocket.emit("error", err);
		}
	}
	/**
	* The listener of the `Receiver` `'finish'` event.
	*
	* @private
	*/
	function receiverOnFinish() {
		this[kWebSocket].emitClose();
	}
	/**
	* The listener of the `Receiver` `'message'` event.
	*
	* @param {Buffer|ArrayBuffer|Buffer[])} data The message
	* @param {Boolean} isBinary Specifies whether the message is binary or not
	* @private
	*/
	function receiverOnMessage(data, isBinary) {
		this[kWebSocket].emit("message", data, isBinary);
	}
	/**
	* The listener of the `Receiver` `'ping'` event.
	*
	* @param {Buffer} data The data included in the ping frame
	* @private
	*/
	function receiverOnPing(data) {
		const websocket = this[kWebSocket];
		if (websocket._autoPong && websocket.readyState === WebSocket.OPEN) {
			if (websocket._maxPendingAutoPongs > 0 && websocket._pendingAutoPongs >= websocket._maxPendingAutoPongs) websocket.terminate();
			else {
				websocket._pendingAutoPongs++;
				websocket.pong(data, !this._isServer, websocket._autoPongComplete);
			}
		}
		websocket.emit("ping", data);
	}
	/**
	* The callback for automatic pong responses.
	*
	* @param {WebSocket} websocket The WebSocket instance
	* @private
	*/
	function autoPongComplete(websocket) {
		websocket._pendingAutoPongs--;
	}
	/**
	* The listener of the `Receiver` `'pong'` event.
	*
	* @param {Buffer} data The data included in the pong frame
	* @private
	*/
	function receiverOnPong(data) {
		this[kWebSocket].emit("pong", data);
	}
	/**
	* Resume a readable stream
	*
	* @param {Readable} stream The readable stream
	* @private
	*/
	function resume(stream) {
		stream.resume();
	}
	/**
	* The `Sender` error event handler.
	*
	* @param {Error} err The error
	* @private
	*/
	function senderOnError(err) {
		const websocket = this[kWebSocket];
		if (websocket.readyState === WebSocket.CLOSED) return;
		if (websocket.readyState === WebSocket.OPEN) {
			websocket._readyState = WebSocket.CLOSING;
			setCloseTimer(websocket);
		}
		this._socket.end();
		if (!websocket._errorEmitted) {
			websocket._errorEmitted = true;
			websocket.emit("error", err);
		}
	}
	/**
	* Set a timer to destroy the underlying raw socket of a WebSocket.
	*
	* @param {WebSocket} websocket The WebSocket instance
	* @private
	*/
	function setCloseTimer(websocket) {
		websocket._closeTimer = setTimeout(websocket._socket.destroy.bind(websocket._socket), websocket._closeTimeout);
	}
	/**
	* The listener of the socket `'close'` event.
	*
	* @private
	*/
	function socketOnClose() {
		const websocket = this[kWebSocket];
		this.removeListener("close", socketOnClose);
		this.removeListener("data", socketOnData);
		this.removeListener("end", socketOnEnd);
		websocket._readyState = WebSocket.CLOSING;
		if (!this._readableState.endEmitted && !websocket._closeFrameReceived && !websocket._receiver._writableState.errorEmitted && this._readableState.length !== 0) {
			const chunk = this.read(this._readableState.length);
			websocket._receiver.write(chunk);
		}
		websocket._receiver.end();
		this[kWebSocket] = void 0;
		clearTimeout(websocket._closeTimer);
		if (websocket._receiver._writableState.finished || websocket._receiver._writableState.errorEmitted) websocket.emitClose();
		else {
			websocket._receiver.on("error", receiverOnFinish);
			websocket._receiver.on("finish", receiverOnFinish);
		}
	}
	/**
	* The listener of the socket `'data'` event.
	*
	* @param {Buffer} chunk A chunk of data
	* @private
	*/
	function socketOnData(chunk) {
		if (!this[kWebSocket]._receiver.write(chunk)) this.pause();
	}
	/**
	* The listener of the socket `'end'` event.
	*
	* @private
	*/
	function socketOnEnd() {
		const websocket = this[kWebSocket];
		websocket._readyState = WebSocket.CLOSING;
		websocket._receiver.end();
		this.end();
	}
	/**
	* The listener of the socket `'error'` event.
	*
	* @private
	*/
	function socketOnError() {
		const websocket = this[kWebSocket];
		this.removeListener("error", socketOnError);
		this.on("error", NOOP);
		if (websocket) {
			websocket._readyState = WebSocket.CLOSING;
			this.destroy();
		}
	}
}));
// node_modules/ws/lib/stream.js
var require_stream = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	require_websocket();
	var { Duplex } = __require("stream");
	/**
	* Emits the `'close'` event on a stream.
	*
	* @param {Duplex} stream The stream.
	* @private
	*/
	function emitClose(stream) {
		stream.emit("close");
	}
	/**
	* The listener of the `'end'` event.
	*
	* @private
	*/
	function duplexOnEnd() {
		if (!this.destroyed && this._writableState.finished) this.destroy();
	}
	/**
	* The listener of the `'error'` event.
	*
	* @param {Error} err The error
	* @private
	*/
	function duplexOnError(err) {
		this.removeListener("error", duplexOnError);
		this.destroy();
		if (this.listenerCount("error") === 0) this.emit("error", err);
	}
	/**
	* Wraps a `WebSocket` in a duplex stream.
	*
	* @param {WebSocket} ws The `WebSocket` to wrap
	* @param {Object} [options] The options for the `Duplex` constructor
	* @return {Duplex} The duplex stream
	* @public
	*/
	function createWebSocketStream(ws, options) {
		let terminateOnDestroy = true;
		const duplex = new Duplex({
			...options,
			autoDestroy: false,
			emitClose: false,
			objectMode: false,
			writableObjectMode: false
		});
		ws.on("message", function message(msg, isBinary) {
			const data = !isBinary && duplex._readableState.objectMode ? msg.toString() : msg;
			if (!duplex.push(data)) ws.pause();
		});
		ws.once("error", function error(err) {
			if (duplex.destroyed) return;
			terminateOnDestroy = false;
			duplex.destroy(err);
		});
		ws.once("close", function close() {
			if (duplex.destroyed) return;
			duplex.push(null);
		});
		duplex._destroy = function(err, callback) {
			if (ws.readyState === ws.CLOSED) {
				callback(err);
				process.nextTick(emitClose, duplex);
				return;
			}
			let called = false;
			ws.once("error", function error(err) {
				called = true;
				callback(err);
			});
			ws.once("close", function close() {
				if (!called) callback(err);
				process.nextTick(emitClose, duplex);
			});
			if (terminateOnDestroy) ws.terminate();
		};
		duplex._final = function(callback) {
			if (ws.readyState === ws.CONNECTING) {
				ws.once("open", function open() {
					duplex._final(callback);
				});
				return;
			}
			if (ws._socket === null) return;
			if (ws._socket._writableState.finished) {
				callback();
				if (duplex._readableState.endEmitted) duplex.destroy();
			} else {
				ws._socket.once("finish", function finish() {
					callback();
				});
				ws.close();
			}
		};
		duplex._read = function() {
			if (ws.isPaused) ws.resume();
		};
		duplex._write = function(chunk, encoding, callback) {
			if (ws.readyState === ws.CONNECTING) {
				ws.once("open", function open() {
					duplex._write(chunk, encoding, callback);
				});
				return;
			}
			ws.send(chunk, callback);
		};
		duplex.on("end", duplexOnEnd);
		duplex.on("error", duplexOnError);
		return duplex;
	}
	module.exports = createWebSocketStream;
}));
// node_modules/ws/lib/subprotocol.js
var require_subprotocol = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var { tokenChars } = require_validation();
	/**
	* Parses the `Sec-WebSocket-Protocol` header into a set of subprotocol names.
	*
	* @param {String} header The field value of the header
	* @return {Set} The subprotocol names
	* @public
	*/
	function parse(header) {
		const protocols = /* @__PURE__ */ new Set();
		let start = -1;
		let end = -1;
		let i = 0;
		for (; i < header.length; i++) {
			const code = header.charCodeAt(i);
			if (end === -1 && tokenChars[code] === 1) {
				if (start === -1) start = i;
			} else if (i !== 0 && (code === 32 || code === 9)) {
				if (end === -1 && start !== -1) end = i;
			} else if (code === 44) {
				if (start === -1) throw new SyntaxError(`Unexpected character at index ${i}`);
				if (end === -1) end = i;
				const protocol = header.slice(start, end);
				if (protocols.has(protocol)) throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
				protocols.add(protocol);
				start = end = -1;
			} else throw new SyntaxError(`Unexpected character at index ${i}`);
		}
		if (start === -1 || end !== -1) throw new SyntaxError("Unexpected end of input");
		const protocol = header.slice(start, i);
		if (protocols.has(protocol)) throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
		protocols.add(protocol);
		return protocols;
	}
	module.exports = { parse };
}));
// node_modules/ws/lib/websocket-server.js
var require_websocket_server = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	var EventEmitter = __require("events");
	var http = __require("http");
	var { Duplex } = __require("stream");
	var { createHash } = __require("crypto");
	var extension = require_extension();
	var PerMessageDeflate = require_permessage_deflate();
	var subprotocol = require_subprotocol();
	var WebSocket = require_websocket();
	var { CLOSE_TIMEOUT, GUID, kWebSocket } = require_constants();
	var keyRegex = /^[+/0-9A-Za-z]{22}==$/;
	var RUNNING = 0;
	var CLOSING = 1;
	var CLOSED = 2;
	/**
	* Class representing a WebSocket server.
	*
	* @extends EventEmitter
	*/
	var WebSocketServer = class extends EventEmitter {
		/**
		* Create a `WebSocketServer` instance.
		*
		* @param {Object} options Configuration options
		* @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
		*     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
		*     multiple times in the same tick
		* @param {Boolean} [options.autoPong=true] Specifies whether or not to
		*     automatically send a pong in response to a ping
		* @param {Number} [options.backlog=511] The maximum length of the queue of
		*     pending connections
		* @param {Boolean} [options.clientTracking=true] Specifies whether or not to
		*     track clients
		* @param {Number} [options.closeTimeout=30000] Duration in milliseconds to
		*     wait for the closing handshake to finish after `websocket.close()` is
		*     called
		* @param {Function} [options.handleProtocols] A hook to handle protocols
		* @param {String} [options.host] The hostname where to bind the server
		* @param {Number} [options.maxBufferedChunks=262144] The maximum number of
		*     buffered data chunks
		* @param {Number} [options.maxFragments=16384] The maximum number of message
		*     fragments
		* @param {Number} [options.maxPayload=104857600] The maximum allowed message
		*     size
		* @param {Number} [options.maxPendingAutoPongs=60] The maximum number of
		*     pending automatic pongs
		* @param {Boolean} [options.noServer=false] Enable no server mode
		* @param {String} [options.path] Accept only connections matching this path
		* @param {(Boolean|Object)} [options.perMessageDeflate=false] Enable/disable
		*     permessage-deflate
		* @param {Number} [options.port] The port where to bind the server
		* @param {(http.Server|https.Server)} [options.server] A pre-created HTTP/S
		*     server to use
		* @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
		*     not to skip UTF-8 validation for text and close messages
		* @param {Function} [options.verifyClient] A hook to reject connections
		* @param {Function} [options.WebSocket=WebSocket] Specifies the `WebSocket`
		*     class to use. It must be the `WebSocket` class or class that extends it
		* @param {Function} [callback] A listener for the `listening` event
		*/
		constructor(options, callback) {
			super();
			options = {
				allowSynchronousEvents: true,
				autoPong: true,
				maxBufferedChunks: 262144,
				maxFragments: 16384,
				maxPayload: 0x6400000,
				maxPendingAutoPongs: 60,
				skipUTF8Validation: false,
				perMessageDeflate: false,
				handleProtocols: null,
				clientTracking: true,
				closeTimeout: CLOSE_TIMEOUT,
				verifyClient: null,
				noServer: false,
				backlog: null,
				server: null,
				host: null,
				path: null,
				port: null,
				WebSocket,
				...options
			};
			if (options.port == null && !options.server && !options.noServer || options.port != null && (options.server || options.noServer) || options.server && options.noServer) throw new TypeError("One and only one of the \"port\", \"server\", or \"noServer\" options must be specified");
			if (options.port != null) {
				this._server = http.createServer((req, res) => {
					const body = http.STATUS_CODES[426];
					res.writeHead(426, {
						Connection: "Upgrade",
						"Content-Length": body.length,
						"Content-Type": "text/plain",
						Upgrade: "websocket"
					});
					res.end(body);
				});
				this._server.listen(options.port, options.host, options.backlog, callback);
			} else if (options.server) this._server = options.server;
			if (this._server) {
				const emitConnection = this.emit.bind(this, "connection");
				this._removeListeners = addListeners(this._server, {
					listening: this.emit.bind(this, "listening"),
					error: this.emit.bind(this, "error"),
					upgrade: (req, socket, head) => {
						this.handleUpgrade(req, socket, head, emitConnection);
					}
				});
			}
			if (options.perMessageDeflate === true) options.perMessageDeflate = {};
			if (options.clientTracking) {
				this.clients = /* @__PURE__ */ new Set();
				this._shouldEmitClose = false;
			}
			this.options = options;
			this._state = RUNNING;
		}
		/**
		* Returns the bound address, the address family name, and port of the server
		* as reported by the operating system if listening on an IP socket.
		* If the server is listening on a pipe or UNIX domain socket, the name is
		* returned as a string.
		*
		* @return {(Object|String|null)} The address of the server
		* @public
		*/
		address() {
			if (this.options.noServer) throw new Error("The server is operating in \"noServer\" mode");
			if (!this._server) return null;
			return this._server.address();
		}
		/**
		* Stop the server from accepting new connections and emit the `'close'` event
		* when all existing connections are closed.
		*
		* @param {Function} [cb] A one-time listener for the `'close'` event
		* @public
		*/
		close(cb) {
			if (this._state === CLOSED) {
				if (cb) this.once("close", () => {
					cb(/* @__PURE__ */ new Error("The server is not running"));
				});
				process.nextTick(emitClose, this);
				return;
			}
			if (cb) this.once("close", cb);
			if (this._state === CLOSING) return;
			this._state = CLOSING;
			if (this.options.noServer || this.options.server) {
				if (this._server) {
					this._removeListeners();
					this._removeListeners = this._server = null;
				}
				if (this.clients) {
					if (!this.clients.size) process.nextTick(emitClose, this);
					else this._shouldEmitClose = true;
				} else process.nextTick(emitClose, this);
			} else {
				const server = this._server;
				this._removeListeners();
				this._removeListeners = this._server = null;
				server.close(() => {
					emitClose(this);
				});
			}
		}
		/**
		* See if a given request should be handled by this server instance.
		*
		* @param {http.IncomingMessage} req Request object to inspect
		* @return {Boolean} `true` if the request is valid, else `false`
		* @public
		*/
		shouldHandle(req) {
			if (this.options.path) {
				const index = req.url.indexOf("?");
				if ((index !== -1 ? req.url.slice(0, index) : req.url) !== this.options.path) return false;
			}
			return true;
		}
		/**
		* Handle a HTTP Upgrade request.
		*
		* @param {http.IncomingMessage} req The request object
		* @param {Duplex} socket The network socket between the server and client
		* @param {Buffer} head The first packet of the upgraded stream
		* @param {Function} cb Callback
		* @public
		*/
		handleUpgrade(req, socket, head, cb) {
			socket.on("error", socketOnError);
			const key = req.headers["sec-websocket-key"];
			const upgrade = req.headers.upgrade;
			const version = req.headers["sec-websocket-version"];
			if (req.method !== "GET") {
				abortHandshakeOrEmitwsClientError(this, req, socket, 405, "Invalid HTTP method", { Allow: "GET" });
				return;
			}
			if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid Upgrade header");
				return;
			}
			if (key === void 0 || !keyRegex.test(key)) {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Missing or invalid Sec-WebSocket-Key header");
				return;
			}
			if (version !== "13" && version !== "8") {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Missing or invalid Sec-WebSocket-Version header", { "Sec-WebSocket-Version": "13, 8" });
				return;
			}
			if (!this.shouldHandle(req)) {
				abortHandshake(socket, 400);
				return;
			}
			const secWebSocketProtocol = req.headers["sec-websocket-protocol"];
			let protocols = /* @__PURE__ */ new Set();
			if (secWebSocketProtocol !== void 0) try {
				protocols = subprotocol.parse(secWebSocketProtocol);
			} catch (err) {
				abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid Sec-WebSocket-Protocol header");
				return;
			}
			const secWebSocketExtensions = req.headers["sec-websocket-extensions"];
			const extensions = {};
			if (this.options.perMessageDeflate && secWebSocketExtensions !== void 0) {
				const perMessageDeflate = new PerMessageDeflate({
					...this.options.perMessageDeflate,
					isServer: true,
					maxPayload: this.options.maxPayload
				});
				try {
					const offers = extension.parse(secWebSocketExtensions);
					if (offers[PerMessageDeflate.extensionName]) {
						perMessageDeflate.accept(offers[PerMessageDeflate.extensionName]);
						extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
					}
				} catch (err) {
					abortHandshakeOrEmitwsClientError(this, req, socket, 400, "Invalid or unacceptable Sec-WebSocket-Extensions header");
					return;
				}
			}
			if (this.options.verifyClient) {
				const info = {
					origin: req.headers[`${version === "8" ? "sec-websocket-origin" : "origin"}`],
					secure: !!(req.socket.authorized || req.socket.encrypted),
					req
				};
				if (this.options.verifyClient.length === 2) {
					this.options.verifyClient(info, (verified, code, message, headers) => {
						if (!verified) return abortHandshake(socket, code || 401, message, headers);
						this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
					});
					return;
				}
				if (!this.options.verifyClient(info)) return abortHandshake(socket, 401);
			}
			this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
		}
		/**
		* Upgrade the connection to WebSocket.
		*
		* @param {Object} extensions The accepted extensions
		* @param {String} key The value of the `Sec-WebSocket-Key` header
		* @param {Set} protocols The subprotocols
		* @param {http.IncomingMessage} req The request object
		* @param {Duplex} socket The network socket between the server and client
		* @param {Buffer} head The first packet of the upgraded stream
		* @param {Function} cb Callback
		* @throws {Error} If called more than once with the same socket
		* @private
		*/
		completeUpgrade(extensions, key, protocols, req, socket, head, cb) {
			if (!socket.readable || !socket.writable) return socket.destroy();
			if (socket[kWebSocket]) throw new Error("server.handleUpgrade() was called more than once with the same socket, possibly due to a misconfiguration");
			if (this._state > RUNNING) return abortHandshake(socket, 503);
			const headers = [
				"HTTP/1.1 101 Switching Protocols",
				"Upgrade: websocket",
				"Connection: Upgrade",
				`Sec-WebSocket-Accept: ${createHash("sha1").update(key + GUID).digest("base64")}`
			];
			const ws = new this.options.WebSocket(null, void 0, this.options);
			if (protocols.size) {
				const protocol = this.options.handleProtocols ? this.options.handleProtocols(protocols, req) : protocols.values().next().value;
				if (protocol) {
					headers.push(`Sec-WebSocket-Protocol: ${protocol}`);
					ws._protocol = protocol;
				}
			}
			if (extensions[PerMessageDeflate.extensionName]) {
				const params = extensions[PerMessageDeflate.extensionName].params;
				const value = extension.format({ [PerMessageDeflate.extensionName]: [params] });
				headers.push(`Sec-WebSocket-Extensions: ${value}`);
				ws._extensions = extensions;
			}
			this.emit("headers", headers, req);
			socket.write(headers.concat("\r\n").join("\r\n"));
			socket.removeListener("error", socketOnError);
			ws.setSocket(socket, head, {
				allowSynchronousEvents: this.options.allowSynchronousEvents,
				maxBufferedChunks: this.options.maxBufferedChunks,
				maxFragments: this.options.maxFragments,
				maxPayload: this.options.maxPayload,
				skipUTF8Validation: this.options.skipUTF8Validation
			});
			if (this.clients) {
				this.clients.add(ws);
				ws.on("close", () => {
					this.clients.delete(ws);
					if (this._shouldEmitClose && !this.clients.size) process.nextTick(emitClose, this);
				});
			}
			cb(ws, req);
		}
	};
	module.exports = WebSocketServer;
	/**
	* Add event listeners on an `EventEmitter` using a map of <event, listener>
	* pairs.
	*
	* @param {EventEmitter} server The event emitter
	* @param {Object.<String, Function>} map The listeners to add
	* @return {Function} A function that will remove the added listeners when
	*     called
	* @private
	*/
	function addListeners(server, map) {
		for (const event of Object.keys(map)) server.on(event, map[event]);
		return function removeListeners() {
			for (const event of Object.keys(map)) server.removeListener(event, map[event]);
		};
	}
	/**
	* Emit a `'close'` event on an `EventEmitter`.
	*
	* @param {EventEmitter} server The event emitter
	* @private
	*/
	function emitClose(server) {
		server._state = CLOSED;
		server.emit("close");
	}
	/**
	* Handle socket errors.
	*
	* @private
	*/
	function socketOnError() {
		this.destroy();
	}
	/**
	* Close the connection when preconditions are not fulfilled.
	*
	* @param {Duplex} socket The socket of the upgrade request
	* @param {Number} code The HTTP response status code
	* @param {String} [message] The HTTP response body
	* @param {Object} [headers] Additional HTTP response headers
	* @private
	*/
	function abortHandshake(socket, code, message, headers) {
		message = message || http.STATUS_CODES[code];
		headers = {
			Connection: "close",
			"Content-Type": "text/html",
			"Content-Length": Buffer.byteLength(message),
			...headers
		};
		socket.once("finish", socket.destroy);
		socket.end(`HTTP/1.1 ${code} ${http.STATUS_CODES[code]}\r\n` + Object.keys(headers).map((h) => `${h}: ${headers[h]}`).join("\r\n") + "\r\n\r\n" + message);
	}
	/**
	* Emit a `'wsClientError'` event on a `WebSocketServer` if there is at least
	* one listener for it, otherwise call `abortHandshake()`.
	*
	* @param {WebSocketServer} server The WebSocket server
	* @param {http.IncomingMessage} req The request object
	* @param {Duplex} socket The socket of the upgrade request
	* @param {Number} code The HTTP response status code
	* @param {String} message The HTTP response body
	* @param {Object} [headers] The HTTP response headers
	* @private
	*/
	function abortHandshakeOrEmitwsClientError(server, req, socket, code, message, headers) {
		if (server.listenerCount("wsClientError")) {
			const err = new Error(message);
			Error.captureStackTrace(err, abortHandshakeOrEmitwsClientError);
			server.emit("wsClientError", err, socket, req);
		} else abortHandshake(socket, code, message, headers);
	}
}));
require_stream();
require_extension();
require_permessage_deflate();
require_receiver();
require_sender();
require_subprotocol();
require_websocket();
var import_websocket_server = /* @__PURE__ */ __toESM(require_websocket_server(), 1);
// src/sim/numbers.ts
var FIELD = {
	/** 들판의 반지름: 지름 120cm. 바꾸면 ORB의 many와 every도 넓이만큼 */
	r: .6,
	/** 머리는 가장자리에서 이만큼 안쪽까지. 부딪혀 끝나지 않고 가장자리를 따라 미끄러진다 */
	lip: .016
};
var RUN = {
	speed: .1,
	/** 빨리 달리기: 몇 배. 꼬리는 줄지 않고 게이지를 쓴다 (BOOST) */
	dash: 1.85,
	/** 1초에 몸을 돌리는 각도(라디안): 짧을 때와 아주 길 때 */
	turn: 4.4,
	heavy: 3.1,
	/** 빛점이 이만큼 가까우면 가던 쪽으로 */
	near: .012
};
/** 빨리 달리기의 게이지 (초): 가득이면 이만큼 달리고, 비었다가 가득 차는 데 이만큼, 이만큼은 있어야 시작한다.
*  loose = 친구 방에서 그 사람의 기기와 방의 셈이 이만큼은 달라도 봐준다 */
var BOOST = {
	full: 3,
	refill: 6,
	start: .3,
	loose: .3
};
var BODY = {
	/** 처음 꼬리 길이와 가장 긴 길이 */
	start: .16,
	most: 3.2,
	/** 꼬리의 굵기(반지름): 짧을 때, 아주 길 때 */
	thin: .0094,
	thick: .0155,
	/** 머리의 반지름 */
	head: .0165,
	/** 머리 가운데에서 몸 가운데까지, 꼬리가 시작하는 데까지 (머리 크기 1일 때) */
	torso: .019,
	rump: .029,
	/** 부딪힘은 보이는 것보다 조금 너그럽게 */
	kindHead: .62,
	kindTail: .86,
	/** 사람의 머리는 더 너그럽게 */
	kindMe: .45,
	/** 처음 나왔을 때 이만큼은 부딪혀도 괜찮다: 컴퓨터 동물, 사람 */
	grace: 1.5,
	easy: 4,
	/** 사람은 그 시간이 끝날 때 남의 몸 위에 있으면 빠져나올 때까지 더, 길어도 이만큼 */
	over: 3
};
var ORB = {
	/** 들판에 늘 깔려 있는 수, 하나가 새로 나는 데 걸리는 시간 */
	many: 171,
	every: .049,
	/** 하나 먹으면 늘어나는 꼬리 길이: 작은 것, 흩어진 꼬리에서 나온 큰 것 */
	small: .005,
	big: .013,
	/** 이만큼 가까우면 입으로 끌려온다 */
	pull: .034,
	pullSpeed: .3,
	eat: .012,
	/** 흩어진 꼬리의 이만큼이 빛구슬로 남는다 */
	left: .5,
	max: 420
};
var CROWD = {
	/** 나까지 여덟 마리 */
	many: 8,
	/** 막 시작한 사람은 이만큼 동안 일부러 막지 않는다 */
	gentle: 25,
	/** 부딪힌 컴퓨터 동물이 다시 나오기까지 */
	back: 2.4,
	/** 처음에 컴퓨터 동물의 꼬리 길이는 이 사이에서 저마다 다르다 */
	start: [.12, .34]
};
/** 컴퓨터 동물의 세기: 쉬움, 보통, 어려움. 사람의 규칙은 셋 모두 같다 */
var LEVELS = [
	{
		many: 6,
		pace: .7,
		bold: 0,
		dreamy: 3,
		kind: .035,
		notice: .3,
		start: [.1, .18],
		most: .32
	},
	{
		many: 7,
		pace: .85,
		bold: .3,
		dreamy: 1.7,
		kind: .02,
		notice: .55,
		start: [.1, .22],
		most: .7
	},
	{
		many: CROWD.many,
		pace: 1,
		bold: 1,
		dreamy: 1,
		kind: 0,
		notice: 1,
		start: CROWD.start,
		most: BODY.most
	}
];
var levelOf = (v) => v === 0 || v === 1 || v === 2 ? v : 0;
// src/net/words.ts
var NET = {
	/** 방 서버가 들판을 돌리는 사이, 모두에게 알리는 사이, 화면이 내 동물을 알리는 사이 (밀리초) */
	tick: 25,
	snap: 50,
	say: 33,
	/** 이만큼 소식이 없으면 컴퓨터가 대신 달린다, 이만큼 끊겨 있으면 자리를 비운다 (초) */
	quiet: .7,
	gone: 20,
	/** 아무도 없는 방은 이만큼 뒤에 없앤다 (초): 초대 링크를 보내고 오는 사이 */
	empty: 600,
	/** 화면이 다른 동물을 이만큼 늦게 보여 준다: 가장 짧게, 가장 길게 (밀리초) */
	late: [75, 400],
	name: 8,
	/** 시작을 누르고 출발까지 (초). 뒤의 셋은 3, 2, 1 */
	soon: 5
};
var minsOf = (v) => v === 2 || v === 5 ? v : 3;
var [ON, DASH, ME, AWAY] = [
	1,
	2,
	4,
	8
];
var cm = (v) => Math.round(v * 1e4);
var rad = (v) => Math.round(v * 1e3);
var { atan2: atan2$4 } = Math;
var rowOf = (c) => [
	(c.on ? ON : 0) | (c.dash ? DASH : 0) | (c.me ? ME : 0) | (c.away ? AWAY : 0),
	cm(c.x),
	cm(c.z),
	rad(c.dir),
	cm(c.long),
	Math.round(c.grace * 100),
	rad(atan2$4(c.aimX - c.x, c.aimZ - c.z))
];
var KINDS = [
	"b",
	"e",
	"x",
	"i"
];
var bytes = /* @__PURE__ */ new DataView(/* @__PURE__ */ new ArrayBuffer(8192));
var lim = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
/** 한 번에 담는 소식은 여기까지: 여덟이 한꺼번에 흩어져도 남는다 */
var NEWS = 600;
/** 앞에서부터 차례로 적는다. 괜찮은 시간은 0.02초, 가려는 쪽은 0.025라디안까지만 */
function pack(s) {
	let at = 0;
	const u8 = (v) => bytes.setUint8(at++, v);
	const i8 = (v) => bytes.setInt8(at++, v);
	const u16 = (v) => (bytes.setUint16(at, lim(v, 0, 65535)), void (at += 2));
	const i16 = (v) => (bytes.setInt16(at, lim(v, -32768, 32767)), void (at += 2));
	bytes.setUint32(at, s.t);
	at += 4;
	u8(s.c.length);
	for (const [flags, x, z, dir, long, grace, aim] of s.c) u8(flags), i16(x), i16(z), i16(dir), u16(long), u8(lim(Math.round(grace / 2), 0, 255)), i8(lim(Math.round(aim / 25), -127, 127));
	const e = (s.e ?? []).slice(0, NEWS);
	u16(e.length);
	for (const n of e) {
		u8(KINDS.indexOf(n[0]));
		if (n[0] === "b") u16(n[1]), i16(n[2]), i16(n[3]), u8(n[4] | n[7] << 1 | n[5] << 2), i16(n[6]);
		else if (n[0] === "e") u8(n[1] | n[5] << 7), u16(n[2]), i16(n[3]), i16(n[4]);
		else if (n[0] === "x") u8(n[1]), u8(n[2]), i16(n[3]), i16(n[4]), u16(n[5]);
		else u8(n[1]), u16(n[2] & 65535), i16(n[3]), i16(n[4]), i16(n[5]), u16(n[6]), u16(n[7]);
	}
	const o = s.o ?? [];
	u8(o.length / 3);
	for (let k = 0; k + 2 < o.length; k += 3) u16(o[k]), i16(o[k + 1]), i16(o[k + 2]);
	return new Uint8Array(bytes.buffer.slice(0, at));
}
/** 지나온 길을 8mm마다: 머리에서 꼬리 끝 조금 너머까지 */
var GAP = .008;
function trailOf(c) {
	const out = [];
	const p = {
		x: 0,
		z: 0
	};
	for (let d = 0; d < c.all + .03; d += GAP) {
		c.trail.at(d, p);
		out.push(cm(p.x), cm(p.z));
	}
	return out;
}
var HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069]/g;
/** 이름: 한 줄로, 안 보이는 글자는 빼고, 짧게 */
function tidyName(raw) {
	return [...(typeof raw === "string" ? raw : "").slice(0, 60).replace(/\s+/g, " ").replace(HIDDEN, "").trim()].slice(0, NET.name).join("").trim();
}
// src/sim/trail.ts
/** 점 사이의 간격 (미터) */
var STEP = .004;
var CAP = 1024;
var Trail = class {
	xs = new Float32Array(CAP);
	zs = new Float32Array(CAP);
	top = 0;
	n = 0;
	/** 지금 머리 */
	x = 0;
	z = 0;
	/** 머리에서 가장 새 점까지 */
	rest = 0;
	/** 머리를 (x, z)에 두고, 뒤로 곧게 뻗은 길에서 시작한다. dir = 보는 쪽 (0이면 +z, 시계 반대).
	*  길이 가운데에서 wide보다 멀어지면 그 둥근 가장자리를 따라 휜다 */
	start(x, z, dir, wide = 1e400) {
		let [dx, dz] = [-Math.sin(dir), -Math.cos(dir)];
		let [px, pz] = [x, z];
		this.n = CAP;
		this.top = 0;
		this.rest = 0;
		this.x = x;
		this.z = z;
		for (let i = 0; i < CAP; i++) {
			const k = (CAP - i) % CAP;
			this.xs[k] = px;
			this.zs[k] = pz;
			const [ox, oz] = [px, pz];
			px += dx * STEP;
			pz += dz * STEP;
			const r = Math.hypot(px, pz);
			if (r <= wide || r < Math.hypot(ox, oz)) continue;
			const side = dx * pz - dz * px >= 0 ? 1 : -1;
			[dx, dz] = [side * pz / r, -side * px / r];
			px = px / r * wide;
			pz = pz / r * wide;
		}
	}
	/** 머리가 (x, z)로 갔다 */
	push(x, z) {
		let [px, pz] = [this.xs[this.top], this.zs[this.top]];
		let far = Math.hypot(x - px, z - pz);
		while (far >= STEP) {
			px += (x - px) / far * STEP;
			pz += (z - pz) / far * STEP;
			this.top = (this.top + 1) % CAP;
			this.xs[this.top] = px;
			this.zs[this.top] = pz;
			this.n = Math.min(CAP, this.n + 1);
			far = Math.hypot(x - px, z - pz);
		}
		this.rest = far;
		this.x = x;
		this.z = z;
	}
	/** 머리에서 길을 따라 d만큼 뒤 */
	at(d, out) {
		if (d <= this.rest) {
			const k = this.rest > 1e-9 ? Math.max(0, d) / this.rest : 0;
			out.x = this.x + (this.xs[this.top] - this.x) * k;
			out.z = this.z + (this.zs[this.top] - this.z) * k;
			return out;
		}
		const f = Math.min(this.n - 1.001, (d - this.rest) / STEP);
		const i = Math.floor(f);
		const k = f - i;
		const a = (this.top - i + CAP * 2) % CAP;
		const b = (a - 1 + CAP) % CAP;
		out.x = this.xs[a] + (this.xs[b] - this.xs[a]) * k;
		out.z = this.zs[a] + (this.zs[b] - this.zs[a]) * k;
		return out;
	}
};
// src/sim/critter.ts
/** 한 마리. 방향 dir: 0이면 +z(플레이어 쪽), π면 -z(먼 쪽). x = sin, z = cos */
var Critter = class {
	id;
	/** 어느 모습인지 (view/looks.ts) */
	look;
	/** 사람이 움직인다 */
	me = false;
	/** 친구 방에서: 그 사람의 기기가 보내 주는 대로 움직인다 / 그 사람이 잠깐 자리를 비워 컴퓨터가 대신 달린다 */
	net = false;
	away = false;
	/** 사람의 이름 (컴퓨터는 '') */
	name = "";
	on = false;
	x = 0;
	z = 0;
	dir = 0;
	/** 꼬리 길이 */
	long = BODY.start;
	trail = new Trail();
	/** 가고 싶은 곳, 빨리 달리고 싶은지 */
	aimX = 0;
	aimZ = 0;
	wantDash = false;
	/** 사람의 몇 배로 달리는지: 쉬울수록 컴퓨터는 느리다 */
	pace = 1;
	/** 지금 빨리 달리는 중 */
	dash = false;
	/** 부딪혀도 괜찮은 남은 시간 */
	grace = 0;
	/** 나온 뒤로 지난 시간, 다시 나오기까지 남은 시간 */
	age = 0;
	back = 0;
	/** 가장 길었던 꼬리, 가장 높았던 등수, 내 꼬리에 부딪힌 수, 먹은 수 */
	best = 0;
	top = 99;
	beat = 0;
	ate = 0;
	/** 빨리 달릴 수 있는 남은 시간, 다 써서 한 번 놓아야 하는지 */
	fuel = BOOST.full;
	spent = false;
	constructor(id, look) {
		this.id = id;
		this.look = look;
	}
	/** 길어질수록 0에서 1로 */
	get grown() {
		return 1 - Math.exp(-Math.max(0, this.long - BODY.start) / .75);
	}
	/** 길수록 같은 것을 먹어도 덜 자란다: 한 마리가 들판을 다 채우지 않게 */
	get hungry() {
		return 1 / (1 + Math.max(0, this.long - BODY.start) / .9);
	}
	/** 머리와 몸의 크기 */
	get size() {
		return 1 + .3 * this.grown;
	}
	/** 꼬리의 반지름 */
	get thick() {
		return BODY.thin + (BODY.thick - BODY.thin) * this.grown;
	}
	/** 머리 가운데에서 꼬리 끝까지 */
	get all() {
		return BODY.rump * this.size + this.long;
	}
	get turn() {
		return RUN.turn + (RUN.heavy - RUN.turn) * this.grown;
	}
};
// src/sim/rng.ts
function makeRng(seed) {
	let a = seed >>> 0;
	return () => {
		a = a + 0x6d2b79f5 >>> 0;
		let t = a;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}
// src/sim/move.ts
var { abs: abs$1, atan2: atan2$3, cos: cos$3, hypot: hypot$3, max: max$3, min: min$3, PI: PI$1, sin: sin$3 } = Math;
var wrap = (a) => {
	const r = a % (PI$1 * 2);
	return r > PI$1 ? r - PI$1 * 2 : r < -PI$1 ? r + PI$1 * 2 : r;
};
/** 머리는 가운데에서 여기까지 */
var edgeOf = (c) => FIELD.r - FIELD.lip * c.size;
/** 빨리 달릴지 정하고 게이지를 쓰거나 채운다. 다 쓰면 한 번 놓아야 다시 달린다 */
function burn(c, dt) {
	const told = c.net && !c.away;
	if (!c.wantDash) c.spent = false;
	c.dash = c.wantDash && !c.spent && (c.dash || told || c.fuel >= BOOST.start);
	if (!c.dash) {
		c.fuel = min$3(BOOST.full, c.fuel + dt * BOOST.full / BOOST.refill);
		return;
	}
	c.fuel -= dt;
	if (c.fuel > (told ? -BOOST.loose : 0)) return;
	c.fuel = max$3(0, c.fuel);
	c.spent = true;
}
/** 가려는 쪽으로 돌며 나아간다 */
function go(c, dt) {
	let [wx, wz] = [c.aimX - c.x, c.aimZ - c.z];
	const far = hypot$3(wx, wz);
	if (far < RUN.near) [wx, wz] = [sin$3(c.dir), cos$3(c.dir)];
	else [wx, wz] = [wx / far, wz / far];
	const edge = edgeOf(c);
	const r = hypot$3(c.x, c.z);
	if (r > edge - .004) {
		const [nx, nz] = [c.x / r, c.z / r];
		if (wx * nx + wz * nz > -.05) {
			const side = -wx * nz + wz * nx || 1;
			const along = abs$1(side) < .15 ? -sin$3(c.dir) * nz + cos$3(c.dir) * nx >= 0 ? 1 : -1 : side > 0 ? 1 : -1;
			wx = -nz * along - nx * .08;
			wz = nx * along - nz * .08;
		}
	}
	const off = wrap(atan2$3(wx, wz) - c.dir);
	const most = c.turn * dt;
	c.dir = wrap(c.dir + max$3(-most, min$3(most, off)));
	const speed = RUN.speed * c.pace * (c.dash ? RUN.dash : 1);
	c.x += sin$3(c.dir) * speed * dt;
	c.z += cos$3(c.dir) * speed * dt;
	const now = hypot$3(c.x, c.z);
	if (now > edge) {
		c.x *= edge / now;
		c.z *= edge / now;
	}
	c.trail.push(c.x, c.z);
}
// src/sim/brain.ts
var { abs, atan2: atan2$2, cos: cos$2, hypot: hypot$2, max: max$2, min: min$2, sin: sin$2, sqrt: sqrt$1 } = Math;
var WAYS = 17;
/** 갇혔을 때: 제자리에서 왼쪽이나 오른쪽으로 빙글빙글 */
var SPIN = 1.7;
/** 살피는 방향의 폭: 앞에서 양옆으로 */
var WIDE = 2.5;
/** 내다보는 한 걸음 (초) */
var PACE = .09;
var Brain = class {
	rng;
	/** 앞을 몇 걸음까지 내다보는지, 얼마나 자주 남을 막으려 하는지 0~1, 한눈파는 정도 */
	sight;
	bold;
	dreamy;
	/** 붐비는 곳을 꺼리는 정도 */
	shy;
	/** 얼마나 센지 (World가 정해 준다) */
	ease = LEVELS[2];
	wait = 0;
	hunt = 0;
	prey = -1;
	clear = new Float32Array(WAYS);
	/** 막히지 않았다면 그쪽이 얼마나 좋은지. 살폈으면 -Infinity */
	taste = new Float64Array(WAYS);
	near = [];
	heads = [];
	a = {
		x: 0,
		z: 0
	};
	constructor(rng, id) {
		this.rng = rng;
		this.sight = 14 + rng() * 5;
		this.bold = [
			.15,
			.7,
			.1,
			.35,
			0,
			.55,
			.2,
			0
		][id % 8];
		this.dreamy = .006 + rng() * .012;
		this.shy = .5 + rng() * 1.5;
		this.wait = rng() * .2;
	}
	think(w, c, dt) {
		if (!c.on) return;
		this.wait -= dt;
		this.hunt -= dt;
		if (this.wait > 0) return;
		const { rng } = this;
		if (rng() < this.dreamy * this.ease.dreamy && c.age > 4) {
			this.wait = .2 + rng() * .3;
			return;
		}
		this.wait = .06 + rng() * .05;
		const steps = Math.round(this.sight * (c.long > 1.3 ? .45 : 1));
		this.look(w, c, steps);
		const [tx, tz] = this.goal(w, c);
		const want = atan2$2(tx - c.x, tz - c.z);
		let [best, way] = [-9, 0];
		const { taste } = this;
		for (let i = 0; i < WAYS; i++) {
			const off = (i / 16 * 2 - 1) * WIDE;
			taste[i] = cos$2(wrap(c.dir + off - want)) * 1.1 - abs(off) * .1;
		}
		for (let k = 0; k < WAYS; k++) {
			let i = 0;
			for (let j = 1; j < WAYS; j++) if (taste[j] > taste[i]) i = j;
			if (3.2 + taste[i] < best - 1e-9) break;
			taste[i] = -1e400;
			const off = (i / 16 * 2 - 1) * WIDE;
			const free = this.foresee(c, c.dir + off, steps);
			this.clear[i] = free;
			const score = free * 3.2 + cos$2(wrap(c.dir + off - want)) * 1.1 - abs(off) * .1;
			if (score > best || score === best && i < way) [best, way] = [score, i];
		}
		let free = this.clear[way];
		let off = (way / 16 * 2 - 1) * WIDE;
		if (free < .7) for (const side of [-1.7, SPIN]) {
			const room = this.foresee(c, side, steps, true);
			if (room > free + .08) [free, off] = [room, side];
		}
		c.aimX = c.x + sin$2(c.dir + off) * .12;
		c.aimZ = c.z + cos$2(c.dir + off) * .12;
		c.wantDash = c.long > .17 && (this.hunt > 0 && this.prey >= 0 && free > .8 || free < .5 && rng() < .12);
	}
	/** 가까이 있는 것들을 모아 둔다: 꼬리의 점들과, 움직이는 머리들 */
	look(w, c, steps) {
		const { near, heads, a } = this;
		near.length = heads.length = 0;
		const see = steps * PACE * RUN.speed + .03;
		const mine = BODY.head * c.size * BODY.kindHead + .0018;
		for (const o of w.list) {
			if (o === c || !o.on || o.grace > .4) continue;
			const { all } = o;
			const thick = o.thick * BODY.kindTail;
			const far = o.me ? see * this.ease.notice : see;
			for (let d = 0; d < all;) {
				o.trail.at(d, a);
				const gap = hypot$2(a.x - c.x, a.z - c.z);
				if (gap < far) near.push(a.x, a.z, thick + mine);
				d += max$2(.014, gap - far);
			}
			if (hypot$2(o.x - c.x, o.z - c.z) < see + .1) heads.push(o);
		}
	}
	/** 그쪽으로 돌면 얼마나 갈 수 있는지 0~1: 몸이 실제로 휘어 도는 길을 그려 본다 */
	foresee(c, to, steps, spin = false) {
		const { near, heads } = this;
		let { x, z, dir } = c;
		const v = RUN.speed * c.pace * (c.dash ? RUN.dash : 1);
		const mine = BODY.head * c.size * .85;
		const { kind } = this.ease;
		const edge = FIELD.r - FIELD.lip;
		const bend = c.turn * PACE;
		let slid = 0;
		let close = 0;
		for (let s = 1; s <= steps; s++) {
			const off = spin ? to : wrap(to - dir);
			dir += max$2(-bend, min$2(bend, off));
			x += sin$2(dir) * v * PACE;
			z += cos$2(dir) * v * PACE;
			const r = hypot$2(x, z);
			if (r > edge) {
				x *= edge / r;
				z *= edge / r;
				slid++;
			}
			let shut = false;
			let rub = false;
			for (let i = 0; i < near.length && !shut; i += 3) {
				const dx = near[i] - x;
				const dz = near[i + 1] - z;
				const far = dx * dx + dz * dz;
				const r = near[i + 2];
				if (far >= (r + .009) * (r + .009)) continue;
				rub = true;
				shut = far < r * r;
			}
			if (rub) close++;
			for (let i = 0; i < heads.length && !shut; i++) {
				const o = heads[i];
				const go = RUN.speed * o.pace * (o.dash ? RUN.dash : 1) * PACE * s;
				const [dx, dz] = [sin$2(o.dir), cos$2(o.dir)];
				const k = max$2(0, min$2(go, (x - o.x) * dx + (z - o.z) * dz));
				shut = hypot$2(o.x + dx * k - x, o.z + dz * k - z) < o.thick + mine + (o.me ? kind : 0);
			}
			if (shut) return (s - 1) / steps * .85;
		}
		return 1 - slid / steps * .25 - close / steps * .12;
	}
	goal(w, c) {
		const { rng } = this;
		const bold = this.bold * this.ease.bold;
		if (this.hunt <= 0) {
			this.prey = -1;
			if (bold > 0 && c.long > .2 && rng() < bold * .05) for (const o of w.list) {
				if (o === c || !o.on || o.grace > 0 || o.me && o.age < CROWD.gentle) continue;
				const [dx, dz] = [o.x - c.x, o.z - c.z];
				const far = hypot$2(dx, dz);
				if (far < .17 && far > .045 && cos$2(o.dir - c.dir) > -.2 && dx * sin$2(c.dir) + dz * cos$2(c.dir) > -.05) {
					this.prey = o.id;
					this.hunt = .9 + rng() * .8;
					break;
				}
			}
		}
		const prey = this.prey >= 0 ? w.list[this.prey] : null;
		if (prey?.on) return [prey.x + sin$2(prey.dir) * .085, prey.z + cos$2(prey.dir) * .085];
		const { orbs } = w;
		let [bx, bz, best] = [
			-c.x,
			-c.z,
			0
		];
		const near = RUN.speed / c.turn * 2;
		for (let i = 0; i < ORB.max; i++) {
			if (!(orbs.value[i] > 0)) continue;
			const dx = orbs.x[i] - c.x;
			const dz = orbs.z[i] - c.z;
			if (orbs.value[i] / (sqrt$1(dx * dx + dz * dz) + .03) * 1.000001 < best) continue;
			const far = hypot$2(dx, dz);
			const side = abs(wrap(atan2$2(dx, dz) - c.dir));
			if (far < near && side > .9) continue;
			let crowd = 0;
			for (const o of w.list) if (o !== c && o.on && hypot$2(o.x - orbs.x[i], o.z - orbs.z[i]) < min$2(.09, far)) crowd++;
			const score = orbs.value[i] / (far + .03) / (1 + side * .35) / (1 + crowd * this.shy);
			if (score > best) [bx, bz, best] = [
				orbs.x[i],
				orbs.z[i],
				score
			];
		}
		return [bx, bz];
	}
};
// src/sim/world.ts
var { atan2: atan2$1, ceil, cos: cos$1, hypot: hypot$1, max: max$1, min: min$1, PI, sin: sin$1, sqrt } = Math;
/** 긴 차례. 1이 가장 길다. 들판에 없으면 0 */
function rankOf(list, c) {
	if (!c.on) return 0;
	let n = 1;
	for (const o of list) if (o !== c && o.on && o.long > c.long) n++;
	return n;
}
/** 빛구슬들. 자리마다 하나, 빈 자리는 value 0 */
var Orbs = class {
	x = new Float32Array(ORB.max);
	z = new Float32Array(ORB.max);
	value = new Float32Array(ORB.max);
	tint = new Uint8Array(ORB.max);
	/** 나온 지 얼마나 됐는지. 음수면 아직 안 나왔다 */
	age = new Float32Array(ORB.max);
	/** 들판에 저절로 난 것 */
	wild = new Uint8Array(ORB.max);
	/** 새로 하나 났을 때 (친구 방에 알린다) */
	onBorn = null;
	next = 0;
	add(x, z, value, tint, wait = 0, wild = false) {
		for (let k = 0; k < ORB.max; k++) {
			const i = (this.next + k) % ORB.max;
			if (this.value[i] > 0) continue;
			this.next = i + 1;
			this.x[i] = x;
			this.z[i] = z;
			this.value[i] = value;
			this.tint[i] = tint;
			this.age[i] = -wait;
			this.wild[i] = wild ? 1 : 0;
			this.onBorn?.(i);
			return;
		}
	}
	count(wildOnly = false) {
		let n = 0;
		for (let i = 0; i < ORB.max; i++) if (this.value[i] > 0 && (!wildOnly || this.wild[i])) n++;
		return n;
	}
};
var World = class {
	mine = 0;
	list = [];
	orbs = new Orbs();
	rng;
	brains = [];
	hear;
	seed = 0;
	a = {
		x: 0,
		z: 0
	};
	/** 이번에 부딪힌 것: [누가, 누구에게] */
	hits = [];
	/** 1초를 적어도 이만큼으로 나누어 돌린다 */
	pace;
	ease;
	hard;
	t = 0;
	/** level = 컴퓨터 동물의 세기 */
	constructor(seed, hear = () => {}, pace = 72, level = 2) {
		this.hard = level;
		this.ease = LEVELS[level];
		this.rng = makeRng(seed);
		this.hear = hear;
		this.pace = pace;
		for (let i = 0; i < CROWD.many; i++) {
			this.list.push(new Critter(i, i));
			this.brains.push(new Brain(this.rng, i));
			this.brains[i].ease = this.ease;
		}
		const many = ORB.many;
		for (let i = 0; i < many; i++) this.sprout(1);
		for (const c of this.list.slice(0, this.ease.many)) this.enter(c, this.fresh(this.rng() ** 1.6));
	}
	/** 컴퓨터 동물이 처음 나올 때의 꼬리 길이. k는 0에서 1 */
	fresh(k) {
		const [a, b] = this.ease.start;
		return a + (b - a) * k;
	}
	get level() {
		return this.hard;
	}
	/** 돌고 있는 들판의 세기를 바꾼다: 너무 긴 컴퓨터 동물은 짧아지고, 많으면 몇 마리가 빠진다 */
	set level(level) {
		this.hard = level;
		this.ease = LEVELS[level];
		for (const b of this.brains) b.ease = this.ease;
		for (const c of this.list) if (!c.me) c.long = min$1(c.long, this.ease.most);
		for (const c of [...this.list].reverse()) if (!c.me && this.running > this.ease.many) c.on = false;
	}
	/** 지금 달리고 있는 동물의 수. 쓰러져 있는 사람의 자리도 비워 둔다 */
	get running() {
		let n = 0;
		for (const c of this.list) if (c.on || c.me) n++;
		return n;
	}
	get own() {
		return this.list[0];
	}
	/** 사람이 자리를 맡는다. look = 고른 모습. 자리를 안 적으면 0번 */
	join(look, id = 0) {
		const c = this.list[id];
		c.me = true;
		this.wear(look, id);
		this.enter(c, BODY.start);
		return c;
	}
	/** 새 판: 모두 한꺼번에 처음 길이로. 사람이 먼저 자리를 잡는다 */
	restart() {
		for (const c of this.list) c.on = c.dash = c.wantDash = false;
		for (const c of this.list) if (c.me) this.enter(c, BODY.start);
		for (const c of this.list) if (!c.me && this.running < this.ease.many) this.enter(c, this.fresh(this.rng() ** 1.6));
	}
	/** 사람이 자리를 비운다: 컴퓨터가 이어 맡는다 */
	leave(id = 0) {
		const c = this.list[id];
		c.me = c.net = c.away = false;
		c.wantDash = false;
		if (!c.on && c.back <= 0) c.back = CROWD.back;
	}
	/** 같은 모습이 둘이 되지 않게, 그 모습이던 컴퓨터와 바꾼다. 다른 사람이 벌써 골랐으면 색이 다른 짝으로 */
	wear(look, id = 0) {
		const c = this.list[id];
		const holder = (l) => this.list.find((o) => o !== c && o.look === l);
		const many = this.list.length;
		for (const l of [
			look,
			(look + many / 2) % many,
			...this.list.keys()
		]) {
			const other = holder(l);
			if (other?.me) continue;
			if (other) other.look = c.look;
			c.look = l;
			return;
		}
	}
	/** 새 사람이 앉을 자리: 쓰러져 있는 컴퓨터, 없으면 꼬리가 가장 짧은 컴퓨터. 모두 사람이면 -1 */
	get empty() {
		let best = null;
		for (const c of this.list) if (!c.me && (!best || (c.on ? c.long : 0) < (best.on ? best.long : 0))) best = c;
		return best ? best.id : -1;
	}
	/** 다른 동물에게서 먼 곳에 놓는다. 사람은 언제나 앞쪽(플레이어 쪽) 가운데 언저리에서 먼 쪽을 보고 시작한다 */
	enter(c, long) {
		const { rng } = this;
		let [x, z, best] = [
			0,
			0,
			-1
		];
		for (let i = 0; i < 24; i++) {
			const a = c.me ? (rng() - .5) * 1.5 : rng() * PI * 2;
			const r = c.me ? FIELD.r * (.4 + rng() * .35) : FIELD.r * .82 * sqrt(rng());
			const [px, pz] = [sin$1(a) * r, cos$1(a) * r];
			let room = FIELD.r * .9 - r + .12;
			for (const o of this.list) if (o !== c && o.on) room = min$1(room, this.gap(o, px, pz));
			if (room > best) [x, z, best] = [
				px,
				pz,
				room
			];
		}
		c.x = x;
		c.z = z;
		c.dir = c.me ? PI + x * 1.2 : atan2$1(-x, -z) + (rng() - .5) * 1.6;
		c.trail.start(x, z, c.dir, FIELD.r - .02);
		c.long = long;
		c.on = true;
		c.dash = c.wantDash = false;
		c.grace = c.me ? BODY.easy : BODY.grace;
		c.age = c.beat = c.ate = c.back = 0;
		c.fuel = BOOST.full;
		c.spent = false;
		c.best = long;
		c.top = 99;
		c.aimX = x + sin$1(c.dir) * .1;
		c.aimZ = z + cos$1(c.dir) * .1;
		this.hear({
			type: "in",
			id: c.id
		});
	}
	/** (x, z)에서 그 동물의 가장 가까운 데까지 */
	gap(o, x, z) {
		let near = 9;
		const { a } = this;
		for (let d = 0; d < o.all; d += .012) {
			o.trail.at(d, a);
			near = min$1(near, hypot$1(a.x - x, a.z - z));
		}
		return near - o.thick;
	}
	/** 들판 어딘가에 빛구슬 하나 */
	sprout(old = 0) {
		const { rng, orbs } = this;
		const a = rng() * PI * 2;
		const r = (FIELD.r - .022) * sqrt(rng());
		orbs.add(sin$1(a) * r, cos$1(a) * r, ORB.small, this.seed++ % 4, -old, true);
	}
	rank(c) {
		return rankOf(this.list, c);
	}
	/** dt초를 돌린다. 길면 잘게 나눈다 */
	step(dt) {
		const n = max$1(1, ceil(dt * this.pace - .01));
		for (let i = 0; i < n; i++) this.tick(dt / n);
	}
	grow = 0;
	tick(dt) {
		if (dt <= 0) return;
		this.t += dt;
		const { list, orbs } = this;
		for (const c of list) {
			if (!c.me || c.away) this.brains[c.id].think(this, c, dt);
			c.pace = c.me ? 1 : this.ease.pace;
			if (c.on) this.run(c, dt);
			else if (!c.me && (c.back -= dt) <= 0 && this.running < this.ease.many) this.enter(c, this.fresh(.55 * this.rng() ** 2));
		}
		for (let i = 0; i < ORB.max; i++) if (orbs.value[i] > 0) orbs.age[i] += dt;
		for (const c of list) if (c.on) this.feed(c, dt);
		this.bump();
		this.grow += dt;
		if (this.grow >= ORB.every) {
			this.grow = 0;
			if (orbs.count(true) < ORB.many) this.sprout();
		}
		for (const c of list) if (c.on) c.top = min$1(c.top, this.rank(c));
	}
	run(c, dt) {
		c.age += dt;
		c.grace = max$1(0, c.grace - dt);
		const was = c.dash;
		burn(c, dt);
		if (was !== c.dash) this.hear({
			type: "dash",
			id: c.id,
			on: c.dash
		});
		if (!c.net || c.away) go(c, dt);
	}
	feed(c, dt) {
		const { orbs } = this;
		const [mx, mz] = [c.x + sin$1(c.dir) * .008, c.z + cos$1(c.dir) * .008];
		const pull = ORB.pull * c.size;
		const bite = ORB.eat * c.size + ORB.pullSpeed * dt;
		const { x: xs, z: zs, value: values } = orbs;
		for (let i = 0; i < ORB.max; i++) {
			const dx = mx - xs[i];
			if (dx > pull || dx < -pull) continue;
			const dz = mz - zs[i];
			if (dz > pull || dz < -pull || !(values[i] > 0) || orbs.age[i] < 0) continue;
			const far = hypot$1(dx, dz);
			if (far > pull) continue;
			if (far < bite) {
				const value = orbs.value[i];
				c.long = max$1(c.long, min$1(c.me ? BODY.most : this.ease.most, c.long + value * c.hungry));
				c.best = max$1(c.best, c.long);
				c.ate++;
				const [x, z] = [orbs.x[i], orbs.z[i]];
				orbs.value[i] = 0;
				this.hear({
					type: "eat",
					id: c.id,
					x,
					z,
					big: value > ORB.small * 1.5,
					orb: i
				});
				continue;
			}
			orbs.x[i] += dx / far * ORB.pullSpeed * dt;
			orbs.z[i] += dz / far * ORB.pullSpeed * dt;
		}
	}
	/** 머리가 남의 꼬리에 닿았는지 */
	bump() {
		const { list, hits } = this;
		hits.length = 0;
		for (const c of list) {
			const late = c.me && c.grace > 0 && c.grace < .05 && c.age < BODY.easy + BODY.over;
			if (!c.on || c.grace > 0 && !late) continue;
			const by = this.touch(c);
			if (!by) continue;
			if (late) c.grace = .1;
			else hits.push([c.id, by.id]);
		}
		for (const [id, by] of hits) this.fall(list[id], list[by]);
	}
	/** 머리가 닿은 동물 */
	touch(c) {
		const { a } = this;
		const head = BODY.head * c.size * (c.me ? BODY.kindMe : BODY.kindHead);
		for (const o of this.list) {
			if (o === c || !o.on || o.grace > 0) continue;
			const [dx, dz] = [o.x - c.x, o.z - c.z];
			const far = hypot$1(dx, dz);
			if (far < (BODY.head * c.size + BODY.head * o.size) * .8) {
				const mine = (sin$1(c.dir) * dx + cos$1(c.dir) * dz) / (far || 1);
				if (mine > -(sin$1(o.dir) * dx + cos$1(o.dir) * dz) / (far || 1) - .2 && mine > 0) return o;
				continue;
			}
			if (far > o.all + .05) continue;
			const { all, thick, size } = o;
			for (let d = .014 * size; d < all;) {
				o.trail.at(d, a);
				const gap = hypot$1(a.x - c.x, a.z - c.z);
				const reach = head + thick * BODY.kindTail * min$1(1, .35 + (all - d) / .045);
				if (gap < reach) return o;
				d += max$1(.006, gap - reach);
			}
		}
		return null;
	}
	fall(c, by) {
		c.on = c.dash = c.wantDash = false;
		c.back = CROWD.back + this.rng() * 1.5;
		by.beat++;
		const { a, rng } = this;
		const many = Math.max(6, Math.round(c.long * ORB.left / ORB.big));
		const tint = this.seed++;
		for (let i = 0; i < many; i++) {
			const d = (i + .5) / many * c.all;
			c.trail.at(d, a);
			const [jx, jz] = [(rng() - .5) * .022, (rng() - .5) * .022];
			let [x, z] = [a.x + jx, a.z + jz];
			const r = hypot$1(x, z);
			const edge = FIELD.r - .014;
			if (r > edge) [x, z] = [x * edge / r, z * edge / r];
			this.orbs.add(x, z, ORB.big, (tint + i) % 4, .12 + d / c.all * .35);
		}
		this.hear({
			type: "out",
			id: c.id,
			by: by.id,
			x: c.x,
			z: c.z,
			long: c.long
		});
	}
};
// server/room.ts
var { atan2, cos, hypot, max, min, round, sin } = Math;
var lookOf = (v) => Number.isInteger(v) && v >= 0 && v < 8 ? v : 0;
/** 한 번에 봐주는 밀린 걸음 (미터), 방이 아는 자리와 이만큼 어긋나면 다시 맞춘다 */
var SLACK = .2;
var APART = .05;
/** 소식이 떠난 뒤로 지난 만큼 앞으로 옮겨서 알린다. 길어도 이만큼까지만 (밀리초) */
var AHEAD = 150;
var Room = class {
	code;
	world;
	people = [];
	/** 아무도 없이 지난 시간 (초) */
	empty = 0;
	/** 한 판의 길이와 지금 단계, 그 단계가 끝날 때까지 (초), 모두 멈춰 있는지, 지난 판의 순위와 그때의 표 */
	mins = 3;
	stage = "free";
	left = 0;
	still = false;
	top = [];
	/** 방을 만든 사람의 표. 그 사람이 없으면 먼저 들어온 사람이 시작을 누른다 */
	maker = "";
	/** 방의 시계 (초). 들판이 멈춰 있어도 흐른다 */
	ran = 1;
	/** 시험할 때: 같은 집의 다른 기기가 여는 주소 */
	home;
	news = [];
	since = 0;
	sweep = 0;
	/** 아직 미리 돌려야 하는 걸음 (5초어치) */
	cold = Math.round(5e3 / NET.tick);
	/** 지금 시각 (밀리초) */
	clock;
	constructor(code, seed, clock = () => performance.now()) {
		this.code = code;
		this.clock = clock;
		this.world = new World(seed, (e) => !this.cold && this.hear(e), 1e3 / NET.tick);
		const { orbs } = this.world;
		orbs.onBorn = (i) => !this.cold && this.news.push([
			"b",
			i,
			cm(orbs.x[i]),
			cm(orbs.z[i]),
			orbs.value[i] > ORB.small * 1.5 ? 1 : 0,
			orbs.tint[i],
			Math.round(orbs.age[i] * 1e3),
			orbs.wild[i] ? 1 : 0
		]);
	}
	/** 저마다 흩어져 달리는 모습이 되게 미리 조금 돌려 둔다. 한꺼번에 하면 다른 방이 멈칫하므로 나누어 할 수 있다 */
	warm(steps = 1e400) {
		for (; this.cold && steps > 0; steps--) {
			this.world.step(NET.tick / 1e3);
			this.cold--;
		}
	}
	/** 지금 이어져 있는 사람 수 */
	get here() {
		return this.people.reduce((n, p) => n + (p.line ? 1 : 0), 0);
	}
	hear(e) {
		const { news, world } = this;
		if (e.type === "eat") news.push([
			"e",
			e.id,
			e.orb,
			cm(e.x),
			cm(e.z),
			e.big ? 1 : 0
		]);
		else if (e.type === "out") news.push([
			"x",
			e.id,
			e.by,
			cm(e.x),
			cm(e.z),
			cm(e.long)
		]);
		else if (e.type === "in") {
			const c = world.list[e.id];
			const p = this.at(e.id);
			if (p) p.turn++;
			news.push([
				"i",
				c.id,
				p?.turn ?? 0,
				cm(c.x),
				cm(c.z),
				rad(c.dir),
				cm(c.long),
				Math.round(c.grace * 100)
			]);
		}
	}
	at(seat) {
		return this.people.find((p) => p.seat === seat);
	}
	tell(p, m) {
		p.line?.send(JSON.stringify(m));
	}
	all(m) {
		const what = m.k === "s" ? pack(m) : JSON.stringify(m);
		for (const p of this.people) p.line?.send(what);
	}
	/** 방에 들어온다 (아직 구경). 같은 표를 가진 사람이 있었으면 그 자리를 이어받는다 */
	enter(token, line, name = "", look = 0) {
		this.warm();
		this.snap();
		let p = this.people.find((x) => x.token === token);
		if (p) {
			if (p.line && p.line !== line) {
				this.tell(p, {
					k: "no",
					why: "twice"
				});
				p.line.close();
			}
			p.line = line;
			p.gone = 0;
			p.off = 1e400;
			this.rest(p);
		} else this.people.push(p = {
			token,
			line,
			name: "",
			look: 0,
			seat: -1,
			turn: 0,
			still: 0,
			gone: 0,
			room: 0,
			at: 0,
			off: 1e400
		});
		this.maker ||= token;
		if (p.seat < 0) [p.name, p.look] = [tidyName(name), lookOf(look)];
		const { world } = this;
		const { orbs } = world;
		const list = [];
		for (let i = 0; i < ORB.max; i++) if (orbs.value[i] > 0) list.push(i, cm(orbs.x[i]), cm(orbs.z[i]), orbs.value[i] > ORB.small * 1.5 ? 1 : 0, orbs.tint[i], Math.round(orbs.age[i] * 1e3), orbs.wild[i]);
		this.tell(p, {
			k: "hi",
			code: this.code,
			level: world.level,
			t: this.time,
			id: p.seat,
			who: this.who,
			c: world.list.map(rowOf),
			trails: world.list.map((c) => c.on ? trailOf(c) : []),
			orbs: list,
			...this.home ? { home: this.home } : {}
		});
		this.tellRound(p);
		this.crew();
		return p;
	}
	/** 누가 시작을 누르는지 */
	get host() {
		return this.people.find((p) => p.line && p.token === this.maker) ?? this.people.find((p) => p.line);
	}
	/** 방에 누가 있는지 모두에게 */
	crew() {
		const { host } = this;
		const list = this.people.map((p) => [
			p.name,
			p.seat < 0 ? p.look : this.world.list[p.seat].look,
			p.seat,
			p === host ? 1 : 0
		]);
		this.people.forEach((p, me) => this.tell(p, {
			k: "crew",
			me,
			list
		}));
	}
	tellRound(p) {
		this.tell(p, {
			k: "round",
			stage: this.stage,
			mins: this.mins,
			left: max(0, round(this.left * 1e3)),
			still: this.still,
			top: this.top.map((x) => x.rank),
			mine: this.top.findIndex((x) => x.token === p.token)
		});
	}
	turnTo(stage, left = 0, still = false) {
		[this.stage, this.left, this.still] = [
			stage,
			left,
			still
		];
		for (const p of this.people) {
			p.still = 0;
			this.tellRound(p);
		}
	}
	/** 3, 2, 1이 끝났다: 모두 같은 길이로 함께 출발 */
	begin() {
		for (const p of this.people) if (p.seat >= 0 && p.line) this.world.list[p.seat].away = false;
		this.turnTo("run", this.mins * 60);
		this.world.restart();
	}
	/** 시간이 다 됐다: 지금 꼬리가 가장 긴 사람이 이긴다. 길이가 같으면 등수도 같다 */
	finish() {
		const all = this.people.filter((p) => p.seat >= 0).map((p) => ({
			p,
			c: this.world.list[p.seat]
		})).map(({ p, c }) => ({
			p,
			c,
			long: c.on ? round(c.long * 100) : 0
		}));
		this.top = all.sort((a, b) => b.long - a.long).map(({ p, c, long }) => ({
			token: p.token,
			rank: [
				c.name,
				c.look,
				long,
				1 + all.filter((o) => o.long > long).length
			]
		}));
		this.turnTo("done", 0, true);
	}
	/** 끊겼다. 잠깐은 컴퓨터가 대신 달리며 기다린다 */
	lost(p, line) {
		if (p.line !== line) return;
		p.line = null;
		p.gone = 0;
		this.rest(p);
		this.crew();
	}
	drop(p) {
		this.stand(p);
		const i = this.people.indexOf(p);
		if (i >= 0) this.people.splice(i, 1);
		this.crew();
	}
	/** 자리에서 일어난다: 컴퓨터가 이어 맡는다 */
	stand(p) {
		if (p.seat < 0) return;
		this.world.list[p.seat].name = "";
		this.world.leave(p.seat);
		p.seat = -1;
		this.all({
			k: "who",
			who: this.who
		});
		this.crew();
	}
	/** 컴퓨터가 잠깐 대신 달린다. 그 앞에 떠난 소식은 이제 안 듣는다 */
	rest(p) {
		const c = this.world.list[p.seat];
		if (!c || c.away) return;
		c.away = true;
		p.turn++;
	}
	listen(p, m) {
		const { world } = this;
		if (!this.people.includes(p)) return;
		const c = world.list[p.seat];
		if (m.k === "m") {
			if (!this.still && c?.on && !c.away && Array.isArray(m.v) && m.v[0] === p.turn) this.walk(p, c, m.v);
			return;
		}
		if (m.k === "go") {
			const look = lookOf(m.look);
			if (p.seat < 0) {
				const seat = world.empty;
				if (seat < 0) return this.tell(p, {
					k: "no",
					why: "full"
				});
				p.seat = seat;
			}
			const own = world.list[p.seat];
			own.name = p.name = tidyName(m.name);
			p.look = look;
			own.net = true;
			own.away = false;
			p.still = 0;
			p.room = SLACK;
			this.tell(p, {
				k: "seat",
				id: p.seat
			});
			world.join(look, p.seat);
			this.all({
				k: "who",
				who: this.who
			});
			this.crew();
		} else if (m.k === "wear") {
			if (!c || !Number.isInteger(m.look) || m.look < 0 || m.look >= 8) return;
			world.wear(m.look, c.id);
			p.look = m.look;
			this.all({
				k: "who",
				who: this.who
			});
			this.crew();
		} else if (m.k === "here") {
			if (!c?.away) return;
			p.still = 0;
			c.away = false;
			this.place(p, c);
		} else if (m.k === "leave") this.stand(p);
		else if (m.k === "bye") this.drop(p);
		else if (m.k === "me") {
			[p.name, p.look] = [tidyName(m.name), lookOf(m.look)];
			this.crew();
		} else if (p !== this.host || this.stage === "soon" || this.stage === "run") return;
		else if (m.k === "mins") {
			this.mins = minsOf(m.mins);
			for (const o of this.people) this.tellRound(o);
		} else if (m.k === "start") {
			if (this.here > 1) this.turnTo("soon", NET.soon, this.still);
			else if (this.still) this.turnTo("free");
		}
	}
	/** 지금 자리를 알려 주고, 거기서부터 그 사람의 기기가 움직인다 */
	place(p, c) {
		p.turn++;
		p.room = SLACK;
		if (c.on) this.tell(p, {
			k: "set",
			turn: p.turn,
			row: rowOf(c),
			trail: trailOf(c)
		});
	}
	/** 그 사람의 기기가 알려 준 자리로. 달릴 수 있는 만큼만 */
	walk(p, c, v) {
		if (v.length < 7 || !v.every(Number.isFinite)) return;
		p.still = 0;
		const edge = edgeOf(c) + .004;
		let [x, z] = [v[1] / 1e4, v[2] / 1e4];
		const r = hypot(x, z);
		if (r > edge) [x, z] = [x * edge / r, z * edge / r];
		const far = hypot(x - c.x, z - c.z);
		if (far > p.room) {
			if (far > p.room + APART) return this.place(p, c);
			[x, z] = [c.x + (x - c.x) * p.room / far, c.z + (z - c.z) * p.room / far];
		}
		p.room -= min(far, p.room);
		c.x = x;
		c.z = z;
		c.dir = wrap(v[3] / 1e3);
		const [ax, az] = [v[4] / 1e4 - x, v[5] / 1e4 - z];
		const want = hypot(ax, az) > 1e-4 ? atan2(ax, az) : c.dir;
		c.aimX = x + sin(want) * .1;
		c.aimZ = z + cos(want) * .1;
		c.wantDash = v[6] === 1;
		c.trail.push(x, z);
		p.at = v[7] ?? 0;
		p.off = min(p.off + .05, this.clock() - p.at);
	}
	get time() {
		return round(this.ran * 1e3);
	}
	get who() {
		return this.world.list.map((c) => [
			c.look,
			c.me ? 1 : 0,
			c.name
		]);
	}
	/** dt초를 돌린다. 이어진 사람이 없으면 들판도 쉰다 */
	tick(dt) {
		for (const p of [...this.people]) {
			if (!p.line && (p.gone += dt) > NET.gone) {
				this.drop(p);
				continue;
			}
			const c = this.world.list[p.seat];
			p.room = min(SLACK, p.room + RUN.speed * (c?.dash ? RUN.dash : 1) * dt * 1.08);
			if (!this.still && c?.on && !c.away && (p.still += dt) > NET.quiet) this.rest(p);
		}
		if (!this.here) {
			this.empty += dt;
			if (this.stage !== "free") this.turnTo("free");
			return;
		}
		this.empty = 0;
		this.ran += dt;
		if (!this.still) this.world.step(dt);
		if (this.left > 0 && (this.left -= dt) <= 0) this.stage === "soon" ? this.begin() : this.finish();
		if ((this.since += dt * 1e3) >= NET.snap - 1) this.snap();
	}
	/** 그 동물의 지금. 사람의 동물은 소식이 띄엄띄엄 오므로, 그 뒤로 달렸을 만큼 앞으로 옮긴다: 친구의 눈에 울컥거리지 않게 */
	row(c) {
		const row = rowOf(c);
		const p = c.me && c.on && !c.away ? this.at(c.id) : void 0;
		const ahead = p ? min(AHEAD, this.clock() - p.at - p.off) : 0;
		if (!(ahead > 0)) return row;
		const far = RUN.speed * (c.dash ? RUN.dash : 1) * ahead / 1e3;
		let [x, z] = [c.x + sin(c.dir) * far, c.z + cos(c.dir) * far];
		const k = edgeOf(c) / hypot(x, z);
		if (k < 1) [x, z] = [x * k, z * k];
		return [
			row[0],
			cm(x),
			cm(z),
			...row.slice(3)
		];
	}
	/** 지금의 들판을 모두에게 */
	snap() {
		this.since = 0;
		const { news, world } = this;
		const { orbs } = world;
		const o = [];
		for (let k = 0; k < ORB.max && o.length < 12; k++) {
			this.sweep = (this.sweep + 1) % ORB.max;
			const i = this.sweep;
			if (orbs.value[i] > 0 && orbs.age[i] > 0) o.push(i, cm(orbs.x[i]), cm(orbs.z[i]));
		}
		this.news = [];
		this.all({
			k: "s",
			t: this.time,
			c: world.list.map((c) => this.row(c)),
			...news.length ? { e: news } : {},
			o
		});
	}
};
// server/door.ts
var MAX_ROOMS = 200;
var MAX_LINES = 1e3;
/** 구경하는 사람까지 한 방에 */
var MAX_PEOPLE = 12;
/** 들판을 돌리는 사이가 이만큼(밀리초) 벌어지면 늦은 것. 요즘 늦은 시간이 이 비율을 넘으면 서버가 벅찬 것이라 새 방을 만들지 않는다 */
var SLOW = 70;
var HARD = .5;
/** 소식 하나마다 덧붙는 겉봉투 (바이트, 어림) */
var COVER = 30;
/** 한 사람이 보낼 수 있는 소식: 한꺼번에, 1초에 */
var TALK = {
	burst: 120,
	rate: 60
};
/** 밀린 소식이 이만큼(바이트) 쌓이면 끊는다: 다시 이으면 지금 모습부터 받는다 */
var HEAP = 4e5;
/** 같은 집의 다른 기기가 이 컴퓨터를 찾는 주소 */
function homeOf(port) {
	if (!port) return void 0;
	for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === "IPv4" && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address)) return `https://${a.address}:${port}`;
}
/** 문을 연다. 벌써 다른 창이 열어 두었으면 EADDRINUSE */
function openDoor(o) {
	return new Promise((done, fail) => {
		const rooms = /* @__PURE__ */ new Map();
		/** 오늘 보낸 양, 요즘 늦은 시간의 비율 (10초쯤) */
		let sent = 0;
		let late = 0;
		/** 다음에 쓸 방. 미리 조금씩 돌려 두어서, 방을 만들 때 다른 방이 멈칫하지 않는다 */
		const fresh = () => new Room("", Math.random() * 2 ** 32 >>> 0);
		let spare = fresh();
		spare.warm();
		const http = createServer((req, res) => {
			const { origin } = req.headers;
			res.setHeader("Vary", "Origin");
			if (origin && (o.allowed?.(origin) ?? true)) res.setHeader("Access-Control-Allow-Origin", origin);
			const tell = (code, what) => void res.writeHead(code, {
				"content-type": "application/json",
				"cache-control": "no-store"
			}).end(JSON.stringify(what));
			const path = (req.url ?? "/").split("?")[0];
			const code = /^\/room\/(\d{4})$/.exec(path)?.[1];
			if (path === "/healthz") tell(200, {
				ok: true,
				rooms: rooms.size,
				people: [...rooms.values()].reduce((n, r) => n + r.here, 0),
				mb: Math.round(sent / 1e6),
				late: Math.round(late * 1e3) / 1e3
			});
			else if (code) tell(200, { room: rooms.has(code) });
			else if (path === "/" && o.site) res.writeHead(302, { location: o.site }).end();
			else tell(404, { ok: false });
		});
		const wss = new import_websocket_server.default({
			server: http,
			maxPayload: 4096,
			verifyClient: ({ origin }) => wss.clients.size < MAX_LINES && (o.allowed?.(origin) ?? true)
		});
		const alive = /* @__PURE__ */ new WeakSet();
		const newCode = () => {
			let code;
			do
				code = String(1e3 + Math.floor(Math.random() * 9e3));
			while (rooms.has(code));
			return code;
		};
		wss.on("connection", (ws, _req) => {
			alive.add(ws);
			ws.on("pong", () => alive.add(ws));
			ws.on("error", () => ws.terminate());
			const line = {
				send: (what) => {
					if (ws.readyState !== ws.OPEN) return;
					if (ws.bufferedAmount > HEAP) return ws.terminate();
					sent += what.length + COVER;
					ws.send(what);
				},
				close: () => ws.close()
			};
			const no = (why) => {
				line.send(JSON.stringify({
					k: "no",
					why
				}));
				ws.close();
			};
			let room = null;
			let me = null;
			let [budget, last] = [TALK.burst, Date.now()];
			ws.on("message", (data) => {
				const now = Date.now();
				budget = Math.min(TALK.burst, budget + (now - last) / 1e3 * TALK.rate);
				last = now;
				if (budget < 1) return;
				budget--;
				let m;
				try {
					m = JSON.parse(String(data));
				} catch {
					return;
				}
				if (!m || typeof m !== "object") return;
				if (room && me) return room.listen(me, m);
				if (m.k !== "room" || !/^[\w-]{8,64}$/.test(String(m.token))) return;
				if (m.code === void 0) {
					const lively = [...rooms.values()].filter((r) => r.here).length;
					if (rooms.size >= MAX_ROOMS || sent > (o.daily ?? 1e400) || lively >= (o.busy ?? MAX_ROOMS) || lively && late > HARD) return no("busy");
					room = spare;
					spare = fresh();
					room.code = newCode();
					room.world.level = levelOf(m.level);
					room.mins = minsOf(m.mins);
					room.home = homeOf(o.homePort);
					rooms.set(room.code, room);
				} else {
					room = rooms.get(String(m.code)) ?? null;
					if (!room) return no("gone");
					if (room.people.length >= MAX_PEOPLE && !room.people.some((p) => p.token === m.token)) {
						room = null;
						return no("full");
					}
				}
				me = room.enter(m.token, line, m.name, m.look);
			});
			ws.on("close", () => {
				if (room && me) room.lost(me, line);
			});
		});
		let was = performance.now();
		const beat = setInterval(() => {
			const now = performance.now();
			const dt = Math.min(.25, (now - was) / 1e3);
			late += ((now - was > SLOW ? 1 : 0) - late) * Math.min(1, (now - was) / 1e4);
			was = now;
			spare.warm(2);
			for (const [code, room] of rooms) {
				room.tick(dt);
				if (room.empty > NET.empty) rooms.delete(code);
			}
		}, NET.tick);
		let day = Date.now();
		const check = setInterval(() => {
			if (Date.now() - day > 864e5) [day, sent] = [Date.now(), 0];
			for (const ws of wss.clients) {
				if (!alive.has(ws)) {
					ws.terminate();
					continue;
				}
				alive.delete(ws);
				ws.ping();
			}
		}, 8e3);
		const close = () => new Promise((end) => {
			clearInterval(beat);
			clearInterval(check);
			for (const ws of wss.clients) ws.terminate();
			wss.close();
			http.close(() => end());
			http.closeAllConnections();
		});
		http.once("listening", () => done({
			rooms,
			close
		}));
		wss.on("error", () => {});
		http.once("error", (e) => {
			clearInterval(beat);
			clearInterval(check);
			fail(e);
		});
		http.listen(o.port, o.host ?? "127.0.0.1");
	});
}
// server/main.ts
var SITE = "https://vrmrgames.com";
var OURS = /^https:\/\/((www\.)?vrmrgames\.com|vrmrgames\.(web\.app|firebaseapp\.com))$/;
var HERE = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/;
var live = !!process.env.RENDER;
var port = Number(process.env.PORT) || 5262;
var door = await openDoor({
	port,
	host: "0.0.0.0",
	site: `${SITE}/animal-tails/`,
	allowed: (from) => !!from && (OURS.test(from) || !live && HERE.test(from)),
	busy: Number(process.env.BUSY) || 10,
	daily: (Number(process.env.DAILY_MB) || 100) * 1e6
});
console.log(`동물 꼬리잡기 방 서버: ${port}`);
process.on("SIGTERM", () => {
	door.close().then(() => process.exit(0));
	setTimeout(() => process.exit(0), 5e3).unref();
});
export {};
