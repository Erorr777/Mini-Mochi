
/*
 * Mini Mochi BLE protocol adapter.
 *
 * Security 1 transport is provided by esp-ble-prov (MIT), which implements
 * Espressif Protocomm Security 1 / X25519 / AES-CTR / protobuf.
 * Mini Mochi's custom endpoint framing and HMAC are implemented below.
 *
 * Browser requirements:
 * HTTPS + Web Bluetooth + Web Crypto.
 */

const SERVICE_UUID = "fc945011-19ee-482b-955d-18b3211f754a";

const DEVICE_NAME = "Mini-Mochi";

const SECURITY_ENDPOINT = "prov-session";

const DATA_ENDPOINT = "mochi-credentials";

const LIBRARY_URL =
  "https://esm.sh/esp-ble-prov@2.0.1?bundle";

const encoder = new TextEncoder();

let provisioner = null;
let device = null;
let sessionReady = false;
let attemptKey = null;
let connected = false;


// Browser support
function requireBrowserSupport() {
  if (!window.isSecureContext) {
    throw new Error(
      "افتح صفحة الإعداد من رابط HTTPS؛ Bluetooth لا يعمل من صفحة HTTP عادية."
    );
  }

  if (!("bluetooth" in navigator)) {
    throw new Error(
      "المتصفح لا يدعم Web Bluetooth. استخدم Chrome على Android."
    );
  }

  if (!window.crypto?.subtle) {
    throw new Error(
      "التشفير الآمن غير متاح في هذا المتصفح."
    );
  }
}


// Validate credentials
export function validateCredentials(ssid, password, pop) {
  const s = encoder.encode(ssid);
  const p = encoder.encode(password);

  if (!s.length || s.length > 32) {
    throw new Error(
      "اسم الشبكة يجب أن يكون من 1 إلى 32 بايت UTF-8."
    );
  }

  if (p.length > 63 || (p.length > 0 && p.length < 8)) {
    throw new Error(
      "كلمة المرور يجب أن تكون فارغة أو من 8 إلى 63 بايت UTF-8."
    );
  }

  if (s.includes(0) || p.includes(0)) {
    throw new Error(
      "لا يمكن أن يحتوي اسم الشبكة أو كلمة المرور على محرف NUL."
    );
  }

  if (encoder.encode(pop).length !== 16) {
    throw new Error(
      "رمز الاقتران يجب أن يكون 16 بايت ASCII بالضبط."
    );
  }

  return {
    ssidBytes: s,
    passwordBytes: p
  };
}


// Load Espressif-compatible library
async function loadEspLibrary() {
  const mod = await import(LIBRARY_URL);

  if (!mod.ESPProvisioner || !mod.Security1) {
    throw new Error(
      "لم يتم تحميل مكتبة Espressif BLE المتوافقة."
    );
  }

  return mod;
}


// Connect to Mini Mochi
export async function connectMochi(
  pop,
  onState = () => {}
) {
  requireBrowserSupport();

  if (connected && sessionReady) {
    return {
      name: device?.name || DEVICE_NAME
    };
  }

  if (!/^[\x20-\x7e]{16}$/.test(pop)) {
    throw new Error(
      "أدخل رمز الاقتران المكوّن من 16 حرفًا ورقمًا كما يظهر على الشاشة."
    );
  }

  onState("تحميل مكتبة الاتصال الآمن...");

  const {
    ESPProvisioner,
    Security1
  } = await loadEspLibrary();

  onState(
    "ابحث عن Mini Mochi واختره من نافذة Bluetooth..."
  );

  provisioner = new ESPProvisioner({
    deviceNamePrefix: DEVICE_NAME,
    serviceUUID: SERVICE_UUID,
    security: new Security1({ pop })
  });

  try {
    device = await provisioner.connect({
      filters: [
        { name: DEVICE_NAME }
      ]
    });

    onState(
      "تم العثور على الجهاز. تأسيس جلسة Security 1..."
    );

    await provisioner.establishSession();

    sessionReady = true;
    connected = true;

    onState("تم الاقتران الآمن بنجاح.");

    return {
      name: device?.name || DEVICE_NAME
    };

  } catch (error) {
    await disconnectMochi();

    const message = String(error?.message || error);

    if (
      /keymismatch|failed to establish|decrypt|verify/i.test(message)
    ) {
      throw new Error(
        "فشل التحقق من رمز الاقتران. راجع الرمز الظاهر على شاشة Mini Mochi."
      );
    }

    throw new Error(message);
  }
}


// HMAC-SHA256 truncated to 16 bytes
async function hmac16(keyBytes, messageBytes) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const full = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      messageBytes
    )
  );

  return full.slice(0, 16);
}


// Concatenate byte arrays
function concatBytes(...parts) {
  const length = parts.reduce(
    (n, p) => n + p.length,
    0
  );

  const out = new Uint8Array(length);

  let offset = 0;

  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }

  return out;
}


// Build Mini Mochi credentials packet
async function buildCredentialPacket(
  ssidBytes,
  passwordBytes
) {
  const key = crypto.getRandomValues(
    new Uint8Array(32)
  );

  const header = new Uint8Array([
    1,
    ...key,
    ssidBytes.length,
    passwordBytes.length
  ]);

  const body = concatBytes(
    header,
    ssidBytes,
    passwordBytes
  );

  const tag = await hmac16(key, body);

  attemptKey = key;

  return concatBytes(body, tag);
}


