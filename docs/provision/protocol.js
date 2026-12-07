
/*
 * Mini Mochi BLE Provisioning Protocol
 *
 * IMPORTANT:
 * This is an integration boundary, NOT a working
 * Protocomm Security 1 implementation.
 *
 * Must be completed against the exact firmware:
 * - BLE service and characteristic UUIDs
 * - Protocomm Security 1 handshake
 * - Curve25519 key exchange
 * - AES-CTR session encryption
 * - Device PoP verification
 * - Wi-Fi provisioning messages
 * - HMAC-authenticated result verification
 */

export async function connectMochi({ onStatus } = {}) {
  if (!navigator.bluetooth) {
    throw new Error(
      "Web Bluetooth is unavailable. Use Chrome on Android over HTTPS."
    );
  }

  onStatus?.("Bluetooth is available.");

  throw new Error(
    "The secure Mini Mochi protocol adapter has not been implemented yet. " +
    "The firmware UUIDs and protocol definitions are required."
  );
}

export async function provisionMochi(session, credentials) {
  throw new Error(
    "Provisioning is disabled until the authenticated BLE protocol is implemented."
  );
}