// Endpoint read/write
async function readEndpoint() {
  return new Uint8Array(
    await provisioner.readValueFromEndpoint(DATA_ENDPOINT)
  );
}

async function writeEndpoint(bytes) {
  await provisioner.writeValueToEndpoint(
    DATA_ENDPOINT,
    bytes
  );
}


// Send credentials
async function sendCredentials(
  ssidBytes,
  passwordBytes
) {
  const packet = await buildCredentialPacket(
    ssidBytes,
    passwordBytes
  );

  await writeEndpoint(packet);

  const ack = await readEndpoint();

  if (ack.length !== 1 || ack[0] !== 0) {
    throw new Error(
      "Mini Mochi رفض بيانات الشبكة. تأكد من طول SSID وكلمة المرور ثم أعد المحاولة."
    );
  }
}


// Poll device result
async function pollResult() {
  if (!attemptKey) {
    throw new Error(
      "لا توجد محاولة اتصال نشطة."
    );
  }

  const challenge = crypto.getRandomValues(
    new Uint8Array(16)
  );

  const request = concatBytes(
    new Uint8Array([2]),
    challenge
  );

  await writeEndpoint(request);

  const reply = await readEndpoint();

  if (reply.length !== 21) {
    throw new Error(
      "استجابة حالة الاتصال غير مكتملة."
    );
  }

  const result = reply.slice(0, 5);

  const receivedTag = reply.slice(5);

  const expectedTag = await hmac16(
    attemptKey,
    concatBytes(request, result)
  );

  let diff = 0;

  for (let i = 0; i < 16; i++) {
    diff |= receivedTag[i] ^ expectedTag[i];
  }

  if (diff !== 0) {
    throw new Error(
      "فشل التحقق من سلامة نتيجة الاتصال (HMAC)."
    );
  }

  return {
    status: result[0],
    ip: `${result[1]}.${result[2]}.${result[3]}.${result[4]}`
  };
}


// Device status messages
const STATUS_TEXT = {
  1: "Mini Mochi استلم بيانات الشبكة ويحاول الاتصال...",
  2: "تم الاتصال بالشبكة بنجاح.",
  3: "لم يتم العثور على شبكة Wi-Fi بهذا الاسم.",
  4: "فشل التحقق من كلمة مرور الشبكة.",
  5: "انتهت مهلة الاتصال بالشبكة.",
  6: "حدث خطأ أثناء محاولة الاتصال."
};


// Provision Wi-Fi
export async function provisionMochi(
  ssid,
  password,
  pop,
  onProgress = () => {}
) {
  if (
    !sessionReady ||
    !connected ||
    !provisioner?.isConnected
  ) {
    throw new Error(
      "اتصل بـ Mini Mochi أولًا."
    );
  }

  const {
    ssidBytes,
    passwordBytes
  } = validateCredentials(
    ssid,
    password,
    pop
  );

  attemptKey = null;

  onProgress({
    phase: "sending",
    message: "إرسال بيانات الشبكة عبر الجلسة المشفّرة..."
  });

  await sendCredentials(
    ssidBytes,
    passwordBytes
  );

  const started = Date.now();

  const timeoutMs = 120000;

  let lastStatus = 0;

  while (Date.now() - started < timeoutMs) {
    await new Promise(
      resolve => setTimeout(resolve, 1100)
    );

    if (!provisioner?.isConnected) {
      throw new Error(
        "انقطع اتصال Bluetooth قبل استلام نتيجة Mini Mochi."
      );
    }

    const result = await pollResult();

    if (result.status !== lastStatus) {
      lastStatus = result.status;

      onProgress({
        phase: result.status === 1
          ? "connecting"
          : "result",

        status: result.status,

        message:
          STATUS_TEXT[result.status] ||
          "حالة غير معروفة."
      });
    }

    if (result.status === 1) {
      continue;
    }

    if (result.status === 2) {
      const ipOctets = result.ip
        .split(".")
        .map(Number);

      if (
        ipOctets.some(
          n => !Number.isInteger(n) || n < 0 || n > 255
        ) ||
        result.ip === "0.0.0.0"
      ) {
        throw new Error(
          "وصل تأكيد نجاح، لكن عنوان IP غير صالح."
        );
      }

      return {
        connected: true,
        ip: result.ip,
        dashboardUrl: `http://${result.ip}/`
      };
    }

    if (result.status >= 3 && result.status <= 6) {
      const error = new Error(
        STATUS_TEXT[result.status] ||
        "فشل اتصال Wi-Fi."
      );

      error.code = result.status;
      error.retryable = true;

      throw error;
    }
  }

  throw new Error(
    "لم تصل نتيجة من Mini Mochi خلال دقيقتين. افحص الجهاز وحاول مرة أخرى."
  );
}


// Disconnect
export async function disconnectMochi() {
  try {
    if (provisioner) {
      await provisioner.disconnect();
    }
  } catch (_) {}

  provisioner = null;
  device = null;
  sessionReady = false;
  connected = false;
  attemptKey = null;
}


// Connection status
export function isMochiConnected() {
  return Boolean(
    sessionReady &&
    connected &&
    provisioner?.isConnected
  );
}


// Protocol information
export const protocolInfo = Object.freeze({
  serviceUUID: SERVICE_UUID,
  deviceName: DEVICE_NAME,
  securityEndpoint: SECURITY_ENDPOINT,
  dataEndpoint: DATA_ENDPOINT,
  maxCredentialPacketBytes: 146
});
